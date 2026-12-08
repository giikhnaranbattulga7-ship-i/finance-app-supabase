-- Хамгаалалт-2: push илгээх туслах функц ба төсөв хэтрэх мэдэгдэл
create extension if not exists pg_net with schema extensions;

-- Хэрэглэгчийн бүх төхөөрөмж рүү Expo Push API-гаар мэдэгдэл илгээнэ.
-- pg_net нь хүсэлтийг transaction commit болсны дараа асинхрон явуулна.
-- Апп-аас дуудах эрхгүй (зөвхөн trigger, webhook дотроос).
create or replace function public.send_push(p_user uuid, p_title text, p_body text, p_data jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  messages jsonb;
begin
  select jsonb_agg(jsonb_build_object(
           'to', token, 'title', p_title, 'body', p_body, 'data', p_data, 'sound', 'default'))
    into messages
    from public.push_tokens
   where user_id = p_user;
  if messages is null then
    return;
  end if;
  perform net.http_post(
    url := 'https://exp.host/--/api/v2/push/send',
    body := messages,
    headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
  );
end; $$;

revoke all on function public.send_push(uuid, text, text, jsonb) from public, anon, authenticated;

-- Нэг төсөвт нэг л удаа анхааруулна. Хязгаарыг өөрчилбөл дахин анхааруулж болно.
alter table public.budgets add column if not exists alerted_at timestamptz;

create or replace function public.reset_budget_alert()
returns trigger language plpgsql as $$
begin
  if new.limit_amount is distinct from old.limit_amount then
    new.alerted_at := null;
  end if;
  return new;
end; $$;

drop trigger if exists budgets_reset_alert on public.budgets;
create trigger budgets_reset_alert before update on public.budgets
  for each row execute function public.reset_budget_alert();

-- Зарлага нэмэгдэх/засагдах үед тухайн ангиллын сарын төсөв хэтэрсэн эсэхийг шалгана
create or replace function public.check_budget_after_tx()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  b public.budgets%rowtype;
  spent numeric;
  cat_name text;
begin
  if new.type <> 'expense' or new.category_id is null then
    return new;
  end if;

  select * into b from public.budgets
   where user_id = new.user_id
     and category_id = new.category_id
     and month = date_trunc('month', new.occurred_at)::date;
  if not found or b.alerted_at is not null then
    return new;
  end if;

  -- Төсөв MNT-ээр. Бусад валютын гүйлгээ тооцохгүй (апп-тай адил дүрэм).
  select coalesce(sum(t.amount), 0) into spent
    from public.transactions t
    join public.accounts a on a.id = t.account_id
   where t.user_id = new.user_id
     and t.category_id = new.category_id
     and t.type = 'expense'
     and a.currency = 'MNT'
     and t.occurred_at >= b.month
     and t.occurred_at < (b.month + interval '1 month');

  if spent > b.limit_amount then
    update public.budgets set alerted_at = now() where id = b.id;
    select name into cat_name from public.categories where id = new.category_id;
    perform public.send_push(
      new.user_id,
      'Төсөв хэтэрлээ',
      coalesce(cat_name, 'Ангилал') || ': ' || to_char(spent, 'FM999,999,999,990') || ' / '
        || to_char(b.limit_amount, 'FM999,999,999,990') || ' ₮',
      jsonb_build_object('url', '/budgets')
    );
  end if;
  return new;
end; $$;

drop trigger if exists transactions_budget_alert on public.transactions;
create trigger transactions_budget_alert
  after insert or update of amount, category_id, occurred_at, type on public.transactions
  for each row execute function public.check_budget_after_tx();
