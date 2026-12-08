-- Хамгаалалт-2: Stripe төлбөр
-- Stripe Checkout Session-ийн id-г invoice_id-д хадгална (webhook үүгээр хайна)
create unique index if not exists premium_orders_invoice on public.premium_orders (invoice_id)
  where invoice_id is not null;

-- Апп захиалгын төлөвийг realtime-аар сонсоно (RLS хэвээр: өөрийнх эсвэл админ)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'premium_orders'
  ) then
    alter publication supabase_realtime add table public.premium_orders;
  end if;
end $$;

-- Төлөгдсөн үед premium болгож, push мэдэгдэл илгээнэ
create or replace function public.on_order_paid()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'paid' and old.status is distinct from 'paid' then
    update public.profiles set is_premium = true where id = new.user_id;
    perform public.send_push(
      new.user_id,
      'Төлбөр амжилттай',
      'Z Money Premium идэвхжлээ. Баярлалаа!',
      jsonb_build_object('url', '/premium', 'order_id', new.id)
    );
  end if;
  return new;
end; $$;
