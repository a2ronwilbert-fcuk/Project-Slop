-- Stage 3: cancel from shipped/completed with a recorded reason, owner role, owner-only hard delete.
-- * Closes a hole: `authenticated` could INSERT/DELETE orders, order_items, invoices directly
--   (and UPDATE order_items), bypassing create_order() and any "only the owner deletes" rule.
--   Writes now go through RPCs only (invoices.pdf_path column UPDATE stays for the PDF button).
-- * app_roles: who is the owner (atasan). Assigned here by email; no UI to grant roles.
-- * order_events: immutable proof of every cancellation / permanent delete. Written only by the
--   RPCs below; readable only by owners (RLS).
-- * update_order_status(): cancel also allowed from shipped/completed; cancelling REQUIRES a reason.
-- * delete_order_permanently(): owner only, cancelled orders only; keeps a full snapshot in order_events.
begin;

-- 1. Lock direct writes -------------------------------------------------------------------------
revoke insert, delete, truncate on public.orders, public.order_items, public.invoices from authenticated, anon;
revoke update on public.order_items from authenticated, anon;
revoke truncate on public.stock_logs from authenticated, anon;

-- 2. Roles ---------------------------------------------------------------------------------------
create table public.app_roles (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  role       text not null check (role in ('owner')),
  created_at timestamptz not null default now()
);
alter table public.app_roles enable row level security;
revoke all on public.app_roles from anon, authenticated;
grant select on public.app_roles to authenticated;
create policy app_roles_select_own on public.app_roles
  for select to authenticated using (user_id = (select auth.uid()));

insert into public.app_roles(user_id, role)
select id, 'owner' from auth.users where lower(email) = 'ownernya@gmail.com'
on conflict (user_id) do nothing;

create function public.is_owner() returns boolean
language sql stable security definer set search_path to ''
as $$ select exists (select 1 from public.app_roles where user_id = auth.uid() and role = 'owner') $$;
revoke all on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated;

-- 3. Audit trail ---------------------------------------------------------------------------------
create table public.order_events (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid,            -- no FK: the row must survive a permanent delete
  order_number text not null,
  event        text not null check (event in ('cancelled', 'deleted')),
  from_status  text,
  reason       text not null check (length(btrim(reason)) > 0),
  actor        uuid default auth.uid(),
  actor_email  text,
  snapshot     jsonb,           -- full order + items + invoice, for 'deleted'
  created_at   timestamptz not null default now()
);
create index order_events_order_id_idx on public.order_events(order_id);
alter table public.order_events enable row level security;
revoke all on public.order_events from anon, authenticated;
grant select on public.order_events to authenticated;
create policy order_events_select_owner on public.order_events
  for select to authenticated using ((select public.is_owner()));

-- 4. Lifecycle with recorded cancellations -------------------------------------------------------
drop function if exists public.update_order_status(uuid, text);

create function public.update_order_status(p_order_id uuid, p_status text, p_reason text default null)
returns public.orders
language plpgsql security definer set search_path to ''
as $function$
declare o public.orders; it record; v_before int; v_from text;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  v_from := o.status;
  if not (
    (o.status = 'pending'   and p_status in ('paid','cancelled')) or
    (o.status = 'paid'      and p_status in ('shipped','cancelled')) or
    (o.status = 'shipped'   and p_status in ('completed','cancelled')) or
    (o.status = 'completed' and p_status = 'cancelled')
  ) then
    raise exception 'Cannot change order from % to %', o.status, p_status;
  end if;

  if p_status = 'cancelled' then
    if p_reason is null or length(btrim(p_reason)) < 3 then
      raise exception 'A cancellation reason is required';
    end if;
    for it in select product_id, sum(qty)::int qty from public.order_items
              where order_id = o.id and product_id is not null
              group by product_id order by product_id loop
      select stock_qty into v_before from public.products where id = it.product_id for update;
      update public.products set stock_qty = v_before + it.qty where id = it.product_id;
      insert into public.stock_logs(product_id, change_qty, qty_before, qty_after, reason, reference, note)
      values (it.product_id, it.qty, v_before, v_before + it.qty, 'adjustment', o.order_number,
              'Order cancelled: stock returned');
    end loop;
    insert into public.order_events(order_id, order_number, event, from_status, reason, actor, actor_email)
    values (o.id, o.order_number, 'cancelled', v_from, btrim(p_reason), auth.uid(),
            (select email from auth.users where id = auth.uid()));
  end if;

  update public.orders set status = p_status where id = o.id returning * into o;
  update public.invoices set status = case
      when p_status = 'cancelled' then 'void'
      when p_status in ('paid','shipped','completed') then 'paid'
      else 'unpaid' end
    where order_id = o.id;
  return o;
end $function$;
revoke all on function public.update_order_status(uuid, text, text) from public, anon;
grant execute on function public.update_order_status(uuid, text, text) to authenticated;

-- 5. Owner-only permanent delete -----------------------------------------------------------------
create function public.delete_order_permanently(p_order_id uuid, p_reason text)
returns text
language plpgsql security definer set search_path to ''
as $function$
declare o public.orders; v_snapshot jsonb;
begin
  if not public.is_owner() then
    raise exception 'Only the owner can permanently delete orders';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 3 then
    raise exception 'A reason is required';
  end if;
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if o.status <> 'cancelled' then
    raise exception 'Only cancelled orders can be deleted (this one is %)', o.status;
  end if;

  select jsonb_build_object(
    'order', to_jsonb(o),
    'items', coalesce((select jsonb_agg(to_jsonb(i)) from public.order_items i where i.order_id = o.id), '[]'::jsonb),
    'invoice', (select to_jsonb(v) from public.invoices v where v.order_id = o.id limit 1)
  ) into v_snapshot;

  insert into public.order_events(order_id, order_number, event, from_status, reason, actor, actor_email, snapshot)
  values (o.id, o.order_number, 'deleted', o.status, btrim(p_reason), auth.uid(),
          (select email from auth.users where id = auth.uid()), v_snapshot);

  delete from public.orders where id = o.id;  -- order_items + invoices cascade; stock_logs keep the order number
  return o.order_number;
end $function$;
revoke all on function public.delete_order_permanently(uuid, text) from public, anon;
grant execute on function public.delete_order_permanently(uuid, text) to authenticated;

commit;
