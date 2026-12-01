-- Minimal inventory schema for the starter dashboard.
-- Run this file in Supabase SQL Editor.

create extension if not exists pgcrypto;

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  sku text not null unique,
  name text not null,
  category text,
  quantity numeric(12,2) not null default 0 check (quantity >= 0),
  reorder_level numeric(12,2) not null default 0 check (reorder_level >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.products(id) on delete restrict,
  movement_type text not null check (movement_type in ('IN', 'OUT', 'ADJUSTMENT')),
  quantity numeric(12,2) not null check (quantity > 0),
  note text,
  created_at timestamptz not null default now()
);

create index if not exists products_name_idx on public.products(name);
create index if not exists stock_movements_created_at_idx
  on public.stock_movements(created_at desc);

-- Enable RLS. The Express API uses the service-role key after verifying
-- the user's Supabase access token. Never expose the service-role key.
alter table public.products enable row level security;
alter table public.stock_movements enable row level security;

-- The Express API's service-role client needs explicit table privileges;
-- newer Supabase projects do not grant them to API roles automatically.
grant select, insert, update, delete
  on public.products, public.stock_movements
  to service_role;

-- No public/anon table policies are created intentionally.
-- Access is through the authenticated Express API in this starter.
