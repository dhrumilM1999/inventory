-- Hisab: "simple entry" — new orders take only the order earnings ($) instead of eBay's full breakdown.
alter table public.fin_settings
  add column if not exists simple_entry boolean not null default false;
