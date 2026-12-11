"use client";

import { useMemo, useState } from "react";
import {
  IVAC_PAYMENT_METHODS,
  type IvacPlanOffer,
  type IvacTrxRequest,
  type IvacTrxStatus,
  type IvacUser,
} from "@/lib/ivac/types";

interface IvacTrxQueuePanelProps {
  trxQueue: IvacTrxRequest[];
  plans: IvacPlanOffer[];
  extraDevicePriceBdt: number;
  onTrxCreated: (trx: IvacTrxRequest) => void;
  onTrxReviewed: (trx: IvacTrxRequest, updatedUser: IvacUser | null) => void;
  onTrxDeleted: (id: string) => void;
  onFeedback: (type: "success" | "error", text: string) => void;
}

const TRX_STATUS_CLASS: Record<IvacTrxStatus, string> = {
  pending: "ivac-badge-pending",
  approved: "ivac-badge-active",
  rejected: "ivac-badge-suspended",
};

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function IvacTrxQueuePanel({
  trxQueue,
  plans,
  extraDevicePriceBdt,
  onTrxCreated,
  onTrxReviewed,
  onTrxDeleted,
  onFeedback,
}: IvacTrxQueuePanelProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | IvacTrxStatus>("pending");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedTrx, setCopiedTrx] = useState<string | null>(null);

  // Reject modal state
  const [rejectTarget, setRejectTarget] = useState<IvacTrxRequest | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectBusy, setRejectBusy] = useState(false);

  // Log new TrxID modal state
  const [logOpen, setLogOpen] = useState(false);
  const [logBusy, setLogBusy] = useState(false);
  const [newTrxId, setNewTrxId] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newMethod, setNewMethod] = useState<string>("bKash");
  const [newPlanCode, setNewPlanCode] = useState<string>(plans[1]?.code ?? plans[0]?.code ?? "30d");
  const [newExtraDevs, setNewExtraDevs] = useState<string>("0");
  const [newAmount, setNewAmount] = useState<string>(String(plans[1]?.priceBdt ?? 1000));
  const [newNotes, setNewNotes] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trxQueue.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!q) return true;
      const hay = `${item.trxId} ${item.userEmail} ${item.userName} ${item.userUid} ${item.senderPhone} ${item.paymentMethod}`.toLowerCase();
      return hay.includes(q);
    });
  }, [trxQueue, search, statusFilter]);

  function copyTrx(code: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(code);
      setCopiedTrx(code);
      setTimeout(() => setCopiedTrx((prev) => (prev === code ? null : prev)), 1500);
    }
  }

  async function handleApprove(trx: IvacTrxRequest) {
    setBusyId(trx.id);
    try {
      const res = await fetch(`/api/admin/ivac/trx/${encodeURIComponent(trx.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "approve",
          durationDays: trx.durationDays,
          extraDevices: trx.extraDevices,
          planCode: trx.planCode,
          planLabel: trx.planLabel,
        }),
      });
      const data = (await res.json()) as {
        trx?: IvacTrxRequest;
        updatedUser?: IvacUser | null;
        error?: string;
      };
      if (!res.ok || !data.trx) {
        throw new Error(data.error || "Failed to approve TrxID.");
      }
      onTrxReviewed(data.trx, data.updatedUser ?? null);
      onFeedback(
        "success",
        `Approved TrxID ${trx.trxId} and activated subscription for ${trx.userEmail}.`
      );
    } catch (err: unknown) {
      onFeedback("error", err instanceof Error ? err.message : "Failed to approve TrxID.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmReject(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectTarget) return;
    setRejectBusy(true);
    try {
      const res = await fetch(`/api/admin/ivac/trx/${encodeURIComponent(rejectTarget.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reject",
          rejectionReason: rejectReason.trim() || "TrxID could not be verified",
        }),
      });
      const data = (await res.json()) as {
        trx?: IvacTrxRequest;
        updatedUser?: IvacUser | null;
        error?: string;
      };
      if (!res.ok || !data.trx) {
        throw new Error(data.error || "Failed to reject TrxID.");
      }
      onTrxReviewed(data.trx, data.updatedUser ?? null);
      onFeedback("success", `Rejected TrxID ${rejectTarget.trxId}.`);
      setRejectTarget(null);
      setRejectReason("");
    } catch (err: unknown) {
      onFeedback("error", err instanceof Error ? err.message : "Failed to reject TrxID.");
    } finally {
      setRejectBusy(false);
    }
  }

  async function handleDeleteTrx(trx: IvacTrxRequest) {
    setBusyId(trx.id);
    try {
      const res = await fetch(`/api/admin/ivac/trx/${encodeURIComponent(trx.id)}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { deleted?: boolean; error?: string };
      if (!res.ok || data.error) {
        throw new Error(data.error || "Failed to delete TrxID entry.");
      }
      onTrxDeleted(trx.id);
      onFeedback("success", `Deleted TrxID record ${trx.trxId}.`);
    } catch (err: unknown) {
      onFeedback("error", err instanceof Error ? err.message : "Failed to delete TrxID.");
    } finally {
      setBusyId(null);
    }
  }

  function handlePlanSelectChange(code: string) {
    setNewPlanCode(code);
    const chosen = plans.find((p) => p.code === code);
    const extra = Math.max(0, Number(newExtraDevs) || 0);
    if (chosen) {
      setNewAmount(String(chosen.priceBdt + extra * extraDevicePriceBdt));
    }
  }

  async function handleLogTrx(e: React.FormEvent) {
    e.preventDefault();
    setLogBusy(true);
    try {
      const chosenPlan = plans.find((p) => p.code === newPlanCode);
      const res = await fetch("/api/admin/ivac/trx", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          trxId: newTrxId.trim(),
          userEmail: newEmail.trim(),
          userName: newName.trim(),
          senderPhone: newPhone.trim(),
          paymentMethod: newMethod,
          amountBdt: Math.max(0, Number(newAmount) || 0),
          planCode: chosenPlan?.code ?? newPlanCode,
          planLabel: chosenPlan?.label ?? newPlanCode,
          durationDays: chosenPlan?.durationDays ?? 30,
          extraDevices: Math.max(0, Number(newExtraDevs) || 0),
          notes: newNotes.trim(),
        }),
      });
      const data = (await res.json()) as { trx?: IvacTrxRequest; error?: string };
      if (!res.ok || !data.trx) {
        throw new Error(data.error || "Failed to log TrxID request.");
      }
      onTrxCreated(data.trx);
      onFeedback("success", `Logged TrxID ${data.trx.trxId} to verification queue.`);
      setLogOpen(false);
      setNewTrxId("");
      setNewEmail("");
      setNewName("");
      setNewPhone("");
      setNewNotes("");
    } catch (err: unknown) {
      onFeedback("error", err instanceof Error ? err.message : "Failed to log TrxID.");
    } finally {
      setLogBusy(false);
    }
  }

  const inputCls =
    "w-full bg-white/5 border border-white/10 rounded-lg px-3.5 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-primary transition-colors";

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="rounded-xl bg-glass-bg border border-glass-border p-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="md:col-span-5 relative">
            <i className="fas fa-search absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-gray-400"></i>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search TrxID, email, UID, sender phone..."
              className={`${inputCls} pl-9`}
            />
          </div>
          <div className="md:col-span-3">
            <select
              aria-label="Filter TrxID status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "all" | IvacTrxStatus)}
              className={inputCls}
            >
              <option value="pending">Pending Verification</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="all">All Requests</option>
            </select>
          </div>
          <div className="md:col-span-4 flex items-center justify-between md:justify-end gap-3">
            <span className="text-xs text-gray-400 font-mono">
              Showing <strong className="text-white">{filtered.length}</strong> / {trxQueue.length}
            </span>
            <button
              type="button"
              onClick={() => setLogOpen(true)}
              className="px-3.5 py-2 rounded-lg text-xs font-bold bg-primary text-black hover:opacity-90 transition-opacity inline-flex items-center gap-1.5"
            >
              <i className="fas fa-plus"></i>
              Log TrxID
            </button>
          </div>
        </div>
      </div>

      {/* List / Empty */}
      {filtered.length === 0 ? (
        <div className="rounded-xl bg-glass-bg border border-glass-border p-10 text-center">
          <div className="w-12 h-12 rounded-xl bg-primary/10 border border-primary/25 text-primary flex items-center justify-center mx-auto mb-3">
            <i className="fas fa-receipt text-lg"></i>
          </div>
          <h3 className="text-base font-bold text-white">
            {statusFilter === "pending"
              ? "No pending TrxID submissions"
              : "No TrxID records match your filters"}
          </h3>
          <p className="text-xs sm:text-sm text-gray-400 mt-1 max-w-md mx-auto">
            Renewal and manual payment TrxIDs submitted from the extension (or logged manually)
            appear here for one-click approval and automatic subscription activation.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((trx) => {
            const isBusy = busyId === trx.id;
            return (
              <div
                key={trx.id}
                className="rounded-xl bg-glass-bg border border-glass-border p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-white px-2.5 py-0.5 rounded bg-white/5 border border-white/10">
                        {trx.trxId}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyTrx(trx.trxId)}
                        className="text-xs text-primary hover:underline font-medium"
                      >
                        {copiedTrx === trx.trxId ? "Copied" : "Copy"}
                      </button>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border uppercase ${
                          TRX_STATUS_CLASS[trx.status]
                        }`}
                      >
                        {trx.status}
                      </span>
                      <span className="text-xs font-mono font-semibold text-primary">
                        {trx.amountBdt} BDT · {trx.paymentMethod}
                      </span>
                    </div>

                    <div className="text-xs sm:text-sm text-gray-300">
                      <span className="font-semibold text-white">
                        {trx.userName || trx.userEmail}
                      </span>{" "}
                      {trx.userName && (
                        <span className="text-gray-400">({trx.userEmail})</span>
                      )}
                      {trx.senderPhone && (
                        <span className="text-gray-400 ml-2">· Sender: {trx.senderPhone}</span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-400">
                      <span>
                        Requested:{" "}
                        <strong className="text-white">
                          {trx.planLabel} ({trx.durationDays}d)
                        </strong>
                      </span>
                      {trx.extraDevices > 0 && (
                        <span className="px-1.5 py-0.5 rounded border ivac-badge-trial text-[11px] font-semibold">
                          +{trx.extraDevices} Device {trx.extraDevices === 1 ? "Slot" : "Slots"}
                        </span>
                      )}
                      <span>Submitted: {formatDateTime(trx.createdAt)}</span>
                      {trx.reviewedAt && (
                        <span>
                          Reviewed: {formatDateTime(trx.reviewedAt)}
                          {trx.reviewedBy ? ` by ${trx.reviewedBy}` : ""}
                        </span>
                      )}
                    </div>

                    {trx.notes && (
                      <p className="text-xs text-gray-400 pt-1">Note: {trx.notes}</p>
                    )}
                    {trx.rejectionReason && (
                      <p className="text-xs text-red-400 pt-1">
                        Rejection reason: {trx.rejectionReason}
                      </p>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {trx.status === "pending" ? (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleApprove(trx)}
                          className="px-3.5 py-2 rounded-lg text-xs font-bold border ivac-badge-active hover:opacity-85 disabled:opacity-50 inline-flex items-center gap-1.5"
                        >
                          <i className="fas fa-check"></i>
                          {isBusy ? "Activating..." : "Approve & Activate"}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setRejectTarget(trx);
                            setRejectReason("");
                          }}
                          className="px-3 py-2 rounded-lg text-xs font-semibold border ivac-badge-suspended hover:opacity-85 disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDeleteTrx(trx)}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/5 border border-white/10 text-gray-400 hover:text-red-400 hover:border-red-500/30 disabled:opacity-50"
                      >
                        {isBusy ? "..." : "Remove"}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* REJECT TRX MODAL */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject-trx-title"
        >
          <div className="admin-modal-card bg-[#0f1523] border border-glass-border rounded-xl p-6 w-full max-w-md">
            <h3 id="reject-trx-title" className="text-base font-bold text-white">
              Reject TrxID {rejectTarget.trxId}
            </h3>
            <p className="text-xs text-gray-400 mt-1">
              Provide a clear reason for rejecting {rejectTarget.userEmail}&apos;s request.
            </p>
            <form onSubmit={handleConfirmReject} className="space-y-4 mt-4">
              <textarea
                rows={3}
                required
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g., Transaction ID not found in bKash statement or amount mismatch"
                className={inputCls}
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={rejectBusy}
                  onClick={() => setRejectTarget(null)}
                  className="px-4 py-2 rounded-lg border border-glass-border text-gray-300 text-xs sm:text-sm hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={rejectBusy}
                  className="px-4 py-2 rounded-lg bg-red-600 text-white font-bold text-xs sm:text-sm hover:bg-red-700 disabled:opacity-50"
                >
                  {rejectBusy ? "Rejecting..." : "Confirm Reject"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* LOG MANUAL TRXID MODAL */}
      {logOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
          role="dialog"
          aria-modal="true"
          aria-labelledby="log-trx-title"
        >
          <div className="admin-modal-card bg-[#0f1523] border border-glass-border rounded-xl p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-glass-border">
              <h3 id="log-trx-title" className="text-base font-bold text-white">
                Log Payment / Renewal TrxID
              </h3>
              <button
                type="button"
                onClick={() => setLogOpen(false)}
                className="text-gray-400 hover:text-white p-1"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>
            <form onSubmit={handleLogTrx} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-400 uppercase">TrxID *</label>
                  <input
                    type="text"
                    required
                    value={newTrxId}
                    onChange={(e) => setNewTrxId(e.target.value)}
                    placeholder="e.g., BKH8A92K3L"
                    className={`${inputCls} font-mono uppercase`}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-400 uppercase">
                    User Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="user@example.com"
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-400 uppercase">User Name</label>
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Optional name"
                    className={inputCls}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-400 uppercase">
                    Sender Phone
                  </label>
                  <input
                    type="text"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-400 uppercase">Method</label>
                  <select
                    value={newMethod}
                    onChange={(e) => setNewMethod(e.target.value)}
                    className={inputCls}
                  >
                    {IVAC_PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-400 uppercase">Plan</label>
                  <select
                    value={newPlanCode}
                    onChange={(e) => handlePlanSelectChange(e.target.value)}
                    className={inputCls}
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.code}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-400 uppercase">
                    Amount (BDT)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={newAmount}
                    onChange={(e) => setNewAmount(e.target.value)}
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-400 uppercase">
                    Extra Device Slots (+Dev)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={newExtraDevs}
                    onChange={(e) => setNewExtraDevs(e.target.value)}
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-400 uppercase">Notes</label>
                  <input
                    type="text"
                    value={newNotes}
                    onChange={(e) => setNewNotes(e.target.value)}
                    placeholder="Optional note"
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLogOpen(false)}
                  className="px-4 py-2 rounded-lg border border-glass-border text-gray-300 text-xs sm:text-sm hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={logBusy}
                  className="px-5 py-2 rounded-lg bg-primary text-black font-bold text-xs sm:text-sm disabled:opacity-50"
                >
                  {logBusy ? "Saving..." : "Add to Queue"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
