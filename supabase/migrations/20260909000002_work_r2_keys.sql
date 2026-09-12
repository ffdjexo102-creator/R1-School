-- Work Mode — Cloudflare R2 object keys.
--
-- File CONTENTS live in R2 under keys namespaced by project and file id:
--   projects/{project_id}/files/{file_id}
-- work_files stores the R2 key; Supabase remains the source of truth for
-- metadata/ownership. (Legacy drive_* columns from the retired Drive-pool
-- approach are left dormant for history and ignored by the application.)

alter table public.work_files
  add column if not exists r2_key text;

create index if not exists work_files_r2_key_idx on public.work_files (r2_key);
