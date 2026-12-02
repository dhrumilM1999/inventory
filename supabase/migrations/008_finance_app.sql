-- Separate finance ("Hisab") app: its own tables, not linked to the Orders + Khata app.
-- eBay accounts, orders with $ money and ₹ costs, monthly eBay charges, payouts/settlement, rate.
-- Same database and server, but nothing here is read by the Orders + Khata app.

create table if not exists public.fin_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  usd_inr_rate numeric(10,4) not null default 85 check (usd_inr_rate > 0),
  auto_rate boolean not null default false,
  rate_cut_pct numeric(5,2) not null default 0 check (rate_cut_pct >= 0 and rate_cut_pct <= 20),
  rate_fetched_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.fin_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  holder_name text,
  holder_phone text,
  created_at timestamptz not null default now()
);
create index if not exists fin_accounts_user_idx on public.fin_accounts(user_id);

create table if not exists public.fin_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.fin_accounts(id) on delete restrict,
  ebay_order_no text,
  product_name text not null,
  order_date date not null default current_date,
  status text not null default 'active' check (status in ('active', 'cancelled')),
  order_total_usd numeric(12,2) not null default 0 check (order_total_usd >= 0),
  tax_usd numeric(12,2) not null default 0 check (tax_usd >= 0),
  delivery_fee_usd numeric(12,2) not null default 0 check (delivery_fee_usd >= 0),
  transaction_fee_usd numeric(12,2) not null default 0 check (transaction_fee_usd >= 0),
  ad_fee_usd numeric(12,2) not null default 0 check (ad_fee_usd >= 0),
  other_fee_usd numeric(12,2) not null default 0 check (other_fee_usd >= 0),
  sale_usd numeric(12,2) not null default 0 check (sale_usd >= 0),
  fee_usd numeric(12,2) not null default 0 check (fee_usd >= 0),
  refund_usd numeric(12,2) not null default 0 check (refund_usd >= 0),
  usd_inr_rate numeric(10,4) not null default 85 check (usd_inr_rate > 0),
  making_inr numeric(12,2) not null default 0 check (making_inr >= 0),
  shipping_inr numeric(12,2) not null default 0 check (shipping_inr >= 0),
  packing_inr numeric(12,2) not null default 0 check (packing_inr >= 0),
  other_inr numeric(12,2) not null default 0 check (other_inr >= 0),
  return_inr numeric(12,2) not null default 0 check (return_inr >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists fin_orders_user_date_idx on public.fin_orders(user_id, order_date desc);
create index if not exists fin_orders_account_idx on public.fin_orders(account_id);

create table if not exists public.fin_statements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.fin_accounts(id) on delete restrict,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  other_fees_usd numeric(12,2) not null default 0 check (other_fees_usd >= 0),
  shipping_labels_usd numeric(12,2) not null default 0 check (shipping_labels_usd >= 0),
  claims_usd numeric(12,2) not null default 0 check (claims_usd >= 0),
  disputes_usd numeric(12,2) not null default 0 check (disputes_usd >= 0),
  charges_usd numeric(12,2) not null default 0 check (charges_usd >= 0),
  refunds_usd numeric(12,2) not null default 0 check (refunds_usd >= 0),
  adjustment_usd numeric(12,2) not null default 0,
  usd_inr_rate numeric(10,4) not null default 85 check (usd_inr_rate > 0),
  note text,
  updated_at timestamptz not null default now(),
  unique (user_id, account_id, month)
);
create index if not exists fin_statements_account_idx on public.fin_statements(account_id, month);

create table if not exists public.fin_settlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.fin_accounts(id) on delete restrict,
  type text not null check (type in ('received', 'paid', 'kept')),
  amount_inr numeric(12,2) not null check (amount_inr > 0),
  amount_usd numeric(12,2) check (amount_usd > 0),
  usd_inr_rate numeric(10,4) check (usd_inr_rate > 0),
  ref text check (char_length(ref) <= 80),
  on_date date not null default current_date,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists fin_settlements_account_idx on public.fin_settlements(account_id, on_date desc);
create index if not exists fin_settlements_user_idx on public.fin_settlements(user_id);

alter table public.fin_settings enable row level security;
alter table public.fin_accounts enable row level security;
alter table public.fin_orders enable row level security;
alter table public.fin_statements enable row level security;
alter table public.fin_settlements enable row level security;
grant select, insert, update, delete on
  public.fin_settings, public.fin_accounts, public.fin_orders, public.fin_statements, public.fin_settlements
  to service_role;

-- One-time copy of the money already entered in the Orders + Khata app.
insert into public.fin_settings (user_id, usd_inr_rate, auto_rate, rate_cut_pct, rate_fetched_at)
select user_id, usd_inr_rate, coalesce((features->>'auto_rate')::boolean, false), rate_cut_pct, rate_fetched_at
from public.settings
on conflict (user_id) do nothing;

insert into public.fin_accounts (id, user_id, name, holder_name, holder_phone, created_at)
select id, user_id, name, holder_name, holder_phone, created_at from public.ebay_accounts
on conflict (id) do nothing;

insert into public.fin_orders (id, user_id, account_id, ebay_order_no, product_name, order_date, status,
  order_total_usd, tax_usd, delivery_fee_usd, transaction_fee_usd, ad_fee_usd, other_fee_usd, sale_usd, fee_usd,
  refund_usd, usd_inr_rate, making_inr, shipping_inr, packing_inr, other_inr, return_inr, notes, created_at)
select id, user_id, account_id, ebay_order_no, product_name, order_date,
  case when status = 'cancelled' then 'cancelled' else 'active' end,
  order_total_usd, tax_usd, delivery_fee_usd, transaction_fee_usd, ad_fee_usd, other_fee_usd, sale_usd, fee_usd,
  refund_usd, usd_inr_rate, making_inr, shipping_inr, packing_inr, other_inr, return_inr, notes, created_at
from public.orders
on conflict (id) do nothing;

insert into public.fin_statements (id, user_id, account_id, month, other_fees_usd, shipping_labels_usd, claims_usd,
  disputes_usd, charges_usd, refunds_usd, adjustment_usd, usd_inr_rate, note, updated_at)
select id, user_id, account_id, month, other_fees_usd, shipping_labels_usd, claims_usd,
  disputes_usd, charges_usd, refunds_usd, adjustment_usd, usd_inr_rate, note, updated_at
from public.ebay_statements
on conflict (id) do nothing;

insert into public.fin_settlements (id, user_id, account_id, type, amount_inr, amount_usd, usd_inr_rate, ref, on_date, note, created_at)
select id, user_id, account_id, type, amount_inr, amount_usd, usd_inr_rate, ref, on_date, note, created_at
from public.account_settlements
on conflict (id) do nothing;
