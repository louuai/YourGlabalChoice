-- ============================================================================
--  PROGRAM IMAGES
--
--  Programs are the one thing a prospective student chooses, and the landing
--  page sells them. That needs a picture, and the table had no column for one.
--
--  WHY A URL COLUMN AND A PUBLIC BUCKET
--
--  Everything else this product stores is private by construction: passports,
--  diplomas, signed letters. Those live in private buckets reached only through
--  short-lived signed URLs.
--
--  A program image is the opposite kind of object. It is marketing material,
--  it appears on an anonymous landing page, and it must be cacheable by a CDN
--  or every visitor pays for a signed-URL round trip. So it gets its own PUBLIC
--  bucket — and the separation is the point: a bucket is public or private, and
--  mixing a promotional photograph in with passport scans is how the wrong one
--  ends up served.
--
--  `image_url` holds a plain URL, so an admin can also point at an image the
--  client already hosts rather than re-uploading it.
-- ============================================================================

alter table public.programs
  add column if not exists image_url text
    check (image_url is null or image_url ~ '^https?://');

comment on column public.programs.image_url is
  'Public URL of the program illustration. Either an object in the program-images bucket or an externally hosted image. Marketing material only — never a student document.';

-- ---------------------------------------------------------------------------
--  A display order the admin controls
--
--  Without it the landing page falls back to alphabetical or to insertion
--  order, neither of which is an editorial decision. `position` lets the client
--  put the flagship program first.
-- ---------------------------------------------------------------------------

alter table public.programs
  add column if not exists position integer not null default 0;

comment on column public.programs.position is
  'Display order, ascending. Ties fall back to name.';

create index if not exists programs_position_idx on public.programs (position, name);

-- ---------------------------------------------------------------------------
--  The bucket
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'program-images',
  'program-images',
  true,                                     -- deliberately public. see above.
  5242880,                                  -- 5 MB is generous for a hero image
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Reading is public — that is what "public bucket" means, and the landing page
-- is anonymous. WRITING is admin-only: a partner or a student must never be
-- able to put an image on the marketing site.
drop policy if exists program_images_read on storage.objects;
create policy program_images_read on storage.objects
  for select using (bucket_id = 'program-images');

drop policy if exists program_images_write_admin on storage.objects;
create policy program_images_write_admin on storage.objects
  for insert to authenticated
  with check (bucket_id = 'program-images' and public.is_admin());

drop policy if exists program_images_update_admin on storage.objects;
create policy program_images_update_admin on storage.objects
  for update to authenticated
  using (bucket_id = 'program-images' and public.is_admin())
  with check (bucket_id = 'program-images' and public.is_admin());

drop policy if exists program_images_delete_admin on storage.objects;
create policy program_images_delete_admin on storage.objects
  for delete to authenticated
  using (bucket_id = 'program-images' and public.is_admin());
