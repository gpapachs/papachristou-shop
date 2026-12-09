-- ΔΙΑΓΡΑΦΗ ΟΛΩΝ ΤΩΝ ΔΟΚΙΜΑΣΤΙΚΩΝ ΠΑΡΑΓΓΕΛΙΩΝ ΤΟΥ POS (δεν γυρίζει πίσω)
-- Δεν αγγίζει: τραπέζια, εκτυπωτές, κατάλογο, χρήστες, online παραγγελίες.
begin;
update public.pos_calls set ticket_id = null where ticket_id is not null;
delete from public.pos_print_jobs;
delete from public.pos_events;
delete from public.pos_receipts;
delete from public.pos_lines;
delete from public.pos_rounds;
delete from public.pos_carts;
delete from public.pos_tickets;
alter table public.pos_tickets alter column id restart with 1;
commit;
