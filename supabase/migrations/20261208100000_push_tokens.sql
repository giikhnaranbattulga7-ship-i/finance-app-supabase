-- Хамгаалалт-2: push мэдэгдлийн токен
-- Нэг хэрэглэгч олон төхөөрөмжтэй (profiles 1:N push_tokens)
create table if not exists public.push_tokens (
  token      text primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  platform   text not null check (platform in ('ios', 'android')),
  updated_at timestamptz not null default now()
);
create index if not exists push_tokens_user on public.push_tokens (user_id);

alter table public.push_tokens enable row level security;

-- Хэрэглэгч зөвхөн өөрийн токеноо харж, устгана
drop policy if exists "push_tokens owner select" on public.push_tokens;
create policy "push_tokens owner select" on public.push_tokens for select
  to authenticated using (user_id = auth.uid());
drop policy if exists "push_tokens owner delete" on public.push_tokens;
create policy "push_tokens owner delete" on public.push_tokens for delete
  to authenticated using (user_id = auth.uid());

-- Нэмэх/шинэчлэх нь зөвхөн энэ функцээр. Нэг утсаар өөр хүн нэвтэрвэл
-- токен шинэ хэрэглэгч рүү шилжинэ (RLS-ээр шууд upsert хийх боломжгүй).
create or replace function public.register_push_token(p_token text, p_platform text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Нэвтрээгүй байна';
  end if;
  if p_token !~ '^Expo(nent)?PushToken\[.+\]$' then
    raise exception 'Буруу push токен';
  end if;
  insert into public.push_tokens (token, user_id, platform, updated_at)
  values (p_token, auth.uid(), p_platform, now())
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end; $$;

revoke all on function public.register_push_token(text, text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;
