-- STK Safe Idempotent Schema Alignment Script
-- Aligns live Supabase tables with frontend queries in src/lib/dataStore.ts
-- WITHOUT deleting, dropping, or truncating any existing rows.

create extension if not exists pgcrypto;

-- =========================================================================
-- 1. stk_anchors (preserves all existing seeded rows)
-- =========================================================================
create table if not exists public.stk_anchors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  period text not null default 'AM' check (period in ('AM', 'PM', 'ANY')),
  is_timed boolean not null default false,
  duration_minutes integer,
  due_time time,
  days_of_week integer[] not null default '{0,1,2,3,4,5,6}',
  tag text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.stk_anchors add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.stk_anchors add column if not exists title text;
alter table public.stk_anchors add column if not exists period text not null default 'AM';
alter table public.stk_anchors add column if not exists is_timed boolean not null default false;
alter table public.stk_anchors add column if not exists duration_minutes integer;
alter table public.stk_anchors add column if not exists due_time time;
alter table public.stk_anchors add column if not exists days_of_week integer[] not null default '{0,1,2,3,4,5,6}';
alter table public.stk_anchors add column if not exists tag text;
alter table public.stk_anchors add column if not exists sort_order integer not null default 0;
alter table public.stk_anchors add column if not exists is_active boolean not null default true;
alter table public.stk_anchors add column if not exists created_at timestamptz not null default now();

-- Backfill user_id only where NULL (preserves existing user_id values)
update public.stk_anchors
set user_id = '7b402e93-044e-4dcb-8224-b13eb522961d'
where user_id is null;

-- Safely migrate legacy column names (window_slot -> period, category -> tag) if present
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'stk_anchors' and column_name = 'window_slot'
  ) then
    execute $sql$
      update public.stk_anchors
      set period = upper(window_slot)
      where window_slot is not null and upper(window_slot) in ('AM', 'PM', 'ANY')
    $sql$;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'stk_anchors' and column_name = 'category'
  ) then
    execute $sql$
      update public.stk_anchors
      set tag = lower(category)
      where tag is null and category is not null
    $sql$;
  end if;
end $$;

alter table public.stk_anchors drop constraint if exists stk_anchors_period_check;
alter table public.stk_anchors
  add constraint stk_anchors_period_check check (period in ('AM', 'PM', 'ANY'));

-- =========================================================================
-- 2. stk_anchor_logs
-- =========================================================================
create table if not exists public.stk_anchor_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  anchor_id uuid not null references public.stk_anchors(id) on delete cascade,
  log_date date not null,
  status text not null default 'PENDING' check (status in ('PENDING', 'DONE', 'SNOOZED')),
  completed_at timestamptz,
  snoozed_until timestamptz,
  elapsed_seconds integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, anchor_id, log_date)
);

alter table public.stk_anchor_logs add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.stk_anchor_logs add column if not exists anchor_id uuid references public.stk_anchors(id) on delete cascade;
alter table public.stk_anchor_logs add column if not exists log_date date;
alter table public.stk_anchor_logs add column if not exists status text not null default 'PENDING';
alter table public.stk_anchor_logs add column if not exists completed_at timestamptz;
alter table public.stk_anchor_logs add column if not exists snoozed_until timestamptz;
alter table public.stk_anchor_logs add column if not exists elapsed_seconds integer not null default 0;
alter table public.stk_anchor_logs add column if not exists created_at timestamptz not null default now();
alter table public.stk_anchor_logs add column if not exists updated_at timestamptz not null default now();

update public.stk_anchor_logs
set user_id = '7b402e93-044e-4dcb-8224-b13eb522961d'
where user_id is null;

update public.stk_anchor_logs
set log_date = (created_at at time zone 'UTC')::date
where log_date is null;

alter table public.stk_anchor_logs drop constraint if exists stk_anchor_logs_status_check;
alter table public.stk_anchor_logs
  add constraint stk_anchor_logs_status_check check (status in ('PENDING', 'DONE', 'SNOOZED'));

-- Required for .upsert(..., { onConflict: 'user_id,anchor_id,log_date' })
create unique index if not exists uq_stk_anchor_logs_user_anchor_date
  on public.stk_anchor_logs (user_id, anchor_id, log_date);

-- =========================================================================
-- 3. stk_slate_items (frontend queries stk_slate_items; keeps stk_slate_tasks untouched)
-- =========================================================================
create table if not exists public.stk_slate_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  tag text,
  duration_minutes integer,
  origin_date date not null default current_date,
  is_done boolean not null default false,
  completed_at timestamptz,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.stk_slate_items add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.stk_slate_items add column if not exists title text;
alter table public.stk_slate_items add column if not exists tag text;
alter table public.stk_slate_items add column if not exists duration_minutes integer;
alter table public.stk_slate_items add column if not exists origin_date date not null default current_date;
alter table public.stk_slate_items add column if not exists is_done boolean not null default false;
alter table public.stk_slate_items add column if not exists completed_at timestamptz;
alter table public.stk_slate_items add column if not exists sort_order integer not null default 0;
alter table public.stk_slate_items add column if not exists created_at timestamptz not null default now();

