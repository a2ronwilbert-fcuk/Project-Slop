-- P1-7: compute "set stock to N" under the row lock, so a concurrent sale/restock between the
-- app's read and the write can no longer make the result differ from N.
-- Signature change => drop + create; grants are re-applied (authenticated only, never anon).
begin;

drop function if exists public.adjust_stock(uuid, integer, text);

create function public.adjust_stock(
  p_product_id uuid,
  p_reason     text,
  p_delta      integer default null,
  p_set_to     integer default null
) returns public.products
language plpgsql
security definer
set search_path to ''
as $function$
declare v public.products; v_before int; v_delta int;
begin
  if p_reason is null or length(btrim(p_reason)) = 0 then
    raise exception 'A reason is required for stock adjustments';
  end if;
  if (p_delta is null) = (p_set_to is null) then
    raise exception 'Provide exactly one of p_delta or p_set_to';
  end if;
  if p_set_to is not null and (p_set_to < 0 or p_set_to > 1000000) then
    raise exception 'Target stock out of range';
  end if;
  if p_delta is not null and p_delta = 0 then
    raise exception 'Adjustment must be non-zero';
  end if;
  if p_delta is not null and abs(p_delta) > 1000000 then
    raise exception 'Adjustment too large';
  end if;

  select * into v from public.products where id = p_product_id for update;
  if not found then
    raise exception 'Product not found';
  end if;

  v_before := v.stock_qty;
  v_delta  := coalesce(p_delta, p_set_to - v_before);
  if v_delta = 0 then
    return v;  -- already at the target: nothing to write or log
  end if;
  if v_before + v_delta < 0 then
    raise exception 'Adjustment would make stock negative (current %, change %)', v_before, v_delta;
  end if;

  update public.products set stock_qty = v_before + v_delta
    where id = p_product_id returning * into v;
  insert into public.stock_logs(product_id, change_qty, qty_before, qty_after, reason, note)
  values (p_product_id, v_delta, v_before, v.stock_qty, 'adjustment', btrim(p_reason));
  return v;
end $function$;

revoke all on function public.adjust_stock(uuid, text, integer, integer) from public, anon;
grant execute on function public.adjust_stock(uuid, text, integer, integer) to authenticated;

commit;
