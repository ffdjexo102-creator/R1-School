-- Work Mode — projects, files, todos, storage pool, agent sessions.
--
-- Design:
--   * Stable UUID identities for projects/files (never filenames or Drive paths).
--   * Supabase is the source of truth for ownership/permissions/visibility.
--   * Google Drive (storage_accounts pool) is ONLY a content store; every
--     Drive operation is authorized first against these tables.
--   * When no Drive account is configured, file content lives in
--     work_files.content (provider='db'); the application records which
--     provider holds each project so the two never diverge silently.

-- ─── Storage pool (R1-controlled accounts, never user BYOD) ───────────────
create table if not exists public.storage_accounts (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'drive' check (provider in ('drive')),
  label text not null,
  status text not null default 'active' check (status in ('active', 'disabled')),
  -- Name of the server-side credential entry (env/secret name), NEVER the secret itself.
  credential_ref text not null,
  capacity_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ─── Projects ──────────────────────────────────────────────────────────────
create table if not exists public.work_projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '',
  visibility text not null default 'private' check (visibility in ('private', 'public')),
  storage_account_id uuid references public.storage_accounts (id) on delete set null,
  storage_provider text not null default 'db' check (storage_provider in ('db', 'drive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists work_projects_owner_idx on public.work_projects (owner_id, updated_at desc);

-- ─── Project members (explicit sharing; owner has full rights implicitly) ──
create table if not exists public.work_members (
  project_id uuid not null references public.work_projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'viewer' check (role in ('viewer', 'editor')),
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

-- ─── Files (metadata + db-provider content; drive content via drive_file_id) ─
create table if not exists public.work_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.work_projects (id) on delete cascade,
  path text not null check (char_length(path) between 1 and 500),
  content text not null default '',
  drive_file_id text,
  mime text not null default 'text/plain',
  size_bytes integer not null default 0 check (size_bytes >= 0),
  updated_at timestamptz not null default now(),
  unique (project_id, path)
);
create index if not exists work_files_project_idx on public.work_files (project_id);

-- ─── TODOs (persisted with the project; agent-manageable) ──────────────────
create table if not exists public.work_todos (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.work_projects (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 300),
  status text not null default 'open' check (status in ('open', 'doing', 'done')),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists work_todos_project_idx on public.work_todos (project_id, position);

-- ─── Agent sessions (OpenCode session id bound to a project) ───────────────
create table if not exists public.work_agent_sessions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.work_projects (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  opencode_session_id text not null,
  model_provider text,
  model_id text,
  created_at timestamptz not null default now()
);
create index if not exists work_agent_sessions_project_idx on public.work_agent_sessions (project_id, created_at desc);

-- ─── updated_at maintenance ────────────────────────────────────────────────
create or replace function public.work_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists work_projects_touch on public.work_projects;
create trigger work_projects_touch before update on public.work_projects
  for each row execute function public.work_touch_updated_at();

drop trigger if exists work_files_touch on public.work_files;
create trigger work_files_touch before update on public.work_files
  for each row execute function public.work_touch_updated_at();

drop trigger if exists work_todos_touch on public.work_todos;
create trigger work_todos_touch before update on public.work_todos
  for each row execute function public.work_touch_updated_at();

-- ─── Row Level Security ────────────────────────────────────────────────────
alter table public.storage_accounts enable row level security;
alter table public.work_projects enable row level security;
alter table public.work_members enable row level security;
alter table public.work_files enable row level security;
alter table public.work_todos enable row level security;
alter table public.work_agent_sessions enable row level security;

-- storage_accounts: readable by authenticated users (no secrets inside —
-- credential_ref is only a reference name); writes are service-role only
-- (no user policy for insert/update/delete).
drop policy if exists storage_accounts_read on public.storage_accounts;
create policy storage_accounts_read on public.storage_accounts
  for select to authenticated using (true);

-- Helper: can the current user access this project (owner, member, or public-read)?
create or replace function public.work_can_read_project(p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.work_projects p
    where p.id = p_id
      and (
        p.owner_id = auth.uid()
        or p.visibility = 'public'
        or exists (
          select 1 from public.work_members m
          where m.project_id = p_id and m.user_id = auth.uid()
        )
      )
  );
$$;

create or replace function public.work_can_write_project(p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.work_projects p
    where p.id = p_id
      and (
        p.owner_id = auth.uid()
        or exists (
          select 1 from public.work_members m
          where m.project_id = p_id and m.user_id = auth.uid() and m.role = 'editor'
        )
      )
  );
$$;

-- projects
drop policy if exists work_projects_owner_all on public.work_projects;
create policy work_projects_owner_all on public.work_projects
  for all to authenticated
  using (owner_id = auth.uid() or work_can_read_project(id))
  with check (owner_id = auth.uid());

-- members: owner manages; members can read their own row
drop policy if exists work_members_owner_manage on public.work_members;
create policy work_members_owner_manage on public.work_members
  for all to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.work_projects p
      where p.id = project_id and p.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.work_projects p
      where p.id = project_id and p.owner_id = auth.uid()
    )
  );

-- files / todos / agent sessions: scoped through project access
drop policy if exists work_files_access on public.work_files;
create policy work_files_access on public.work_files
  for all to authenticated
  using (work_can_read_project(project_id))
  with check (work_can_write_project(project_id));

drop policy if exists work_todos_access on public.work_todos;
create policy work_todos_access on public.work_todos
  for all to authenticated
  using (work_can_read_project(project_id))
  with check (work_can_write_project(project_id));

drop policy if exists work_agent_sessions_access on public.work_agent_sessions;
create policy work_agent_sessions_access on public.work_agent_sessions
  for all to authenticated
  using (owner_id = auth.uid() or work_can_read_project(project_id))
  with check (owner_id = auth.uid() and work_can_write_project(project_id));
