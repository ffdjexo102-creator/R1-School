-- Work Mode — Supabase-only storage.
--
-- R2 is retired: file contents live EITHER inline in work_files.content
-- (small text files) OR as objects in the Supabase Storage bucket
-- 'work-files' (binary/large files). No file is ever duplicated in both.
--
-- Object keys are namespaced by project and file id:
--   projects/{project_id}/files/{file_id}
-- The bucket is private with NO public/authenticated storage policies, so
-- only the service role (server-side, after Work authorization) can read or
-- write objects. Browsers never touch Supabase Storage directly.
--
-- Retired columns (drive_folder_id, drive_file_id, r2_key), the
-- work_projects.storage_account_id link (FK work_projects_storage_account_id_fkey
-- dropped before its column), and the drive-pool storage_accounts table are
-- dropped ONLY when they hold no data; otherwise they are left untouched
-- for a manual decision.

-- New columns for the Supabase storage layout.
alter table public.work_files
  add column if not exists storage_backend text not null default 'inline'
    check (storage_backend in ('inline', 'object')),
  add column if not exists storage_key text;

create index if not exists work_files_storage_key_idx on public.work_files (storage_key);

-- Private bucket for Work file objects (idempotent).
insert into storage.buckets (id, name, public)
values ('work-files', 'work-files', false)
on conflict (id) do nothing;

-- Retire obsolete columns/tables ONLY when empty (never destroy data).
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'work_files' and column_name = 'r2_key'
  ) and not exists (
    select 1 from public.work_files where r2_key is not null
  ) then
    alter table public.work_files drop column r2_key;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'work_files' and column_name = 'drive_file_id'
  ) and not exists (
    select 1 from public.work_files where drive_file_id is not null
  ) then
    alter table public.work_files drop column drive_file_id;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'work_projects' and column_name = 'drive_folder_id'
  ) and not exists (
    select 1 from public.work_projects where drive_folder_id is not null
  ) then
    alter table public.work_projects drop column drive_folder_id;
  end if;

  -- Retire the Drive-pool link on work_projects (FK + column) ONLY when
  -- unused. Dropping the constraint first is required before the pool
  -- table below can be dropped (else ERROR 2BP01: other objects depend
  -- on table storage_accounts).
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'work_projects' and column_name = 'storage_account_id'
  ) and not exists (
    select 1 from public.work_projects where storage_account_id is not null
  ) then
    if exists (
      select 1 from information_schema.table_constraints
      where table_schema = 'public' and table_name = 'work_projects'
        and constraint_name = 'work_projects_storage_account_id_fkey'
    ) then
      alter table public.work_projects drop constraint work_projects_storage_account_id_fkey;
    end if;
    alter table public.work_projects drop column storage_account_id;
  end if;

  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'storage_accounts'
  ) and not exists (
    select 1 from public.storage_accounts
  ) then
    drop table public.storage_accounts;
  end if;
end;
$$;
