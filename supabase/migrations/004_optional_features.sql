-- Optional features, switched on/off in Settings:
--   late_alerts – flag orders that are late / stuck at one step
--   photos      – reference and final photos on an order
--   jewelry     – metal, carat, shape, ring size, stone on an order
-- Turning a feature off only hides it; saved data stays.

alter table public.settings
  add column if not exists features jsonb not null default '{}'::jsonb,
  add column if not exists late_after_days integer not null default 7
    check (late_after_days between 1 and 90);

alter table public.orders
  add column if not exists ship_by_date date,
  add column if not exists metal text,
  add column if not exists carat text,
  add column if not exists shape text,
  add column if not exists ring_size text,
  add column if not exists stone text;

create table if not exists public.order_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  kind text not null default 'reference' check (kind in ('reference', 'final')),
  path text not null,
  created_at timestamptz not null default now()
);
create index if not exists order_photos_order_idx on public.order_photos(order_id, created_at);
create index if not exists order_photos_user_idx on public.order_photos(user_id);

-- RLS on, no policies: only the service role (Express API) can access.
alter table public.order_photos enable row level security;
grant select, insert, update, delete on public.order_photos to service_role;

-- Private bucket; the API hands out short-lived signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('order-photos', 'order-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
