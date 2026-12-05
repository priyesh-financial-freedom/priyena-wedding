"use client";

import { FormEvent, useState } from "react";
import { supabase } from "@/lib/supabase";

type Owner = {
  id: string;
  name: string;
};

type Guest = {
  id: string;
  full_name: string;
  rsvp_status: string;
  relationship_category: string;
  notes: string | null;
  guest_owner_id: string | null;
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
  guest: Guest;
  owners: Owner[];
  onClose: () => void;
  onSaved: () => void;
};

export default function EditIndividualGuestModal({
  guest,
  owners,
  onClose,
  onSaved,
}: Props) {
  const [fullName, setFullName] = useState(guest.full_name);
  const [ownerId, setOwnerId] = useState(guest.guest_owner_id ?? "");
  const [rsvpStatus, setRsvpStatus] = useState(guest.rsvp_status ?? "pending");
  const [relationshipCategory, setRelationshipCategory] = useState(guest.relationship_category ?? "Others");
  const [notes, setNotes] = useState(guest.notes ?? "");
  const [arrivalMode, setArrivalMode] = useState(guest.arrival_mode ?? "");
  const [arrivalDate, setArrivalDate] = useState(guest.arrival_date ?? "");
  const [arrivalTime, setArrivalTime] = useState(guest.arrival_time?.slice(0, 5) ?? "");
  const [departureDate, setDepartureDate] = useState(guest.departure_date ?? "");
  const [departureTime, setDepartureTime] = useState(guest.departure_time?.slice(0, 5) ?? "");
  const [arrivalPoint, setArrivalPoint] = useState(guest.arrival_point ?? "");
  const [arrivalTransportNumber, setArrivalTransportNumber] = useState(guest.arrival_transport_number ?? "");
  const [pickupRequired, setPickupRequired] = useState(guest.pickup_required ?? false);
  const [departurePoint, setDeparturePoint] = useState(guest.departure_point ?? "");
  const [departureTransportNumber, setDepartureTransportNumber] = useState(guest.departure_transport_number ?? "");
  const [dropRequired, setDropRequired] = useState(guest.drop_required ?? false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!fullName.trim()) {
      setError("Please enter the guest name.");
      return;
    }

    setSaving(true);
    setError("");

    const { error: updateError } = await supabase
      .from("guests")
      .update({
        full_name: fullName.trim(),
        guest_owner_id: ownerId || null,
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
      .eq("id", guest.id)
      .is("guest_family_id", null);

    if (updateError) {
      console.error("Error updating individual guest:", updateError);
      setError("Could not save the guest. Please try again.");
      setSaving(false);
      return;
    }

    onSaved();
    setSaving(false);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">
              Edit Individual Guest
            </h2>
            <p className="mt-1 text-sm text-slate-500">Update guest details</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-2xl leading-none text-slate-400 hover:text-slate-700"
            aria-label="Close"
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 px-6 py-6">
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">
              Full Name
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"
              autoFocus
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">
              Owner
            </label>
            <select
              value={ownerId}
              onChange={(event) => setOwnerId(event.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"
            >
              <option value="">Unassigned</option>
              {owners.map((owner) => (
                <option key={owner.id} value={owner.id}>
                  {owner.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Relationship Category</label>
            <select value={relationshipCategory} onChange={(event) => setRelationshipCategory(event.target.value)} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm">
              <option value="Family">Family</option><option value="Friends">Friends</option><option value="Relatives">Relatives</option><option value="Business Acquaintances">Business Acquaintances</option><option value="Others">Others</option>
            </select>
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">
              RSVP
            </label>
            <select
              value={rsvpStatus}
              onChange={(event) => setRsvpStatus(event.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"
            >
              <option value="pending">Pending</option>
              <option value="confirmed">Confirmed</option>
              <option value="declined">Declined</option>
            </select>
          </div>

          <div className="rounded-xl border border-slate-200 p-4">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">Travel & Arrival Details</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="mb-2 block text-sm font-medium text-slate-700">Mode of Arrival</label><select value={arrivalMode} onChange={(e) => setArrivalMode(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"><option value="">Not specified</option><option value="Road">Road</option><option value="Train">Train</option><option value="Flight">Flight</option></select></div>
              <div><label className="mb-2 block text-sm font-medium text-slate-700">Arrival Date</label><input type="date" value={arrivalDate} onChange={(e) => setArrivalDate(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"/></div>
              <div><label className="mb-2 block text-sm font-medium text-slate-700">Arrival Time</label><input type="time" value={arrivalTime} onChange={(e) => setArrivalTime(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"/></div>
              <div><label className="mb-2 block text-sm font-medium text-slate-700">Departure Date</label><input type="date" value={departureDate} onChange={(e) => setDepartureDate(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"/></div>
              <div><label className="mb-2 block text-sm font-medium text-slate-700">Departure Time</label><input type="time" value={departureTime} onChange={(e) => setDepartureTime(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"/></div>
            <div><label className="mb-2 block text-sm font-medium text-slate-700">Arrival Airport / Railway Station / Location</label><input type="text" value={arrivalPoint} onChange={(e) => setArrivalPoint(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"/></div>
            <div><label className="mb-2 block text-sm font-medium text-slate-700">Flight / Train Number</label><input type="text" value={arrivalTransportNumber} onChange={(e) => setArrivalTransportNumber(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"/></div>
            <div><label className="mb-2 block text-sm font-medium text-slate-700">Pickup Required?</label><select value={pickupRequired ? "yes" : "no"} onChange={(e) => setPickupRequired(e.target.value === "yes")} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"><option value="no">No</option><option value="yes">Yes</option></select></div>
            <div><label className="mb-2 block text-sm font-medium text-slate-700">Departure Airport / Railway Station / Location</label><input type="text" value={departurePoint} onChange={(e) => setDeparturePoint(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"/></div>
            <div><label className="mb-2 block text-sm font-medium text-slate-700">Departure Flight / Train Number</label><input type="text" value={departureTransportNumber} onChange={(e) => setDepartureTransportNumber(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"/></div>
            <div><label className="mb-2 block text-sm font-medium text-slate-700">Drop Required?</label><select value={dropRequired ? "yes" : "no"} onChange={(e) => setDropRequired(e.target.value === "yes")} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"><option value="no">No</option><option value="yes">Yes</option></select></div>

            </div>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">
              Notes
            </label>
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
              placeholder="Optional notes"
              className="w-full resize-none rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"
            />
          </div>

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-3 border-t border-slate-100 pt-5">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-lg px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-60"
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
      </div>
    </div>
  );
}
