import Link from "next/link";
import { notFound } from "next/navigation";
import { supabase } from "@/lib/supabase";
import GuestFamilyActions from "./GuestFamilyActions";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function GuestFamilyPage({ params }: PageProps) {
  const { id } = await params;

  const [familyResult, ownersResult] = await Promise.all([
    supabase.from("guest_families").select("*").eq("id", id).single(),

    supabase
      .from("family_members")
      .select("id, name")
      .eq("active", true)
      .order("display_order", { ascending: true }),
  ]);

  if (familyResult.error || !familyResult.data) {
    notFound();
  }

  const family = familyResult.data;

  const owner =
    ownersResult.data?.find((member) => member.id === family.guest_owner_id) ??
    null;

  return (
    <main className="min-h-screen bg-slate-50 p-6 md:p-8">
      <div className="mx-auto max-w-4xl">
        {/* Back */}
        <Link
          href="/guests"
          className="mb-6 inline-flex items-center text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          ← Back to Guest Directory
        </Link>

        {/* Header */}
        <div className="mb-6 rounded-2xl bg-white p-6 shadow-sm md:p-8">
          <div className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-3xl font-bold text-slate-900">
                  {family.family_name}
                </h1>
              </div>
            </div>

            <div
              className={`inline-flex w-fit rounded-full px-4 py-2 text-sm font-semibold ${
                family.rsvp_status === "confirmed"
                  ? "bg-green-100 text-green-700"
                  : family.rsvp_status === "declined"
                    ? "bg-red-100 text-red-700"
                    : "bg-amber-100 text-amber-700"
              }`}
            >
              {family.rsvp_status === "confirmed"
                ? "Confirmed"
                : family.rsvp_status === "declined"
                  ? "Declined"
                  : family.rsvp_status === "partial"
                    ? "Partially Confirmed"
                    : "Pending RSVP"}
            </div>
          </div>
        </div>

        {/* Family summary */}
        <section className="mb-6 rounded-2xl bg-white p-6 shadow-sm md:p-8">
          <h2 className="mb-5 text-lg font-semibold text-slate-900">
            Family Details
          </h2>

          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <p className="text-sm text-slate-500">Number of Persons</p>
              <p className="mt-1 text-xl font-bold text-slate-900">
                {family.guest_count}{" "}
                {family.guest_count === 1 ? "person" : "persons"}
              </p>
            </div>

            <div>
              <p className="text-sm text-slate-500">Owner</p>
              <p className="mt-1 font-medium text-slate-900">
                {owner?.name || "Unassigned"}
              </p>
            </div>

            <div>
              <p className="text-sm text-slate-500">Relationship Category</p>
              <p className="mt-1 font-medium text-slate-900">{family.relationship_category ?? "Others"}</p>
            </div>
            <div>
              <p className="text-sm text-slate-500">Confirmed</p>
              <p className="mt-1 font-semibold text-green-700">{family.confirmed_count}</p>
            </div>
            <div>
              <p className="text-sm text-slate-500">Pending</p>
              <p className="mt-1 font-semibold text-amber-700">{family.pending_count}</p>
            </div>
            <div>
              <p className="text-sm text-slate-500">Declined</p>
              <p className="mt-1 font-semibold text-red-700">{family.declined_count}</p>
            </div>
          </div>
        </section>

        <section className="mb-6 rounded-2xl bg-white p-6 shadow-sm md:p-8">
          <h2 className="mb-5 text-lg font-semibold text-slate-900">Travel & Arrival Details</h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <div><p className="text-sm text-slate-500">Mode of Arrival</p><p className="mt-1 font-medium text-slate-900">{family.arrival_mode || "Not specified"}</p></div>
            <div><p className="text-sm text-slate-500">Arrival Date</p><p className="mt-1 font-medium text-slate-900">{family.arrival_date || "Not specified"}</p></div>
            <div><p className="text-sm text-slate-500">Arrival Time</p><p className="mt-1 font-medium text-slate-900">{family.arrival_time ? String(family.arrival_time).slice(0, 5) : "Not specified"}</p></div>
            <div><p className="text-sm text-slate-500">Departure Date</p><p className="mt-1 font-medium text-slate-900">{family.departure_date || "Not specified"}</p></div>
            <div><p className="text-sm text-slate-500">Departure Time</p><p className="mt-1 font-medium text-slate-900">{family.departure_time ? String(family.departure_time).slice(0, 5) : "Not specified"}</p></div>
            <div><p className="text-sm text-slate-500">Arrival Airport / Station / Location</p><p className="mt-1 font-medium text-slate-900">{family.arrival_point || "Not specified"}</p></div>
            <div><p className="text-sm text-slate-500">Flight / Train Number</p><p className="mt-1 font-medium text-slate-900">{family.arrival_transport_number || "Not specified"}</p></div>
            <div><p className="text-sm text-slate-500">Pickup Required</p><p className="mt-1 font-medium text-slate-900">{family.pickup_required ? "Yes" : "No"}</p></div>
            <div><p className="text-sm text-slate-500">Departure Airport / Station / Location</p><p className="mt-1 font-medium text-slate-900">{family.departure_point || "Not specified"}</p></div>
            <div><p className="text-sm text-slate-500">Departure Flight / Train Number</p><p className="mt-1 font-medium text-slate-900">{family.departure_transport_number || "Not specified"}</p></div>
            <div><p className="text-sm text-slate-500">Drop Required</p><p className="mt-1 font-medium text-slate-900">{family.drop_required ? "Yes" : "No"}</p></div>
          </div>
          <p className="mt-3 text-xs text-slate-500">These details apply to the entire family invitation.</p>
        </section>

        {/* Notes */}
        {family.notes && (
          <section className="mb-6 rounded-2xl bg-white p-6 shadow-sm md:p-8">
            <h2 className="mb-3 text-lg font-semibold text-slate-900">Notes</h2>

            <p className="whitespace-pre-wrap text-sm leading-6 text-slate-600">
              {family.notes}
            </p>
          </section>
        )}

        {/* Actions */}
        <GuestFamilyActions
          family={{
            id: family.id,
            family_name: family.family_name,
            guest_count: family.guest_count,
            confirmed_count: family.confirmed_count,
            pending_count: family.pending_count,
            declined_count: family.declined_count,
            guest_owner_id: family.guest_owner_id,
            rsvp_status: family.rsvp_status,
            relationship_category: family.relationship_category ?? "Others",
            notes: family.notes,
            arrival_mode: family.arrival_mode,
            arrival_date: family.arrival_date,
            arrival_time: family.arrival_time,
            departure_date: family.departure_date,
            departure_time: family.departure_time,
            arrival_point: family.arrival_point,
            arrival_transport_number: family.arrival_transport_number,
            pickup_required: family.pickup_required,
            departure_point: family.departure_point,
            departure_transport_number: family.departure_transport_number,
            drop_required: family.drop_required,
          }}
          owners={ownersResult.data ?? []}
        />
      </div>
    </main>
  );
}
