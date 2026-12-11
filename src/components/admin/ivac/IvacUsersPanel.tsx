"use client";

import { useMemo, useState } from "react";
import {
  EXTRA_DEVICE_PRICE_BDT,
  LICENSE_STATUS_LABELS,
  SUBSCRIPTION_PLANS,
  USER_LIFECYCLE_STATUSES,
  type IvacDevice,
  type IvacPackage,
  type IvacPlanType,
  type IvacUser,
  type IvacUserStatus,
} from "@/lib/ivac/types";

interface IvacUsersPanelProps {
  users: IvacUser[];
  packages: IvacPackage[];
  onUserUpdated: (updatedUser: IvacUser) => void;
  onRefreshAll: () => Promise<void>;
  onToast: (type: "success" | "error", text: string) => void;
}

interface PlanSelection {
  planType: IvacPlanType;
  packageId: string | null;
  packageName: string;
}

const STATUS_BADGE_CLASS: Record<IvacUserStatus, string> = {
  active: "ivac-badge-active",
  pending: "ivac-badge-pending",
  expired: "ivac-badge-suspended",
  suspended: "ivac-badge-suspended",
  rejected: "ivac-badge-suspended",
};

function getDefaultSelectionValue(
  user: IvacUser,
  packages: IvacPackage[]
): string {
  if (user.packageId) {
    const matchedPkg = packages.find((p) => p.id === user.packageId);
    if (matchedPkg) {
      return JSON.stringify({
        planType: matchedPkg.durationKey,
        packageId: matchedPkg.id,
        packageName: matchedPkg.name,
      } satisfies PlanSelection);
    }
  }
  const baseKey: IvacPlanType = user.planType ?? "30d";
  const basePlan = SUBSCRIPTION_PLANS[baseKey];
  return JSON.stringify({
    planType: basePlan.id,
    packageId: null,
    packageName: basePlan.label,
  } satisfies PlanSelection);
}

function formatExpiry(iso: string | null): string {
  if (!iso) return "No expiry";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "No expiry";
  return `Exp: ${d.toLocaleDateString()}`;
}

function formatLastSeen(iso: string | null): string {
  if (!iso) return "Never seen";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Never seen";
  return `Last seen: ${d.toLocaleString()}`;
}

function getPlanSummary(user: IvacUser): string {
  if (user.packageName) {
    return `${user.packageName}${user.planType ? ` (${user.planType})` : ""}`;
  }
  if (user.planType) {
    return SUBSCRIPTION_PLANS[user.planType]?.label ?? user.planType;
  }
  return "No plan";
}

interface UserCardProps {
  user: IvacUser;
  packages: IvacPackage[];
  onUserUpdated: (updatedUser: IvacUser) => void;
  onEnsureStatusVisible: (nextStatus: IvacUserStatus) => void;
  onRefreshAll: () => Promise<void>;
  onToast: (type: "success" | "error", text: string) => void;
}