-- Non-destructively copy rows from stk_slate_tasks if it exists and stk_slate_items is empty
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'stk_slate_tasks'
  ) and not exists (select 1 from public.stk_slate_items limit 1) then
    execute $sql$
      insert into public.stk_slate_items (id, user_id, title, tag, duration_minutes, origin_date, is_done, completed_at, sort_order, created_at)
      select
        id,
        coalesce(user_id, '7b402e93-044e-4dcb-8224-b13eb522961d'::uuid),
        title,
        tag,
        duration_minutes,
        coalesce(origin_date, current_date),
        coalesce(is_done, false),
        completed_at,
        coalesce(sort_order, 0),
        coalesce(created_at, now())
      from public.stk_slate_tasks
      on conflict (id) do nothing
    $sql$;
  end if;
exception when undefined_column then
  -- Skip auto-copy if stk_slate_tasks has incompatible column names
  null;
end $$;

-- =========================================================================
-- 4. stk_shift_logs
-- =========================================================================
create table if not exists public.stk_shift_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null default 'CAPSO',
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  duration_seconds integer,
  log_date date not null default current_date,
  created_at timestamptz not null default now()
);

alter table public.stk_shift_logs add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.stk_shift_logs add column if not exists label text not null default 'CAPSO';
alter table public.stk_shift_logs add column if not exists started_at timestamptz not null default now();
alter table public.stk_shift_logs add column if not exists ended_at timestamptz;
alter table public.stk_shift_logs add column if not exists duration_seconds integer;
alter table public.stk_shift_logs add column if not exists log_date date;
alter table public.stk_shift_logs add column if not exists created_at timestamptz not null default now();

update public.stk_shift_logs
set user_id = '7b402e93-044e-4dcb-8224-b13eb522961d'
where user_id is null;

update public.stk_shift_logs
set log_date = (coalesce(started_at, created_at, now()) at time zone 'UTC')::date
where log_date is null;

-- =========================================================================
-- 5. stk_focus_sessions
-- =========================================================================
create table if not exists public.stk_focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  anchor_id uuid references public.stk_anchors(id) on delete set null,
  slate_item_id uuid references public.stk_slate_items(id) on delete set null,
  title text not null,
  tag text,
  target_seconds integer not null,
  elapsed_seconds integer not null default 0,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  completed boolean not null default false,
  log_date date not null default current_date
);

alter table public.stk_focus_sessions add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.stk_focus_sessions add column if not exists anchor_id uuid references public.stk_anchors(id) on delete set null;
alter table public.stk_focus_sessions add column if not exists slate_item_id uuid references public.stk_slate_items(id) on delete set null;
alter table public.stk_focus_sessions add column if not exists title text;
alter table public.stk_focus_sessions add column if not exists tag text;
alter table public.stk_focus_sessions add column if not exists target_seconds integer not null default 1500;
alter table public.stk_focus_sessions add column if not exists elapsed_seconds integer not null default 0;
alter table public.stk_focus_sessions add column if not exists started_at timestamptz not null default now();
alter table public.stk_focus_sessions add column if not exists ended_at timestamptz;
alter table public.stk_focus_sessions add column if not exists completed boolean not null default false;
alter table public.stk_focus_sessions add column if not exists log_date date not null default current_date;

-- =========================================================================
-- Indexes
-- =========================================================================
create index if not exists idx_stk_anchors_user_active
  on public.stk_anchors (user_id, is_active, sort_order);

create index if not exists idx_stk_anchor_logs_user_date
  on public.stk_anchor_logs (user_id, log_date);

create index if not exists idx_stk_slate_items_user_done
  on public.stk_slate_items (user_id, is_done, origin_date);

create index if not exists idx_stk_shift_logs_user_date
  on public.stk_shift_logs (user_id, log_date);

create index if not exists idx_stk_focus_sessions_user_date
  on public.stk_focus_sessions (user_id, log_date);

-- =========================================================================
-- Row Level Security (strict per-user owner policies)
-- =========================================================================
alter table public.stk_anchors enable row level security;
alter table public.stk_anchor_logs enable row level security;
alter table public.stk_slate_items enable row level security;
alter table public.stk_shift_logs enable row level security;
alter table public.stk_focus_sessions enable row level security;

drop policy if exists "stk_anchors_owner_all" on public.stk_anchors;
create policy "stk_anchors_owner_all"
  on public.stk_anchors
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "stk_anchor_logs_owner_all" on public.stk_anchor_logs;
create policy "stk_anchor_logs_owner_all"
  on public.stk_anchor_logs
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "stk_slate_items_owner_all" on public.stk_slate_items;
create policy "stk_slate_items_owner_all"
  on public.stk_slate_items
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "stk_shift_logs_owner_all" on public.stk_shift_logs;
create policy "stk_shift_logs_owner_all"
  on public.stk_shift_logs
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "stk_focus_sessions_owner_all" on public.stk_focus_sessions;
create policy "stk_focus_sessions_owner_all"
  on public.stk_focus_sessions
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Enable Supabase Realtime cross-device sync for stk_focus_sessions
do $$
begin
  if exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'stk_focus_sessions'
  ) then
    alter publication supabase_realtime add table public.stk_focus_sessions;
  end if;
end $$;

-- Reload PostgREST schema cache so 404/400 errors clear immediately
notify pgrst, 'reload schema';
