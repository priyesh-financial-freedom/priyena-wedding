alter table public.guest_families
  add column if not exists arrival_mode text,
  add column if not exists arrival_date date,
  add column if not exists arrival_time time without time zone,
  add column if not exists departure_date date,
  add column if not exists departure_time time without time zone;

alter table public.guests
  add column if not exists arrival_mode text,
  add column if not exists arrival_date date,
  add column if not exists arrival_time time without time zone,
  add column if not exists departure_date date,
  add column if not exists departure_time time without time zone;

alter table public.guest_families
  add constraint guest_families_arrival_mode_check
  check (arrival_mode is null or arrival_mode in ('Road', 'Train', 'Flight'));

alter table public.guests
  add constraint guests_arrival_mode_check
  check (arrival_mode is null or arrival_mode in ('Road', 'Train', 'Flight'));
