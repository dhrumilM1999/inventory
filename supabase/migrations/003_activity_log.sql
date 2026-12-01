-- Activity log: who signed in, and what was added / changed / deleted.
-- Viewable through a secret share link (no login needed for that link).

create table if not exists public.activity_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade, -- workspace owner
  actor_email text,           -- who did it (signed-in email)
  action text not null,       -- login, logout, create, update, delete, status, payment, sync, connect, disconnect
  entity text,                -- order, account, manufacturer, payment, settings, ebay, session
  entity_id text,
  summary text not null,
  changes jsonb,              -- [{ "field", "label", "from", "to" }]
  ip text,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists activity_log_user_created_idx on public.activity_log(user_id, created_at desc);

-- Secret links that show the log without signing in. Revoked links stop working.
create table if not exists public.activity_share_links (
  token text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index if not exists activity_share_links_user_id_idx on public.activity_share_links(user_id);

alter table public.activity_log enable row level security;
alter table public.activity_share_links enable row level security;

grant select, insert, update, delete on public.activity_log, public.activity_share_links to service_role;
