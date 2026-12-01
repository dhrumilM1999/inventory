-- Order & manufacturing tracker schema.
-- Run in the Supabase SQL Editor (or apply as a migration).
--
-- Access model: the browser never reads these tables directly. The Express
-- API verifies the user's Supabase access token, then uses the service-role
-- key and filters every query by user_id. RLS is enabled with no policies,
-- so the anon/authenticated keys cannot read or write anything.

-- Old starter tables (replaced by this schema).
drop table if exists public.stock_movements;
drop table if exists public.products;

-- Per-user settings (default USD -> INR rate for new orders).
create table if not exists public.settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  usd_inr_rate numeric(10,4) not null default 85 check (usd_inr_rate > 0),
  updated_at timestamptz not null default now()
);

-- eBay seller accounts and their holders (receive WhatsApp reports).
create table if not exists public.ebay_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  holder_name text,
  holder_phone text,
  created_at timestamptz not null default now()
);
create index if not exists ebay_accounts_user_id_idx on public.ebay_accounts(user_id);

-- Manufacturers who make the products (have a running khata / ledger).
create table if not exists public.manufacturers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  phone text,
  created_at timestamptz not null default now()
);
create index if not exists manufacturers_user_id_idx on public.manufacturers(user_id);

-- One row per eBay order, from order received to delivered.
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.ebay_accounts(id) on delete restrict,
  manufacturer_id uuid references public.manufacturers(id) on delete restrict,
  ebay_order_no text,
  product_name text not null,
  customer_name text,
  customer_country text,
  order_date date not null default current_date,

  sale_usd numeric(12,2) not null default 0 check (sale_usd >= 0),
  fee_usd numeric(12,2) not null default 0 check (fee_usd >= 0),
  net_usd numeric(12,2) generated always as (sale_usd - fee_usd) stored,
  usd_inr_rate numeric(10,4) not null default 85 check (usd_inr_rate > 0),

  making_inr numeric(12,2) not null default 0 check (making_inr >= 0),
  shipping_inr numeric(12,2) not null default 0 check (shipping_inr >= 0),
  packing_inr numeric(12,2) not null default 0 check (packing_inr >= 0),
  other_inr numeric(12,2) not null default 0 check (other_inr >= 0),

  status text not null default 'received' check (status in
    ('received', 'with_manufacturer', 'ready', 'packed', 'shipped', 'delivered', 'cancelled')),
  courier text,
  tracking_no text,
  notes text,

  -- When each status step happened (set automatically by the API).
  received_at timestamptz not null default now(),
  with_manufacturer_at timestamptz,
  ready_at timestamptz,
  packed_at timestamptz,
  shipped_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orders_user_date_idx on public.orders(user_id, order_date desc);
create index if not exists orders_account_id_idx on public.orders(account_id);
create index if not exists orders_manufacturer_id_idx on public.orders(manufacturer_id);

-- Payments made to manufacturers (reduce the khata balance).
create table if not exists public.manufacturer_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  manufacturer_id uuid not null references public.manufacturers(id) on delete restrict,
  paid_on date not null default current_date,
  amount_inr numeric(12,2) not null check (amount_inr > 0),
  mode text not null default 'upi' check (mode in ('cash', 'upi', 'bank', 'other')),
  note text,
  created_at timestamptz not null default now()
);
create index if not exists manufacturer_payments_user_id_idx on public.manufacturer_payments(user_id);
create index if not exists manufacturer_payments_manufacturer_idx
  on public.manufacturer_payments(manufacturer_id, paid_on desc);

-- RLS on, no policies: only the service role (Express API) can access.
alter table public.settings enable row level security;
alter table public.ebay_accounts enable row level security;
alter table public.manufacturers enable row level security;
alter table public.orders enable row level security;
alter table public.manufacturer_payments enable row level security;

-- Newer Supabase projects do not grant table privileges to API roles
-- automatically; the Express API's service-role client needs them.
grant select, insert, update, delete on
  public.settings, public.ebay_accounts, public.manufacturers,
  public.orders, public.manufacturer_payments
  to service_role;
