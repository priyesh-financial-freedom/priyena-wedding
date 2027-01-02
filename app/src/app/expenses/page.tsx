"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/lib/supabase";
import DateInput from "@/components/DateInput";
import { formatDate } from "@/lib/dateUtils";

type Category = { id: string; name: string; display_order: number; active: boolean };
type EventOption = { id: string; name: string; display_order: number };
type Expense = {
  id: string; description: string; category_id: string; event_id: string;
  budget_amount: number; vendor_name: string | null; notes: string | null;
  expected_payment_date: string | null;
};
type Payment = {
  id: string; budget_item_id: string | null; category_id: string | null;
  payment_amount: number; payment_date: string | null; notes: string | null;
  paid_by: string | null; created_at: string;
};

const money = (value: number) => "₹" + Math.round(value).toLocaleString("en-IN");
const field = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm";

export default function ExpensesPage() {
  const [weddingId, setWeddingId] = useState("");
  const [categories, setCategories] = useState<Category[]>([]);
  const [events, setEvents] = useState<EventOption[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const expenseFormRef = useRef<HTMLElement | null>(null);
  const [activeExpenseTab, setActiveExpenseTab] = useState<"pending" | "done">("pending");
  const [editingId, setEditingId] = useState("");
  const [paymentFor, setPaymentFor] = useState("");
  const paymentFormRef = useRef<HTMLElement | null>(null);
  const paymentSavingRef = useRef(false);
  const [paymentError, setPaymentError] = useState("");
  const [editingPaymentId, setEditingPaymentId] = useState("");
  const [deletingPaymentId, setDeletingPaymentId] = useState("");
  const [paymentNotice, setPaymentNotice] = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [eventId, setEventId] = useState("");
  const [estimatedAmount, setEstimatedAmount] = useState("");
  const [vendor, setVendor] = useState("");
  const [remarks, setRemarks] = useState("");
  const [expectedDate, setExpectedDate] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [paidBy, setPaidBy] = useState("");
  const [paymentNotes, setPaymentNotes] = useState("");

  async function loadData() {
    setLoading(true); setError("");
    const { data: wedding, error: weddingError } = await supabase.from("weddings")
      .select("id").eq("name", "Priyena Wedding").maybeSingle();
    if (weddingError || !wedding) {
      setError("Wedding information could not be loaded."); setLoading(false); return;
    }
    setWeddingId(wedding.id);
    const [cat, ev, exp, pay] = await Promise.all([
      supabase.from("budget_categories").select("id,name,display_order,active")
        .eq("wedding_id", wedding.id).order("display_order"),
      supabase.from("wedding_events").select("id,name,display_order")
        .eq("wedding_id", wedding.id).eq("active", true).order("display_order"),
      supabase.from("budget_items")
        .select("id,description,category_id,event_id,budget_amount,vendor_name,notes,expected_payment_date")
        .eq("wedding_id", wedding.id).order("created_at"),
      supabase.from("budget_payments")
        .select("id,budget_item_id,category_id,payment_amount,payment_date,notes,paid_by,created_at")
        .order("payment_date", { ascending: false }).order("created_at", { ascending: false }),
    ]);
    const failure = cat.error || ev.error || exp.error || pay.error;
    if (failure) setError(failure.message);
    setCategories(cat.data ?? []); setEvents(ev.data ?? []);
    setExpenses((exp.data ?? []) as Expense[]); setPayments((pay.data ?? []) as Payment[]);
    if (!eventId && ev.data?.[0]) setEventId(ev.data[0].id);
    if (!categoryId && cat.data?.[0]) setCategoryId(cat.data[0].id);
    setLoading(false);
  }

  useEffect(() => { void loadData(); }, []);

  useEffect(() => {
    if (showExpenseForm && editingId) {
      expenseFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [showExpenseForm, editingId]);

  useEffect(() => {
    if (paymentFor || editingPaymentId || deletingPaymentId) {
      paymentFormRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [paymentFor, editingPaymentId, deletingPaymentId, activeExpenseTab]);

  const paidByExpense = useMemo(() => {
    const totals = new Map<string, number>();
    payments.forEach(p => {
      if (p.budget_item_id) totals.set(p.budget_item_id, (totals.get(p.budget_item_id) ?? 0) + Number(p.payment_amount || 0));
    });
    return totals;
  }, [payments]);

  const standalonePayments = payments.filter(p => !p.budget_item_id);
  const totalSpent = payments.reduce((s, p) => s + Number(p.payment_amount || 0), 0);
  const totalPending = expenses.reduce((s, e) => s + Math.max(0, Number(e.budget_amount || 0) - (paidByExpense.get(e.id) ?? 0)), 0);
  const overall = totalSpent + totalPending;
  const categorySummary = categories.map(c => {
    const itemIds = new Set(expenses.filter(e => e.category_id === c.id).map(e => e.id));
    const paid = payments.filter(p => p.category_id === c.id || (p.budget_item_id && itemIds.has(p.budget_item_id)))
      .reduce((s,p) => s + Number(p.payment_amount || 0), 0);
    const pending = expenses.filter(e => e.category_id === c.id)
      .reduce((s,e) => s + Math.max(0, Number(e.budget_amount || 0) - (paidByExpense.get(e.id) ?? 0)), 0);
    return { ...c, paid, pending };
  }).filter(c => c.paid || c.pending || c.active);

  function clearExpenseForm() {
    setDescription(""); setEstimatedAmount(""); setVendor(""); setRemarks(""); setExpectedDate("");
    setEditingId(""); setShowExpenseForm(false); setError("");
  }
  function startEdit(e: Expense) {
    setEditingId(e.id); setDescription(e.description); setCategoryId(e.category_id);
    setEventId(e.event_id); setEstimatedAmount(String(e.budget_amount));
    setVendor(e.vendor_name ?? ""); setRemarks(e.notes ?? "");
    setExpectedDate(e.expected_payment_date ?? ""); setShowExpenseForm(true);
  }
  async function saveExpense() {
    setError("");
    const amount = Number(estimatedAmount);
    if (!description.trim() || !categoryId || !eventId || !amount || amount <= 0) {
      setError("Enter a description, category, event and valid estimated amount."); return;
    }
    setSaving(true);
    const values = {
      description: description.trim(), category_id: categoryId, event_id: eventId,
      budget_amount: amount, vendor_name: vendor.trim() || null,
      notes: remarks.trim() || null, expected_payment_date: expectedDate || null,
    };
    const result = editingId
      ? await supabase.from("budget_items").update(values).eq("id", editingId)
      : await supabase.from("budget_items").insert({ ...values, wedding_id: weddingId });
    setSaving(false);
    if (result.error) { setError(result.error.message); return; }
    clearExpenseForm(); await loadData();
  }
  function closePayment() {
    setPaymentFor(""); setEditingPaymentId(""); setDeletingPaymentId("");
    setPaymentAmount(""); setPaymentNotes(""); setPaidBy("");
    setPaymentError("");
  }
  function startPayment(id: string) {
    if (saving || paymentSavingRef.current) return;
    if (id === paymentFor) {
      paymentFormRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      return;
    }
    closePayment(); setPaymentNotice("");
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setPaymentFor(id);
  }
  async function addPayment() {
    if (saving || paymentSavingRef.current) return;
    setPaymentError("");
    const amount = Number(paymentAmount);
    const expense = expenses.find(e => e.id === paymentFor);
    if (!expense || !Number.isFinite(amount) || amount <= 0 || !paymentDate) {
      setPaymentError("Enter a valid payment amount and date."); return;
    }
    const alreadyPaid = paidByExpense.get(expense.id) ?? 0;
    if (amount > Math.max(0, Number(expense.budget_amount) - alreadyPaid)) {
      setPaymentError("Payment exceeds the outstanding balance. Increase the estimated amount first if required."); return;
    }
    paymentSavingRef.current = true;
    setSaving(true);
    try {
      const result = await supabase.from("budget_payments").insert({
        budget_item_id: expense.id, category_id: expense.category_id,
        payment_amount: amount, payment_date: paymentDate,
        paid_by: paidBy || null, notes: paymentNotes.trim() || null,
      });
      if (result.error) { setPaymentError(result.error.message); return; }
      closePayment();
      try {
        await loadData();
      } catch {
        setLoading(false);
        setError("Payment was recorded, but the list could not be refreshed. Reload the page before making another payment.");
      }
    } catch {
      setPaymentError("Could not confirm the payment. Check the payment history before retrying.");
    } finally {
      paymentSavingRef.current = false;
      setSaving(false);
    }
  }
  function startPaymentEdit(p: Payment) {
    if (saving || paymentSavingRef.current) return;
    closePayment(); setPaymentNotice("");
    setEditingPaymentId(p.id); setPaymentAmount(String(p.payment_amount));
    setPaymentDate(p.payment_date ?? ""); setPaidBy(p.paid_by ?? "");
    setPaymentNotes(p.notes ?? "");
  }
  function startPaymentDelete(p: Payment) {
    if (saving || paymentSavingRef.current) return;
    closePayment(); setPaymentNotice("");
    setDeletingPaymentId(p.id);
  }
  function finishPaymentChange(p: Payment, replacement: Payment | null) {
    const next = payments.filter(entry => entry.id !== p.id);
    if (replacement) next.push(replacement);
    next.sort((a, b) => {
      if (a.payment_date === null && b.payment_date !== null) return -1;
      if (a.payment_date !== null && b.payment_date === null) return 1;
      return (b.payment_date ?? "").localeCompare(a.payment_date ?? "") ||
        b.created_at.localeCompare(a.created_at);
    });
    setPayments(next);
    const expense = expenses.find(e => e.id === p.budget_item_id);
    if (expense) {
      const paid = next.filter(entry => entry.budget_item_id === expense.id)
        .reduce((sum, entry) => sum + Number(entry.payment_amount || 0), 0);
      setActiveExpenseTab(paid >= Number(expense.budget_amount) ? "done" : "pending");
    }
    closePayment();
    setPaymentNotice(replacement ? "Payment updated. Expense totals have been recalculated." :
      "Payment deleted. Expense totals have been recalculated.");
  }
  async function savePaymentEdit() {
    if (saving || paymentSavingRef.current) return;
    setPaymentError("");
    const p = payments.find(entry => entry.id === editingPaymentId);
    const amount = Number(paymentAmount);
    if (!p || !Number.isFinite(amount) || amount <= 0) {
      setPaymentError("Enter a valid positive payment amount."); return;
    }
    const expense = expenses.find(e => e.id === p.budget_item_id);
    if (expense && amount > Number(p.payment_amount)) {
      const otherPaid = (paidByExpense.get(expense.id) ?? 0) - Number(p.payment_amount);
      if (amount > Math.max(0, Number(expense.budget_amount) - otherPaid)) {
        setPaymentError("Payment exceeds the outstanding balance. Increase the estimated amount first if required.");
        return;
      }
    }
    paymentSavingRef.current = true; setSaving(true);
    try {
      const result = await supabase.from("budget_payments").update({
        payment_amount: amount, payment_date: paymentDate || null,
        paid_by: paidBy || null, notes: paymentNotes.trim() || null,
      }).eq("id", p.id)
        .select("id,budget_item_id,category_id,payment_amount,payment_date,notes,paid_by,created_at").single();
      if (result.error || !result.data) {
        setPaymentError(result.error?.message || "Payment was not updated. Please refresh and try again."); return;
      }
      finishPaymentChange(p, result.data as Payment);
    } catch {
      setPaymentError("Could not confirm the update. Refresh the page before retrying.");
    } finally {
      paymentSavingRef.current = false; setSaving(false);
    }
  }
  async function confirmPaymentDelete() {
    if (saving || paymentSavingRef.current) return;
    setPaymentError("");
    const p = payments.find(entry => entry.id === deletingPaymentId);
    if (!p) { setPaymentError("Payment not found. Please refresh the page."); return; }
    paymentSavingRef.current = true; setSaving(true);
    try {
      const result = await supabase.from("budget_payments").delete().eq("id", p.id).select("id").single();
      if (result.error || result.data?.id !== p.id) {
        setPaymentError(result.error?.message || "Payment was not deleted. Please refresh and try again."); return;
      }
      finishPaymentChange(p, null);
    } catch {
      setPaymentError("Could not confirm the deletion. Refresh the page before retrying.");
    } finally {
      paymentSavingRef.current = false; setSaving(false);
    }
  }
  async function addCategory() {
    if (!newCategory.trim() || !weddingId) return;
    setSaving(true);
    const result = await supabase.from("budget_categories").insert({
      wedding_id: weddingId, name: newCategory.trim(),
      display_order: Math.max(0, ...categories.map(c => c.display_order)) + 1, active: true,
    }).select("id").single();
    setSaving(false);
    if (result.error) { setError(result.error.message); return; }
    setNewCategory(""); await loadData();
    if (result.data?.id) setCategoryId(result.data.id);
  }

  const doneExpenses = expenses.filter(e => Number(e.budget_amount) - (paidByExpense.get(e.id) ?? 0) <= 0);
  const pendingExpenses = expenses.filter(e => Number(e.budget_amount) - (paidByExpense.get(e.id) ?? 0) > 0);

  const paymentPanel = paymentFor ? <section ref={paymentFormRef} aria-label="Record Payment" className="mt-4 scroll-mt-24 rounded-xl border border-[#eadfd5] bg-[#fffaf5] p-4">
          <h2 className="font-semibold">Record Payment — {expenses.find(e=>e.id===paymentFor)?.description}</h2>
          <p className="mt-1 text-sm text-slate-500">Outstanding: {money(Math.max(0, Number(expenses.find(e=>e.id===paymentFor)?.budget_amount || 0) - (paidByExpense.get(paymentFor) ?? 0)))}</p>
          {paymentError && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{paymentError}</p>}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <input className={field} type="number" min="0.01" step="0.01" disabled={saving} aria-label="Payment amount (₹)" placeholder="Payment amount (₹)" value={paymentAmount} onChange={e=>setPaymentAmount(e.target.value)} />
            <DateInput disabled={saving} value={paymentDate} onChange={e=>setPaymentDate(e.target.value)} className={field} />
            <select disabled={saving} className={field} value={paidBy} onChange={e=>setPaidBy(e.target.value)}><option value="">Paid by (optional)</option>{["Priyesh","Shobhna","Priyena","Shobhit"].map(n=><option key={n}>{n}</option>)}</select>
            <input disabled={saving} className={field} placeholder="Payment remarks (optional)" value={paymentNotes} onChange={e=>setPaymentNotes(e.target.value)} />
          </div>
          <div className="mt-4 flex justify-end gap-2"><button type="button" disabled={saving} onClick={closePayment} className="rounded-xl border px-4 py-2 text-sm">Cancel</button>
            <button type="button" disabled={saving} onClick={addPayment} className="rounded-xl bg-[#7f2935] px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Saving…" : "Save Payment"}</button></div>
        </section> : null;

  function renderPaymentActions(p: Payment) {
    const editing = editingPaymentId === p.id;
    const deleting = deletingPaymentId === p.id;
    return <div className="w-full">
      <div className="flex flex-wrap justify-end gap-x-4 gap-y-1">
        <button type="button" disabled={saving} aria-expanded={editing} onClick={() => startPaymentEdit(p)} className="py-1 text-xs font-medium text-[#7f2935] underline disabled:opacity-50">Edit Payment</button>
        <button type="button" disabled={saving} aria-expanded={deleting} onClick={() => startPaymentDelete(p)} className="py-1 text-xs font-medium text-red-700 underline disabled:opacity-50">Delete Payment</button>
      </div>
      {editing && <section ref={paymentFormRef} aria-label="Edit payment" className="mt-2 scroll-mt-24 rounded-xl border border-[#eadfd5] bg-white p-3 text-sm">
        <h3 className="font-semibold text-slate-900">Edit Payment</h3>
        {paymentError && <p role="alert" className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-700">{paymentError}</p>}
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <input className={field} type="number" min="0.01" step="0.01" disabled={saving} aria-label="Payment amount (₹)" placeholder="Payment amount (₹)" value={paymentAmount} onChange={e=>setPaymentAmount(e.target.value)} />
          <DateInput disabled={saving} value={paymentDate} onChange={e=>setPaymentDate(e.target.value)} className={field} />
          <select disabled={saving} className={field} aria-label="Paid by" value={paidBy} onChange={e=>setPaidBy(e.target.value)}><option value="">Paid by (optional)</option>{Array.from(new Set(["Priyesh","Shobhna","Priyena","Shobhit", ...(p.paid_by ? [p.paid_by] : [])])).map(n=><option key={n}>{n}</option>)}</select>
          <input disabled={saving} aria-label="Payment remarks" className={field} placeholder="Payment remarks (optional)" value={paymentNotes} onChange={e=>setPaymentNotes(e.target.value)} />
        </div>
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <button type="button" disabled={saving} onClick={closePayment} className="rounded-xl border px-4 py-2 text-sm">Cancel</button>
          <button type="button" disabled={saving} onClick={savePaymentEdit} className="rounded-xl bg-[#7f2935] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving?"Saving…":"Save Changes"}</button>
        </div>
      </section>}
      {deleting && <section ref={paymentFormRef} aria-label="Confirm payment deletion" className="mt-2 scroll-mt-24 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">
        <h3 className="font-semibold">Delete this payment?</h3>
        <p className="mt-1">Payment of {money(Number(p.payment_amount))}{p.payment_date ? " on " + formatDate(p.payment_date) : ""}. This removes only this payment record, not the expense, and cannot be undone.</p>
        {paymentError && <p role="alert" className="mt-2 text-sm text-red-700">{paymentError}</p>}
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <button type="button" disabled={saving} onClick={closePayment} className="rounded-xl border border-red-200 bg-white px-4 py-2 text-sm">Cancel</button>
          <button type="button" disabled={saving} onClick={confirmPaymentDelete} className="rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving?"Deleting…":"Confirm Delete"}</button>
        </div>
      </section>}
    </div>;
  }

  return (
    <main className="min-h-screen bg-[#fffaf5] px-4 py-7 text-slate-900 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><h1 className="font-serif text-3xl font-semibold text-[#7f2935]">Wedding Expenses</h1>
            <p className="mt-1 text-sm text-slate-500">A single view of what is paid and what is still to be paid.</p></div>
          <button onClick={() => { clearExpenseForm(); setShowExpenseForm(true); }}
            className="rounded-xl bg-[#7f2935] px-5 py-3 text-sm font-semibold text-white">+ Add Expense to Be Done</button>
        </div>

        <div className="mb-6 grid gap-3 sm:grid-cols-3">
          {[
            ["Total Spent", totalSpent, "Payments already made"],
            ["Remaining to Pay", totalPending, "Outstanding against planned expenses"],
            ["Overall Expenditure", overall, "Spent plus remaining"],
          ].map(([label, value, hint]) => <div key={String(label)} className="rounded-2xl border border-[#eadfd5] bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold text-[#7f2935]">{money(Number(value))}</p>
            <p className="mt-1 text-xs text-slate-400">{hint}</p></div>)}
        </div>

        {error && <div className="mb-5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

        {showExpenseForm && <section ref={expenseFormRef} className="mb-6 scroll-mt-24 rounded-2xl border border-[#eadfd5] bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-slate-900">{editingId ? "Edit Expense" : "Add Expense to be Done"}</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <input className={field} placeholder="Expense description" value={description} onChange={e=>setDescription(e.target.value)} />
            <select className={field} value={categoryId} onChange={e=>setCategoryId(e.target.value)}>
              <option value="">Select category</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select className={field} value={eventId} onChange={e=>setEventId(e.target.value)}>
              <option value="">Select function / event</option>{events.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
            <input className={field} type="number" min="1" placeholder="Estimated total amount (₹)" value={estimatedAmount} onChange={e=>setEstimatedAmount(e.target.value)} />
            <input className={field} placeholder="Vendor / recipient (optional)" value={vendor} onChange={e=>setVendor(e.target.value)} />
            <DateInput value={expectedDate} onChange={e=>setExpectedDate(e.target.value)} className={field} />
            <textarea className={field+" sm:col-span-2"} rows={2} placeholder="Remarks (optional)" value={remarks} onChange={e=>setRemarks(e.target.value)} />
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button onClick={clearExpenseForm} className="rounded-xl border px-4 py-2 text-sm">Cancel</button>
            <button disabled={saving} onClick={saveExpense} className="rounded-xl bg-[#7f2935] px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving?"Saving…":"Save Expense"}</button>
          </div>
        </section>}

        <section className="mb-6 rounded-2xl border border-[#eadfd5] bg-white p-5 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Category-wise Summary</h2>
            <div className="flex gap-2"><input className="w-40 rounded-lg border px-3 py-2 text-sm" placeholder="New category" value={newCategory} onChange={e=>setNewCategory(e.target.value)} />
              <button disabled={saving || !newCategory.trim()} onClick={addCategory} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50">Add</button></div></div>
          <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-left text-sm">
            <thead className="text-xs text-slate-500"><tr><th className="py-2">Category</th><th className="py-2 text-right">Spent</th><th className="py-2 text-right">Pending</th></tr></thead>
            <tbody>{categorySummary.map(c=><tr key={c.id} className="border-t border-slate-100"><td className="py-2.5">{c.name}</td><td className="py-2.5 text-right">{money(c.paid)}</td><td className="py-2.5 text-right">{money(c.pending)}</td></tr>)}</tbody>
          </table></div>
        </section>



        {paymentNotice && <p role="status" className="mb-4 rounded-xl bg-green-50 px-4 py-3 text-sm text-green-800">{paymentNotice}</p>}
        {loading ? <div className="rounded-2xl bg-white p-8 text-sm text-slate-500">Loading expenses…</div> : <>
          <div className="mb-4 grid grid-cols-2 gap-2 rounded-2xl border border-[#eadfd5] bg-white p-2 shadow-sm">
            <button type="button" onClick={() => setActiveExpenseTab("pending")}
              className={`rounded-xl px-3 py-3 text-sm font-semibold transition-colors ${activeExpenseTab === "pending" ? "bg-[#7f2935] text-white" : "text-slate-600 hover:bg-[#fff3ed]"}`}>
              Expenses To Be Done <span className={`ml-1 rounded-full px-2 py-0.5 text-xs ${activeExpenseTab === "pending" ? "bg-white/20" : "bg-slate-100"}`}>{pendingExpenses.length}</span>
            </button>
            <button type="button" onClick={() => setActiveExpenseTab("done")}
              className={`rounded-xl px-3 py-3 text-sm font-semibold transition-colors ${activeExpenseTab === "done" ? "bg-[#7f2935] text-white" : "text-slate-600 hover:bg-[#fff3ed]"}`}>
              Expenses Done <span className={`ml-1 rounded-full px-2 py-0.5 text-xs ${activeExpenseTab === "done" ? "bg-white/20" : "bg-slate-100"}`}>{doneExpenses.length + standalonePayments.length}</span>
            </button>
          </div>
          {activeExpenseTab === "pending" ? (
            <ExpenseGroup title="Expenses To Be Done" subtitle="Add future expenses here. Unpaid and partially paid expenses remain here until fully settled." items={pendingExpenses}
              paidByExpense={paidByExpense} categories={categories} payments={payments}
              onEdit={startEdit} onPay={startPayment} paymentFor={paymentFor} paymentPanel={paymentPanel} saving={saving} renderPaymentActions={renderPaymentActions} />
          ) : (
            <>
              <ExpenseGroup title="Expenses Done" subtitle="Fully paid expenses and your existing standalone payment entries." items={doneExpenses}
                paidByExpense={paidByExpense} categories={categories} payments={payments}
                onEdit={startEdit} onPay={startPayment} saving={saving} renderPaymentActions={renderPaymentActions} />
              {standalonePayments.length > 0 && <section className="mt-6 rounded-2xl border border-[#eadfd5] bg-white p-5 shadow-sm">
            <h2 className="font-semibold">Existing Payments Not Linked to an Expense</h2>
            <p className="mt-1 text-xs text-slate-500">Payments recorded without an associated planned expense.</p>
            <div className="mt-3 divide-y">{standalonePayments.map(p=><div key={p.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
              <div><p className="text-lg font-bold leading-snug text-slate-900">{p.notes || "Payment"}</p><p className="text-xs text-slate-500">{p.payment_date ? formatDate(p.payment_date) : "Date not recorded"} · {categories.find(c=>c.id===p.category_id)?.name || "Uncategorised"} · {p.paid_by || "Paid by not recorded"}</p></div>
              <strong>{money(Number(p.payment_amount))}</strong>{renderPaymentActions(p)}</div>)}</div>
          </section>}
            </>
          )}
        </>}
      </div>
    </main>
  );
}

function ExpenseGroup({ title, subtitle, items, paidByExpense, categories, payments, onEdit, onPay, paymentFor, paymentPanel, saving, renderPaymentActions }: {
  title: string; subtitle: string; items: Expense[]; paidByExpense: Map<string,number>;
  categories: Category[]; payments: Payment[]; onEdit: (e:Expense)=>void; onPay: (id:string)=>void;
  paymentFor?: string; paymentPanel?: ReactNode; saving: boolean; renderPaymentActions: (p: Payment) => ReactNode;
}) {
  return <section className="mb-6 rounded-2xl border border-[#eadfd5] bg-white shadow-sm">
    <div className="border-b border-[#f0e5dd] px-5 py-4"><h2 className="text-lg font-bold text-slate-900">{title} <span className="ml-1 text-sm font-normal text-slate-400">({items.length})</span></h2><p className="mt-1 text-xs text-slate-500">{subtitle}</p></div>
    {items.length===0 ? <p className="p-6 text-sm text-slate-400">No expenses in this section.</p> :
      <div className="divide-y divide-slate-100">{items.map(e=>{
        const paid=paidByExpense.get(e.id)??0, balance=Math.max(0,Number(e.budget_amount)-paid);
        const history=payments.filter(p=>p.budget_item_id===e.id);
        return <article key={e.id} className="px-5 py-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0"><p className="text-lg font-bold leading-snug text-slate-900">{e.description}</p><p className="mt-1 text-xs text-slate-500">{categories.find(c=>c.id===e.category_id)?.name || "Category"}{e.vendor_name? " · "+e.vendor_name:""}{e.expected_payment_date? " · Due "+formatDate(e.expected_payment_date):""}</p>
              {e.notes&&<p className="mt-1 text-xs text-slate-500">{e.notes}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-4 text-sm sm:justify-end"><span>Estimate <strong>{money(Number(e.budget_amount))}</strong></span><span>Paid <strong>{money(paid)}</strong></span><span className={balance>0?"font-semibold text-[#9a6635]":"font-semibold text-green-700"}>{balance>0?"Balance "+money(balance):"Fully paid"}</span>
              <button type="button" onClick={()=>onEdit(e)} className="font-medium text-slate-600 underline">Edit</button>
              {balance>0&&<button type="button" disabled={saving} aria-expanded={paymentFor===e.id} onClick={()=>onPay(e.id)} className="rounded-lg bg-[#7f2935] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Add Payment</button>}</div>
          </div>
          {paymentFor===e.id && paymentPanel}
          {history.length>0&&<div className="mt-3 rounded-lg bg-slate-50 px-3 py-2"><p className="mb-1 text-xs font-semibold text-slate-500">Payment history</p>{history.map(p=><div key={p.id} className="border-t border-slate-200/70 py-2 text-xs text-slate-600"><div className="flex flex-wrap justify-between gap-2"><span>{p.payment_date?formatDate(p.payment_date):"Date not recorded"} · {[p.paid_by, p.notes].filter(Boolean).join(" · ") || "Payment"}</span><strong>{money(Number(p.payment_amount))}</strong></div>{renderPaymentActions(p)}</div>)}</div>}
        </article>;
      })}</div>}
  </section>;
}
