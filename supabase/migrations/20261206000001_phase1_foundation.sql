-- DuoLedger Phase 1: Foundation Schema, Two-User Workspace, and RLS Policies
-- Currency: INR | Timezone: Asia/Kolkata

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Enums
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.visibility_mode as enum ('private', 'shared_summary', 'fully_shared');
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.workspace_role as enum ('owner', 'member');
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.invitation_status as enum ('pending', 'accepted', 'revoked', 'expired');
exception
  when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Updated-at Trigger Function
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Profiles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  display_name text not null default '',
  avatar_url text,
  preferred_currency text not null default 'INR',
  timezone text not null default 'Asia/Kolkata',
  default_visibility public.visibility_mode not null default 'private',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_full_name text;
begin
  v_full_name := coalesce(new.raw_user_meta_data ->> 'full_name', '');
  insert into public.profiles (id, email, full_name, display_name)
  values (
    new.id,
    coalesce(new.email, ''),
    v_full_name,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), nullif(v_full_name, ''), split_part(coalesce(new.email, ''), '@', 1))
  )
  on conflict (id) do nothing;

  insert into public.user_private_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 4. User Private Preferences (Strictly Private - Never Shared)
-- ---------------------------------------------------------------------------
create table if not exists public.user_private_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  hide_private_balances_on_shared boolean not null default true,
  require_reauth_for_exports boolean not null default true,
  budget_alert_threshold_pct integer not null default 80 check (budget_alert_threshold_pct between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_user_private_preferences_updated_at
  before update on public.user_private_preferences
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 5. Workspaces (Strictly 2-User Shared Ledger Workspace)
-- ---------------------------------------------------------------------------
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  currency text not null default 'INR',
  timezone text not null default 'Asia/Kolkata',
  max_members integer not null default 2 check (max_members = 2),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_workspaces_updated_at
  before update on public.workspaces
  for each row execute function public.set_updated_at();

create table if not exists public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.workspace_role not null default 'member',
  joined_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);

create index if not exists idx_workspace_members_user_id on public.workspace_members(user_id);
create index if not exists idx_workspace_members_workspace_id on public.workspace_members(workspace_id);

-- Enforce strict 2-member cap at the database level
create or replace function public.enforce_max_two_members()
returns trigger
language plpgsql
as $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.workspace_members
  where workspace_id = new.workspace_id;

  if v_count >= 2 then
    raise exception 'DuoLedger workspaces are strictly limited to 2 members.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_max_two_members on public.workspace_members;
create trigger trg_enforce_max_two_members
  before insert on public.workspace_members
  for each row execute function public.enforce_max_two_members();

-- ---------------------------------------------------------------------------
-- 6. Workspace Invitations
-- ---------------------------------------------------------------------------
create table if not exists public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  invited_by uuid not null references public.profiles(id) on delete cascade,
  invited_email text not null,
  token text not null unique default encode(gen_random_bytes(24), 'hex'),
  status public.invitation_status not null default 'pending',
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_workspace_invitations_workspace_id on public.workspace_invitations(workspace_id);
create index if not exists idx_workspace_invitations_email on public.workspace_invitations(lower(invited_email));

