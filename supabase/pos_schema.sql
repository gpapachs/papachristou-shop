-- POS εστίασης (ασύρματη παραγγελιοληψία) — project «Κρατήσεις».
-- Πρόσβαση ΜΟΝΟ από τον server του site (service role): RLS ενεργό χωρίς πολιτικές για τους χρήστες.

-- Ανοιχτός «λογαριασμός» ενός τραπεζιού (από το άνοιγμα μέχρι το κλείσιμο)
create table if not exists public.pos_tickets (
  id bigint generated always as identity primary key,
  table_id bigint references public.res_tables(id),
  table_name text not null,
  status text not null default 'open' check (status in ('open','closed','void')),
  guests integer,
  waiter text,
  wrapp_table_id text,              -- ανοιχτό catering table στη Wrapp
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  note text
);
create unique index if not exists pos_tickets_one_open_per_table on public.pos_tickets (table_id) where status = 'open';

-- Γύρος = ένα Δελτίο Παραγγελίας Εστίασης (8.6)
create table if not exists public.pos_rounds (
  id bigint generated always as identity primary key,
  ticket_id bigint not null references public.pos_tickets(id) on delete cascade,
  status text not null default 'sent' check (status in ('sent','cancelled','replaced')),
  waiter text,
  sent_at timestamptz not null default now(),
  note_id text, note_mark text, note_num text,       -- δελτίο 8.6
  cancel_mark text, cancel_reason text, cancelled_at timestamptz,
  replaced_by bigint references public.pos_rounds(id)
);

-- Γραμμές παραγγελίας (πρόχειρες μέχρι να σταλεί ο γύρος)
create table if not exists public.pos_lines (
  id bigint generated always as identity primary key,
  ticket_id bigint not null references public.pos_tickets(id) on delete cascade,
  round_id bigint references public.pos_rounds(id),
  item_id text, category_id text,
  name text not null,
  qty integer not null check (qty > 0),
  price_cents integer not null,      -- τελική τιμή μονάδας (με ΦΠΑ)
  vat numeric not null,
  notes text,
  paid_qty integer not null default 0,
  comp_qty integer not null default 0,   -- «δεν χρεώθηκε» (μηδενική γραμμή στην απόδειξη)
  status text not null default 'draft' check (status in ('draft','sent','cancelled')),
  created_by text,
  created_at timestamptz not null default now()
);
create index if not exists pos_lines_ticket_idx on public.pos_lines (ticket_id);

-- Αποδείξεις (11.1) που εξοφλούν γραμμές
create table if not exists public.pos_receipts (
  id bigint generated always as identity primary key,
  ticket_id bigint not null references public.pos_tickets(id) on delete cascade,
  payment text not null check (payment in ('cash','card','iris')),
  total_cents integer not null,
  marks text[] not null,             -- ΜΑΡΚ δελτίων που συσχετίστηκαν (δικό μας αρχείο — η Wrapp δεν τα επιστρέφει)
  lines jsonb not null,              -- [{line_id, qty, comp_qty, name, price_cents, vat}]
  receipt_id text, receipt_mark text, receipt_num text, receipt_url text, auth_code text,
  verified boolean,                  -- επιβεβαιώθηκε ότι έκλεισαν τα δελτία
  waiter text,
  created_at timestamptz not null default now()
);

-- Εκτυπωτές & δρομολόγηση (ανά κατηγορία ή/και κωδικό είδους)
create table if not exists public.pos_printers (
  id bigint generated always as identity primary key,
  name text not null,
  host text, port integer default 9100,
  categories text[] not null default '{}',   -- κενό + κενό items = «όλα»
  items text[] not null default '{}',
  is_default boolean not null default false,
  active boolean not null default true,
  sort integer not null default 0
);

-- Ουρά εκτυπώσεων στο cloud (την παίρνει ο «πράκτορας εκτυπώσεων» στο μαγαζί)
create table if not exists public.pos_print_jobs (
  id bigint generated always as identity primary key,
  printer_id bigint references public.pos_printers(id),
  kind text not null,                 -- order | cancel | receipt | test
  title text,
  body jsonb not null,                -- δομημένο περιεχόμενο· ο πράκτορας το μετατρέπει σε ESC/POS
  status text not null default 'queued' check (status in ('queued','printing','done','error')),
  error text,
  created_at timestamptz not null default now(),
  printed_at timestamptz
);
create index if not exists pos_print_jobs_queue_idx on public.pos_print_jobs (printer_id, status, id);

-- Ημερολόγιο ενεργειών (ακυρώσεις με λόγο, κεράσματα, πληρωμές)
create table if not exists public.pos_events (
  id bigint generated always as identity primary key,
  ticket_id bigint references public.pos_tickets(id) on delete cascade,
  kind text not null,
  who text,
  data jsonb,
  at timestamptz not null default now()
);

alter table public.pos_tickets    enable row level security;
alter table public.pos_rounds     enable row level security;
alter table public.pos_lines      enable row level security;
alter table public.pos_receipts   enable row level security;
alter table public.pos_printers   enable row level security;
alter table public.pos_print_jobs enable row level security;
alter table public.pos_events     enable row level security;

insert into public.pos_printers (name, is_default, sort)
select 'Κεντρικός (HPRT TP80C)', true, 1
where not exists (select 1 from public.pos_printers);

-- Διανομές: στάδιο παραγγελίας (new = στην κουζίνα, out = στον διανομέα / παραδόθηκε)
alter table public.pos_tickets add column if not exists stage text not null default 'new';
alter table public.pos_tickets add column if not exists dispatched_at timestamptz;
alter table public.pos_tickets add column if not exists note text; -- σχόλιο αναμονής (π.χ. όνομα πελάτη) — τυπώνεται στο δελτίο

-- ============ Ανοιχτές παραγγελίες = καλάθια (uuid, χωρίς αρίθμηση) ============
-- Ό,τι δεν έχει πληρωθεί ζει εδώ. pos_tickets γράφεται μόνο όταν κάτι πάει στην κουζίνα ή πληρώνεται,
-- pos_lines μόνο στην πληρωμή. Το καλάθι σβήνεται όταν κλείσει η παραγγελία.
create table if not exists public.pos_carts (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'table' check (kind in ('table','counter','phone')),
  table_id bigint references public.res_tables(id),
  label text, note text, customer jsonb,
  stage text not null default 'new', dispatched_at timestamptz,
  waiter text, opened_at timestamptz not null default now(),
  items jsonb not null default '[]'::jsonb,   -- [{k,item_id,category_id,name,qty,price_cents,vat,notes,extras,status:draft|sent,round_id,paid_qty,comp_qty,by,at}]
  ver integer not null default 0,
  ticket_id bigint references public.pos_tickets(id),
  wrapp_table_id text,
  updated_at timestamptz not null default now()
);
create unique index if not exists pos_carts_table_uq on public.pos_carts(table_id) where table_id is not null;
create unique index if not exists pos_carts_ticket_uq on public.pos_carts(ticket_id) where ticket_id is not null;
alter table public.pos_carts enable row level security;
