"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { formatDate } from "@/lib/dateUtils";

type Hotel = { id: string; hotel_name: string; check_in_date?: string | null; check_out_date?: string | null };
type RoomType = { id: string; hotel_id: string; room_type: string; number_of_rooms: number; occupancy_capacity: number; room_number_start: number | null; room_number_end: number | null };
type Family = { id: string; family_name: string; guest_count: number; room_required: boolean; guest_owner_id: string | null; relationship_category: string | null; rsvp_status: string; confirmed_count: number; pending_count: number; declined_count: number };
type Guest = { id: string; full_name: string; room_required: boolean; guest_owner_id: string | null; relationship_category: string | null; rsvp_status: string };
type Allocation = { id: string; guest_family_id: string | null; guest_id: string | null; hotel_id: string; check_in_date: string; check_out_date: string; status: string };
type Room = { id: string; allocation_id: string; room_type_id: string; room_number: string | null };
type Occupant = { id: string; allocation_room_id: string; guest_family_id: string | null; guest_id: string | null; persons_allocated: number };
type FamilyMember = { id: string; name: string };
type Row = { key: string; kind: "family" | "guest"; id: string; name: string; persons: number; allocatedPersons: number; roomRequired: boolean; allocation?: Allocation; room?: Room; hotelName: string; roomType: string; ownerId: string | null; category: string; rsvp: string; confirmedCount: number; pendingCount: number; declinedCount: number };

