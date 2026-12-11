"use client";

import { useState } from "react";
import type { IvacPaymentRequest } from "@/lib/ivac/types";

interface IvacTrxQueuePanelProps {
  requests: IvacPaymentRequest[];
  onRefreshAll: () => Promise<void>;
  onToast: (type: "success" | "error", text: string) => void;
}

export default function IvacTrxQueuePanel({
  requests,
  onRefreshAll,
  onToast,
}: IvacTrxQueuePanelProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>(
    {}
  );

  async function handleReview(
    req: IvacPaymentRequest,
    action: "approve" | "reject"
  ) {
    setBusyId(`${action}:${req.id}`);
    try {
      const res = await fetch(
        `/api/admin/ivac/trx/${encodeURIComponent(req.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            rejectReason:
              action === "reject" ? (rejectReasons[req.id] ?? "").trim() : "",
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onToast("error", data.error || `Failed to ${action} TrxID request.`);
        return;
      }
      onToast(
        "success",
        data.message || (action === "approve" ? "Approved." : "Rejected.")
      );
      await onRefreshAll();
    } catch (err: unknown) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Network error reviewing TrxID."
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="rounded-xl border border-glass-border bg-glass-bg p-4 sm:p-5 space-y-4">
      <div className="text-xs font-semibold uppercase tracking-wider text-gray-400">
        Submitted Payment / Renewal TrxIDs (Firestore /payment_requests)
      </div>

      {requests.length === 0 ? (
        <div className="rounded-lg border border-glass-border bg-white/5 px-4 py-8 text-center text-sm text-gray-400">
          No TrxID payment requests found in /payment_requests.
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map((req) => {
            const pillClass =
              req.status === "approved"
                ? "ivac-badge-active"
                : req.status === "rejected"
                  ? "ivac-badge-suspended"
                  : "ivac-badge-pending";
            const isRowBusy =
              busyId === `approve:${req.id}` || busyId === `reject:${req.id}`;

            return (
              <div
                key={req.id}
                className="rounded-lg border border-glass-border bg-white/5 p-3.5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="text-sm font-semibold text-white break-all">
                      {`${req.email || req.uid} · ${req.packageName || req.planType || ""}`}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-400">
                      <span>
                        TrxID:{" "}
                        <code className="px-1.5 py-0.5 rounded bg-black/30 border border-glass-border font-mono text-white">
                          {req.trxId || "—"}
                        </code>
                      </span>
                      <span>
                        {`${req.method || "Payment"} · Sender: ${req.senderNumber || "—"}${req.amount !== null ? ` · Amount: ${req.amount}` : ""}`}
                      </span>
                      {req.deviceId && (
                        <span className="font-mono break-all">
                          {`Device: ${req.deviceId}`}
                        </span>
                      )}
                    </div>
                    {req.note && (
                      <div className="text-xs text-gray-400">
                        Note: {req.note}
                      </div>
                    )}
                    {req.status === "rejected" && req.rejectReason && (
                      <div className="text-xs text-red-400">
                        Reason: {req.rejectReason}
                      </div>
                    )}
                  </div>

                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border shrink-0 ${pillClass}`}
                  >
                    {req.status.toUpperCase()}
                  </span>
                </div>

                {req.status === "pending" && (
                  <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
                    <button
                      type="button"
                      disabled={isRowBusy}
                      onClick={() => void handleReview(req, "approve")}
                      className="w-full sm:w-auto h-10 sm:h-8 px-3.5 rounded-md text-xs font-semibold bg-primary text-black hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
                    >
                      {busyId === `approve:${req.id}`
                        ? "Approving..."
                        : `Approve & Activate (${req.planType || "30d"})`}
                    </button>

                    <input
                      type="text"
                      value={rejectReasons[req.id] ?? ""}
                      onChange={(e) =>
                        setRejectReasons((prev) => ({
                          ...prev,
                          [req.id]: e.target.value,
                        }))
                      }
                      placeholder="Optional reject reason..."
                      maxLength={140}
                      disabled={isRowBusy}
                      className="w-full sm:w-56 h-10 sm:h-8 px-3 rounded-md text-sm sm:text-xs bg-black/40 border border-glass-border text-white placeholder:text-gray-500 focus:outline-none focus:border-primary"
                    />

                    <button
                      type="button"
                      disabled={isRowBusy}
                      onClick={() => void handleReview(req, "reject")}
                      className="w-full sm:w-auto h-10 sm:h-8 px-3.5 rounded-md text-xs font-medium border ivac-badge-suspended hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
                    >
                      {busyId === `reject:${req.id}`
                        ? "Rejecting..."
                        : "Reject"}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
