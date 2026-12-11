"use client";

import type { IvacUser } from "@/lib/ivac/types";

interface IvacDevicesModalProps {
  user: IvacUser;
  extraDeviceLabel: string;
  busy: boolean;
  onClose: () => void;
  onAdjustSlots: (delta: number) => Promise<void>;
  onRevokeDevice: (deviceId: string) => Promise<void>;
  onRevokeAll: () => Promise<void>;
}

function formatTime(iso: string | null): string {
  if (!iso) return "Unknown";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Unknown";
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function IvacDevicesModal({
  user,
  extraDeviceLabel,
  busy,
  onClose,
  onAdjustSlots,
  onRevokeDevice,
  onRevokeAll,
}: IvacDevicesModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ivac-devices-title"
    >
      <div className="admin-modal-card bg-[#0f1523] border border-glass-border rounded-xl p-5 sm:p-6 w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 pb-3 mb-4 border-b border-glass-border">
          <div>
            <h2 id="ivac-devices-title" className="text-base font-bold text-white flex items-center gap-2">
              <i className="fas fa-laptop text-primary"></i>
              Bound Devices — {user.name}
            </h2>
            <p className="text-xs text-gray-400 font-mono mt-0.5 break-all">
              {user.email} · UID: {user.uid}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white p-1"
            aria-label="Close devices modal"
          >
            <i className="fas fa-times"></i>
          </button>
        </div>

        {/* Device Slot Counter & Adjuster */}
        <div className="rounded-lg bg-black/15 border border-glass-border p-3.5 mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
              Device Slot Allocation
            </p>
            <p className="text-sm font-bold text-white mt-0.5 font-mono">
              {user.devices.length} bound / {user.maxDevices} max{" "}
              {user.maxDevices === 1 ? "device" : "devices"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy || user.maxDevices <= 1}
              onClick={() => void onAdjustSlots(-1)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white/5 border border-white/10 text-gray-300 hover:bg-white/10 disabled:opacity-40"
            >
              -1 Slot
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onAdjustSlots(1)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border ivac-badge-trial hover:opacity-85 disabled:opacity-50"
            >
              {extraDeviceLabel}
            </button>
          </div>
        </div>

        {/* Bound Devices List */}
        {user.devices.length === 0 ? (
          <div className="rounded-lg border border-glass-border bg-black/10 p-6 text-center">
            <i className="fas fa-desktop text-xl text-gray-500 mb-2"></i>
            <p className="text-sm font-semibold text-white">No bound devices</p>
            <p className="text-xs text-gray-400 mt-1">
              The next browser where this user signs in will bind automatically up to{" "}
              {user.maxDevices} {user.maxDevices === 1 ? "slot" : "slots"}.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {user.devices.map((dev) => (
              <div
                key={dev.id}
                className="rounded-lg border border-glass-border bg-black/10 p-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white flex items-center gap-2">
                    <i className="fas fa-laptop-code text-xs text-primary"></i>
                    <span className="truncate">{dev.name || dev.id}</span>
                  </div>
                  <p className="text-[11px] font-mono text-gray-400 break-all mt-0.5">
                    ID: {dev.id}
                  </p>
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-gray-500 mt-1">
                    {dev.platform && <span>{dev.platform}</span>}
                    {dev.extensionVersion && <span>v{dev.extensionVersion}</span>}
                    <span>Bound: {formatTime(dev.boundAt)}</span>
                    <span>Last seen: {formatTime(dev.lastActiveAt)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onRevokeDevice(dev.id)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold border ivac-badge-suspended hover:opacity-85 disabled:opacity-50 shrink-0"
                >
                  {busy ? "..." : "Unbind"}
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-4 mt-5 border-t border-glass-border">
          {user.devices.length > 0 ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void onRevokeAll()}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold border ivac-badge-suspended hover:opacity-85 disabled:opacity-50"
            >
              Revoke All Devices ({user.devices.length})
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-glass-border text-gray-300 text-xs sm:text-sm hover:bg-white/5"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
