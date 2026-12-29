-- Run once in the Supabase SQL Editor (Project → SQL Editor → New query → paste → Run).
-- Safe to re-run. The app keeps working whether or not this has been applied; it closes
-- holes that let merchants change things directly through the public Supabase API.

begin;

-- 0. Bank-transfer columns ---------------------------------------------------------------
-- schema.sql has these, but the production table was created before they were added, so
-- every save on the dashboard settings page failed with "Could not find the 'account_name'
-- column". This is why merchants couldn't finish setting up their store.
alter table public.brands add column if not exists bank_name text;
alter table public.brands add column if not exists account_number text;
alter table public.brands add column if not exists account_name text;

-- 1. Merchants can't change admin-controlled fields on their own brand ----------------
-- RLS lets owners update "their" brand row, but that included is_flagged, is_verified and
-- plan fields, so a suspended merchant could unsuspend themselves from the browser console.
-- Server code (service_role key) and the SQL editor are unaffected.
create or replace function public.protect_brand_admin_fields()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.subscription_status := 'active';
      new.plan_type := 'free';
      new.is_verified := false;
      new.is_flagged := false;
      new.subscription_ends_at := null;
    else
      new.user_id := old.user_id;
      new.subscription_status := old.subscription_status;
      new.plan_type := old.plan_type;
      new.is_verified := old.is_verified;
      new.is_flagged := old.is_flagged;
      new.trial_ends_at := old.trial_ends_at;
      new.subscription_ends_at := old.subscription_ends_at;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_brand_admin_fields on public.brands;
create trigger protect_brand_admin_fields
  before insert or update on public.brands
  for each row execute function public.protect_brand_admin_fields();

-- 2. Image storage: each merchant can only write to their own folder ------------------
-- Before, any signed-in user could overwrite or delete any file in the bucket, including
-- other stores' logos. Uploads now go to "<brand id>/..." (see lib/image-upload.ts).
drop policy if exists "Authenticated users can upload product images" on storage.objects;
drop policy if exists "Users can update own product images" on storage.objects;
drop policy if exists "Users can delete own product images" on storage.objects;
drop policy if exists "Brand owners can upload images" on storage.objects;
drop policy if exists "Brand owners can update images" on storage.objects;
drop policy if exists "Brand owners can delete images" on storage.objects;

create policy "Brand owners can upload images" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] in (select id::text from public.brands where user_id = auth.uid())
  );

create policy "Brand owners can update images" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] in (select id::text from public.brands where user_id = auth.uid())
  )
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] in (select id::text from public.brands where user_id = auth.uid())
  );

create policy "Brand owners can delete images" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] in (select id::text from public.brands where user_id = auth.uid())
  );

-- Images are resized in the browser before upload, but make sure the bucket itself
-- isn't capping uploads below Supabase's 50 MB per-file limit or rejecting formats.
update storage.buckets
set file_size_limit = 52428800, allowed_mime_types = null
where id = 'product-images';

-- 3. Hidden products stay hidden -------------------------------------------------------
-- Products switched off in the dashboard were still readable by anyone via the API.
drop policy if exists "Active products are viewable by everyone" on public.products;
create policy "Active products are viewable by everyone" on public.products
  for select
  using (
    is_active
    or brand_id in (select id from public.brands where user_id = auth.uid())
  );

-- 4. New stores get a visible default button colour -----------------------------------
-- The old default (#ffffff) made buttons invisible on the light theme.
alter table public.brands
  alter column theme_settings
  set default '{"theme": "light", "primaryColor": "#000000", "fontFamily": "Inter"}'::jsonb;

commit;

-- Make the API see the new columns immediately.
notify pgrst, 'reload schema';
