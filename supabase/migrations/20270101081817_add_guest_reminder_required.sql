-- Persistent manual reminder marker; existing and future invitees start unchecked.
alter table public.guest_families add column if not exists reminder_required boolean not null default false;
alter table public.guests add column if not exists reminder_required boolean not null default false;
