-- Хамгаалалт-2: гүйлгээний баримтын зураг (камер / зургийн цомог → Storage)
alter table public.transactions add column if not exists receipt_path text;

-- Хаалттай bucket: зөвхөн JPEG, 5MB хүртэл. Зургийг signed URL-ээр харуулна.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 5242880, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg'];

-- Файлын зам: <user_id>/<transaction_id>.jpg. Хэрэглэгч зөвхөн өөрийн хавтсыг ашиглана.
drop policy if exists "receipts owner select" on storage.objects;
create policy "receipts owner select" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "receipts owner insert" on storage.objects;
create policy "receipts owner insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "receipts owner update" on storage.objects;
create policy "receipts owner update" on storage.objects for update to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "receipts owner delete" on storage.objects;
create policy "receipts owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