function IvacUserCard({
  user,
  packages,
  onUserUpdated,
  onEnsureStatusVisible,
  onRefreshAll,
  onToast,
}: UserCardProps) {
  const defaultSelectVal = useMemo(
    () => getDefaultSelectionValue(user, packages),
    [user, packages]
  );

  const [planOverride, setPlanOverride] = useState<string | null>(null);
  const [maxDevOverride, setMaxDevOverride] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Inline Devices Box state (1:1 with extension dashboard.js)
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [devicesLoading, setDevicesLoading] = useState(false);
  const [devices, setDevices] = useState<IvacDevice[]>([]);
  const [bindDeviceInput, setBindDeviceInput] = useState("");

  const currentMaxDev = Math.max(
    1,
    Number.isInteger(user.maxDevices) ? user.maxDevices : 1
  );
  const selectedPlanJson = planOverride ?? defaultSelectVal;
  const maxDevDraft = maxDevOverride ?? String(currentMaxDev);

  async function patchLicense(
    actionKey: string,
    payload: {
      status?: "" | IvacUserStatus;
      planType?: IvacPlanType | null;
      packageId?: string | null;
      packageName?: string | null;
      extendExisting?: boolean;
      maxDevices?: number;
    },
    customSuccessMessage?: string
  ) {
    setBusyKey(actionKey);
    try {
      const res = await fetch(
        `/api/admin/ivac/users/${encodeURIComponent(user.uid)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        user?: IvacUser;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onToast("error", data.error || "Update failed.");
        return;
      }
      if (data.user) {
        onUserUpdated(data.user);
        onEnsureStatusVisible(data.user.status);
      } else if (payload.status) {
        onEnsureStatusVisible(payload.status);
      }
      onToast("success", customSuccessMessage || data.message || "Updated.");
      await onRefreshAll();
      setMaxDevOverride(null);
      setPlanOverride(null);
    } catch (err: unknown) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Network error updating user."
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleActivateOrExtend() {
    let selection: PlanSelection;
    try {
      selection = JSON.parse(selectedPlanJson) as PlanSelection;
    } catch {
      selection = {
        planType: "30d",
        packageId: null,
        packageName: SUBSCRIPTION_PLANS["30d"].label,
      };
    }

    await patchLicense("activate", {
      status: "active",
      planType: selection.planType,
      packageId: selection.packageId,
      packageName: selection.packageName,
      extendExisting: user.status === "active",
    });
  }

  async function handleMaxDevicesCommit(rawValue: string) {
    const parsed = Number(rawValue);
    const nextVal = Math.max(
      1,
      Math.min(20, Number.isFinite(parsed) ? Math.trunc(parsed) : 1)
    );
    if (nextVal === currentMaxDev) {
      setMaxDevOverride(null);
      return;
    }
    setMaxDevOverride(String(nextVal));
    await patchLicense("maxdev", { status: "", maxDevices: nextVal });
  }

  async function handleAddExtraDevice() {
    const nextLimit = Math.min(20, currentMaxDev + 1);
    setMaxDevOverride(String(nextLimit));
    await patchLicense(
      "add-dev",
      { status: "", maxDevices: nextLimit },
      `Approved extra device for ${user.email || user.uid} (Max Devices: ${nextLimit}).`
    );
  }

  async function handleResetSingleDevice() {
    setMaxDevOverride("1");
    await patchLicense(
      "reset-dev",
      { status: "", maxDevices: 1 },
      "Reset to 1 active device."
    );
  }

  async function loadUserDevices() {
    setDevicesLoading(true);
    try {
      const res = await fetch(
        `/api/admin/ivac/users/${encodeURIComponent(user.uid)}/devices`,
        { cache: "no-store" }
      );
      const data = (await res.json().catch(() => ({}))) as {
        devices?: IvacDevice[];
        error?: string;
      };
      if (!res.ok) {
        onToast("error", data.error || "Failed to load devices.");
        return;
      }
      setDevices(Array.isArray(data.devices) ? data.devices : []);
      setDevicesOpen(true);
    } catch (err: unknown) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Failed to load devices."
      );
    } finally {
      setDevicesLoading(false);
    }
  }

  async function handleToggleDevices() {
    if (devicesOpen) {
      setDevicesOpen(false);
      return;
    }
    await loadUserDevices();
  }

  async function handleToggleDeviceRevoked(dev: IvacDevice) {
    const currentlyRevoked = dev.revoked || !dev.active;
    const actionKey = `dev-${dev.deviceId}`;
    setBusyKey(actionKey);
    try {
      const res = await fetch(
        `/api/admin/ivac/users/${encodeURIComponent(user.uid)}/devices`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            deviceId: dev.deviceId,
            revoked: !currentlyRevoked,
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        devices?: IvacDevice[];
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onToast("error", data.error || "Failed to update device.");
        return;
      }
      if (Array.isArray(data.devices)) {
        setDevices(data.devices);
      } else {
        await loadUserDevices();
      }
      onToast("success", data.message || "Device updated.");
    } catch (err: unknown) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Failed to update device."
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRemoveDevice(deviceId: string) {
    const actionKey = `unbind-${deviceId}`;
    setBusyKey(actionKey);
    try {
      const res = await fetch(
        `/api/admin/ivac/users/${encodeURIComponent(user.uid)}/devices`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ deviceId }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        devices?: IvacDevice[];
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onToast("error", data.error || "Failed to unbind device.");
        return;
      }
      if (Array.isArray(data.devices)) {
        setDevices(data.devices);
      } else {
        await loadUserDevices();
      }
      onToast("success", data.message || "Device unbound.");
    } catch (err: unknown) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Failed to unbind device."
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleResetAllDevices() {
    setBusyKey("reset-all-devices");
    try {
      const res = await fetch(
        `/api/admin/ivac/users/${encodeURIComponent(user.uid)}/devices`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ resetAll: true }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        devices?: IvacDevice[];
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onToast("error", data.error || "Failed to reset bound devices.");
        return;
      }
      setDevices(Array.isArray(data.devices) ? data.devices : []);
      onToast("success", data.message || "Bound devices reset.");
    } catch (err: unknown) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Failed to reset bound devices."
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleBindDevice() {
    const targetId = bindDeviceInput.trim();
    if (!targetId) return;
    setBusyKey("bind-dev");
    try {
      const res = await fetch(
        `/api/admin/ivac/users/${encodeURIComponent(user.uid)}/devices`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ deviceId: targetId }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        devices?: IvacDevice[];
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onToast("error", data.error || "Failed to bind device.");
        return;
      }
      setBindDeviceInput("");
      if (Array.isArray(data.devices)) {
        setDevices(data.devices);
      } else {
        await loadUserDevices();
      }
      onToast("success", data.message || "Device bound.");
    } catch (err: unknown) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Failed to bind device."
      );
    } finally {
      setBusyKey(null);
    }
  }

  const isBusy = busyKey !== null;

  return (
    <div className="rounded-lg border border-glass-border bg-white/5 p-3.5 space-y-3">
      {/* Top row: email/sub + status badge */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-white break-all">
            {user.email || user.uid}
          </div>
          <div className="text-xs text-gray-400 mt-0.5 break-words">
            {user.displayName ? `${user.displayName} · ` : ""}
            {getPlanSummary(user)} · {formatExpiry(user.expiresAt)}
          </div>
        </div>
        <span
          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border shrink-0 ${STATUS_BADGE_CLASS[user.status]}`}
        >
          {LICENSE_STATUS_LABELS[user.status] ?? user.status}
        </span>
      </div>

      {/* Exact 1:1 extension user action bar */}
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Subscription package or duration"
          value={selectedPlanJson}
          onChange={(e) => setPlanOverride(e.target.value)}
          disabled={isBusy}
          className="h-8 px-2.5 rounded-md text-xs bg-black/40 border border-glass-border text-white focus:outline-none focus:border-primary max-w-full"
        >
          {packages.length > 0 && (
            <optgroup label="Custom Packages">
              {packages.map((pkg) => {
                const pricePart =
                  pkg.price !== null ? ` · ${pkg.price} ${pkg.currency}` : "";
                const optVal = JSON.stringify({
                  planType: pkg.durationKey,
                  packageId: pkg.id,
                  packageName: pkg.name,
                } satisfies PlanSelection);
                return (
                  <option key={pkg.id} value={optVal}>
                    {`${pkg.name} (${pkg.durationKey}${pricePart})`}
                  </option>
                );
              })}
            </optgroup>
          )}
          <optgroup label="Base Durations">
            {Object.values(SUBSCRIPTION_PLANS).map((plan) => {
              const optVal = JSON.stringify({
                planType: plan.id,
                packageId: null,
                packageName: plan.label,
              } satisfies PlanSelection);
              return (
                <option key={plan.id} value={optVal}>
                  {plan.label}
                </option>
              );
            })}
          </optgroup>
        </select>

        <button
          type="button"
          disabled={isBusy}
          onClick={() => void handleActivateOrExtend()}
          className="h-8 px-3 rounded-md text-xs font-semibold bg-primary text-black hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
        >
          {busyKey === "activate"
            ? "Saving..."
            : user.status === "active"
              ? "Extend"
              : "Activate"}
        </button>

        <input
          type="number"
          min={1}
          max={20}
          value={maxDevDraft}
          disabled={isBusy}
          placeholder="1"
          aria-label="Max active devices"
          title={`Max active devices (Default 1; extra device = +${EXTRA_DEVICE_PRICE_BDT} BDT)`}
          onChange={(e) => setMaxDevOverride(e.target.value)}
          onBlur={(e) => void handleMaxDevicesCommit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void handleMaxDevicesCommit(maxDevDraft);
            }
          }}
          className="h-8 w-16 px-2 rounded-md text-xs font-mono text-center bg-black/40 border border-glass-border text-white focus:outline-none focus:border-primary"
        />

        <button
          type="button"
          disabled={isBusy}
          title={`Approve 1 extra simultaneous device (${currentMaxDev} → ${currentMaxDev + 1})`}
          onClick={() => void handleAddExtraDevice()}
          className="h-8 px-2.5 rounded-md text-xs font-semibold border ivac-badge-pending hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
        >
          {`+1 Dev (+${EXTRA_DEVICE_PRICE_BDT} BDT)`}
        </button>

        {currentMaxDev > 1 && (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleResetSingleDevice()}
            className="h-8 px-2.5 rounded-md text-xs font-medium border border-glass-border bg-white/5 text-gray-200 hover:border-primary/60 hover:text-primary disabled:opacity-50 transition-colors cursor-pointer"
          >
            Reset 1 Dev
          </button>
        )}

        <button
          type="button"
          disabled={isBusy}
          onClick={() => void patchLicense("pending", { status: "pending" })}
          className="h-8 px-2.5 rounded-md text-xs font-medium border border-glass-border bg-white/5 text-gray-200 hover:border-primary/60 hover:text-primary disabled:opacity-50 transition-colors cursor-pointer"
        >
          Pending
        </button>

        <button
          type="button"
          disabled={isBusy}
          onClick={() =>
            void patchLicense("suspended", { status: "suspended" })
          }
          className="h-8 px-2.5 rounded-md text-xs font-medium border border-glass-border bg-white/5 text-gray-200 hover:border-primary/60 hover:text-primary disabled:opacity-50 transition-colors cursor-pointer"
        >
          Suspend
        </button>

        <button
          type="button"
          disabled={isBusy}
          onClick={() => void patchLicense("expired", { status: "expired" })}
          className="h-8 px-2.5 rounded-md text-xs font-medium border border-glass-border bg-white/5 text-gray-200 hover:border-primary/60 hover:text-primary disabled:opacity-50 transition-colors cursor-pointer"
        >
          Expire
        </button>

        <button
          type="button"
          disabled={isBusy}
          onClick={() => void patchLicense("rejected", { status: "rejected" })}
          className="h-8 px-2.5 rounded-md text-xs font-medium border ivac-badge-suspended hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
        >
          Reject
        </button>

        <button
          type="button"
          disabled={devicesLoading}
          onClick={() => void handleToggleDevices()}
          className={`h-8 px-2.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
            devicesOpen
              ? "border-primary text-primary bg-primary/10"
              : "border-glass-border bg-white/5 text-gray-200 hover:border-primary/60 hover:text-primary"
          }`}
        >
          {devicesLoading ? "Loading..." : "Devices"}
        </button>
      </div>

      {/* Inline Expandable Devices Box (1:1 with extension + safe unbind/reset) */}
      {devicesOpen && (
        <div className="pt-3 border-t border-glass-border space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-gray-400">
              {devices.length === 0
                ? `0 / ${currentMaxDev} devices (Unbound)`
                : `${devices.filter((d) => d.active && !d.revoked).length} active · ${devices.length} total / ${currentMaxDev} max`}
            </span>
            {devices.length > 0 && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleResetAllDevices()}
                className="h-7 px-2.5 rounded text-xs font-medium border border-glass-border bg-white/5 text-gray-200 hover:border-primary/60 hover:text-primary disabled:opacity-50 transition-colors cursor-pointer"
              >
                {busyKey === "reset-all-devices"
                  ? "Resetting..."
                  : "Reset All Devices"}
              </button>
            )}
          </div>

          {devices.length === 0 ? (
            <div className="text-xs text-gray-400">
              No registered devices yet. Account &amp; subscription remain intact.
            </div>
          ) : (
            <div className="space-y-2">
              {devices.map((dev) => {
                const currentlyRevoked = dev.revoked || !dev.active;
                const stateTag = currentlyRevoked ? "REVOKED" : "ACTIVE";
                const verStr = dev.extensionVersion
                  ? ` · v${dev.extensionVersion}`
                  : "";
                const reasonStr = dev.reason ? ` · ${dev.reason}` : "";

                return (
                  <div
                    key={dev.deviceId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-glass-border bg-black/20 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <code className="text-xs font-mono text-white break-all">
                        {`${dev.deviceId} · ${stateTag}`}
                      </code>
                      <div className="text-[11px] text-gray-400 mt-0.5 break-words">
                        {`${formatLastSeen(dev.lastSeenAt)}${verStr}${reasonStr}`}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleDeviceRevoked(dev)}
                        className={`h-7 px-2.5 rounded text-xs font-medium border transition-opacity disabled:opacity-50 cursor-pointer ${
                          currentlyRevoked
                            ? "border-glass-border bg-white/5 text-gray-200 hover:border-primary/60"
                            : "ivac-badge-suspended hover:opacity-90"
                        }`}
                      >
                        {currentlyRevoked ? "Restore" : "Revoke"}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        title="Remove this device binding only (keeps user account & subscription intact)"
                        onClick={() => void handleRemoveDevice(dev.deviceId)}
                        className="h-7 px-2.5 rounded text-xs font-medium border border-glass-border bg-white/5 text-gray-300 hover:border-primary/60 hover:text-white disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        {busyKey === `unbind-${dev.deviceId}`
                          ? "Removing..."
                          : "Unbind"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Manual Bind Device Row */}
          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <input
              type="text"
              value={bindDeviceInput}
              onChange={(e) => setBindDeviceInput(e.target.value)}
              placeholder="Bind Device ID (dev_...)"
              spellCheck={false}
              className="flex-1 h-8 px-2.5 rounded-md text-xs font-mono bg-black/40 border border-glass-border text-white placeholder:text-gray-500 focus:outline-none focus:border-primary"
            />
            <button
              type="button"
              disabled={busyKey === "bind-dev" || !bindDeviceInput.trim()}
              onClick={() => void handleBindDevice()}
              className="h-8 px-3 rounded-md text-xs font-medium border border-glass-border bg-white/5 text-gray-200 hover:border-primary/60 hover:text-primary disabled:opacity-50 transition-colors cursor-pointer shrink-0"
            >
              {busyKey === "bind-dev" ? "Binding..." : "Bind Device"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function IvacUsersPanel({
  users,
  packages,
  onUserUpdated,
  onRefreshAll,
  onToast,
}: IvacUsersPanelProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | IvacUserStatus>(
    "all"
  );

  const statusCounts = useMemo(() => {
    const counts: Record<"all" | IvacUserStatus, number> = {
      all: users.length,
      pending: 0,
      active: 0,
      expired: 0,
      suspended: 0,
      rejected: 0,
    };
    for (const u of users) {
      counts[u.status] = (counts[u.status] ?? 0) + 1;
    }
    return counts;
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (statusFilter !== "all" && u.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const hay =
        `${u.email || ""} ${u.displayName || ""} ${u.uid || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [users, search, statusFilter]);

  function handleEnsureStatusVisible(nextStatus: IvacUserStatus) {
    if (statusFilter !== "all" && statusFilter !== nextStatus) {
      setStatusFilter("all");
    }
  }

  return (
    <div className="rounded-xl border border-glass-border bg-glass-bg p-4 sm:p-5 space-y-4">
      {/* Filter Bar (1:1 with dashboard.html #adminTabUsersPane) */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by email, name, or UID..."
          spellCheck={false}
          className="flex-1 h-9 px-3 rounded-md text-sm bg-black/40 border border-glass-border text-white placeholder:text-gray-500 focus:outline-none focus:border-primary"
        />
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as "all" | IvacUserStatus)
          }
          className="h-9 px-3 rounded-md text-sm bg-black/40 border border-glass-border text-white focus:outline-none focus:border-primary sm:w-44"
        >
          <option value="all">{`All Statuses (${statusCounts.all})`}</option>
          {USER_LIFECYCLE_STATUSES.map((st) => (
            <option key={st} value={st}>
              {`${st.charAt(0).toUpperCase() + st.slice(1)} (${statusCounts[st]})`}
            </option>
          ))}
        </select>
      </div>

      {/* Status Breakdown Strip (ensures suspended/pending/all counts stay visible) */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {(["all", ...USER_LIFECYCLE_STATUSES] as const).map((key) => {
          const active = statusFilter === key;
          const label =
            key === "all"
              ? "All"
              : key.charAt(0).toUpperCase() + key.slice(1);
          return (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`h-7 px-2.5 rounded-md border font-medium transition-colors cursor-pointer ${
                active
                  ? "border-primary text-primary bg-primary/10"
                  : "border-glass-border bg-white/5 text-gray-400 hover:text-white"
              }`}
            >
              {`${label} (${statusCounts[key]})`}
            </button>
          );
        })}
      </div>

      {/* Users List */}
      {filteredUsers.length === 0 ? (
        <div className="rounded-lg border border-glass-border bg-white/5 px-4 py-8 text-center text-sm text-gray-400">
          {users.length === 0
            ? "No users found in /users collection yet."
            : "No users match the current search or status filter."}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredUsers.map((user) => (
            <IvacUserCard
              key={user.uid}
              user={user}
              packages={packages}
              onUserUpdated={onUserUpdated}
              onEnsureStatusVisible={handleEnsureStatusVisible}
              onRefreshAll={onRefreshAll}
              onToast={onToast}
            />
          ))}
        </div>
      )}
    </div>
  );
}
