-- 1) Order money the way eBay shows it on the order page:
--    order total - sales tax - retail delivery fees (eBay collected from buyer)
--    - transaction fees - ad fees - other eBay fees = order earnings.
--    sale_usd / fee_usd stay, worked out by the API from these parts.
alter table public.orders
  add column if not exists order_total_usd numeric(12,2) not null default 0 check (order_total_usd >= 0),
  add column if not exists tax_usd numeric(12,2) not null default 0 check (tax_usd >= 0),
  add column if not exists delivery_fee_usd numeric(12,2) not null default 0 check (delivery_fee_usd >= 0),
  add column if not exists transaction_fee_usd numeric(12,2) not null default 0 check (transaction_fee_usd >= 0),
  add column if not exists ad_fee_usd numeric(12,2) not null default 0 check (ad_fee_usd >= 0),
  add column if not exists other_fee_usd numeric(12,2) not null default 0 check (other_fee_usd >= 0);

-- Existing orders: the sale becomes the order total, the fees become transaction fees.
update public.orders
set order_total_usd = sale_usd, transaction_fee_usd = fee_usd
where order_total_usd = 0 and tax_usd = 0 and delivery_fee_usd = 0
  and transaction_fee_usd = 0 and ad_fee_usd = 0 and other_fee_usd = 0;

-- 2) Monthly eBay statement charges not tied to one order (optional feature "statements"):
--    other fees, shipping labels, claims, disputes, charges, extra refunds; adjustment is a credit.
create table if not exists public.ebay_statements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.ebay_accounts(id) on delete restrict,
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
create index if not exists ebay_statements_account_idx on public.ebay_statements(account_id, month);

alter table public.ebay_statements enable row level security;
grant select, insert, update, delete on public.ebay_statements to service_role;
