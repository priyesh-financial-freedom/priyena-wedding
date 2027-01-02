"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { formatDate } from "@/lib/dateUtils";
import { staysOverlap } from "@/lib/accommodationDates";

type Hotel = { id: string; hotel_name: string; check_in_date?: string | null; check_out_date?: string | null };
type RoomType = { id: string; hotel_id: string; room_type: string; number_of_rooms: number; occupancy_capacity: number; room_number_start: number | null; room_number_end: number | null };
type Family = { id: string; family_name: string; guest_count: number; room_required: boolean; guest_owner_id: string | null; relationship_category: string | null; rsvp_status: string; confirmed_count: number; pending_count: number; declined_count: number };
type Guest = { id: string; full_name: string; room_required: boolean; guest_owner_id: string | null; relationship_category: string | null; rsvp_status: string };
type Allocation = { id: string; guest_family_id: string | null; guest_id: string | null; hotel_id: string; check_in_date: string; check_out_date: string; status: string };
type Room = { id: string; allocation_id: string; room_type_id: string; room_number: string | null; persons_allocated: number };
type Occupant = { id: string; allocation_room_id: string; guest_family_id: string | null; guest_id: string | null; persons_allocated: number };
type FamilyMember = { id: string; name: string };
type Row = { key: string; kind: "family" | "guest"; id: string; name: string; persons: number; allocatedPersons: number; roomRequired: boolean; allocation?: Allocation; room?: Room; hotelName: string; roomType: string; ownerId: string | null; category: string; rsvp: string; confirmedCount: number; pendingCount: number; declinedCount: number };

type RoomRecord = { room: Room; allocation: Allocation; persons: number };
type RoomBlock = { key: string; hotel: Hotel; type: RoomType; number: string | null; records: RoomRecord[]; guests: Row[]; occupiedPersons: number };
const physicalRoomKey = (hotelId: string, typeId: string, number: string | null, recordId = "") =>
  "room:" + JSON.stringify([hotelId, typeId, number || null, number ? "" : recordId]);
const compareText = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

