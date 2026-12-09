-- Αύξων αριθμός παραγγελίας ανά ημέρα (κοινός για online & POS)
create table if not exists public.day_counters (
  name text not null,
  day  date not null,
  n    integer not null default 0,
  primary key (name, day)
);
alter table public.day_counters enable row level security;

create or replace function public.next_day_no(p_name text) returns integer
language sql set search_path = public as $$
  insert into public.day_counters(name, day, n)
  values (p_name, (now() at time zone 'Europe/Athens')::date, 1)
  on conflict (name, day) do update set n = public.day_counters.n + 1
  returning n;
$$;

alter table public.pos_tickets add column if not exists day_no integer;
alter table public.pos_carts   add column if not exists day_no integer;

-- ο κωδικός online παραγγελίας επαναλαμβάνεται πλέον κάθε μέρα (1, 2, 3…)
alter table public.shop_orders drop constraint if exists shop_orders_code_key;
create index if not exists shop_orders_code_idx on public.shop_orders(code);
