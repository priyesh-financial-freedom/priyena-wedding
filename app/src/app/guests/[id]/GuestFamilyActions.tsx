"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Owner = {
  id: string;
  name: string;
};

type Family = {
  id: string;
  family_name: string;
  guest_count: number;
  guest_owner_id: string;
  rsvp_status: string;
  relationship_category: string;
  notes: string | null;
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

type Props = {
  family: Family;
  owners: Owner[];
};

export default function GuestFamilyActions({ family, owners }: Props) {
  const router = useRouter();

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [familyName, setFamilyName] = useState(family.family_name);
  const [guestCount, setGuestCount] = useState(String(family.guest_count ?? 1));
  const [ownerId, setOwnerId] = useState(family.guest_owner_id);
  const [rsvpStatus, setRsvpStatus] = useState(family.rsvp_status);
  const [relationshipCategory, setRelationshipCategory] = useState(family.relationship_category ?? "Others");
  const [notes, setNotes] = useState(family.notes ?? "");
  const [arrivalMode, setArrivalMode] = useState(family.arrival_mode ?? "");
  const [arrivalDate, setArrivalDate] = useState(family.arrival_date ?? "");
  const [arrivalTime, setArrivalTime] = useState(family.arrival_time?.slice(0, 5) ?? "");
  const [departureDate, setDepartureDate] = useState(family.departure_date ?? "");
  const [departureTime, setDepartureTime] = useState(family.departure_time?.slice(0, 5) ?? "");
  const [arrivalPoint, setArrivalPoint] = useState(family.arrival_point ?? "");
  const [arrivalTransportNumber, setArrivalTransportNumber] = useState(family.arrival_transport_number ?? "");
  const [pickupRequired, setPickupRequired] = useState(family.pickup_required ?? false);
  const [departurePoint, setDeparturePoint] = useState(family.departure_point ?? "");
  const [departureTransportNumber, setDepartureTransportNumber] = useState(family.departure_transport_number ?? "");
  const [dropRequired, setDropRequired] = useState(family.drop_required ?? false);

  function inputClass() {
    return "w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100";
  }

  function labelClass() {
    return "mb-1.5 block text-sm font-medium text-slate-700";
  }

  async function saveFamily(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const count = Number(guestCount);

    if (!familyName.trim()) {
      setError("Family name is required.");
      return;
    }

    if (!Number.isInteger(count) || count < 1) {
      setError("Number of persons must be at least 1.");
      return;
    }

    if (!ownerId) {
      setError("Please select an owner.");
      return;
    }

    setSaving(true);

    const { error: updateError } = await supabase
      .from("guest_families")
      .update({
        family_name: familyName.trim(),
        guest_count: count,
        guest_owner_id: ownerId,
        rsvp_status: rsvpStatus,
        relationship_category: relationshipCategory,
        arrival_mode: arrivalMode || null,
        arrival_date: arrivalDate || null,
        arrival_time: arrivalTime || null,
        departure_date: departureDate || null,
        departure_time: departureTime || null,
        arrival_point: arrivalPoint.trim() || null,
        arrival_transport_number: arrivalTransportNumber.trim() || null,
        pickup_required: pickupRequired,
        departure_point: departurePoint.trim() || null,
        departure_transport_number: departureTransportNumber.trim() || null,
        drop_required: dropRequired,
        notes: notes.trim() || null,
      })
      .eq("id", family.id);

    if (updateError) {
      console.error(updateError);
      setError(updateError.message);
      setSaving(false);
      return;
    }

    setEditing(false);
    setSaving(false);
    router.refresh();
  }

  async function updateRsvp(status: string) {
    setError("");

    const { error: updateError } = await supabase
      .from("guest_families")
      .update({ rsvp_status: status })
      .eq("id", family.id);

    if (updateError) {
      console.error(updateError);
      setError(updateError.message);
      return;
    }

    router.refresh();
  }

  async function deleteFamily() {
    const confirmed = window.confirm(
      `Delete ${family.family_name}?\n\nThis will permanently delete this family invitation and any guest records associated with it.`,
    );

    if (!confirmed) {
      return;
    }

    setError("");

    const { error: deleteError } = await supabase
      .from("guest_families")
      .delete()
      .eq("id", family.id);

    if (deleteError) {
      console.error(deleteError);
      setError(deleteError.message);
      return;
    }

    router.push("/guests");
    router.refresh();
  }

  if (editing) {
    return (
      <section className="rounded-2xl bg-white p-6 shadow-sm md:p-8">
        <div className="mb-6">
          <h2 className="text-lg font-semibold text-slate-900">Edit Family</h2>
          <p className="mt-1 text-sm text-slate-500">
            Update the family invitation details.
          </p>
        </div>

        {error && (
          <div className="mb-5 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={saveFamily} className="space-y-5">
          <div>
            <label className={labelClass()}>Family Name *</label>
            <input
              value={familyName}
              onChange={(e) => setFamilyName(e.target.value)}
              className={inputClass()}
              required
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className={labelClass()}>Number of Persons *</label>
              <input
                type="number"
                min="1"
                value={guestCount}
                onChange={(e) => setGuestCount(e.target.value)}
                className={inputClass()}
                required
              />
            </div>

            <div>
              <label className={labelClass()}>Owner *</label>
              <select
                value={ownerId}
                onChange={(e) => setOwnerId(e.target.value)}
                className={inputClass()}
                required
              >
                <option value="">Select owner</option>
                {owners.map((owner) => (
                  <option key={owner.id} value={owner.id}>
                    {owner.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className={labelClass()}>Relationship Category</label>
            <select value={relationshipCategory} onChange={(e) => setRelationshipCategory(e.target.value)} className={inputClass()}>
              <option value="Family">Family</option><option value="Friends">Friends</option><option value="Relatives">Relatives</option><option value="Business Acquaintances">Business Acquaintances</option><option value="Others">Others</option>
            </select>
          </div>
          <div>
            <label className={labelClass()}>RSVP</label>
            <select
              value={rsvpStatus}
              onChange={(e) => setRsvpStatus(e.target.value)}
              className={inputClass()}
            >
              <option value="pending">Pending</option>
              <option value="confirmed">Confirmed</option>
              <option value="declined">Declined</option>
            </select>
          </div>

          <div className="rounded-xl border border-slate-200 p-4">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">Travel & Arrival Details</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className={labelClass()}>Mode of Arrival</label><select value={arrivalMode} onChange={(e) => setArrivalMode(e.target.value)} className={inputClass()}><option value="">Not specified</option><option value="Road">Road</option><option value="Train">Train</option><option value="Flight">Flight</option></select></div>
              <div><label className={labelClass()}>Arrival Date</label><input type="date" value={arrivalDate} onChange={(e) => setArrivalDate(e.target.value)} className={inputClass()}/></div>
              <div><label className={labelClass()}>Arrival Time</label><input type="time" value={arrivalTime} onChange={(e) => setArrivalTime(e.target.value)} className={inputClass()}/></div>
              <div><label className={labelClass()}>Departure Date</label><input type="date" value={departureDate} onChange={(e) => setDepartureDate(e.target.value)} className={inputClass()}/></div>
              <div><label className={labelClass()}>Departure Time</label><input type="time" value={departureTime} onChange={(e) => setDepartureTime(e.target.value)} className={inputClass()}/></div>
              <div><label className={labelClass()}>Arrival Airport / Railway Station / Location</label><input type="text" value={arrivalPoint} onChange={(e) => setArrivalPoint(e.target.value)} className={inputClass()}/></div>
              <div><label className={labelClass()}>Flight / Train Number</label><input type="text" value={arrivalTransportNumber} onChange={(e) => setArrivalTransportNumber(e.target.value)} className={inputClass()}/></div>
              <div><label className={labelClass()}>Pickup Required?</label><select value={pickupRequired ? "yes" : "no"} onChange={(e) => setPickupRequired(e.target.value === "yes")} className={inputClass()}><option value="no">No</option><option value="yes">Yes</option></select></div>
              <div><label className={labelClass()}>Departure Airport / Railway Station / Location</label><input type="text" value={departurePoint} onChange={(e) => setDeparturePoint(e.target.value)} className={inputClass()}/></div>
              <div><label className={labelClass()}>Departure Flight / Train Number</label><input type="text" value={departureTransportNumber} onChange={(e) => setDepartureTransportNumber(e.target.value)} className={inputClass()}/></div>
              <div><label className={labelClass()}>Drop Required?</label><select value={dropRequired ? "yes" : "no"} onChange={(e) => setDropRequired(e.target.value === "yes")} className={inputClass()}><option value="no">No</option><option value="yes">Yes</option></select></div>

            </div>
            <p className="mt-2 text-xs text-slate-500">These details apply to everyone in this family invitation.</p>
          </div>

          <div>
            <label className={labelClass()}>Notes</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={4}
              className={inputClass()}
            />
          </div>

          <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-5">
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setError("");
              }}
              className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </section>
    );
  }

  return (
    <section className="rounded-2xl bg-white p-6 shadow-sm md:p-8">
      <div className="mb-6">
        <h2 className="text-lg font-semibold text-slate-900">Family Actions</h2>
        <p className="mt-1 text-sm text-slate-500">
          Manage this family invitation.
        </p>
      </div>

      {error && (
        <div className="mb-5 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="mb-6">
        <p className="mb-2 text-sm font-medium text-slate-700">Change RSVP</p>

        <div className="flex flex-wrap gap-2">
          {[
            ["pending", "Pending"],
            ["confirmed", "Confirmed"],
            ["declined", "Declined"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => updateRsvp(value)}
              className={`rounded-lg px-4 py-2.5 text-sm font-medium transition ${
                family.rsvp_status === value
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-3 border-t border-slate-100 pt-6">
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
        >
          Edit Family
        </button>

        <button
          type="button"
          onClick={deleteFamily}
          className="rounded-lg border border-red-200 px-5 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50"
        >
          Delete Family
        </button>
      </div>
    </section>
  );
}