export default function RoomAllocationRegisterPage() {
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [roomTypes, setRoomTypes] = useState<RoomType[]>([]);
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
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
      supabase.from("accommodation_hotels").select("id,hotel_name,check_in_date,check_out_date").eq("wedding_id", wedding.data.id).order("hotel_name"),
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
      const rr = await supabase.from("accommodation_allocation_rooms").select("id,allocation_id,room_type_id,room_number").in("allocation_id", allocIds);
      if (rr.error) { setError(rr.error.message); setLoading(false); return; }
      rooms = rr.data || [];
      if (rooms.length) {
        const oo = await supabase.from("accommodation_room_occupants").select("id,allocation_room_id,guest_family_id,guest_id,persons_allocated").in("allocation_room_id", rooms.map(x=>x.id));
        if (oo.error) { setError(oo.error.message); setLoading(false); return; }
        occupants = oo.data || [];
      }
    }
    const built: Row[] = [];
    for (const family of families) {
      const occ = occupants.find(x => x.guest_family_id === family.id);
      const primaryAllocation = allocations.find(x => x.guest_family_id === family.id);
      const room = occ ? rooms.find(x => x.id === occ.allocation_room_id) : primaryAllocation ? rooms.find(x => x.allocation_id === primaryAllocation.id && !occupants.some(o => o.allocation_room_id === x.id)) : undefined;
      const allocation = room ? allocations.find(x => x.id === room.allocation_id) : undefined;
      const type = room ? typesData.find(x => x.id === room.room_type_id) : undefined;
      built.push({ key: "family:"+family.id, kind:"family", id:family.id, name:family.family_name, persons:family.guest_count, allocatedPersons:occ?.persons_allocated ?? (room ? family.confirmed_count : 0), roomRequired:family.room_required, allocation, room, hotelName:allocation ? hotelsData.find(x=>x.id===allocation.hotel_id)?.hotel_name || "" : "", roomType:type?.room_type || "", ownerId:family.guest_owner_id, category:family.relationship_category || "Others", rsvp:family.rsvp_status, confirmedCount:Number(family.confirmed_count||0), pendingCount:Number(family.pending_count||0), declinedCount:Number(family.declined_count||0) });
    }
    for (const guest of guests) {
      const occ = occupants.find(x => x.guest_id === guest.id);
      const primaryAllocation = allocations.find(x => x.guest_id === guest.id);
      const room = occ ? rooms.find(x => x.id === occ.allocation_room_id) : primaryAllocation ? rooms.find(x => x.allocation_id === primaryAllocation.id && !occupants.some(o => o.allocation_room_id === x.id)) : undefined;
      const allocation = room ? allocations.find(x => x.id === room.allocation_id) : undefined;
      const type = room ? typesData.find(x => x.id === room.room_type_id) : undefined;
      built.push({ key:"guest:"+guest.id, kind:"guest", id:guest.id, name:guest.full_name, persons:1, allocatedPersons:occ?.persons_allocated ?? (room ? 1 : 0), roomRequired:guest.room_required, allocation, room, hotelName:allocation ? hotelsData.find(x=>x.id===allocation.hotel_id)?.hotel_name || "" : "", roomType:type?.room_type || "", ownerId:guest.guest_owner_id, category:guest.relationship_category || "Others", rsvp:guest.rsvp_status, confirmedCount:guest.rsvp_status==="confirmed"?1:0, pendingCount:guest.rsvp_status==="pending"?1:0, declinedCount:guest.rsvp_status==="declined"?1:0 });
    }
    setHotels(hotelsData); setRoomTypes(typesData); setRows(built); setLoading(false);
  }

  useEffect(() => { void loadData(); }, []);

  function openAllocation(row: Row) {
    if (!row.roomRequired || row.confirmedCount <= 0) return;
    setAllocatingKey(row.key);
    setAllocationHotelId("");
    setAllocationRoomTypeId("");
    setAllocationRoomNumber("");
    setAllocationCheckIn("2027-01-25");
    setAllocationCheckOut("2027-01-26");
    setError(""); setNotice("");
  }

  const hotelRoomTypes = roomTypes.filter(type => String(type.hotel_id) === String(allocationHotelId));
  const selectedAllocationRoomType = hotelRoomTypes.find(type => String(type.id) === String(allocationRoomTypeId));
  const roomOccupancy = (roomNumber: string) => rows
    .filter(item => item.room?.room_type_id === allocationRoomTypeId && item.room.room_number === roomNumber && item.allocation?.hotel_id === allocationHotelId)
    .reduce((sum, item) => sum + Number(item.allocatedPersons || 0), 0);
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
    if (!availableAllocationRoomNumbers.includes(allocationRoomNumber)) { setError("This room is fully occupied. Please choose a room with at least one vacant bed."); return; }
    setSavingId(row.key); setError(""); setNotice("");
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
    setAllocatingKey(""); setNotice(`Room allocated to ${row.name}.`); await loadData(); setSavingId("");
  }

  async function changeRoom(row: Row, roomNumber: string) {
    if (!row.room || !row.allocation) return;
    setError(""); setNotice("");
    const roomType = roomTypes.find(x => x.id === row.room?.room_type_id);
    const used = rows.some(other => other.key !== row.key && other.room?.room_type_id === row.room?.room_type_id && other.room?.room_number === roomNumber);
    if (used) { setError("That room number is already allocated. Please select another room."); return; }
    if (roomType?.room_number_start != null && roomType.room_number_end != null) {
      const n = Number(roomNumber);
      if (!Number.isInteger(n) || n < roomType.room_number_start || n > roomType.room_number_end) { setError("Select a room within the configured room-number range."); return; }
    }
    setSavingId(row.key);
    const result = await supabase.from("accommodation_allocation_rooms").update({ room_number: roomNumber }).eq("id", row.room.id);
    if (result.error) setError(result.error.message);
    else { setNotice("Room number updated."); await loadData(); }
    setSavingId("");
  }

  async function cancelRoom(row: Row) {
    if (!row.room || !row.allocation) return;
    const target = row.kind === "family" ? "this family" : "this guest";
    if (!window.confirm(`Cancel the room allocation for ${target} “${row.name}”? This will remove only this occupant. Other occupants sharing the room will remain allocated.`)) return;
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
    setNotice(`Room allocation cancelled for ${row.name}. ${remainingPersons > 0 ? "Other occupants remain allocated." : "The room is now released."}`);
    await loadData();
    setSavingId("");
  }

  const visible = useMemo(() => rows.filter(row => {
    if (!row.roomRequired || row.confirmedCount <= 0) return false;
    if (hotelFilter !== "all" && row.allocation?.hotel_id !== hotelFilter) return false;
    if (filter === "allocated" && !row.room) return false;
    if (filter === "room-not-allocated" && (!row.roomRequired || row.room)) return false;
    const ownerName = familyMembers.find(member => member.id === row.ownerId)?.name || "Unassigned";
    if (filter === "priyesh" && ownerName !== "Priyesh") return false;
    if (filter === "shobhana" && ownerName !== "Shobhana") return false;
    if (filter === "priyena" && ownerName !== "Priyena") return false;
    if (filter === "shobhit" && ownerName !== "Shobhit") return false;
    if (["Family","Friends","Relatives","Business Acquaintances","Others"].includes(filter) && row.category !== filter) return false;
    const term = search.trim().toLowerCase();
    return !term || row.name.toLowerCase().includes(term) || ownerName.toLowerCase().includes(term) || row.hotelName.toLowerCase().includes(term) || (row.room?.room_number || "").includes(term);
  }).sort((a, b) => {
    // Group allocated entries by physical hotel, room number and room type.
    // Keep pending allocations together at the end, in name order.
    if (Boolean(a.room) !== Boolean(b.room)) return a.room ? -1 : 1;
    if (a.room && b.room) {
      const hotelOrder = a.hotelName.localeCompare(b.hotelName, undefined, { numeric: true, sensitivity: "base" })
        || (a.allocation?.hotel_id || "").localeCompare(b.allocation?.hotel_id || "");
      if (hotelOrder) return hotelOrder;
      const roomOrder = (a.room.room_number || "").localeCompare(b.room.room_number || "", undefined, { numeric: true, sensitivity: "base" });
      if (roomOrder) return roomOrder;
      const typeOrder = a.roomType.localeCompare(b.roomType, undefined, { numeric: true, sensitivity: "base" })
        || a.room.room_type_id.localeCompare(b.room.room_type_id);
      if (typeOrder) return typeOrder;
    }
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) || a.key.localeCompare(b.key);
  }), [rows, hotelFilter, filter, search, familyMembers]);

  function roomOptions(row: Row) {
    const type = roomTypes.find(x => x.id === row.room?.room_type_id);
    if (!type || type.room_number_start == null || type.room_number_end == null) return [];
    const occupied = new Set(rows.filter(x => x.key !== row.key && x.room?.room_type_id === type.id).map(x=>x.room?.room_number));
    return Array.from({length:type.room_number_end-type.room_number_start+1},(_,i)=>String(type.room_number_start!+i)).filter(n=>!occupied.has(n) || n===row.room?.room_number);
  }

  return <main className="min-h-screen bg-slate-50 px-4 py-6 md:px-8">
    <div className="mx-auto max-w-7xl">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-slate-900">Room Allocation Register</h1><p className="mt-1 text-sm text-slate-500">Confirmed guests requiring accommodation.</p></div>
        <div className="flex flex-wrap gap-2"><Link href="/guests" className="rounded-lg border bg-white px-4 py-2 text-sm font-medium">Guest Directory</Link><Link href="/accommodation" className="rounded-lg border bg-white px-4 py-2 text-sm font-medium">Accommodation</Link><Link href="/accommodation/allocations" className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">Manage Allocations</Link></div>
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border bg-white p-4"><p className="text-sm text-slate-500">Confirmed room requirements</p><p className="text-2xl font-bold">{visible.length}</p></div>
        <div className="rounded-xl border bg-white p-4"><p className="text-sm text-slate-500">Allocated</p><p className="text-2xl font-bold text-emerald-700">{visible.filter(x=>x.room).length}</p></div>
        <div className="rounded-xl border bg-white p-4"><p className="text-sm text-slate-500">Pending allocation</p><p className="text-2xl font-bold text-amber-700">{visible.filter(x=>x.roomRequired&&!x.room).length}</p></div>
      </div>
      <div className="mb-4 rounded-xl border bg-white p-4 shadow-sm">
        <div className="mb-3 grid gap-3 md:grid-cols-2">
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search family, guest, owner or room..." className="rounded-lg border px-3 py-2.5 text-sm" />
          <select value={hotelFilter} onChange={e=>setHotelFilter(e.target.value)} className="rounded-lg border px-3 py-2.5 text-sm"><option value="all">All hotels</option>{hotels.map(h=><option key={h.id} value={h.id}>{h.hotel_name}</option>)}</select>
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            ["all","All"],["priyesh","Priyesh"],["shobhana","Shobhana"],["priyena","Priyena"],["shobhit","Shobhit"],
            ["Family","Family"],["Friends","Friends"],["Relatives","Relatives"],["Business Acquaintances","Business"],["Others","Others"],
            ["allocated","Allocated"],["room-not-allocated","Pending Allocation"],
          ].map(([value,label])=><button key={value} type="button" onClick={()=>setFilter(value)} className={`rounded-lg px-3 py-2 text-sm font-medium transition ${filter===value?"bg-slate-900 text-white":"bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>{label}</button>)}
        </div>
      </div>
      {error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</p>}
      {loading ? <div className="rounded-xl bg-white p-8 text-center text-slate-500">Loading register...</div> : <div className="overflow-x-auto rounded-xl border bg-white shadow-sm">
        <table className="w-full min-w-[1050px] border-collapse text-left text-sm">
          <thead className="sticky top-0 bg-slate-100 text-xs uppercase tracking-wide text-slate-600"><tr>{["Guest / Family","Confirmed persons","Hotel","Room Type","Room Number","Check-in","Check-out","Allocation"].map(x=><th key={x} className="border-b px-3 py-3">{x}</th>)}</tr></thead>
          <tbody>{visible.map(row=>(<Fragment key={row.key}><tr className="hover:bg-blue-50/40">
            <td className="border-b px-3 py-3 font-semibold text-slate-900">{row.name}<span className="mt-1 block text-xs font-normal text-slate-500">{row.kind==="family"?"Family":"Individual guest"}</span></td>
            <td className="border-b px-3 py-3">{row.confirmedCount}<span className="block text-xs text-slate-500">{row.persons} invited</span></td>
            <td className="border-b px-3 py-3">{row.hotelName || "—"}</td>
            <td className="border-b px-3 py-3">{row.roomType || "—"}</td>
            <td className="border-b px-3 py-3">{row.room ? <select aria-label={"Room number for "+row.name} value={row.room.room_number || ""} disabled={savingId===row.key} onChange={e=>void changeRoom(row,e.target.value)} className="min-w-24 rounded-md border border-blue-200 bg-white px-2 py-1.5 font-semibold text-blue-700"><option value="">Not set</option>{roomOptions(row).map(n=><option key={n} value={n}>Room {n}</option>)}</select> : <button type="button" onClick={() => openAllocation(row)} className="text-blue-700 underline">Allocate room</button>}</td>
            <td className="border-b px-3 py-3">{row.allocation ? formatDate(row.allocation.check_in_date) : "—"}</td>
            <td className="border-b px-3 py-3">{row.allocation ? formatDate(row.allocation.check_out_date) : "—"}</td>
            <td className="border-b px-3 py-3"><div className="flex flex-col items-start gap-2"><span className={row.room?"rounded-full bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700":"rounded-full bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-700"}>{row.room?"Allocated":"Pending Allocation"}</span>{row.room && <button type="button" onClick={() => void cancelRoom(row)} disabled={savingId===row.key} className="rounded-md border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">{savingId===row.key?"Cancelling...":"Cancel Room"}</button>}</div></td>
          </tr>
            {allocatingKey === row.key && <tr className="bg-blue-50/60"><td colSpan={8} className="border-b px-3 py-4"><div className="grid w-full grid-cols-1 items-end gap-2 rounded-xl border border-blue-200 bg-white p-3 sm:grid-cols-2 lg:grid-cols-6">
              <div><label className="mb-1 block text-xs font-semibold text-slate-700">1. Select hotel</label><select value={allocationHotelId} onChange={e=>{setAllocationHotelId(e.target.value);setAllocationRoomTypeId("");setAllocationRoomNumber("");const h=hotels.find(x=>String(x.id)===String(e.target.value));setAllocationCheckIn(h?.check_in_date||"2027-01-25");setAllocationCheckOut(h?.check_out_date||"2027-01-26");}} className="w-full min-w-0 rounded-md border border-slate-300 bg-white px-2 py-2 text-sm"><option value="">Choose a hotel</option>{hotels.map(h=><option key={h.id} value={h.id}>{h.hotel_name}</option>)}</select></div>
              <div><label className="mb-1 block text-xs font-semibold text-slate-700">2. Select room type</label><select disabled={!allocationHotelId} value={allocationRoomTypeId} onChange={e=>{setAllocationRoomTypeId(e.target.value);setAllocationRoomNumber("");}} className="w-full min-w-0 rounded-md border border-slate-300 bg-white px-2 py-2 text-sm disabled:bg-slate-100"><option value="">{allocationHotelId ? (hotelRoomTypes.length ? "Choose a room type" : "No room types configured") : "Select a hotel first"}</option>{hotelRoomTypes.map(t=><option key={t.id} value={t.id}>{t.room_type} · {t.number_of_rooms} rooms · capacity {t.occupancy_capacity}</option>)}</select></div>
              <div><label className="mb-1 block text-xs font-semibold text-slate-700">3. Select room with vacant space</label><select disabled={!allocationRoomTypeId} value={allocationRoomNumber} onChange={e=>setAllocationRoomNumber(e.target.value)} className="w-full min-w-0 rounded-md border border-slate-300 bg-white px-2 py-2 text-sm disabled:bg-slate-100"><option value="">{!allocationRoomTypeId ? "Select room type first" : availableAllocationRoomNumbers.length ? "Choose a room number" : "No rooms with enough vacant beds"}</option>{availableAllocationRoomNumbers.map(n=><option key={n} value={n}>Room {n} · {Math.max(0, selectedAllocationRoomType!.occupancy_capacity - roomOccupancy(n))} beds free</option>)}</select></div>
              <div><label className="mb-1 block text-xs font-semibold text-slate-700">4. Check-in date</label><input type="date" value={allocationCheckIn} onChange={e=>setAllocationCheckIn(e.target.value)} className="w-full min-w-0 rounded-md border border-slate-300 bg-white px-2 py-2 text-sm"/></div>
              <div><label className="mb-1 block text-xs font-semibold text-slate-700">5. Check-out date</label><input type="date" value={allocationCheckOut} onChange={e=>setAllocationCheckOut(e.target.value)} className="w-full min-w-0 rounded-md border border-slate-300 bg-white px-2 py-2 text-sm"/></div>
              <div className="flex items-end gap-2"><button type="button" disabled={savingId===row.key} onClick={()=>void saveInlineAllocation(row)} className="w-full rounded-md bg-slate-900 px-2 py-2 text-sm font-semibold text-white disabled:opacity-50">{savingId===row.key?"Saving...":"Allocate Room"}</button><button type="button" onClick={()=>setAllocatingKey("")} className="w-full rounded-md border px-2 py-2 text-sm">Cancel</button></div>
            </div></td></tr>}
          </Fragment>))}</tbody>
        </table>
        {!visible.length && <p className="p-8 text-center text-sm text-slate-500">No matching entries.</p>}
      </div>}
      <p className="mt-3 text-xs text-slate-500">Manage room requirements in the Guest Directory. Allocate rooms only after RSVP confirmation.</p>
    </div>
  </main>;
}
