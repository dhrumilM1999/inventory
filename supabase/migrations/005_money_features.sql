-- Optional "money" features, switched on/off in Settings:
--   refunds    – refund to the buyer ($) and return costs (₹) on an order
--   settlement – ledger of money between you and each eBay account holder
--   reports    – yearly report page (no new data)
--   auto_rate  – fetch the $→₹ rate every day
-- Turning a feature off only hides it; saved data stays and still counts in profit.

alter table public.orders
  add column if not exists refund_usd numeric(12,2) not null default 0 check (refund_usd >= 0),
  add column if not exists return_inr numeric(12,2) not null default 0 check (return_inr >= 0);

alter table public.settings
  add column if not exists rate_cut_pct numeric(5,2) not null default 0 check (rate_cut_pct between 0 and 20),
  add column if not exists rate_fetched_at timestamptz;

-- received: the holder sent you money · paid: you sent the holder money
-- kept: the holder kept money (their share / commission)
create table if not exists public.account_settlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.ebay_accounts(id) on delete restrict,
  type text not null check (type in ('received', 'paid', 'kept')),
  amount_inr numeric(12,2) not null check (amount_inr > 0),
  on_date date not null default current_date,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists account_settlements_account_idx on public.account_settlements(account_id, on_date desc);
create index if not exists account_settlements_user_idx on public.account_settlements(user_id);

alter table public.account_settlements enable row level security;
grant select, insert, update, delete on public.account_settlements to service_role;
