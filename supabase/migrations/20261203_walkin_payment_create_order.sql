-- Stage 1: walk-in customers, payment method, one shared order-creation RPC.
-- * orders.customer_id / invoices.customer_id become nullable (NULL = "Customer Umum / Walk-in")
-- * orders.payment_method (cash | qris | transfer | tempo); legacy rows stay NULL
-- * create_order() replaces commit_order_and_invoice(); the manual form and the AI chat both call it.
--   p_pay_now => the order is created as 'completed' and its invoice as 'paid' in one atomic step
--   (not allowed for 'tempo'). Stock is locked FOR UPDATE, deducted and logged exactly as before.
begin;

alter table public.orders   alter column customer_id drop not null;
alter table public.invoices alter column customer_id drop not null;

alter table public.orders add column payment_method text
  check (payment_method in ('cash','qris','transfer','tempo'));

drop function if exists public.commit_order_and_invoice(uuid, jsonb, numeric, text);

create function public.create_order(
  p_items          jsonb,
  p_payment_method text,
  p_pay_now        boolean default false,
  p_customer_id    uuid    default null,
  p_tax_rate       numeric default 0.11,
  p_notes          text    default null
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_lines jsonb;
  v_order_id uuid;
  v_invoice_id uuid;
  v_order_number text;
  v_invoice_number text;
  v_subtotal numeric(14,2) := 0;
  v_tax numeric(14,2);
  v_total numeric(14,2);
  v_item record;
  v_prod public.products;
  v_seq text;
  v_status text;
begin
  if p_payment_method is null or p_payment_method not in ('cash','qris','transfer','tempo') then
    raise exception 'Payment method must be cash, qris, transfer or tempo';
  end if;
  if coalesce(p_pay_now, false) and p_payment_method = 'tempo' then
    raise exception 'Tempo (pay later) orders cannot be marked paid on creation';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Order must contain at least one item';
  end if;
  if p_customer_id is not null
     and not exists (select 1 from public.customers where id = p_customer_id) then
    raise exception 'Customer not found';
  end if;

  -- merge duplicate product lines
  select jsonb_agg(jsonb_build_object('product_id', product_id, 'qty', qty) order by product_id)
    into v_lines
  from (
    select (e->>'product_id')::uuid as product_id, sum((e->>'qty')::int)::int as qty
    from jsonb_array_elements(p_items) e group by 1
  ) s;

  if exists (select 1 from jsonb_to_recordset(v_lines) as x(product_id uuid, qty int) where qty is null or qty <= 0) then
    raise exception 'Item quantities must be positive';
  end if;

  -- lock product rows in deterministic order (prevents deadlocks)
  perform 1 from public.products p
  where p.id in (select x.product_id from jsonb_to_recordset(v_lines) as x(product_id uuid, qty int))
  order by p.id for update;

  for v_item in select * from jsonb_to_recordset(v_lines) as x(product_id uuid, qty int) loop
    select * into v_prod from public.products where id = v_item.product_id;
    if not found then raise exception 'Product % not found', v_item.product_id; end if;
    if v_prod.stock_qty < v_item.qty then
      raise exception 'Insufficient stock for % (%): requested %, available %',
        v_prod.name, v_prod.sku_code, v_item.qty, v_prod.stock_qty;
    end if;
    v_subtotal := v_subtotal + v_prod.sell_price * v_item.qty;
  end loop;

  v_tax := round(v_subtotal * coalesce(p_tax_rate, 0), 2);
  v_total := v_subtotal + v_tax;
  v_seq := to_char(now(), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));
  v_order_number := 'SO-' || v_seq;
  v_invoice_number := 'INV-' || v_seq;
  v_status := case when coalesce(p_pay_now, false) then 'completed' else 'pending' end;

  insert into public.orders(order_number, customer_id, status, subtotal, tax, total, notes, payment_method)
  values (v_order_number, p_customer_id, v_status, v_subtotal, v_tax, v_total, p_notes, p_payment_method)
  returning id into v_order_id;

  for v_item in select * from jsonb_to_recordset(v_lines) as x(product_id uuid, qty int) loop
    select * into v_prod from public.products where id = v_item.product_id;
    insert into public.order_items(order_id, product_id, sku_code, product_name, qty, unit_price, line_total)
    values (v_order_id, v_prod.id, v_prod.sku_code, v_prod.name, v_item.qty, v_prod.sell_price, v_prod.sell_price * v_item.qty);
    update public.products set stock_qty = stock_qty - v_item.qty where id = v_prod.id;
    insert into public.stock_logs(product_id, change_qty, qty_before, qty_after, reason, reference)
    values (v_prod.id, -v_item.qty, v_prod.stock_qty, v_prod.stock_qty - v_item.qty, 'sale', v_order_number);
  end loop;

  insert into public.invoices(invoice_number, order_id, customer_id, amount, status, due_at)
  values (v_invoice_number, v_order_id, p_customer_id, v_total,
          case when coalesce(p_pay_now, false) then 'paid' else 'unpaid' end,
          case when coalesce(p_pay_now, false) then now() else now() + interval '14 days' end)
  returning id into v_invoice_id;

  return jsonb_build_object(
    'order_id', v_order_id, 'order_number', v_order_number,
    'invoice_id', v_invoice_id, 'invoice_number', v_invoice_number,
    'subtotal', v_subtotal, 'tax', v_tax, 'total', v_total,
    'status', v_status, 'payment_method', p_payment_method
  );
end; $function$;

revoke all on function public.create_order(jsonb, text, boolean, uuid, numeric, text) from public, anon;
grant execute on function public.create_order(jsonb, text, boolean, uuid, numeric, text) to authenticated;

commit;
