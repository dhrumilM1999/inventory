-- Hisab becomes a plain money book: no order details, only lines of money.
-- kind: earned (+), charge (-), investment (-), received (payout into your bank), paid (you paid the holder).
-- A $ line keeps its rate; amount_inr is what every total uses.
create table if not exists public.fin_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid references public.fin_accounts(id) on delete set null,
  on_date date not null default current_date,
  kind text not null check (kind in ('earned', 'charge', 'investment', 'received', 'paid')),
  category text not null check (char_length(category) between 1 and 40),
  currency text not null default 'INR' check (currency in ('USD', 'INR')),
  amount numeric(12,2) not null check (amount > 0),
  usd_inr_rate numeric(10,4) check (usd_inr_rate > 0),
  amount_inr numeric(12,2) not null check (amount_inr >= 0),
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  check (currency = 'INR' or usd_inr_rate is not null)
);
create index if not exists fin_entries_user_date_idx on public.fin_entries(user_id, on_date desc);
create index if not exists fin_entries_account_idx on public.fin_entries(account_id);

alter table public.fin_entries enable row level security;
grant select, insert, update, delete on public.fin_entries to service_role;

-- One-time move of the money already in Hisab. Runs only while the book is empty.
-- Orders become monthly lines per account (earnings, eBay fees, refunds, each ₹ cost); no product or order no.
do $$
begin
  if exists (select 1 from public.fin_entries) then return; end if;

  with o as (
    select user_id, account_id, to_char(order_date, 'YYYY-MM') as month, max(order_date) as on_date, count(*) as n,
      sum(sale_usd) as sale, sum(sale_usd * usd_inr_rate) as sale_inr,
      sum(fee_usd) as fee, sum(fee_usd * usd_inr_rate) as fee_inr,
      sum(refund_usd) as refund, sum(refund_usd * usd_inr_rate) as refund_inr,
      sum(making_inr) as making, sum(shipping_inr) as shipping, sum(packing_inr) as packing,
      sum(other_inr) as other, sum(return_inr) as ret
    from public.fin_orders where status <> 'cancelled'
    group by user_id, account_id, to_char(order_date, 'YYYY-MM')
  ), lines as (
    select user_id, account_id, on_date, 'earned' as kind, 'eBay earnings' as category, 'USD' as currency, sale as amount, sale_inr as amount_inr, n from o
    union all select user_id, account_id, on_date, 'charge', 'eBay fees', 'USD', fee, fee_inr, n from o
    union all select user_id, account_id, on_date, 'charge', 'Refund', 'USD', refund, refund_inr, n from o
    union all select user_id, account_id, on_date, 'investment', 'Making', 'INR', making, making, n from o
    union all select user_id, account_id, on_date, 'investment', 'Shipping', 'INR', shipping, shipping, n from o
    union all select user_id, account_id, on_date, 'investment', 'Packing', 'INR', packing, packing, n from o
    union all select user_id, account_id, on_date, 'investment', 'Other', 'INR', other, other, n from o
    union all select user_id, account_id, on_date, 'investment', 'Return cost', 'INR', ret, ret, n from o
  )
  insert into public.fin_entries (user_id, account_id, on_date, kind, category, currency, amount, usd_inr_rate, amount_inr, note)
  select user_id, account_id, on_date, kind, category, currency, round(amount, 2),
    case when currency = 'USD' then round(amount_inr / amount, 4) end,
    round(amount_inr, 2),
    'Total of ' || n || ' order' || case when n = 1 then '' else 's' end
  from lines where amount > 0;

  -- Monthly eBay statement charges.
  insert into public.fin_entries (user_id, account_id, on_date, kind, category, currency, amount, usd_inr_rate, amount_inr, note)
  select s.user_id, s.account_id, (to_date(s.month || '-01', 'YYYY-MM-DD') + interval '1 month - 1 day')::date,
    c.kind, c.category, 'USD', abs(c.amount), s.usd_inr_rate, round(abs(c.amount) * s.usd_inr_rate, 2), 'eBay statement'
  from public.fin_statements s
  cross join lateral (values
    ('charge', 'Other eBay fees', s.other_fees_usd),
    ('charge', 'Shipping labels', s.shipping_labels_usd),
    ('charge', 'Claims', s.claims_usd),
    ('charge', 'Disputes', s.disputes_usd),
    ('charge', 'eBay charges', s.charges_usd),
    ('charge', 'Refund', s.refunds_usd),
    (case when s.adjustment_usd > 0 then 'earned' else 'charge' end,
     case when s.adjustment_usd > 0 then 'eBay credit' else 'Adjustment' end, s.adjustment_usd)
  ) as c(kind, category, amount)
  where c.amount <> 0;

  -- Payouts received / money paid to the account holder.
  insert into public.fin_entries (user_id, account_id, on_date, kind, category, currency, amount, usd_inr_rate, amount_inr, note, created_at)
  select user_id, account_id, on_date,
    case when type = 'paid' then 'paid' else 'received' end,
    case when type = 'paid' then 'Paid to holder' when type = 'kept' then 'Kept by holder' else 'Payout to bank' end,
    case when amount_usd is not null and usd_inr_rate is not null then 'USD' else 'INR' end,
    coalesce(case when usd_inr_rate is not null then amount_usd end, amount_inr),
    case when amount_usd is not null then usd_inr_rate end,
    amount_inr,
    nullif(concat_ws(' · ', nullif(ref, ''), nullif(note, '')), ''),
    created_at
  from public.fin_settlements;
end $$;