-- ---------------------------------------------------------------------------
-- 7. Audit Logs
-- ---------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete set null,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  visibility public.visibility_mode not null default 'private',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_actor_id on public.audit_logs(actor_id, created_at desc);
create index if not exists idx_audit_logs_workspace_id on public.audit_logs(workspace_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 8. RLS Helper Functions (SECURITY DEFINER to avoid policy recursion)
-- ---------------------------------------------------------------------------
create or replace function public.is_workspace_member(ws_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members
    where workspace_id = ws_id
      and user_id = auth.uid()
  );
$$;

create or replace function public.is_workspace_owner(ws_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members
    where workspace_id = ws_id
      and user_id = auth.uid()
      and role = 'owner'
  );
$$;

create or replace function public.shares_workspace_with(other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members wm1
    join public.workspace_members wm2 on wm1.workspace_id = wm2.workspace_id
    where wm1.user_id = auth.uid()
      and wm2.user_id = other_user_id
  );
$$;

-- ---------------------------------------------------------------------------
-- 9. Transactional Workspace RPCs
-- ---------------------------------------------------------------------------
create or replace function public.create_workspace_with_owner(p_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_workspace_id uuid;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if char_length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'Workspace name cannot be empty';
  end if;

  insert into public.workspaces (name, created_by)
  values (trim(p_name), v_user_id)
  returning id into v_workspace_id;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_workspace_id, v_user_id, 'owner');

  insert into public.audit_logs (workspace_id, actor_id, action, entity_type, entity_id, visibility, metadata)
  values (
    v_workspace_id,
    v_user_id,
    'workspace.created',
    'workspace',
    v_workspace_id,
    'shared_summary',
    jsonb_build_object('name', trim(p_name))
  );

  return v_workspace_id;
end;
$$;

create or replace function public.accept_workspace_invitation(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_user_email text;
  v_invite public.workspace_invitations%rowtype;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select email into v_user_email
  from public.profiles
  where id = v_user_id;

  select * into v_invite
  from public.workspace_invitations
  where token = p_token
    and status = 'pending'
    and expires_at > now()
  for update;

  if not found then
    raise exception 'Invitation is invalid, already used, or expired';
  end if;

  if lower(v_invite.invited_email) <> lower(coalesce(v_user_email, '')) then
    raise exception 'This invitation was issued for a different email address';
  end if;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_invite.workspace_id, v_user_id, 'member')
  on conflict (workspace_id, user_id) do nothing;

  update public.workspace_invitations
  set status = 'accepted',
      accepted_by = v_user_id,
      accepted_at = now()
  where id = v_invite.id;

  insert into public.audit_logs (workspace_id, actor_id, action, entity_type, entity_id, visibility, metadata)
  values (
    v_invite.workspace_id,
    v_user_id,
    'workspace.member_joined',
    'workspace_invitation',
    v_invite.id,
    'shared_summary',
    jsonb_build_object('invited_by', v_invite.invited_by)
  );

  return v_invite.workspace_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. Enable Row Level Security (RLS) & Policies
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.user_private_preferences enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_invitations enable row level security;
alter table public.audit_logs enable row level security;

-- Profiles: own profile OR partner in the same workspace
create policy "profiles_select_own_or_partner"
  on public.profiles for select
  using (id = auth.uid() or public.shares_workspace_with(id));

create policy "profiles_update_own"
  on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid());

-- User Private Preferences: strictly private to owner
create policy "private_prefs_select_own"
  on public.user_private_preferences for select
  using (user_id = auth.uid());

create policy "private_prefs_insert_own"
  on public.user_private_preferences for insert
  with check (user_id = auth.uid());

create policy "private_prefs_update_own"
  on public.user_private_preferences for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "private_prefs_delete_own"
  on public.user_private_preferences for delete
  using (user_id = auth.uid());

-- Workspaces: visible to members; updatable by owner
create policy "workspaces_select_member"
  on public.workspaces for select
  using (public.is_workspace_member(id));

create policy "workspaces_update_owner"
  on public.workspaces for update
  using (public.is_workspace_owner(id))
  with check (public.is_workspace_owner(id));

-- Workspace Members: visible to workspace members
create policy "workspace_members_select_member"
  on public.workspace_members for select
  using (public.is_workspace_member(workspace_id));

create policy "workspace_members_delete_owner_or_self"
  on public.workspace_members for delete
  using (user_id = auth.uid() or public.is_workspace_owner(workspace_id));

-- Workspace Invitations: members can manage; invitee can view their own pending invite
create policy "invitations_select_member_or_invitee"
  on public.workspace_invitations for select
  using (
    public.is_workspace_member(workspace_id)
    or lower(invited_email) = lower(coalesce((select email from public.profiles where id = auth.uid()), ''))
  );

create policy "invitations_insert_member"
  on public.workspace_invitations for insert
  with check (
    public.is_workspace_member(workspace_id)
    and invited_by = auth.uid()
  );

create policy "invitations_update_member"
  on public.workspace_invitations for update
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

-- Audit Logs: private logs visible only to actor; shared logs visible to workspace members
create policy "audit_logs_select_authorized"
  on public.audit_logs for select
  using (
    actor_id = auth.uid()
    or (
      workspace_id is not null
      and visibility <> 'private'
      and public.is_workspace_member(workspace_id)
    )
  );

create policy "audit_logs_insert_actor"
  on public.audit_logs for insert
  with check (actor_id = auth.uid());
