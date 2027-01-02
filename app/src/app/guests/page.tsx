"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import AddGuestModal from "./AddGuestModal";
import EditIndividualGuestModal from "./EditIndividualGuestModal";
import { downloadExcelWorkbook } from "@/lib/excelExport";

type Family = {
  id: string;
  family_name: string;
  invited: boolean;
  rsvp_status: string;
  relationship_category: string;
  notes: string | null;
  guest_count: number;
  confirmed_count: number;
  pending_count: number;
  declined_count: number;
  guest_owner_id: string;
  wedding_id: string;
  room_required: boolean;
  reminder_required: boolean;
  arrival_mode: string | null;
  arrival_date: string | null;
  arrival_time: string | null;
  departure_date: string | null;
  departure_time: string | null;
  arrival_point: string | null;
  arrival_transport_number: string | null;
  pickup_required: boolean;
  departure_point: string | null;
  departure_transport_number: string | null;
  drop_required: boolean;
};

type IndividualGuest = {
  id: string;
  full_name: string;
  invited: boolean;
  rsvp_status: string;
  relationship_category: string;
  notes: string | null;
  guest_owner_id: string | null;
  wedding_id: string;
  guest_family_id: string | null;
  room_required: boolean;
  reminder_required: boolean;
  arrival_mode: string | null;
  arrival_date: string | null;
  arrival_time: string | null;
  departure_date: string | null;
  departure_time: string | null;
  arrival_point: string | null;
  arrival_transport_number: string | null;
  pickup_required: boolean;
  departure_point: string | null;
  departure_transport_number: string | null;
  drop_required: boolean;
};

type FamilyMember = {
  id: string;
  name: string;
};

type SharedRoomOccupant = {
  type: "family" | "guest";
  id: string;
  personsAllocated: number;
};

type SharedRoomGroup = {
  key: string;
  hotelName: string;
  roomNumber: string;
  roomType: string;
  occupants: SharedRoomOccupant[];
};

type RoomAssignmentDetails = {
  hotelName: string;
  roomNumber: string;
  roomType: string;
  checkIn: string;
  checkOut: string;
};

