-- Work Mode — Drive folder mapping for projects.
--
-- Each Drive-backed project gets exactly one folder (named by project id)
-- under the R1-controlled root folder. The folder id is cached here so the
-- backend never has to search Drive by name.

alter table public.work_projects
  add column if not exists drive_folder_id text;
