-- Хамгаалалт-2: нууц тохиргоо (Stripe түлхүүр г.м.) хадгалах.
-- `private` schema нь PostgREST-д ил биш, хүснэгтэд RLS асаалттай, anon/authenticated эрхгүй.
-- Утгуудыг repo-д оруулахгүй. Тэдгээрийг SQL-ээр гараар (Dashboard / MCP) нэмнэ.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.app_config (
  key        text primary key,
  value      text not null,
  updated_at timestamptz not null default now()
);
alter table private.app_config enable row level security;
revoke all on private.app_config from public, anon, authenticated;
-- policy байхгүй → service_role-аас бусад нь юу ч уншиж чадахгүй

-- Edge Function (service_role) л дуудна. security definer тул private хүснэгтийг уншина.
create or replace function public.get_app_config(p_key text)
returns text language sql stable security definer set search_path = private, pg_temp as $$
  select value from private.app_config where key = p_key;
$$;

revoke all on function public.get_app_config(text) from public, anon, authenticated;
grant execute on function public.get_app_config(text) to service_role;
