-- Half-open stays: [check_in_date, check_out_date). Adjacent stays do not overlap.
-- Lock by guest/family for concurrent allocation writes; keep the checks invoker-scoped.
create or replace function public.assert_accommodation_stay_available(
  p_wedding uuid, p_family uuid, p_guest uuid, p_in date, p_out date,
  p_allocation uuid, p_skip_allocation_occupants boolean, p_occupant uuid
) returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_family is null and p_guest is null then return; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_wedding::text || ':' || case when p_family is not null then 'family:' || p_family::text else 'guest:' || p_guest::text end, 0));
  if exists (
    select 1 from public.accommodation_allocations a
    where a.wedding_id=p_wedding and a.status<>'cancelled'
      and a.check_in_date < p_out and p_in < a.check_out_date
      and a.id is distinct from p_allocation
      and ((p_family is not null and a.guest_family_id=p_family) or (p_guest is not null and a.guest_id=p_guest))
      and not exists (select 1 from public.accommodation_allocation_rooms ar join public.accommodation_room_occupants o on o.allocation_room_id=ar.id where ar.allocation_id=a.id)
  ) or exists (
    select 1 from public.accommodation_allocations a
      join public.accommodation_allocation_rooms ar on ar.allocation_id=a.id
      join public.accommodation_room_occupants o on o.allocation_room_id=ar.id
    where a.wedding_id=p_wedding and a.status<>'cancelled'
      and a.check_in_date < p_out and p_in < a.check_out_date
      and (not p_skip_allocation_occupants or a.id is distinct from p_allocation)
      and o.id is distinct from p_occupant
      and ((p_family is not null and o.guest_family_id=p_family) or (p_guest is not null and o.guest_id=p_guest))
  ) then
    raise exception using errcode='23P01', message='This guest or family already has a room allocation for overlapping dates. Choose a non-overlapping stay.';
  end if;
end $$;

create or replace function public.guard_accommodation_allocation_dates()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare identity record;
begin
  if new.status='cancelled' then return new; end if;
  -- Explicit room occupants are authoritative. The primary ID covers the initial
  -- allocation insert and older bookings without occupant rows.
  for identity in
    select distinct guest_family_id,guest_id from (
      select o.guest_family_id,o.guest_id
      from public.accommodation_allocation_rooms ar join public.accommodation_room_occupants o on o.allocation_room_id=ar.id
      where ar.allocation_id=new.id
      union all
      select new.guest_family_id,new.guest_id
      where not exists (select 1 from public.accommodation_allocation_rooms ar join public.accommodation_room_occupants o on o.allocation_room_id=ar.id where ar.allocation_id=new.id)
    ) people where guest_family_id is not null or guest_id is not null
    order by guest_family_id,guest_id
  loop
    perform public.assert_accommodation_stay_available(new.wedding_id,identity.guest_family_id,identity.guest_id,new.check_in_date,new.check_out_date,new.id,true,null);
  end loop;
  return new;
end $$;

create or replace function public.guard_accommodation_occupant_dates()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare stay record;
begin
  select a.id,a.wedding_id,a.status,a.check_in_date,a.check_out_date into stay
  from public.accommodation_allocation_rooms ar join public.accommodation_allocations a on a.id=ar.allocation_id
  where ar.id=new.allocation_room_id;
  if not found or stay.status='cancelled' then return new; end if;
  perform public.assert_accommodation_stay_available(stay.wedding_id,new.guest_family_id,new.guest_id,stay.check_in_date,stay.check_out_date,stay.id,false,new.id);
  return new;
end $$;

create trigger accommodation_allocation_no_overlapping_stay
before insert or update of wedding_id,guest_family_id,guest_id,check_in_date,check_out_date,status
on public.accommodation_allocations for each row execute function public.guard_accommodation_allocation_dates();

create trigger accommodation_occupant_no_overlapping_stay
before insert or update of allocation_room_id,guest_family_id,guest_id
on public.accommodation_room_occupants for each row execute function public.guard_accommodation_occupant_dates();
