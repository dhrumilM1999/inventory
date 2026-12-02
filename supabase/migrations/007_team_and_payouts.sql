-- Team (optional feature): people who each keep their own private data
-- can see each other's orders without any money (product, status, eBay account, khata).
-- A person is in at most one team. The owner's leaving deletes the team.
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  owner_id uuid not null references auth.users(id) on delete cascade,
  invite_code text not null unique check (invite_code ~ '^[A-Z0-9]{8}$'),
  created_at timestamptz not null default now()
);
create index if not exists teams_owner_id_idx on public.teams(owner_id);

create table if not exists public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  share_orders boolean not null default true,
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
grant select, insert, update, delete on public.teams, public.team_members to service_role;

-- Settlement entries can be entered in $ (eBay payout) with the rate used and a payout ID.
alter table public.account_settlements
  add column if not exists amount_usd numeric(12,2) check (amount_usd > 0),
  add column if not exists usd_inr_rate numeric(10,4) check (usd_inr_rate > 0),
  add column if not exists ref text check (char_length(ref) <= 80);
