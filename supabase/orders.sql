-- Online παραγγελιοληψία (ιστοσελίδα). Πίνακες που διαβάζει/γράφει ΜΟΝΟ ο server (service role).

create table if not exists public.shop_customers (
  id uuid primary key default gen_random_uuid(),
  phone text unique not null,              -- 69xxxxxxxx (χωρίς +30)
  name text,
  email text,
  pw_hash text,                            -- μόνο αν έφτιαξε λογαριασμό (scrypt)
  addresses jsonb not null default '[]'::jsonb,
  notes text,                              -- σημειώσεις καταστήματος για τον πελάτη
  orders_count int not null default 0,
  total_cents int not null default 0,
  last_order_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists shop_customers_email_uq on public.shop_customers (lower(email)) where pw_hash is not null;

create table if not exists public.shop_orders (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,               -- σύντομος κωδικός π.χ. 4821
  created_at timestamptz not null default now(),
  status text not null default 'new',      -- awaiting_payment | new | accepted | ready | out | done | cancelled
  method text not null,                    -- pickup | delivery
  payment text not null,                   -- card | cash
  paid boolean not null default false,
  viva_order_code text,
  viva_tx_id text,
  customer_id uuid references public.shop_customers(id),
  name text not null,
  phone text not null,
  email text,
  address jsonb,                           -- { street, number, area, floor, bell, notes }
  notes text,
  wanted_at text,                          -- null = το συντομότερο, αλλιώς "HH:MM"
  items jsonb not null,                    -- [{ id, name, qty, unit_cents, total_cents }]
  subtotal_cents int not null,
  delivery_fee_cents int not null default 0,
  total_cents int not null,
  eta_min int,
  accepted_at timestamptz,
  printed_at timestamptz,
  done_at timestamptz,
  cancel_reason text
);
create index if not exists shop_orders_created_idx on public.shop_orders (created_at desc);
create index if not exists shop_orders_status_idx on public.shop_orders (status);
create index if not exists shop_orders_customer_idx on public.shop_orders (customer_id);

alter table public.shop_customers enable row level security;
alter table public.shop_orders enable row level security;
-- Καμία policy: πρόσβαση μόνο από το API της ιστοσελίδας με το service role key.