export default function RoomAllocationRegisterPage() {
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [roomTypes, setRoomTypes] = useState<RoomType[]>([]);
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [roomRecords, setRoomRecords] = useState<RoomRecord[]>([]);
  const [allocationGuestKey, setAllocationGuestKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [filter, setFilter] = useState("all");
  const [hotelFilter, setHotelFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [allocatingKey, setAllocatingKey] = useState("");
  const [allocationHotelId, setAllocationHotelId] = useState("");
  const [allocationRoomTypeId, setAllocationRoomTypeId] = useState("");
  const [allocationRoomNumber, setAllocationRoomNumber] = useState("");
  const [allocationCheckIn, setAllocationCheckIn] = useState("2027-01-25");
  const [allocationCheckOut, setAllocationCheckOut] = useState("2027-01-26");
  const [weddingId, setWeddingId] = useState("");

  async function loadData() {
    setLoading(true);
    setError("");
    const wedding = await supabase.from("weddings").select("id").eq("name", "Priyena Wedding").single();
    if (wedding.error || !wedding.data) { setError("Could not load wedding details."); setLoading(false); return; }
    setWeddingId(wedding.data.id);
    const [h, rt, f, g, a, members] = await Promise.all([
      supabase.from("accommodation_hotels").select("id,hotel_name,check_in_date,check_out_date").eq("wedding_id", wedding.data.id).order("check_in_date", { ascending: true, nullsFirst: false }).order("check_out_date", { ascending: true, nullsFirst: false }).order("hotel_name"),
      supabase.from("accommodation_room_types").select("id,hotel_id,room_type,number_of_rooms,occupancy_capacity,room_number_start,room_number_end").order("room_type"),
      supabase.from("guest_families").select("id,family_name,guest_count,room_required,guest_owner_id,relationship_category,rsvp_status,confirmed_count,pending_count,declined_count").eq("wedding_id", wedding.data.id).order("family_name"),
      supabase.from("guests").select("id,full_name,room_required,guest_owner_id,relationship_category,rsvp_status").eq("wedding_id", wedding.data.id).is("guest_family_id", null).order("full_name"),
      supabase.from("accommodation_allocations").select("id,guest_family_id,guest_id,hotel_id,check_in_date,check_out_date,status").eq("wedding_id", wedding.data.id).neq("status","cancelled"),
      supabase.from("family_members").select("id,name").eq("active", true).order("display_order"),
    ]);
    if (h.error || rt.error || f.error || g.error || a.error || members.error) { setError(h.error?.message || rt.error?.message || f.error?.message || g.error?.message || a.error?.message || members.error?.message || "Could not load register."); setLoading(false); return; }
    const hotelsData = h.data || [], typesData = rt.data || [], families = f.data || [], guests = g.data || [], allocations = a.data || [];
    setFamilyMembers(members.data || []);
    const allocIds = allocations.map(x => x.id);
    let rooms: Room[] = [], occupants: Occupant[] = [];
    if (allocIds.length) {
      const rr = await supabase.from("accommodation_allocation_rooms").select("id,allocation_id,room_type_id,room_number,persons_allocated").in("allocation_id", allocIds);
      if (rr.error) { setError(rr.error.message); setLoading(false); return; }
      rooms = rr.data || [];
      if (rooms.length) {
        const oo = await supabase.from("accommodation_room_occupants").select("id,allocation_room_id,guest_family_id,guest_id,persons_allocated").in("allocation_room_id", rooms.map(x=>x.id));
        if (oo.error) { setError(oo.error.message); setLoading(false); return; }
        occupants = oo.data || [];
      }
    }
    const built: Row[] = [];
    // Emit one entry per stay, rather than keeping only the first assigned room.
    function addStays(base: Row) {
      const matchingRooms = rooms.flatMap(room => {
        const allocation = allocations.find(item => item.id === room.allocation_id);
        if (!allocation) return [];
        const linked = occupants.filter(item => item.allocation_room_id === room.id);
        const occ = linked.find(item => base.kind === "family" ? item.guest_family_id === base.id : item.guest_id === base.id);
        const primary = base.kind === "family" ? allocation.guest_family_id === base.id : allocation.guest_id === base.id;
        if (!occ && !(primary && linked.length === 0)) return [];
        return [{ room, allocation, persons: occ?.persons_allocated ?? room.persons_allocated }];
      });
      if (!matchingRooms.length) { built.push(base); return; }
      for (const {room, allocation, persons} of matchingRooms) {
        built.push({ ...base, key: base.key + ":" + room.id, room, allocation, allocatedPersons: persons,
          hotelName: hotelsData.find(item => item.id === allocation.hotel_id)?.hotel_name || "",
          roomType: typesData.find(item => item.id === room.room_type_id)?.room_type || "" });
      }
    }
    for (const family of families) {
      addStays({ key: "family:"+family.id, kind:"family", id:family.id, name:family.family_name, persons:family.guest_count, allocatedPersons:0, roomRequired:family.room_required, hotelName:"", roomType:"", ownerId:family.guest_owner_id, category:family.relationship_category || "Others", rsvp:family.rsvp_status, confirmedCount:Number(family.confirmed_count||0), pendingCount:Number(family.pending_count||0), declinedCount:Number(family.declined_count||0) });
    }
    for (const guest of guests) {
      addStays({ key:"guest:"+guest.id, kind:"guest", id:guest.id, name:guest.full_name, persons:1, allocatedPersons:0, roomRequired:guest.room_required, hotelName:"", roomType:"", ownerId:guest.guest_owner_id, category:guest.relationship_category || "Others", rsvp:guest.rsvp_status, confirmedCount:guest.rsvp_status==="confirmed"?1:0, pendingCount:guest.rsvp_status==="pending"?1:0, declinedCount:guest.rsvp_status==="declined"?1:0 });
    }
    const records: RoomRecord[] = rooms.flatMap(room => {
      const allocation = allocations.find(a => a.id === room.allocation_id);
      if (!allocation) return [];
      const linked = occupants.filter(o => o.allocation_room_id === room.id);
      return [{ room, allocation, persons: linked.length ? linked.reduce((sum, o) => sum + Number(o.persons_allocated || 0), 0) : Number(room.persons_allocated || 0) }];
    });
    setHotels(hotelsData.filter(hotel => typesData.some(type => type.hotel_id === hotel.id && type.number_of_rooms > 0) || allocations.some(allocation => allocation.hotel_id === hotel.id))); setRoomTypes(typesData); setRows(built); setRoomRecords(records); setLoading(false);
  }

  useEffect(() => { void loadData(); }, []);

  function openAllocation(row: Row) {
    if (!row.roomRequired || row.confirmedCount <= 0) return;
    setAllocatingKey(row.key);
    setAllocationGuestKey(row.key);
    setAllocationHotelId("");
    setAllocationRoomTypeId("");
    setAllocationRoomNumber("");
    setAllocationCheckIn("2027-01-25");
    setAllocationCheckOut("2027-01-26");
    setError(""); setNotice("");
  }

  function openVacantAllocation(block: RoomBlock) {
    if (block.records.length || !block.number) return;
    setAllocatingKey(block.key);
    setAllocationGuestKey("");
    setAllocationHotelId(block.hotel.id);
    setAllocationRoomTypeId(block.type.id);
    setAllocationRoomNumber(block.number);
    setAllocationCheckIn(block.hotel.check_in_date || "2027-01-25");
    setAllocationCheckOut(block.hotel.check_out_date || "2027-01-26");
    setError(""); setNotice("");
  }

  const pendingGuests = useMemo(() => rows.filter(row => row.roomRequired && row.confirmedCount > 0 && !row.room).sort((a,b) => compareText(a.name,b.name)), [rows]);
  const eligible = useMemo(() => Array.from(new Map(rows.filter(row => row.roomRequired && row.confirmedCount > 0).map(row => [row.kind+":"+row.id,row])).values()).sort((a,b) => compareText(a.name,b.name)), [rows]);
  const hasStayConflict = (row: Row, checkIn: string, checkOut: string) => rows.some(item => item.kind === row.kind && item.id === row.id && item.allocation && staysOverlap(checkIn, checkOut, item.allocation.check_in_date, item.allocation.check_out_date));
  const availableGuestsForStay = eligible.filter(row => !hasStayConflict(row, allocationCheckIn, allocationCheckOut));
  const hotelRoomTypes = roomTypes.filter(type => String(type.hotel_id) === String(allocationHotelId) && type.number_of_rooms > 0);
  const selectedAllocationRoomType = hotelRoomTypes.find(type => String(type.id) === String(allocationRoomTypeId));
  const roomOccupancy = (roomNumber: string) => roomRecords
    .filter(item => item.room.room_type_id === allocationRoomTypeId && item.room.room_number === roomNumber && item.allocation.hotel_id === allocationHotelId)
    .reduce((sum, item) => sum + item.persons, 0);
  const availableAllocationRoomNumbers = selectedAllocationRoomType && selectedAllocationRoomType.room_number_start != null && selectedAllocationRoomType.room_number_end != null
    ? Array.from({length: selectedAllocationRoomType.room_number_end - selectedAllocationRoomType.room_number_start + 1}, (_, index) => String(selectedAllocationRoomType.room_number_start! + index))
      .filter(number => roomOccupancy(number) < selectedAllocationRoomType.occupancy_capacity)
    : [];

  async function saveInlineAllocation(row: Row) {
    if (!row.roomRequired || row.confirmedCount <= 0) { setError("Only confirmed guests requiring a room can be allocated accommodation."); return; }
    if (!weddingId || !allocationHotelId || !allocationRoomTypeId || !allocationRoomNumber || !allocationCheckIn || !allocationCheckOut) {
      setError("Please select the hotel, room type, room number and dates."); return;
    }
    if (allocationCheckOut <= allocationCheckIn) { setError("Check-out date must be after check-in date."); return; }
    if (hasStayConflict(row, allocationCheckIn, allocationCheckOut)) { setError("This guest already has a room for overlapping dates. Choose non-overlapping dates."); return; }
    const bookedHotel = hotels.find(hotel => hotel.id === allocationHotelId);
    if (bookedHotel && ((bookedHotel.check_in_date && allocationCheckIn < bookedHotel.check_in_date) || (bookedHotel.check_out_date && allocationCheckOut > bookedHotel.check_out_date))) { setError("Stay dates must fall within the selected hotel booking."); return; }
    if (!availableAllocationRoomNumbers.includes(allocationRoomNumber)) { setError("This room is fully occupied. Please choose a room with at least one vacant bed."); return; }
    setSavingId(row.key); setError(""); setNotice("");
    // Check current RSVP and room need again before creating an allocation.
    const latest = row.kind === "family"
      ? await supabase.from("guest_families").select("room_required,confirmed_count").eq("id", row.id).single()
      : await supabase.from("guests").select("room_required,rsvp_status").eq("id", row.id).single();
    const liveCount = latest.data && "confirmed_count" in latest.data ? Number(latest.data.confirmed_count || 0) : latest.data && "rsvp_status" in latest.data && latest.data.rsvp_status === "confirmed" ? 1 : 0;
    if (latest.error || !latest.data?.room_required || liveCount !== row.confirmedCount || liveCount <= 0) {
      setError("The guest's room requirement or RSVP has changed. Refresh the register and try again."); setSavingId(""); return;
    }
    // A vacant-room action must not overwrite a room occupied since this register loaded.
    if (allocatingKey.startsWith("room:")) {
      const check = await supabase.from("accommodation_allocation_rooms")
        .select("id,accommodation_allocations!inner(status,hotel_id,wedding_id)")
        .eq("room_type_id", allocationRoomTypeId).eq("room_number", allocationRoomNumber)
        .eq("accommodation_allocations.hotel_id", allocationHotelId)
        .eq("accommodation_allocations.wedding_id", weddingId)
        .neq("accommodation_allocations.status", "cancelled");
      if (check.error || (check.data || []).length) { setError(check.error?.message || "This room is no longer vacant. Refresh and choose another room."); setSavingId(""); return; }
    }
    const {data: allocation, error: allocationError} = await supabase.from("accommodation_allocations").insert({
      wedding_id: weddingId, hotel_id: allocationHotelId, check_in_date: allocationCheckIn, check_out_date: allocationCheckOut,
      status: "allocated", guest_family_id: row.kind === "family" ? row.id : null, guest_id: row.kind === "guest" ? row.id : null,
    }).select("id").single();
    if (allocationError || !allocation) { setError(allocationError?.message || "Could not create allocation."); setSavingId(""); return; }
    const {data: room, error: roomError} = await supabase.from("accommodation_allocation_rooms").insert({
      allocation_id: allocation.id, room_type_id: allocationRoomTypeId, room_number: allocationRoomNumber, persons_allocated: row.confirmedCount,
    }).select("id").single();
    if (roomError || !room) {
      await supabase.from("accommodation_allocations").delete().eq("id", allocation.id);
      setError(roomError?.message || "Could not create room record."); setSavingId(""); return;
    }
    const {error: occupantError} = await supabase.from("accommodation_room_occupants").insert({
      allocation_room_id: room.id, guest_family_id: row.kind === "family" ? row.id : null, guest_id: row.kind === "guest" ? row.id : null, persons_allocated: row.confirmedCount,
    });
    if (occupantError) {
      await supabase.from("accommodation_allocation_rooms").delete().eq("id", room.id);
      await supabase.from("accommodation_allocations").delete().eq("id", allocation.id);
      setError(occupantError.message); setSavingId(""); return;
    }
    setAllocatingKey(""); setAllocationGuestKey(""); setNotice(`Room allocated to ${row.name}.`); await loadData(); setSavingId("");
  }

  async function moveRoom(block: RoomBlock, number: string) {
    if (!number || number === block.number || !block.records.length) return;
    const targetKey = physicalRoomKey(block.hotel.id, block.type.id, number);
    const taken = roomRecords.some(item => physicalRoomKey(item.allocation.hotel_id, item.room.room_type_id, item.room.room_number, item.room.id) === targetKey);
    if (taken) { setError("This room is already allocated. Select a vacant room."); return; }
    const n = Number(number);
    if (block.type.room_number_start == null || block.type.room_number_end == null || !Number.isInteger(n) || n < block.type.room_number_start || n > block.type.room_number_end) {
      setError("Choose a room within the configured room range."); return;
    }
    if (block.records.length > 1 || block.guests.length > 1) {
      if (!window.confirm(`Move the entire room group from Room ${block.number || "not set"} to Room ${number}?`)) return;
    }
    setSavingId(block.key); setError(""); setNotice("");
    const existing = await supabase.from("accommodation_allocation_rooms")
      .select("id,accommodation_allocations!inner(status,hotel_id,wedding_id)")
      .eq("room_type_id", block.type.id).eq("room_number", number)
      .eq("accommodation_allocations.hotel_id", block.hotel.id).eq("accommodation_allocations.wedding_id", weddingId)
      .neq("accommodation_allocations.status", "cancelled");
    if (existing.error || (existing.data || []).length) { setError(existing.error?.message || "This room is no longer vacant."); setSavingId(""); return; }
    const result = await supabase.from("accommodation_allocation_rooms").update({ room_number: number }).in("id", block.records.map(item => item.room.id));
    if (result.error) setError(result.error.message);
    else { setNotice("Room number updated for the room group."); await loadData(); }
    setSavingId("");
  }

  async function cancelRoom(row: Row) {
    if (!row.room || !row.allocation) return;
    const target = row.kind === "family" ? "this family" : "this guest";
    if (!window.confirm(`Cancel the room allocation for ${target} “${row.name}” (${formatDate(row.allocation.check_in_date)} – ${formatDate(row.allocation.check_out_date)})? This will remove only this stay. Other occupants and stays will remain allocated.`)) return;
    setError(""); setNotice(""); setSavingId(row.key);
    const roomOccupants = rows
      .filter(item => item.room?.id === row.room?.id)
      .map(item => item.key);
    void roomOccupants;
    const { data: occupant, error: findError } = await supabase
      .from("accommodation_room_occupants")
      .select("id,persons_allocated")
      .eq("allocation_room_id", row.room.id)
      .match(row.kind === "family" ? { guest_family_id: row.id } : { guest_id: row.id })
      .maybeSingle();
    if (findError || !occupant) {
      setError(findError?.message || "Could not find this guest in the allocated room.");
      setSavingId(""); return;
    }
    const { error: deleteError } = await supabase
      .from("accommodation_room_occupants")
      .delete()
      .eq("id", occupant.id);
    if (deleteError) { setError(deleteError.message); setSavingId(""); return; }
    const { data: remaining, error: remainingError } = await supabase
      .from("accommodation_room_occupants")
      .select("persons_allocated")
      .eq("allocation_room_id", row.room.id);
    if (remainingError) { setError(remainingError.message); setSavingId(""); return; }
    const remainingPersons = (remaining || []).reduce((sum, item) => sum + Number(item.persons_allocated || 0), 0);
    if (remainingPersons === 0) {
      const { error: cancelError } = await supabase
        .from("accommodation_allocations")
        .update({ status: "cancelled" })
        .eq("id", row.allocation.id);
      if (cancelError) { setError(cancelError.message); setSavingId(""); return; }
    } else {
      const { error: roomUpdateError } = await supabase
        .from("accommodation_allocation_rooms")
        .update({ persons_allocated: remainingPersons })
        .eq("id", row.room.id);
      if (roomUpdateError) { setError(roomUpdateError.message); setSavingId(""); return; }
    }
    const stillOccupied = remainingPersons > 0 || roomRecords.some(item => item.room.id !== row.room?.id && item.allocation.hotel_id === row.allocation?.hotel_id && item.room.room_type_id === row.room?.room_type_id && item.room.room_number === row.room?.room_number);
    setNotice(`Room allocation cancelled for ${row.name}. ${stillOccupied ? "Other occupants remain allocated." : "The room is now released."}`);
    await loadData();
    setSavingId("");
  }

  const roomBlocks = useMemo(() => {
    const blocks = new Map<string, RoomBlock>();
    const ensure = (hotel: Hotel, type: RoomType, number: string | null, recordId = "") => {
      const key = physicalRoomKey(hotel.id, type.id, number, recordId);
      let block = blocks.get(key);
      if (!block) {
        block = { key, hotel, type, number, records: [], guests: [], occupiedPersons: 0 };
        blocks.set(key, block);
      }
      return block;
    };
    // Numbered inventory is authoritative. Do not invent numbers for unconfigured rooms.
    for (const type of roomTypes) {
      const hotel = hotels.find(h => h.id === type.hotel_id);
      if (!hotel || type.room_number_start == null || type.room_number_end == null) continue;
      for (let n = type.room_number_start; n <= type.room_number_end; n++) ensure(hotel, type, String(n));
    }
    for (const record of roomRecords) {
      const hotel = hotels.find(h => h.id === record.allocation.hotel_id);
      const type = roomTypes.find(t => t.id === record.room.room_type_id);
      if (!hotel || !type) continue;
      const block = ensure(hotel, type, record.room.room_number, record.room.id);
      block.records.push(record);
      block.occupiedPersons += record.persons;
    }
    for (const row of rows) {
      if (!row.room || !row.allocation || !row.roomRequired || row.confirmedCount <= 0) continue;
      const block = blocks.get(physicalRoomKey(row.allocation.hotel_id, row.room.room_type_id, row.room.room_number, row.room.id));
      if (block) block.guests.push(row);
    }
    for (const block of blocks.values()) block.guests.sort((x,y) => compareText(x.name,y.name) || x.key.localeCompare(y.key));
    return Array.from(blocks.values()).sort((x,y) =>
      compareText(x.hotel.check_in_date ?? "9999-12-31",y.hotel.check_in_date ?? "9999-12-31") || compareText(x.hotel.check_out_date ?? "9999-12-31",y.hotel.check_out_date ?? "9999-12-31") || compareText(x.hotel.hotel_name,y.hotel.hotel_name) || x.hotel.id.localeCompare(y.hotel.id) ||
      compareText(x.number ?? "~",y.number ?? "~") || compareText(x.type.room_type,y.type.room_type) || x.key.localeCompare(y.key));
  }, [hotels, roomTypes, roomRecords, rows]);

  const matchesGuest = (row: Row) => {
    const ownerName = familyMembers.find(member => member.id === row.ownerId)?.name || "Unassigned";
    if (["priyesh","shobhana","priyena","shobhit"].includes(filter) && ownerName.toLowerCase() !== filter) return false;
    if (["Family","Friends","Relatives","Business Acquaintances","Stellantis","Others"].includes(filter) && row.category !== filter) return false;
    const term = search.trim().toLowerCase();
    return !term || row.name.toLowerCase().includes(term) || ownerName.toLowerCase().includes(term) || row.hotelName.toLowerCase().includes(term) || row.roomType.toLowerCase().includes(term) || (row.room?.room_number || "").includes(term);
  };
  const visiblePending = pendingGuests.filter(row => hotelFilter === "all" && filter !== "allocated" && filter !== "vacant" && matchesGuest(row));
  const visibleBlocks = roomBlocks.filter(block => {
    if (hotelFilter !== "all" && block.hotel.id !== hotelFilter) return false;
    if (filter === "room-not-allocated") return false;
    const isVacant = block.records.length === 0;
    if (filter === "allocated" && isVacant) return false;
    if (filter === "vacant" && !isVacant) return false;
    if (!isVacant) {
      if (block.guests.some(matchesGuest)) return true;
      // An active booking with an ineligible/missing occupant must never be shown as vacant.
      if (block.guests.length || !["all","allocated"].includes(filter)) return false;
    } else if (!["all","vacant"].includes(filter)) return false;
    const term = search.trim().toLowerCase();
    return !term || [block.hotel.hotel_name,block.type.room_type,block.number || ""].some(value => value.toLowerCase().includes(term));
  });
  // Group the filtered physical room blocks by the hotel's booked check-in/check-out
  // dates. This preserves shared room blocks and includes vacant inventory.
  const bookingBuckets = new Map<string, { checkIn: string | null; checkOut: string | null; blocks: RoomBlock[] }>();
  for (const block of visibleBlocks) {
    const checkIn = block.hotel.check_in_date ?? null;
    const checkOut = block.hotel.check_out_date ?? null;
    const key = JSON.stringify([checkIn, checkOut]);
    let bucket = bookingBuckets.get(key);
    if (!bucket) {
      bucket = { checkIn, checkOut, blocks: [] };
      bookingBuckets.set(key, bucket);
    }
    bucket.blocks.push(block);
  }
  const visibleBookingBuckets = Array.from(bookingBuckets.entries()).sort(([, a], [, b]) =>
    compareText(a.checkIn ?? "9999-12-31", b.checkIn ?? "9999-12-31") ||
    compareText(a.checkOut ?? "9999-12-31", b.checkOut ?? "9999-12-31"));
  const vacantCount = roomBlocks.filter(block => !block.records.length).length;

  function roomOptions(block: RoomBlock) {
    return roomBlocks.filter(item => item.hotel.id === block.hotel.id && item.type.id === block.type.id && item.number && (item.key === block.key || item.records.length === 0)).map(item => item.number!);
  }

  function renderAllocationForm(row?: Row, block?: RoomBlock) {
    const selected = block ? availableGuestsForStay.find(item => item.key === allocationGuestKey) : row;
    const excess = selected && selectedAllocationRoomType ? Math.max(0, selected.confirmedCount - (selectedAllocationRoomType.occupancy_capacity - roomOccupancy(allocationRoomNumber))) : 0;
    return <tr className="bg-blue-50/60"><td colSpan={8} className="px-3 py-3">
      <div className="rounded-xl border border-blue-200 bg-white p-3">
        <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {block ? <div className="lg:col-span-2"><label className="mb-1 block text-xs font-semibold text-slate-700" htmlFor="room-guest">Confirmed guest requiring a room</label><select id="room-guest" value={allocationGuestKey} onChange={e=>setAllocationGuestKey(e.target.value)} className="w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm"><option value="">Choose a guest or family</option>{availableGuestsForStay.map(guest=><option key={guest.key} value={guest.key}>{guest.name} — {guest.confirmedCount} confirmed</option>)}</select></div> : <>
            <div><label className="mb-1 block text-xs font-semibold text-slate-700">Hotel</label><select value={allocationHotelId} onChange={e=>{setAllocationHotelId(e.target.value);setAllocationRoomTypeId("");setAllocationRoomNumber("");const h=hotels.find(x=>String(x.id)===String(e.target.value));setAllocationCheckIn(h?.check_in_date||"2027-01-25");setAllocationCheckOut(h?.check_out_date||"2027-01-26");}} className="w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm"><option value="">Choose a hotel</option>{hotels.map(h=><option key={h.id} value={h.id}>{h.hotel_name}</option>)}</select></div>
            <div><label className="mb-1 block text-xs font-semibold text-slate-700">Room type</label><select disabled={!allocationHotelId} value={allocationRoomTypeId} onChange={e=>{setAllocationRoomTypeId(e.target.value);setAllocationRoomNumber("");}} className="w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm disabled:bg-slate-100"><option value="">Choose room type</option>{hotelRoomTypes.map(t=><option key={t.id} value={t.id}>{t.room_type}</option>)}</select></div>
            <div><label className="mb-1 block text-xs font-semibold text-slate-700">Room</label><select disabled={!allocationRoomTypeId} value={allocationRoomNumber} onChange={e=>setAllocationRoomNumber(e.target.value)} className="w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm disabled:bg-slate-100"><option value="">Choose a room</option>{availableAllocationRoomNumbers.map(n=><option key={n} value={n}>Room {n} · {Math.max(0, selectedAllocationRoomType!.occupancy_capacity - roomOccupancy(n))} beds free</option>)}</select></div>
          </>}
          <div><label className="mb-1 block text-xs font-semibold text-slate-700">Check-in</label><input type="date" value={allocationCheckIn} onChange={e=>setAllocationCheckIn(e.target.value)} className="w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm"/></div>
          <div><label className="mb-1 block text-xs font-semibold text-slate-700">Check-out</label><input type="date" value={allocationCheckOut} onChange={e=>setAllocationCheckOut(e.target.value)} className="w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm"/></div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
          {excess > 0 && <span className="mr-auto text-xs font-medium text-amber-700">{excess} extra bed{excess===1?"":"s"} required</span>}
          <button type="button" onClick={()=>{setAllocatingKey("");setAllocationGuestKey("");}} className="rounded-md border px-3 py-2 text-sm">Cancel</button>
          <button type="button" disabled={!selected || !!savingId || (selected ? hasStayConflict(selected, allocationCheckIn, allocationCheckOut) : false)} onClick={()=>selected && void saveInlineAllocation(selected)} className="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{selected && savingId===selected.key?"Saving...":"Allocate Room"}</button>
        </div>
      </div>
    </td></tr>;
  }

  return <main className="min-h-screen bg-slate-50 px-4 py-6 md:px-8">
    <div className="mx-auto max-w-7xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-slate-900">Room Allocation Register</h1><p className="mt-1 text-sm text-slate-500">Room inventory and confirmed guest allocations grouped by booking dates.</p></div>
        <div className="flex flex-wrap gap-2"><Link href="/guests" className="rounded-lg border bg-white px-4 py-2 text-sm font-medium">Guest Directory</Link><Link href="/accommodation" className="rounded-lg border bg-white px-4 py-2 text-sm font-medium">Accommodation</Link><Link href="/accommodation/allocations" className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">Manage Allocations</Link></div>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border bg-white p-4"><p className="text-sm text-slate-500">Confirmed room requirements</p><p className="text-2xl font-bold">{eligible.length}</p></div>
        <button type="button" onClick={()=>setFilter("allocated")} className="rounded-xl border bg-white p-4 text-left hover:border-emerald-400"><p className="text-sm text-slate-500">Allocated guest entries</p><p className="text-2xl font-bold text-emerald-700">{eligible.filter(x=>x.room).length}</p></button>
        <button type="button" onClick={()=>{setHotelFilter("all");setFilter("room-not-allocated");}} className="rounded-xl border bg-white p-4 text-left hover:border-amber-400"><p className="text-sm text-slate-500">Pending allocation</p><p className="text-2xl font-bold text-amber-700">{pendingGuests.length}</p></button>
        <button type="button" onClick={()=>setFilter("vacant")} className="rounded-xl border bg-white p-4 text-left hover:border-blue-400"><p className="text-sm text-slate-500">Vacant rooms</p><p className="text-2xl font-bold text-blue-700">{vacantCount}</p></button>
      </div>
      <div className="mb-4 rounded-xl border bg-white p-4 shadow-sm">
        <div className="mb-3 grid gap-3 md:grid-cols-2">
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search guest, owner, hotel or room..." className="rounded-lg border px-3 py-2.5 text-sm" />
          <select value={hotelFilter} onChange={e=>setHotelFilter(e.target.value)} className="rounded-lg border px-3 py-2.5 text-sm"><option value="all">All hotels</option>{hotels.map(h=><option key={h.id} value={h.id}>{h.hotel_name}</option>)}</select>
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            ["all","All"],["priyesh","Priyesh"],["shobhana","Shobhana"],["priyena","Priyena"],["shobhit","Shobhit"],
            ["Family","Family"],["Friends","Friends"],["Relatives","Relatives"],["Business Acquaintances","Business"],["Stellantis","Stellantis"],["Others","Others"],
            ["allocated","Allocated"],["vacant","Vacant rooms"],["room-not-allocated","Pending Allocation"],
          ].map(([value,label])=><button key={value} type="button" onClick={()=>{if(value==="room-not-allocated")setHotelFilter("all");setFilter(value);}} className={`rounded-lg px-3 py-2 text-sm font-medium transition ${filter===value?"bg-slate-900 text-white":"bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>{label}</button>)}
        </div>
      </div>
      {error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</p>}
      {loading ? <div className="rounded-xl bg-white p-8 text-center text-slate-500">Loading register...</div> : <div className="overflow-x-auto rounded-xl border bg-white shadow-sm">
        <table className="w-full min-w-[970px] border-collapse text-left text-sm">
          <thead className="sticky top-0 bg-slate-100 text-xs uppercase tracking-wide text-slate-600"><tr>{["Hotel","Room","Room type","Guest / Family","Confirmed persons","Check-in","Check-out","Allocation"].map(x=><th key={x} className="border-b px-3 py-3">{x}</th>)}</tr></thead>
          {visibleBookingBuckets.map(([bucketKey, bucket]) => {
            const occupied = bucket.blocks.filter(block => block.records.length > 0).length;
            const vacant = bucket.blocks.length - occupied;
            const dayMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
            const fullDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
            const checkIn = bucket.checkIn ? new Date(bucket.checkIn + "T00:00:00Z") : null;
            const checkOut = bucket.checkOut ? new Date(bucket.checkOut + "T00:00:00Z") : null;
            const dateHeading = checkIn && checkOut
              ? (checkIn.getUTCFullYear() === checkOut.getUTCFullYear()
                ? dayMonth.format(checkIn) + " – " + fullDate.format(checkOut)
                : fullDate.format(checkIn) + " – " + fullDate.format(checkOut))
              : checkIn ? fullDate.format(checkIn) + " – Check-out not set"
              : checkOut ? "Check-in not set – " + fullDate.format(checkOut)
              : "Booking dates not set";
            return <Fragment key={bucketKey}>
              <tbody>
                <tr><th colSpan={8} className="border-y-2 border-slate-300 bg-slate-100 px-3 py-3 text-left">
                  <div className="flex flex-col items-start gap-x-4 gap-y-2 sm:flex-row sm:items-center sm:flex-wrap">
                    <div className="flex items-baseline gap-2">
                      <span className="text-base font-bold text-slate-900">{dateHeading}</span>
                      <span className="text-xs font-medium text-slate-500">Check-in / check-out</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold">
                      <span className="text-slate-700">{bucket.blocks.length} {bucket.blocks.length === 1 ? "room" : "rooms"}</span>
                      <span className="rounded-full bg-emerald-50 px-2 py-1 text-emerald-700">{occupied} occupied</span>
                      <span className="rounded-full bg-blue-50 px-2 py-1 text-blue-700">{vacant} vacant</span>
                    </div>
                  </div>
                </th></tr>
              </tbody>
              {bucket.blocks.map(block=>{
            const vacant = block.records.length===0;
            const rowSpan = Math.max(1,block.guests.length);
            const roomLabel = block.number ? "Room "+block.number : "Not set";
            if (vacant) return <tbody key={block.key} className="border-b border-slate-300 bg-slate-50/70">
              <tr>
                <td className="px-3 py-3 text-slate-600">{block.hotel.hotel_name}</td>
                <td className="px-3 py-3 font-semibold text-slate-900">{roomLabel}</td>
                <td className="px-3 py-3 text-slate-600">{block.type.room_type}<span className="block text-xs text-slate-500">Capacity {block.type.occupancy_capacity}</span></td>
                <td className="px-3 py-3 text-slate-400">—</td><td className="px-3 py-3 text-slate-400">—</td><td className="px-3 py-3 text-slate-600">{block.hotel.check_in_date ? formatDate(block.hotel.check_in_date) : "—"}</td><td className="px-3 py-3 text-slate-600">{block.hotel.check_out_date ? formatDate(block.hotel.check_out_date) : "—"}</td>
                <td className="px-3 py-3"><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700">Vacant</span><button type="button" disabled={!eligible.some(guest => !hasStayConflict(guest, block.hotel.check_in_date || "2027-01-25", block.hotel.check_out_date || "2027-01-26")) || !!savingId} onClick={()=>openVacantAllocation(block)} className="rounded-md border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50">Allocate Room</button></div></td>
              </tr>
              {allocatingKey === block.key && renderAllocationForm(undefined,block)}
            </tbody>;
            return <tbody key={block.key} className="border-b border-slate-300 bg-white">
              {block.guests.length ? block.guests.map((row,index)=><tr key={row.key}>
                {index===0 && <>
                  <td rowSpan={rowSpan} className="align-middle px-3 py-3 text-slate-700">{block.hotel.hotel_name}</td>
                  <td rowSpan={rowSpan} className="align-middle px-3 py-3">
                    <select aria-label={"Move "+block.hotel.hotel_name+" "+roomLabel} value={block.number || ""} disabled={!!savingId} onChange={e=>void moveRoom(block,e.target.value)} className="min-w-24 rounded-md border border-blue-200 bg-white px-2 py-1.5 font-semibold text-blue-700">{!block.number && <option value="">Not set</option>}{block.number && !roomOptions(block).includes(block.number) && <option value={block.number}>{roomLabel}</option>}{roomOptions(block).map(n=><option key={n} value={n}>Room {n}</option>)}</select>
                    {block.guests.length>1 && <span className="mt-1 block text-xs text-slate-500">Shared room</span>}
                  </td>
                  <td rowSpan={rowSpan} className="align-middle px-3 py-3">{block.type.room_type}<span className={`block text-xs ${block.occupiedPersons>block.type.occupancy_capacity?"text-amber-700":"text-slate-500"}`}>{block.occupiedPersons} / {block.type.occupancy_capacity} occupied</span></td>
                </>}
                <td className="px-3 py-2.5 font-semibold text-slate-900">{row.name}<span className="block text-xs font-normal text-slate-500">{row.kind==="family"?"Family":"Individual guest"}</span></td>
                <td className="px-3 py-2.5">{row.confirmedCount}<span className="block text-xs text-slate-500">{row.allocatedPersons} allocated</span></td>
                <td className="px-3 py-2.5">{row.allocation ? formatDate(row.allocation.check_in_date) : "—"}</td>
                <td className="px-3 py-2.5">{row.allocation ? formatDate(row.allocation.check_out_date) : "—"}</td>
                <td className="px-3 py-2.5"><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700">Allocated</span><button type="button" onClick={()=>void cancelRoom(row)} disabled={!!savingId} className="rounded-md border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">{savingId===row.key?"Cancelling...":"Cancel Room"}</button></div></td>
              </tr>) : <tr><td className="px-3 py-3">{block.hotel.hotel_name}</td><td className="px-3 py-3 font-semibold">{roomLabel}</td><td className="px-3 py-3">{block.type.room_type}</td><td colSpan={4} className="px-3 py-3 text-sm text-slate-500">Existing allocation — review in Guest Directory</td><td className="px-3 py-3 text-xs text-amber-700">Occupied</td></tr>}
            </tbody>;
              })}
            </Fragment>;
          })}
          {visiblePending.length>0 && <tbody>
            <tr><th colSpan={8} className="border-y border-slate-300 bg-amber-50 px-3 py-3 text-sm font-semibold text-amber-800">Pending Allocation · {visiblePending.length} confirmed guest entries</th></tr>
            {visiblePending.map(row=><Fragment key={row.key}><tr className="border-b border-slate-200">
              <td className="px-3 py-3 text-slate-400">—</td><td className="px-3 py-3 text-slate-400">—</td><td className="px-3 py-3 text-slate-400">—</td>
              <td className="px-3 py-3 font-semibold text-slate-900">{row.name}<span className="block text-xs font-normal text-slate-500">{row.kind==="family"?"Family":"Individual guest"}</span></td>
              <td className="px-3 py-3">{row.confirmedCount}</td><td className="px-3 py-3 text-slate-400">—</td><td className="px-3 py-3 text-slate-400">—</td>
              <td className="px-3 py-3"><button type="button" disabled={!!savingId} onClick={()=>openAllocation(row)} className="rounded-md border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50">Allocate Room</button></td>
            </tr>{allocatingKey===row.key && renderAllocationForm(row)}</Fragment>)}
          </tbody>}
        </table>
        {!visibleBlocks.length && !visiblePending.length && <p className="p-8 text-center text-sm text-slate-500">No matching rooms or confirmed guest entries.</p>}
      </div>}
      <p className="mt-3 text-xs text-slate-500">Manage room requirements in the Guest Directory. Allocate rooms only after RSVP confirmation.</p>
    </div>
  </main>;
}
