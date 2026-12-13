alter table public.guest_families
  add column if not exists confirmed_count integer not null default 0,
  add column if not exists pending_count integer not null default 0,
  add column if not exists declined_count integer not null default 0;

update public.guest_families
set
  confirmed_count = case when lower(coalesce(rsvp_status, 'pending')) = 'confirmed' then guest_count else 0 end,
  pending_count = case when lower(coalesce(rsvp_status, 'pending')) not in ('confirmed', 'declined') then guest_count else 0 end,
  declined_count = case when lower(coalesce(rsvp_status, 'pending')) = 'declined' then guest_count else 0 end;

alter table public.guest_families
  drop constraint if exists guest_families_rsvp_counts_match_guest_count;

alter table public.guest_families
  add constraint guest_families_rsvp_counts_match_guest_count
  check (
    confirmed_count >= 0
    and pending_count >= 0
    and declined_count >= 0
    and confirmed_count + pending_count + declined_count = guest_count
  );

create or replace function public.sync_guest_family_rsvp_counts()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    if new.confirmed_count = 0 and new.pending_count = 0 and new.declined_count = 0 and new.guest_count > 0 then
      if lower(coalesce(new.rsvp_status, 'pending')) = 'confirmed' then
        new.confirmed_count := new.guest_count;
      elsif lower(coalesce(new.rsvp_status, 'pending')) = 'declined' then
        new.declined_count := new.guest_count;
      else
        new.pending_count := new.guest_count;
      end if;
    end if;
  else
    if new.rsvp_status is distinct from old.rsvp_status
       and new.confirmed_count is not distinct from old.confirmed_count
       and new.pending_count is not distinct from old.pending_count
       and new.declined_count is not distinct from old.declined_count then
      new.confirmed_count := case when lower(new.rsvp_status) = 'confirmed' then new.guest_count else 0 end;
      new.pending_count := case when lower(coalesce(new.rsvp_status, 'pending')) not in ('confirmed', 'declined') then new.guest_count else 0 end;
      new.declined_count := case when lower(new.rsvp_status) = 'declined' then new.guest_count else 0 end;
    elsif new.guest_count is distinct from old.guest_count
       and new.confirmed_count is not distinct from old.confirmed_count
       and new.pending_count is not distinct from old.pending_count
       and new.declined_count is not distinct from old.declined_count then
      if new.confirmed_count + new.declined_count > new.guest_count then
        raise exception 'Confirmed plus declined guests cannot exceed the family total';
      end if;
      new.pending_count := new.guest_count - new.confirmed_count - new.declined_count;
    end if;
  end if;

  if new.confirmed_count < 0 or new.pending_count < 0 or new.declined_count < 0
     or new.confirmed_count + new.pending_count + new.declined_count <> new.guest_count then
    raise exception 'Confirmed, pending and declined counts must add up to the family total';
  end if;

  new.rsvp_status := case
    when new.guest_count > 0 and new.confirmed_count = new.guest_count then 'confirmed'
    when new.guest_count > 0 and new.declined_count = new.guest_count then 'declined'
    when new.guest_count > 0 and new.pending_count = new.guest_count then 'pending'
    else 'partial'
  end;

  return new;
end;
$$;

drop trigger if exists trg_sync_guest_family_rsvp_counts on public.guest_families;

create trigger trg_sync_guest_family_rsvp_counts
before insert or update of guest_count, rsvp_status, confirmed_count, pending_count, declined_count
on public.guest_families
for each row
execute function public.sync_guest_family_rsvp_counts();
