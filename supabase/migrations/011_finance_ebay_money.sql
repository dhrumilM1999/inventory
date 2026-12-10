-- Hisab: get earnings, charges and payouts straight from eBay (Finances API).
-- Each Hisab account can connect its own eBay login. eBay lines are daily
-- totals per category (no order details), plus one line per payout.

-- eBay connection per Hisab account. The refresh token is encrypted by the API.
alter table public.fin_accounts
  add column if not exists ebay_user_id text,
  add column if not exists ebay_username text,
  add column if not exists marketplace_id text not null default 'EBAY_US',
  add column if not exists refresh_token_enc text,
  add column if not exists refresh_token_expires_at timestamptz,
  add column if not exists connected_at timestamptz,
  add column if not exists ebay_sync_from date,
  add column if not exists ebay_synced_at timestamptz;

create index if not exists fin_accounts_ebay_user_id_idx
  on public.fin_accounts(ebay_user_id) where ebay_user_id is not null;

-- Where a line came from. ext_key makes re-syncs update a line instead of adding it twice.
alter table public.fin_entries
  add column if not exists source text not null default 'manual',
  add column if not exists ext_key text;

do $$ begin
  alter table public.fin_entries add constraint fin_entries_source_check check (source in ('manual', 'ebay'));
exception when duplicate_object then null; end $$;

create unique index if not exists fin_entries_user_ext_key_uidx
  on public.fin_entries(user_id, ext_key) where ext_key is not null;

-- The eBay consent flow can now start from Hisab too (fin_account_id instead of account_id).
alter table public.ebay_oauth_states
  alter column account_id drop not null,
  add column if not exists fin_account_id uuid references public.fin_accounts(id) on delete cascade;

do $$ begin
  alter table public.ebay_oauth_states add constraint ebay_oauth_states_one_account
    check ((account_id is null) <> (fin_account_id is null));
exception when duplicate_object then null; end $$;

create index if not exists ebay_oauth_states_fin_account_id_idx on public.ebay_oauth_states(fin_account_id);
