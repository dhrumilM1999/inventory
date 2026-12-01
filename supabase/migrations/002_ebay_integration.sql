-- eBay integration: connected seller accounts + imported orders.
-- Run once in the Supabase SQL Editor (safe to re-run).

-- Connection details per eBay account. The refresh token is stored
-- encrypted by the API (AES-256-GCM); the database never sees it in plain text.
alter table public.ebay_accounts
  add column if not exists ebay_user_id text,
  add column if not exists ebay_username text,
  add column if not exists marketplace_id text not null default 'EBAY_US',
  add column if not exists refresh_token_enc text,
  add column if not exists refresh_token_expires_at timestamptz,
  add column if not exists connected_at timestamptz,
  add column if not exists last_synced_at timestamptz;

-- Imported order fields.
alter table public.orders
  add column if not exists source text not null default 'manual',
  add column if not exists ebay_order_id text,
  add column if not exists sku text,
  add column if not exists quantity integer not null default 1,
  add column if not exists buyer_username text,
  add column if not exists ebay_synced_at timestamptz;

do $$ begin
  alter table public.orders add constraint orders_source_check check (source in ('manual', 'ebay'));
exception when duplicate_object then null; end $$;

-- One app order per eBay order, per user (prevents duplicates on re-sync).
create unique index if not exists orders_user_ebay_order_uidx
  on public.orders(user_id, ebay_order_id) where ebay_order_id is not null;
create index if not exists orders_buyer_username_idx
  on public.orders(buyer_username) where buyer_username is not null;
create index if not exists ebay_accounts_ebay_user_id_idx
  on public.ebay_accounts(ebay_user_id) where ebay_user_id is not null;

-- Short-lived OAuth "state" values (CSRF protection for the consent flow).
create table if not exists public.ebay_oauth_states (
  state text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.ebay_accounts(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists ebay_oauth_states_user_id_idx on public.ebay_oauth_states(user_id);
create index if not exists ebay_oauth_states_account_id_idx on public.ebay_oauth_states(account_id);
alter table public.ebay_oauth_states enable row level security;

grant select, insert, update, delete on public.ebay_oauth_states to service_role;
