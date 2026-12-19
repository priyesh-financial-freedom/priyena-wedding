"use client";

import { useState } from "react";

type Attendee = {
  name: string;
  persons: number;
  detail: string;
};

export default function AttendingSummary({
  count,
  attendees,
}: {
  count: number;
  attendees: Attendee[];
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`View ${count} attending persons`}
        className="rounded-lg bg-green-100 p-4 text-center transition hover:bg-green-200 focus:outline-none focus:ring-2 focus:ring-green-500"
      >
        <div className="text-2xl font-bold text-green-800">{count}</div>
        <div className="text-xs font-medium text-green-700">Attending</div>
        <div className="mt-1 text-[11px] text-green-700 underline">View list</div>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4"
          onClick={() => setOpen(false)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="attending-list-title"
            className="max-h-[85vh] w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b px-5 py-4">
              <div>
                <h2 id="attending-list-title" className="text-xl font-bold text-slate-900">
                  Attending guests
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {count} persons across {attendees.length} {attendees.length === 1 ? "entry" : "entries"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2 text-xl text-slate-500 hover:bg-slate-100"
                aria-label="Close attending list"
              >
                ×
              </button>
            </div>
            <div className="max-h-[calc(85vh-88px)] overflow-y-auto p-5">
              {attendees.length ? (
                <ol className="divide-y divide-slate-100">
                  {attendees.map((attendee, index) => (
                    <li key={`${attendee.name}-${index}`} className="flex items-center justify-between gap-4 py-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900">{attendee.name}</div>
                        <div className="text-xs text-slate-500">{attendee.detail}</div>
                      </div>
                      <span className="shrink-0 rounded-full bg-green-50 px-3 py-1 text-sm font-semibold text-green-800">
                        {attendee.persons} {attendee.persons === 1 ? "person" : "persons"}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="py-8 text-center text-sm text-slate-500">No guests marked as attending yet.</p>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