export default function GuestsPage() {
  const [families, setFamilies] = useState<Family[]>([]);
  const [individualGuests, setIndividualGuests] = useState<IndividualGuest[]>(
    [],
  );
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([]);
  const [allocatedFamilyIds, setAllocatedFamilyIds] = useState<Set<string>>(new Set());
  const [allocatedGuestIds, setAllocatedGuestIds] = useState<Set<string>>(new Set());
  const [totalExtraBedsRequired, setTotalExtraBedsRequired] = useState(0);
  const [sharedRoomGroups, setSharedRoomGroups] = useState<SharedRoomGroup[]>([]);
  const [roomAssignments, setRoomAssignments] = useState<Record<string, RoomAssignmentDetails[]>>({});
  const [weddingId, setWeddingId] = useState<string | null>(null);
  const [refreshGuests, setRefreshGuests] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showAddGuest, setShowAddGuest] = useState(false);
  const [editingIndividual, setEditingIndividual] =
    useState<IndividualGuest | null>(null);
  const [openIndividualMenu, setOpenIndividualMenu] = useState<string | null>(
    null,
  );

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const reminderLocks = useRef(new Set<string>());
  const [savingReminders, setSavingReminders] = useState<Set<string>>(new Set());
  const [reminderErrors, setReminderErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      setSharedRoomGroups([]);
      setRoomAssignments({});
      setTotalExtraBedsRequired(0);

      const [weddingResult, familiesResult, membersResult, individualsResult] =
        await Promise.all([
          supabase
            .from("weddings")
            .select("id")
            .eq("name", "Priyena Wedding")
            .limit(1)
            .maybeSingle(),

          supabase
            .from("guest_families")
            .select("*")
            .order("created_at", { ascending: true }),

          supabase
            .from("family_members")
            .select("id, name")
            .eq("active", true)
            .order("display_order", { ascending: true }),

          supabase
            .from("guests")
            .select("*")
            .is("guest_family_id", null)
            .order("created_at", { ascending: true }),
        ]);

      if (weddingResult.error) {
        console.error("Error loading wedding:", weddingResult.error);
      }

      setWeddingId(weddingResult.data?.id ?? null);

      if (familiesResult.error) {
        console.error("Error loading families:", familiesResult.error);
      }

      if (membersResult.error) {
        console.error("Error loading family members:", membersResult.error);
      }

      if (individualsResult.error) {
        console.error(
          "Error loading individual guests:",
          individualsResult.error,
        );
      }

      setFamilies(familiesResult.data ?? []);
      setFamilyMembers(membersResult.data ?? []);
      setIndividualGuests(individualsResult.data ?? []);

      // The directory itself should render as soon as guest records are available.
      // Accommodation details are supplementary and must not hold the entire page in loading state.
      setLoading(false);

      try {
      // Read active room occupants from the same accommodation records used by the Accommodation module.
      const { data: activeAllocations, error: allocationsError } = await supabase
        .from("accommodation_allocations")
        .select("id, hotel_id, guest_family_id, guest_id, check_in_date, check_out_date")
        .eq("wedding_id", weddingResult.data?.id ?? "")
        .neq("status", "cancelled");

      if (allocationsError) console.error("Error loading accommodation allocations:", allocationsError);
      const allocationIds = (activeAllocations ?? []).map((allocation) => allocation.id);
      let familyIds = new Set<string>();
      let guestIds = new Set<string>();

      if (allocationIds.length > 0) {
        const { data: rooms, error: roomsError } = await supabase
          .from("accommodation_allocation_rooms")
          .select("id, allocation_id, room_number, room_type_id, persons_allocated")
          .in("allocation_id", allocationIds);
        if (roomsError) console.error("Error loading allocated rooms:", roomsError);

        const roomIds = (rooms ?? []).map((room) => room.id);
        let occupants: Array<{
          allocation_room_id: string;
          guest_family_id: string | null;
          guest_id: string | null;
          persons_allocated: number;
        }> = [];

        if (roomIds.length > 0) {
          const { data: occupantRows, error: occupantsError } = await supabase
            .from("accommodation_room_occupants")
            .select("allocation_room_id, guest_family_id, guest_id, persons_allocated")
            .in("allocation_room_id", roomIds);
          if (occupantsError) {
            console.error("Error loading room occupants:", occupantsError);
          } else {
            occupants = occupantRows ?? [];
          }
        }

        const hotelIds = [...new Set((activeAllocations ?? []).map((allocation) => allocation.hotel_id))];
        const roomTypeIds = [...new Set((rooms ?? []).map((room) => room.room_type_id))];
        const [hotelsResult, roomTypesResult] = await Promise.all([
          hotelIds.length
            ? supabase.from("accommodation_hotels").select("id, hotel_name").in("id", hotelIds)
            : Promise.resolve({ data: [], error: null }),
          roomTypeIds.length
            ? supabase.from("accommodation_room_types").select("id, room_type, occupancy_capacity").in("id", roomTypeIds)
            : Promise.resolve({ data: [], error: null }),
        ]);
        if (hotelsResult.error) console.error("Error loading hotel names:", hotelsResult.error);
        if (roomTypesResult.error) console.error("Error loading room types:", roomTypesResult.error);

        const capacityByRoomType = new Map((roomTypesResult.data ?? []).map((roomType) => [roomType.id, Number(roomType.occupancy_capacity || 0)]));
        const extraBeds = (rooms ?? []).reduce((total, room) =>
          total + Math.max(0, Number(room.persons_allocated || 0) - (capacityByRoomType.get(room.room_type_id) ?? 0)),
        0);
        setTotalExtraBedsRequired(extraBeds);

        const hotelNames = new Map((hotelsResult.data ?? []).map((hotel) => [hotel.id, hotel.hotel_name]));
        const roomTypeNames = new Map((roomTypesResult.data ?? []).map((roomType) => [roomType.id, roomType.room_type]));
        const allocationById = new Map((activeAllocations ?? []).map((allocation) => [allocation.id, allocation]));
        const occupantsByRoom = new Map<string, SharedRoomOccupant[]>();
        const assignmentDetails: Record<string, RoomAssignmentDetails[]> = {};

        (rooms ?? []).forEach((room) => {
          const allocation = allocationById.get(room.allocation_id);
          if (!allocation) return;
          const roomKey = room.room_number
            ? `${allocation.hotel_id}:${room.room_number}`
            : `${allocation.hotel_id}:unmarked:${room.id}`;
          const roomOccupants = occupants.filter((occupant) => occupant.allocation_room_id === room.id);
          const uniqueOccupants = new Map<string, SharedRoomOccupant>();

          roomOccupants.forEach((occupant) => {
            if (occupant.guest_family_id) {
              familyIds.add(occupant.guest_family_id);
              uniqueOccupants.set(`family:${occupant.guest_family_id}`, {
                type: "family",
                id: occupant.guest_family_id,
                personsAllocated: Number(occupant.persons_allocated || 1),
              });
            }
            if (occupant.guest_id) {
              guestIds.add(occupant.guest_id);
              uniqueOccupants.set(`guest:${occupant.guest_id}`, {
                type: "guest",
                id: occupant.guest_id,
                personsAllocated: Number(occupant.persons_allocated || 1),
              });
            }
          });

          // Older allocations may only have the primary guest on the allocation row.
          if (allocation.guest_family_id && roomOccupants.length === 0) {
            familyIds.add(allocation.guest_family_id);
            if (!uniqueOccupants.has(`family:${allocation.guest_family_id}`)) {
              uniqueOccupants.set(`family:${allocation.guest_family_id}`, {
                type: "family",
                id: allocation.guest_family_id,
                personsAllocated: Number(room.persons_allocated || 1),
              });
            }
          }
          if (allocation.guest_id && roomOccupants.length === 0) {
            guestIds.add(allocation.guest_id);
            if (!uniqueOccupants.has(`guest:${allocation.guest_id}`)) {
              uniqueOccupants.set(`guest:${allocation.guest_id}`, {
                type: "guest",
                id: allocation.guest_id,
                personsAllocated: Number(room.persons_allocated || 1),
              });
            }
          }

          const roomDetails = {
            hotelName: hotelNames.get(allocation.hotel_id) ?? "Hotel",
            roomNumber: room.room_number ?? "Number not set",
            roomType: roomTypeNames.get(room.room_type_id) ?? "Room",
            checkIn: allocation.check_in_date,
            checkOut: allocation.check_out_date,
          };
          uniqueOccupants.forEach((occupant) => {
            const key = `${occupant.type}:${occupant.id}`;
            const current = assignmentDetails[key] ?? [];
            if (!current.some(item => item.hotelName === roomDetails.hotelName && item.roomNumber === roomDetails.roomNumber && item.checkIn === roomDetails.checkIn && item.checkOut === roomDetails.checkOut)) current.push(roomDetails);
            assignmentDetails[key] = current;
          });

          const current = occupantsByRoom.get(roomKey) ?? [];
          const merged = new Map(current.map((occupant) => [`${occupant.type}:${occupant.id}`, occupant]));
          uniqueOccupants.forEach((occupant, key) => merged.set(key, occupant));
          occupantsByRoom.set(roomKey, [...merged.values()]);
        });

        const groups: SharedRoomGroup[] = [];
        (rooms ?? []).forEach((room) => {
          const allocation = allocationById.get(room.allocation_id);
          if (!allocation) return;
          const roomKey = room.room_number
            ? `${allocation.hotel_id}:${room.room_number}`
            : `${allocation.hotel_id}:unmarked:${room.id}`;
          const groupOccupants = occupantsByRoom.get(roomKey) ?? [];
          if (groupOccupants.length < 2 || groups.some((group) => group.key === roomKey)) return;
          groups.push({
            key: roomKey,
            hotelName: hotelNames.get(allocation.hotel_id) ?? "Hotel",
            roomNumber: room.room_number ?? "Number not set",
            roomType: roomTypeNames.get(room.room_type_id) ?? "Room",
            occupants: groupOccupants,
          });
        });
        setSharedRoomGroups(groups);
        Object.values(assignmentDetails).forEach(stays => stays.sort((a,b) => a.checkIn.localeCompare(b.checkIn) || a.checkOut.localeCompare(b.checkOut)));
        setRoomAssignments(assignmentDetails);
      }

      setAllocatedFamilyIds(familyIds);
      setAllocatedGuestIds(guestIds);
      } catch (accommodationError) {
        console.error("Error loading accommodation details for guest directory:", accommodationError);
        // Keep the guest directory usable even if accommodation data cannot be loaded.
      }
    }

    loadData().catch((loadError) => {
      console.error("Error loading guest directory:", loadError);
      setLoading(false);
    });
  }, [refreshGuests]);

  async function updateRoomRequirement(type: "family" | "guest", id: string, roomRequired: boolean) {
    const table = type === "family" ? "guest_families" : "guests";
    const { error } = await supabase.from(table).update({ room_required: roomRequired }).eq("id", id);
    if (error) {
      console.error("Error updating room requirement:", error);
      window.alert("Could not update accommodation requirement. Please try again.");
      return;
    }
    setRefreshGuests((value) => value + 1);
  }

  async function updateReminder(type: "family" | "guest", id: string, checked: boolean) {
    const key = `${type}:${id}`;
    if (!weddingId || reminderLocks.current.has(key)) return;
    reminderLocks.current.add(key);
    setSavingReminders(current => new Set(current).add(key));
    setReminderErrors(current => ({ ...current, [key]: "" }));
    try {
      const table = type === "family" ? "guest_families" : "guests";
      const update = supabase.from(table).update({ reminder_required: checked })
        .eq("id", id).eq("wedding_id", weddingId);
      const result = await (type === "guest" ? update.is("guest_family_id", null) : update)
        .select("id,reminder_required").single();
      if (result.error || result.data?.id !== id || result.data.reminder_required !== checked) {
        throw new Error(result.error?.message || "Reminder was not saved.");
      }
      if (type === "family") {
        setFamilies(current => current.map(family => family.id === id ? { ...family, reminder_required: checked } : family));
      } else {
        setIndividualGuests(current => current.map(guest => guest.id === id ? { ...guest, reminder_required: checked } : guest));
      }
    } catch (error) {
      console.error("Error saving guest reminder:", error);
      setReminderErrors(current => ({ ...current, [key]: "Could not save. Try again." }));
    } finally {
      reminderLocks.current.delete(key);
      setSavingReminders(current => {
        const next = new Set(current);
        next.delete(key);
        return next;
      });
    }
  }

  function reminderCheckbox(type: "family" | "guest", id: string, name: string, checked: boolean) {
    const key = `${type}:${id}`;
    return <div className="ml-auto flex shrink-0 flex-col items-end">
      <label className="inline-flex cursor-pointer items-center gap-2 py-1 text-xs font-medium text-slate-600">
        <input type="checkbox" checked={checked === true} disabled={!weddingId || savingReminders.has(key)}
          onChange={event => void updateReminder(type, id, event.currentTarget.checked)}
          aria-label={`Reminder required for ${name}`}
          className="h-4 w-4 cursor-pointer accent-amber-600 disabled:cursor-wait disabled:opacity-50" />
        <span className={checked ? "text-amber-700" : ""}>Reminder</span>
      </label>
      {reminderErrors[key] && <span role="alert" className="max-w-40 text-right text-xs text-red-700">{reminderErrors[key]}</span>}
    </div>;
  }

  async function deleteIndividualGuest(guest: IndividualGuest) {
    const confirmed = window.confirm(
      `Delete ${guest.full_name}?\n\nThis will permanently remove this individual guest.`,
    );

    if (!confirmed) {
      return;
    }

    const { error } = await supabase
      .from("guests")
      .delete()
      .eq("id", guest.id)
      .is("guest_family_id", null);

    if (error) {
      console.error("Error deleting individual guest:", error);
      window.alert("Could not delete the guest. Please try again.");
      return;
    }

    setOpenIndividualMenu(null);
    setRefreshGuests((value) => value + 1);
  }

  const ownerMap = useMemo(() => {
    const map = new Map<string, string>();

    familyMembers.forEach((member) => {
      map.set(member.id, member.name);
    });

    return map;
  }, [familyMembers]);

  const filteredFamilies = useMemo(() => {
    const query = search.trim().toLowerCase();

    return families
      .filter((family) => {
        const ownerName = ownerMap.get(family.guest_owner_id) ?? "";

        const matchesSearch =
          !query ||
          family.family_name.toLowerCase().includes(query) ||
          ownerName.toLowerCase().includes(query);

        let matchesFilter = true;

        if (filter === "reminder-required") matchesFilter = family.reminder_required === true;
        if (filter === "pending") matchesFilter = family.pending_count > 0;
        if (filter === "confirmed") matchesFilter = family.confirmed_count > 0;
        if (filter === "declined") matchesFilter = family.declined_count > 0;
        if (filter === "room-not-allocated") matchesFilter = family.room_required && !allocatedFamilyIds.has(family.id);
        if (filter === "room-not-required") matchesFilter = !family.room_required && !allocatedFamilyIds.has(family.id);

        if (["Family", "Friends", "Relatives", "Business Acquaintances", "Others"].includes(filter)) {
          matchesFilter = (family.relationship_category ?? "Others") === filter;
        }

        if (filter === "priyesh") {
          matchesFilter = ownerName === "Priyesh";
        }

        if (filter === "shobhana") {
          matchesFilter = ownerName === "Shobhana";
        }

        if (filter === "priyena") {
          matchesFilter = ownerName === "Priyena";
        }

        if (filter === "shobhit") {
          matchesFilter = ownerName === "Shobhit";
        }

        return matchesSearch && matchesFilter;
      })
      .sort(
        (a, b) =>
          Number(b.confirmed_count > 0) - Number(a.confirmed_count > 0) ||
          b.confirmed_count - a.confirmed_count,
      );
  }, [families, ownerMap, search, filter, allocatedFamilyIds]);

  const filteredIndividuals = useMemo(() => {
    const query = search.trim().toLowerCase();

    return individualGuests
      .filter((guest) => {
        const ownerName = guest.guest_owner_id
          ? (ownerMap.get(guest.guest_owner_id) ?? "")
          : "";

        const matchesSearch =
          !query ||
          guest.full_name.toLowerCase().includes(query) ||
          ownerName.toLowerCase().includes(query);

        let matchesFilter = true;

        if (filter === "reminder-required") matchesFilter = guest.reminder_required === true;
        if (filter === "pending") {
          matchesFilter = guest.rsvp_status === "pending";
        }
        if (filter === "room-not-allocated") matchesFilter = guest.room_required && !allocatedGuestIds.has(guest.id);
        if (filter === "room-not-required") matchesFilter = !guest.room_required && !allocatedGuestIds.has(guest.id);

        if (["Family", "Friends", "Relatives", "Business Acquaintances", "Others"].includes(filter)) {
          matchesFilter = (guest.relationship_category ?? "Others") === filter;
        }

        if (filter === "priyesh") {
          matchesFilter = ownerName === "Priyesh";
        }

        if (filter === "shobhana") {
          matchesFilter = ownerName === "Shobhana";
        }

        if (filter === "priyena") {
          matchesFilter = ownerName === "Priyena";
        }

        if (filter === "shobhit") {
          matchesFilter = ownerName === "Shobhit";
        }

        return matchesSearch && matchesFilter;
      })
      .sort(
        (a, b) =>
          Number(b.rsvp_status === "confirmed") -
          Number(a.rsvp_status === "confirmed"),
      );
  }, [individualGuests, ownerMap, search, filter, allocatedGuestIds]);

  const visibleSharedRoomGroups = useMemo(() => {
    // In reminder mode list only marked invitees, not their unmarked roommates.
    if (filter === "reminder-required") return [];
    const matchingFamilyIds = new Set(filteredFamilies.map((family) => family.id));
    const matchingGuestIds = new Set(filteredIndividuals.map((guest) => guest.id));
    return sharedRoomGroups.filter((group) =>
      group.occupants.some((occupant) =>
        occupant.type === "family"
          ? matchingFamilyIds.has(occupant.id)
          : matchingGuestIds.has(occupant.id),
      ),
    );
  }, [sharedRoomGroups, filteredFamilies, filteredIndividuals, filter]);

  const sharedFamilyIds = useMemo(
    () => new Set(visibleSharedRoomGroups.flatMap((group) =>
      group.occupants.filter((occupant) => occupant.type === "family").map((occupant) => occupant.id),
    )),
    [visibleSharedRoomGroups],
  );

  const sharedGuestIds = useMemo(
    () => new Set(visibleSharedRoomGroups.flatMap((group) =>
      group.occupants.filter((occupant) => occupant.type === "guest").map((occupant) => occupant.id),
    )),
    [visibleSharedRoomGroups],
  );

  function compareRsvpThenRoom(
    rsvpA: string,
    rsvpB: string,
    roomA: string | null | undefined,
    roomB: string | null | undefined,
    nameA: string,
    nameB: string,
  ) {
    const confirmedFirst =
      Number(rsvpB === "confirmed") - Number(rsvpA === "confirmed");
    return confirmedFirst || compareRoomAssignments(roomA, roomB, nameA, nameB);
  }

  const visibleFamilies = filteredFamilies
    .filter((family) => !sharedFamilyIds.has(family.id))
    .sort((a, b) => compareRsvpThenRoom(
      a.rsvp_status,
      b.rsvp_status,
      roomAssignments[`family:${a.id}`]?.[0]?.roomNumber,
      roomAssignments[`family:${b.id}`]?.[0]?.roomNumber,
      a.family_name,
      b.family_name,
    ));
  const visibleIndividuals = filteredIndividuals
    .filter((guest) => !sharedGuestIds.has(guest.id))
    .sort((a, b) => compareRsvpThenRoom(
      a.rsvp_status,
      b.rsvp_status,
      roomAssignments[`guest:${a.id}`]?.[0]?.roomNumber,
      roomAssignments[`guest:${b.id}`]?.[0]?.roomNumber,
      a.full_name,
      b.full_name,
    ));
  const sortedSharedRoomGroups = [...visibleSharedRoomGroups].sort((a, b) => {
    const confirmedA = a.occupants.filter((occupant) =>
      sharedOccupantDetails(occupant)?.rsvp === "confirmed",
    ).length;
    const confirmedB = b.occupants.filter((occupant) =>
      sharedOccupantDetails(occupant)?.rsvp === "confirmed",
    ).length;
    return (confirmedB - confirmedA) ||
      compareRoomAssignments(a.roomNumber, b.roomNumber, a.hotelName, b.hotelName);
  });

  function compareRoomAssignments(
    roomA: string | null | undefined,
    roomB: string | null | undefined,
    nameA: string,
    nameB: string,
  ) {
    const numberA = roomA && /^\d+$/.test(roomA) ? Number(roomA) : null;
    const numberB = roomB && /^\d+$/.test(roomB) ? Number(roomB) : null;
    if (numberA !== null && numberB !== null && numberA !== numberB) return numberA - numberB;
    if (numberA !== null && numberB === null) return -1;
    if (numberA === null && numberB !== null) return 1;
    return nameA.localeCompare(nameB);
  }

  function sharedOccupantDetails(occupant: SharedRoomOccupant) {
    if (occupant.type === "family") {
      const family = families.find((item) => item.id === occupant.id);
      return family ? {
        name: family.family_name,
        kind: "Family",
        owner: ownerMap.get(family.guest_owner_id) ?? "Unassigned",
        category: family.relationship_category ?? "Others",
        rsvp: family.rsvp_status,
        reminder: family.reminder_required,
        href: `/guests/${family.id}`,
      } : null;
    }
    const guest = individualGuests.find((item) => item.id === occupant.id);
    return guest ? {
      name: guest.full_name,
      kind: "Individual",
      owner: guest.guest_owner_id ? ownerMap.get(guest.guest_owner_id) ?? "Unassigned" : "Unassigned",
      category: guest.relationship_category ?? "Others",
      rsvp: guest.rsvp_status,
      reminder: guest.reminder_required,
      href: null,
    } : null;
  }

  function exportGuestList() {
    const ownerName = (id: string | null) =>
      id ? ownerMap.get(id) ?? "Unassigned" : "Unassigned";
    const rows: Array<Array<string | number | null>> = [[
      "Guest / Family", "Entry Type", "Persons", "Owner", "Relationship Category",
      "RSVP Status", "Confirmed", "Pending", "Declined", "Arrival Mode", "Arrival Date", "Arrival Time", "Arrival Point", "Arrival Flight/Train No.", "Pickup Required",
      "Departure Date", "Departure Time", "Departure Point", "Departure Flight/Train No.", "Drop Required", "Room Required", "Room Allocated", "Hotel", "Room Number", "Room Type", "Room Check-in", "Room Check-out", "Notes", "Reminder Required",
    ]];

    families.forEach((family) => {
      const room = roomAssignments[`family:${family.id}`];
      rows.push([
        family.family_name, "Family", Number(family.guest_count || 0),
        ownerName(family.guest_owner_id), family.relationship_category ?? "Others",
        family.rsvp_status, family.confirmed_count, family.pending_count, family.declined_count,
        family.arrival_mode ?? "", family.arrival_date ?? "", family.arrival_time ?? "",
        family.arrival_point ?? "", family.arrival_transport_number ?? "", family.pickup_required ? "Yes" : "No",
        family.departure_date ?? "", family.departure_time ?? "", family.departure_point ?? "", family.departure_transport_number ?? "", family.drop_required ? "Yes" : "No",
        family.room_required ? "Yes" : "No", allocatedFamilyIds.has(family.id) ? "Yes" : "No",
        room?.map(stay => stay.hotelName).join("\n") ?? "", room?.map(stay => stay.roomNumber).join("\n") ?? "", room?.map(stay => stay.roomType).join("\n") ?? "", room?.map(stay => stay.checkIn).join("\n") ?? "", room?.map(stay => stay.checkOut).join("\n") ?? "",
        family.notes ?? "", family.reminder_required ? "Yes" : "No",
      ]);
    });

    individualGuests.forEach((guest) => {
      const room = roomAssignments[`guest:${guest.id}`];
      rows.push([
        guest.full_name, "Individual", 1, ownerName(guest.guest_owner_id),
        guest.relationship_category ?? "Others", guest.rsvp_status,
        guest.rsvp_status === "confirmed" ? 1 : 0,
        guest.rsvp_status === "pending" ? 1 : 0,
        guest.rsvp_status === "declined" ? 1 : 0,
        guest.arrival_mode ?? "", guest.arrival_date ?? "", guest.arrival_time ?? "",
        guest.arrival_point ?? "", guest.arrival_transport_number ?? "", guest.pickup_required ? "Yes" : "No",
        guest.departure_date ?? "", guest.departure_time ?? "", guest.departure_point ?? "", guest.departure_transport_number ?? "", guest.drop_required ? "Yes" : "No",
        guest.room_required ? "Yes" : "No",
        allocatedGuestIds.has(guest.id) ? "Yes" : "No",
        room?.map(stay => stay.hotelName).join("\n") ?? "", room?.map(stay => stay.roomNumber).join("\n") ?? "", room?.map(stay => stay.roomType).join("\n") ?? "", room?.map(stay => stay.checkIn).join("\n") ?? "", room?.map(stay => stay.checkOut).join("\n") ?? "",
        guest.notes ?? "", guest.reminder_required ? "Yes" : "No",
      ]);
    });

    downloadExcelWorkbook("Priyena_Wedding_Guest_List.xls", [{
      name: "Complete Guest List",
      rows,
    }]);
  }

  const guestSummary = useMemo(() => {
    const countPeople = (status: "confirmed" | "pending" | "declined") =>
      families.reduce((total, family) => total + Number(
        status === "confirmed" ? family.confirmed_count :
        status === "pending" ? family.pending_count : family.declined_count
      ), 0) +
      individualGuests.filter((guest) => guest.rsvp_status === status).length;

    return {
      total: families.reduce((total, family) => total + (family.guest_count ?? 0), 0) + individualGuests.length,
      confirmed: countPeople("confirmed"),
      pending: countPeople("pending"),
      declined: countPeople("declined"),
    };
  }, [families, individualGuests]);

  return (
    <main className="min-h-screen bg-slate-50 p-6 md:p-8">
      <div className="mx-auto max-w-6xl">
        <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-slate-900">
              Guest Directory
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Manage family invitations and individual guests
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={exportGuestList}
              disabled={loading || (families.length === 0 && individualGuests.length === 0)}
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50"
            >
              Download Excel
            </button>
            <button
              type="button"
              onClick={() => setShowAddGuest(true)}
              className="inline-flex items-center justify-center rounded-lg bg-slate-900 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800"
            >
              <span className="mr-2 text-lg leading-none">+</span>
              Add Guest
            </button>
          </div>
        </div>

        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="rounded-xl bg-white p-4 shadow-sm">
            <p className="text-sm text-slate-500">Total Guests</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{guestSummary.total}</p>
            <p className="mt-1 text-xs text-slate-400">All invited persons</p>
          </div>

          <div className="rounded-xl bg-white p-4 shadow-sm">
            <p className="text-sm text-green-700">Confirmed</p>
            <p className="mt-1 text-2xl font-bold text-green-700">{guestSummary.confirmed}</p>
            <p className="mt-1 text-xs text-slate-400">Persons confirmed</p>
          </div>

          <div className="rounded-xl bg-white p-4 shadow-sm">
            <p className="text-sm text-amber-700">Pending</p>
            <p className="mt-1 text-2xl font-bold text-amber-700">{guestSummary.pending}</p>
            <p className="mt-1 text-xs text-slate-400">Awaiting response</p>
          </div>

          <div className="rounded-xl bg-white p-4 shadow-sm">
            <p className="text-sm text-red-700">Declined</p>
            <p className="mt-1 text-2xl font-bold text-red-700">{guestSummary.declined}</p>
            <p className="mt-1 text-xs text-slate-400">Persons declined</p>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 shadow-sm">
            <p className="text-sm font-medium text-amber-800">Extra Beds Required</p>
            <p className="mt-1 text-2xl font-bold text-amber-900">{totalExtraBedsRequired}</p>
            <p className="mt-1 text-xs text-amber-700">Across allocated rooms</p>
          </div>
        </div>

        <div className="mb-6 rounded-xl bg-white p-4 shadow-sm">
          <div className="mb-4">
            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search family, guest or owner..."
              className="w-full rounded-lg border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-slate-400 focus:ring-2 focus:ring-slate-100"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              ["all", "All"],
              ["priyesh", "Priyesh"],
              ["shobhana", "Shobhana"],
              ["priyena", "Priyena"],
              ["shobhit", "Shobhit"],
              ["Family", "Family"],
              ["Friends", "Friends"],
              ["Relatives", "Relatives"],
              ["Business Acquaintances", "Business"],
              ["Others", "Others"],
              ["confirmed", "Confirmed RSVP"],
              ["pending", "Pending RSVP"],
              ["reminder-required", "Reminder Required"],
              ["declined", "Declined RSVP"],
              ["room-not-allocated", "Room Not Allocated"],
              ["room-not-required", "Room Not Required"],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setFilter(value)}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                  filter === value
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="rounded-xl bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
            Loading guests...
          </div>
        ) : (
          <div className="space-y-8">
            {sortedSharedRoomGroups.length > 0 && (
              <section>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-slate-900">Shared Rooms</h2>
                  <span className="text-sm text-slate-500">
                    {sortedSharedRoomGroups.length} rooms · {sortedSharedRoomGroups.reduce((total, group) => total + group.occupants.length, 0)} guest entries
                  </span>
                </div>
                <div className="space-y-4">
                  {sortedSharedRoomGroups.map((group) => (
                    <div key={group.key} className="rounded-xl border border-blue-100 bg-white p-5 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                        <div>
                          <span className="inline-flex rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">{group.hotelName} · Room {group.roomNumber}</span>
                          <p className="mt-1 text-sm text-slate-500">{group.hotelName} · {group.roomType}</p>
                        </div>
                        <span className="rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">
                          {group.occupants.length} families / guests sharing
                        </span>
                      </div>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        {[...group.occupants].sort((a, b) => {
                          const confirmedA = sharedOccupantDetails(a)?.rsvp === "confirmed";
                          const confirmedB = sharedOccupantDetails(b)?.rsvp === "confirmed";
                          return Number(confirmedB) - Number(confirmedA);
                        }).map((occupant) => {
                          const details = sharedOccupantDetails(occupant);
                          if (!details) return null;
                          const content = (
                            <div className="rounded-lg bg-slate-50 p-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-slate-900">{details.name}</span>
                                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${details.rsvp === "confirmed" ? "bg-green-100 text-green-700" : details.rsvp === "declined" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}`}>
                                  {details.rsvp === "confirmed" ? "Confirmed" : details.rsvp === "declined" ? "Declined" : "Pending"}
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-slate-500">{details.kind} · {occupant.personsAllocated} {occupant.personsAllocated === 1 ? "person" : "persons"}</p>
                              <p className="mt-1 text-xs text-slate-500">Owner: {details.owner} · Category: {details.category}</p>
                              {(roomAssignments[`${occupant.type}:${occupant.id}`] ?? []).filter(stay => stay.hotelName !== group.hotelName || stay.roomNumber !== group.roomNumber).map(stay => <p key={stay.hotelName+stay.roomNumber+stay.checkIn} className="mt-1 text-xs font-medium text-blue-700">{stay.hotelName} · Room {stay.roomNumber} · {stay.checkIn} – {stay.checkOut}</p>)}
                              {occupant.type === "guest" && (
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    const guest = individualGuests.find((item) => item.id === occupant.id);
                                    if (guest) setEditingIndividual(guest);
                                  }}
                                  className="mt-2 text-xs font-semibold text-blue-700 underline underline-offset-2"
                                >
                                  Edit guest
                                </button>
                              )}
                            </div>
                          );
                          return <div key={`${occupant.type}:${occupant.id}`} className="rounded-lg bg-slate-50">
                            {details.href ? <Link href={details.href} className="block">{content}</Link> : content}
                            <div className="flex flex-wrap items-center justify-end gap-3 px-3 pb-2">{details.rsvp === "confirmed" && <Link href={`/accommodation/allocations?guestType=${occupant.type}&guestId=${encodeURIComponent(occupant.id)}&returnTo=guests`} className="text-xs font-semibold text-blue-700 underline underline-offset-2">Add Stay</Link>}{reminderCheckbox(occupant.type, occupant.id, details.name, details.reminder)}</div>
                          </div>;
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {visibleFamilies.length > 0 && (
              <section>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-slate-900">
                    Family Invitations
                  </h2>
                  <span className="text-sm text-slate-500">
                    {visibleFamilies.length} families
                  </span>
                </div>

                <div className="space-y-4">
                  {visibleFamilies.map((family) => {
                    const ownerName =
                      ownerMap.get(family.guest_owner_id) ?? "Unassigned";

                    return (
                      <div key={family.id} className="rounded-xl bg-white shadow-sm transition hover:shadow-md">
                      <Link
                        href={`/guests/${family.id}`}
                        className="block p-5"
                      >
                        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-lg font-semibold text-slate-900">
                                {family.family_name}
                              </h3>
                              {(roomAssignments[`family:${family.id}`] ?? []).map(stay => (
                                <span key={stay.hotelName+stay.roomNumber+stay.checkIn+stay.checkOut} className="rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">
                                  {stay.hotelName} · Room {stay.roomNumber} · {stay.checkIn} – {stay.checkOut}
                                </span>
                              ))}
                            </div>

                            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-500">
                              <span>
                                <strong className="font-semibold text-slate-700">
                                  {family.guest_count}
                                </strong>{" "}
                                {family.guest_count === 1
                                  ? "person"
                                  : "persons"}
                              </span>

                              <span>
                                Owner:{" "}
                                <strong className="font-medium text-slate-700">
                                  {ownerName}
                                </strong>
                              </span>
                              <span>Category: <strong className="font-medium text-slate-700">{family.relationship_category ?? "Others"}</strong></span>
                              {(family.arrival_date || family.arrival_time || family.departure_date || family.departure_time || family.arrival_point || family.departure_point) && <span>Travel: <strong className="font-medium text-slate-700">{family.arrival_mode || "Mode not set"} · Arrive {family.arrival_date || "—"} {family.arrival_time?.slice(0, 5) || ""} · {family.arrival_point || "Location not set"} · Pickup: {family.pickup_required ? "Yes" : "No"} · Depart {family.departure_date || "—"} {family.departure_time?.slice(0, 5) || ""} · {family.departure_point || "Location not set"} · Drop: {family.drop_required ? "Yes" : "No"}</strong></span>}
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-col items-end gap-1 text-xs font-semibold">
                            <span className="text-green-700">{family.confirmed_count} confirmed</span>
                            <span className="text-amber-700">{family.pending_count} pending</span>
                            <span className="text-red-700">{family.declined_count} declined</span>

                            <span className="text-slate-400">→</span>
                          </div>
                        </div>

                        {family.notes && (
                          <div className="mt-4 border-t border-slate-100 pt-3 text-sm text-slate-500">
                            {family.notes}
                          </div>
                        )}
                      </Link>
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3">
                        <span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${allocatedFamilyIds.has(family.id) ? "bg-green-100 text-green-700" : family.room_required ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-600"}`}>
                          {allocatedFamilyIds.has(family.id) ? "Room Allocated" : family.room_required ? "Room Not Allocated" : "Room Not Required"}
                        </span>
                        {family.room_required && family.confirmed_count > 0 && (
                          <Link href={`/accommodation/allocations?guestType=family&guestId=${encodeURIComponent(family.id)}&returnTo=guests`} className="text-xs font-semibold text-blue-700 underline underline-offset-2">{allocatedFamilyIds.has(family.id) ? "Add Stay" : "Allocate Room"}</Link>
                        )}
                        {!allocatedFamilyIds.has(family.id) && (
                          <button type="button" onClick={() => updateRoomRequirement("family", family.id, !family.room_required)} className="text-xs font-medium text-slate-600 underline underline-offset-2 hover:text-slate-900">
                            {family.room_required ? "Mark Room Not Required" : "Mark Room Required"}
                          </button>
                        )}
                        {reminderCheckbox("family", family.id, family.family_name, family.reminder_required)}
                      </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {visibleIndividuals.length > 0 && (
              <section>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-slate-900">
                    Direct Guests
                  </h2>
                  <span className="text-sm text-slate-500">
                    {visibleIndividuals.length} guests
                  </span>
                </div>

                <div className="space-y-4">
                  {visibleIndividuals.map((guest) => {
                    const ownerName = guest.guest_owner_id
                      ? (ownerMap.get(guest.guest_owner_id) ?? "Unassigned")
                      : "Unassigned";

                    return (
                      <div
                        key={guest.id}
                        className="rounded-xl bg-white p-5 shadow-sm"
                      >
                        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-lg font-semibold text-slate-900">
                                {guest.full_name}
                              </h3>
                              {(roomAssignments[`guest:${guest.id}`] ?? []).map(stay => (
                                <span key={stay.hotelName+stay.roomNumber+stay.checkIn+stay.checkOut} className="rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">
                                  {stay.hotelName} · Room {stay.roomNumber} · {stay.checkIn} – {stay.checkOut}
                                </span>
                              ))}

                              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                                Individual
                              </span>
                            </div>

                            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-500">
                              <span>
                                Owner:{" "}
                                <strong className="font-medium text-slate-700">
                                  {ownerName}
                                </strong>
                              </span>

                              <span>Category: <strong className="font-medium text-slate-700">{guest.relationship_category ?? "Others"}</strong></span>
                              {(guest.arrival_date || guest.arrival_time || guest.departure_date || guest.departure_time || guest.arrival_point || guest.departure_point) && <span>Travel: <strong className="font-medium text-slate-700">{guest.arrival_mode || "Mode not set"} · Arrive {guest.arrival_date || "—"} {guest.arrival_time?.slice(0, 5) || ""} · {guest.arrival_point || "Location not set"} · Pickup: {guest.pickup_required ? "Yes" : "No"} · Depart {guest.departure_date || "—"} {guest.departure_time?.slice(0, 5) || ""} · {guest.departure_point || "Location not set"} · Drop: {guest.drop_required ? "Yes" : "No"}</strong></span>}

                              <span>1 person</span>
                            </div>
                          </div>

                          <div className="relative flex items-center gap-3">
                            <span
                              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                                guest.rsvp_status === "confirmed"
                                  ? "bg-green-100 text-green-700"
                                  : guest.rsvp_status === "declined"
                                    ? "bg-red-100 text-red-700"
                                    : "bg-amber-100 text-amber-700"
                              }`}
                            >
                              {guest.rsvp_status === "confirmed"
                                ? "Confirmed"
                                : guest.rsvp_status === "declined"
                                  ? "Declined"
                                  : "Pending"}
                            </span>

                            <button
                              type="button"
                              onClick={() =>
                                setOpenIndividualMenu(
                                  openIndividualMenu === guest.id
                                    ? null
                                    : guest.id,
                                )
                              }
                              className="flex h-9 w-9 items-center justify-center rounded-lg text-lg font-bold text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                              aria-label={`Actions for ${guest.full_name}`}
                            >
                              ⋮
                            </button>

                            {openIndividualMenu === guest.id && (
                              <div className="absolute right-0 top-11 z-20 w-36 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingIndividual(guest);
                                    setOpenIndividualMenu(null);
                                  }}
                                  className="block w-full px-4 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  Edit Guest
                                </button>

                                <button
                                  type="button"
                                  onClick={() => deleteIndividualGuest(guest)}
                                  className="block w-full px-4 py-2 text-left text-sm font-medium text-red-600 hover:bg-red-50"
                                >
                                  Delete Guest
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        {guest.notes && (
                          <div className="mt-4 border-t border-slate-100 pt-3 text-sm text-slate-500">
                            {guest.notes}
                          </div>
                        )}
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                          <span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${allocatedGuestIds.has(guest.id) ? "bg-green-100 text-green-700" : guest.room_required ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-600"}`}>
                            {allocatedGuestIds.has(guest.id) ? "Room Allocated" : guest.room_required ? "Room Not Allocated" : "Room Not Required"}
                          </span>
                          {guest.room_required && guest.rsvp_status === "confirmed" && (
                            <Link href={`/accommodation/allocations?guestType=guest&guestId=${encodeURIComponent(guest.id)}&returnTo=guests`} className="text-xs font-semibold text-blue-700 underline underline-offset-2">{allocatedGuestIds.has(guest.id) ? "Add Stay" : "Allocate Room"}</Link>
                          )}
                          {!allocatedGuestIds.has(guest.id) && (
                            <button type="button" onClick={() => updateRoomRequirement("guest", guest.id, !guest.room_required)} className="text-xs font-medium text-slate-600 underline underline-offset-2 hover:text-slate-900">
                              {guest.room_required ? "Mark Room Not Required" : "Mark Room Required"}
                            </button>
                          )}
                          {reminderCheckbox("guest", guest.id, guest.full_name, guest.reminder_required)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {visibleSharedRoomGroups.length === 0 &&
              visibleFamilies.length === 0 &&
              visibleIndividuals.length === 0 && (
                <div className="rounded-xl bg-white p-10 text-center shadow-sm">
                  <p className="font-medium text-slate-700">No guests found</p>
                  <p className="mt-1 text-sm text-slate-500">
                    Try changing your search or filter.
                  </p>
                </div>
              )}
          </div>
        )}
      </div>

      {showAddGuest && (
        <AddGuestModal
          owners={familyMembers}
          weddingId={weddingId}
          onClose={() => setShowAddGuest(false)}
          onSaved={() => setRefreshGuests((value) => value + 1)}
        />
      )}

      {editingIndividual && (
        <EditIndividualGuestModal
          guest={editingIndividual}
          owners={familyMembers}
          onClose={() => setEditingIndividual(null)}
          onSaved={() => setRefreshGuests((value) => value + 1)}
        />
      )}
    </main>
  );
}
