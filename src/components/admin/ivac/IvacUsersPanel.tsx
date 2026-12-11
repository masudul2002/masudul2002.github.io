"use client";

import { useEffect, useMemo, useState } from "react";
import {
  EXTRA_DEVICE_PRICE_BDT,
  isAdminAccount,
  isLifetimeAccount,
  isMainAdminEmail,
  LICENSE_STATUS_LABELS,
  LIFETIME_PACKAGE_ID,
  LIFETIME_PACKAGE_NAME,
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
  serverTimeMs: number;
  onUserUpdated: (updatedUser: IvacUser) => void;
  onDeviceCountChanged: (
    uid: string,
    activeCount: number,
    totalCount: number
  ) => void;
  onRefreshAll: () => Promise<void>;
  onToast: (type: "success" | "error", text: string) => void;
}

type PlanSelection =
  | {
      kind: "plan";
      planType: IvacPlanType;
      packageId: string | null;
      packageName: string;
    }
  | {
      kind: "lifetime_admin";
      planType: null;
      packageId: typeof LIFETIME_PACKAGE_ID;
      packageName: typeof LIFETIME_PACKAGE_NAME;
    };

type PlanColorKey = IvacPlanType | "lifetime" | "none";
type PlanFilterKey = "all" | PlanColorKey;

const STATUS_BADGE_CLASS: Record<IvacUserStatus, string> = {
  active: "ivac-badge-active",
  pending: "ivac-badge-pending",
  expired: "ivac-badge-suspended",
  suspended: "ivac-badge-suspended",
  rejected: "ivac-badge-suspended",
};

const PLAN_BADGE_CLASS: Record<PlanColorKey, string> = {
  "15d": "ivac-plan-15d",
  "30d": "ivac-plan-30d",
  "90d": "ivac-plan-90d",
  "180d": "ivac-plan-180d",
  lifetime: "ivac-plan-lifetime",
  none: "ivac-plan-none",
};

const CARD_ACCENT_CLASS: Record<PlanColorKey, string> = {
  "15d": "ivac-card-15d",
  "30d": "ivac-card-30d",
  "90d": "ivac-card-90d",
  "180d": "ivac-card-180d",
  lifetime: "ivac-card-admin",
  none: "ivac-card-none",
};

const PLAN_LEGEND_ITEMS: ReadonlyArray<{
  key: Exclude<PlanColorKey, "none">;
  label: string;
  dotClass: string;
}> = [
  { key: "15d", label: "15 Days", dotClass: "ivac-dot-15d" },
  { key: "30d", label: "1 Month (30d)", dotClass: "ivac-dot-30d" },
  { key: "90d", label: "3 Months (90d)", dotClass: "ivac-dot-90d" },
  { key: "180d", label: "6 Months (180d)", dotClass: "ivac-dot-180d" },
  { key: "lifetime", label: "Lifetime Admin", dotClass: "ivac-dot-lifetime" },
];

function getUserPlanColorKey(user: IvacUser): PlanColorKey {
  if (isLifetimeAccount(user) || isAdminAccount(user)) {
    return "lifetime";
  }
  if (user.planType) return user.planType;
  return "none";
}

function getDefaultSelectionValue(
  user: IvacUser,
  packages: IvacPackage[]
): string {
  if (isLifetimeAccount(user)) {
    return JSON.stringify({
      kind: "lifetime_admin",
      planType: null,
      packageId: LIFETIME_PACKAGE_ID,
      packageName: LIFETIME_PACKAGE_NAME,
    } satisfies PlanSelection);
  }
  if (user.packageId) {
    const matchedPkg = packages.find((p) => p.id === user.packageId);
    if (matchedPkg) {
      return JSON.stringify({
        kind: "plan",
        planType: matchedPkg.durationKey,
        packageId: matchedPkg.id,
        packageName: matchedPkg.name,
      } satisfies PlanSelection);
    }
  }
  const baseKey: IvacPlanType = user.planType ?? "30d";
  const basePlan = SUBSCRIPTION_PLANS[baseKey];
  return JSON.stringify({
    kind: "plan",
    planType: basePlan.id,
    packageId: null,
    packageName: basePlan.label,
  } satisfies PlanSelection);
}

function formatExpiryDate(iso: string | null): string {
  if (!iso) return "No expiry";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "No expiry";
  return `Exp: ${d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })}`;
}

function formatLastSeen(iso: string | null): string {
  if (!iso) return "Never seen";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Never seen";
  return `Last seen: ${d.toLocaleString()}`;
}

function getPlanPillText(user: IvacUser): string {
  if (isLifetimeAccount(user)) {
    return user.packageName || LIFETIME_PACKAGE_NAME;
  }
  if (user.packageName) {
    return `${user.packageName}${user.planType ? ` · ${user.planType}` : ""}`;
  }
  if (user.planType) {
    return `${SUBSCRIPTION_PLANS[user.planType]?.label ?? user.planType} · ${user.planType}`;
  }
  return "No Plan";
}

interface ValidityCountdown {
  label: string;
  badgeClass: string;
  title: string;
}

function computeValidityCountdown(
  user: IvacUser,
  nowMs: number
): ValidityCountdown | null {
  if (isLifetimeAccount(user)) {
    return {
      label: "Lifetime",
      badgeClass: "ivac-plan-lifetime",
      title: "Permanent Admin — Never expires",
    };
  }
  if (!user.expiresAt) return null;

  const expiresMs = Date.parse(user.expiresAt);
  if (!Number.isFinite(expiresMs)) return null;
  if (nowMs <= 0) return null;

  const diffMs = expiresMs - nowMs;
  if (diffMs <= 0) {
    return {
      label: "-0d · Expired",
      badgeClass: "ivac-badge-suspended",
      title: `Expired on ${new Date(expiresMs).toLocaleString()}`,
    };
  }

  const totalMinutes = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = Math.max(1, totalMinutes % 60);

  if (days >= 1) {
    return {
      label: `-${days}d left`,
      badgeClass: days <= 3 ? "ivac-badge-pending" : "ivac-badge-active",
      title: `-${days}d ${hours}h remaining (expires ${new Date(expiresMs).toLocaleString()})`,
    };
  }

  if (hours >= 1) {
    return {
      label: `-${hours}h left`,
      badgeClass: "ivac-badge-pending",
      title: `-${hours}h ${mins}m remaining (expires ${new Date(expiresMs).toLocaleString()})`,
    };
  }

  return {
    label: `-${mins}m left`,
    badgeClass: "ivac-badge-pending",
    title: `-${mins}m remaining (expires ${new Date(expiresMs).toLocaleString()})`,
  };
}

interface UserCardProps {
  user: IvacUser;
  packages: IvacPackage[];
  nowMs: number;
  onUserUpdated: (updatedUser: IvacUser) => void;
  onDeviceCountChanged: (
    uid: string,
    activeCount: number,
    totalCount: number
  ) => void;
  onEnsureStatusVisible: (nextStatus: IvacUserStatus) => void;
  onRefreshAll: () => Promise<void>;
  onToast: (type: "success" | "error", text: string) => void;
}

function IvacUserCard({
  user,
  packages,
  nowMs,
  onUserUpdated,
  onDeviceCountChanged,
  onEnsureStatusVisible,
  onRefreshAll,
  onToast,
}: UserCardProps) {
  const isAdmin = isAdminAccount(user);
  const isPrimaryAdmin = isMainAdminEmail(user.email);
  const isLifetime = isLifetimeAccount(user);
  const planColorKey = getUserPlanColorKey(user);
  const countdown = computeValidityCountdown(user, nowMs);

  const defaultSelectVal = useMemo(
    () => getDefaultSelectionValue(user, packages),
    [user, packages]
  );

  const [planOverride, setPlanOverride] = useState<string | null>(null);
  const [maxDevOverride, setMaxDevOverride] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Inline Devices Box state
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [devicesLoading, setDevicesLoading] = useState(false);
  const [devices, setDevices] = useState<IvacDevice[] | null>(null);
  const [bindDeviceInput, setBindDeviceInput] = useState("");

  const isUnlimitedDevices = isAdmin && user.maxDevices === null;
  const currentMaxDev =
    typeof user.maxDevices === "number" &&
    Number.isInteger(user.maxDevices) &&
    user.maxDevices >= 1
      ? user.maxDevices
      : 1;

  const activeDevicesCount = devices
    ? devices.filter((d) => d.active && !d.revoked).length
    : user.activeDevicesCount;
  const totalDevicesCount = devices ? devices.length : user.totalDevicesCount;

  const selectedPlanJson = planOverride ?? defaultSelectVal;
  const maxDevDraft = maxDevOverride ?? String(currentMaxDev);

  const parsedSelection = useMemo<PlanSelection>(() => {
    try {
      return JSON.parse(selectedPlanJson) as PlanSelection;
    } catch {
      return {
        kind: "plan",
        planType: "30d",
        packageId: null,
        packageName: SUBSCRIPTION_PLANS["30d"].label,
      };
    }
  }, [selectedPlanJson]);

  const devicePillClass = isUnlimitedDevices
    ? "ivac-plan-lifetime"
    : activeDevicesCount > currentMaxDev
      ? "ivac-device-pill-over"
      : activeDevicesCount > 0
        ? "ivac-device-pill-full"
        : "ivac-device-pill";

  const devicePillLabel = isUnlimitedDevices
    ? `Devices: ${activeDevicesCount}/∞`
    : `Devices: ${activeDevicesCount}/${currentMaxDev}`;

  function syncDevicesList(nextList: IvacDevice[]) {
    setDevices(nextList);
    const active = nextList.filter((d) => d.active && !d.revoked).length;
    onDeviceCountChanged(user.uid, active, nextList.length);
  }

  async function patchLicense(
    actionKey: string,
    payload: {
      status?: "" | IvacUserStatus;
      planType?: IvacPlanType | null;
      packageId?: string | null;
      packageName?: string | null;
      extendExisting?: boolean;
      maxDevices?: number | null;
      lifetimeAdmin?: boolean;
      role?: "user" | "admin";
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
      } else if (payload.lifetimeAdmin) {
        onEnsureStatusVisible("active");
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
    if (parsedSelection.kind === "lifetime_admin") {
      await patchLicense("activate", { lifetimeAdmin: true });
      return;
    }

    await patchLicense("activate", {
      status: "active",
      planType: parsedSelection.planType,
      packageId: parsedSelection.packageId,
      packageName: parsedSelection.packageName,
      extendExisting: user.status === "active" && !isLifetime,
    });
  }

  async function handleMaxDevicesCommit(rawValue: string) {
    const parsed = Number(rawValue);
    const nextVal = Math.max(
      1,
      Math.min(20, Number.isFinite(parsed) ? Math.trunc(parsed) : 1)
    );
    if (!isUnlimitedDevices && nextVal === currentMaxDev) {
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
      syncDevicesList(Array.isArray(data.devices) ? data.devices : []);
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
        syncDevicesList(data.devices);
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
        syncDevicesList(data.devices);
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
      syncDevicesList(Array.isArray(data.devices) ? data.devices : []);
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
        syncDevicesList(data.devices);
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
  const loadedDevices = devices ?? [];
  const primaryActionLabel =
    busyKey === "activate"
      ? "Saving..."
      : parsedSelection.kind === "lifetime_admin"
        ? "Set Lifetime"
        : user.status === "active" && !isLifetime
          ? "Extend"
          : "Activate";

  return (
    <div
      className={`rounded-xl border border-glass-border bg-white/5 p-4 space-y-3.5 transition-colors ${CARD_ACCENT_CLASS[planColorKey]}`}
    >
      {/* Card Header: Identity + Metadata Left, Corner Badges (Admin / Devices / Status) Right */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5">
        <div className="min-w-0 space-y-1.5">
          {/* Email + Admin Crown/Shield Badge */}
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wide border ivac-plan-lifetime shrink-0">
                <i className="fas fa-shield-alt text-[10px]" aria-hidden="true" />
                {isPrimaryAdmin ? "Super Admin" : "Admin"}
              </span>
            )}
            <span className="text-sm sm:text-[15px] font-semibold text-white break-all">
              {user.email || user.uid}
            </span>
          </div>

          {/* Display name + Package Pill + Expiry + Live Remaining Countdown */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-gray-400">
            {user.displayName && (
              <span className="font-medium text-gray-300">
                {user.displayName}
              </span>
            )}

            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${PLAN_BADGE_CLASS[planColorKey]}`}
            >
              {getPlanPillText(user)}
            </span>

            <span className="text-gray-400">
              {isLifetime
                ? "Permanent · No Expiry"
                : formatExpiryDate(user.expiresAt)}
            </span>

            {countdown && (
              <span
                title={countdown.title}
                className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold tabular-nums border ${countdown.badgeClass}`}
              >
                {countdown.label}
              </span>
            )}
          </div>
        </div>

        {/* Corner Badges: Active/Bound Devices Pill + Status Pill */}
        <div className="flex flex-wrap items-center gap-2 sm:justify-end shrink-0">
          <button
            type="button"
            disabled={devicesLoading}
            onClick={() => void handleToggleDevices()}
            title={`${activeDevicesCount} active / ${totalDevicesCount} total bound devices (${isUnlimitedDevices ? "Unlimited allowed" : `${currentMaxDev} allowed`}). Click to manage devices.`}
            className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full text-xs font-mono font-semibold border transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer ${devicePillClass}`}
          >
            <i className="fas fa-laptop text-[10px]" aria-hidden="true" />
            <span>{devicesLoading ? "Loading..." : devicePillLabel}</span>
          </button>

          <span
            className={`inline-flex items-center h-7 px-2.5 rounded-full text-xs font-semibold border ${STATUS_BADGE_CLASS[user.status]}`}
          >
            {isPrimaryAdmin
              ? "Active · Permanent"
              : (LICENSE_STATUS_LABELS[user.status] ?? user.status)}
          </span>
        </div>
      </div>

      {/* Action Controls: Spacious mobile-first layout, clean inline toolbar on desktop */}
      {isPrimaryAdmin ? (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-2 border-t border-glass-border">
          <div className="flex flex-wrap items-center gap-2 text-xs text-gray-400">
            <i
              className="fas fa-lock text-amber-400 text-[11px]"
              aria-hidden="true"
            />
            <span>
              Protected primary Super Admin account (Permanent Lifetime access,
              unlimited devices).
            </span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            {(!isLifetime || user.role !== "admin" || user.status !== "active") && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void patchLicense("activate", { lifetimeAdmin: true })
                }
                className="h-10 sm:h-8 px-3.5 rounded-md text-xs font-semibold border ivac-plan-lifetime hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
              >
                Sync Lifetime Admin
              </button>
            )}
            <button
              type="button"
              disabled={devicesLoading}
              onClick={() => void handleToggleDevices()}
              className={`h-10 sm:h-8 px-3.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                devicesOpen
                  ? "border-primary text-primary bg-primary/10"
                  : "border-glass-border bg-white/5 text-gray-200 hover:border-primary/60 hover:text-primary"
              }`}
            >
              {devicesLoading ? "Loading..." : `Manage Devices (${activeDevicesCount})`}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5 pt-2 border-t border-glass-border">
          {/* Row 1: Plan Selection + Activate/Extend + Max Device Slot Controls */}
          <div className="flex flex-col lg:flex-row lg:items-center gap-2">
            {/* Plan + Primary CTA */}
            <div className="flex flex-col sm:flex-row gap-2 flex-1 min-w-0">
              <select
                aria-label="Subscription package or duration"
                value={selectedPlanJson}
                onChange={(e) => setPlanOverride(e.target.value)}
                disabled={isBusy}
                className="w-full sm:flex-1 sm:min-w-[200px] h-10 sm:h-9 px-3 rounded-md text-sm sm:text-xs bg-black/40 border border-glass-border text-white focus:outline-none focus:border-primary"
              >
                {packages.length > 0 && (
                  <optgroup label="Custom Packages">
                    {packages.map((pkg) => {
                      const pricePart =
                        pkg.price !== null
                          ? ` · ${pkg.price} ${pkg.currency}`
                          : "";
                      const optVal = JSON.stringify({
                        kind: "plan",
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
                      kind: "plan",
                      planType: plan.id,
                      packageId: null,
                      packageName: plan.label,
                    } satisfies PlanSelection);
                    return (
                      <option key={plan.id} value={optVal}>
                        {`${plan.label} (${plan.id})`}
                      </option>
                    );
                  })}
                </optgroup>
                <optgroup label="Admin / Permanent">
                  <option
                    value={JSON.stringify({
                      kind: "lifetime_admin",
                      planType: null,
                      packageId: LIFETIME_PACKAGE_ID,
                      packageName: LIFETIME_PACKAGE_NAME,
                    } satisfies PlanSelection)}
                  >
                    Lifetime Admin (Permanent · Unlimited Devices)
                  </option>
                </optgroup>
              </select>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleActivateOrExtend()}
                className="w-full sm:w-auto h-10 sm:h-9 px-4 rounded-md text-sm sm:text-xs font-semibold bg-primary text-black hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer shrink-0"
              >
                {primaryActionLabel}
              </button>
            </div>

            {/* Device Limit Controls */}
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs text-gray-400">
                <span>Max:</span>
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
                  className="h-10 sm:h-9 w-20 sm:w-16 px-2.5 rounded-md text-sm sm:text-xs font-mono text-center bg-black/40 border border-glass-border text-white focus:outline-none focus:border-primary"
                />
              </label>

              <button
                type="button"
                disabled={isBusy}
                title={`Approve 1 extra simultaneous device (${currentMaxDev} → ${currentMaxDev + 1})`}
                onClick={() => void handleAddExtraDevice()}
                className="flex-1 sm:flex-none h-10 sm:h-9 px-3 rounded-md text-xs font-semibold border ivac-badge-pending hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
              >
                {`+1 Dev (+${EXTRA_DEVICE_PRICE_BDT} BDT)`}
              </button>

              {!isUnlimitedDevices && currentMaxDev > 1 && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleResetSingleDevice()}
                  className="h-10 sm:h-9 px-3 rounded-md text-xs font-medium border border-glass-border bg-white/5 text-gray-200 hover:border-primary/60 hover:text-primary disabled:opacity-50 transition-colors cursor-pointer"
                >
                  Reset 1 Dev
                </button>
              )}
            </div>
          </div>

          {/* Row 2: Lifecycle Status Actions + Devices Drawer Button */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void patchLicense("pending", { status: "pending" })}
              className="h-10 sm:h-8 px-3 rounded-md text-xs font-medium border border-glass-border bg-white/5 text-gray-200 hover:border-primary/60 hover:text-primary disabled:opacity-50 transition-colors cursor-pointer"
            >
              Pending
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                void patchLicense("suspended", { status: "suspended" })
              }
              className="h-10 sm:h-8 px-3 rounded-md text-xs font-medium border border-glass-border bg-white/5 text-gray-200 hover:border-primary/60 hover:text-primary disabled:opacity-50 transition-colors cursor-pointer"
            >
              Suspend
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => void patchLicense("expired", { status: "expired" })}
              className="h-10 sm:h-8 px-3 rounded-md text-xs font-medium border border-glass-border bg-white/5 text-gray-200 hover:border-primary/60 hover:text-primary disabled:opacity-50 transition-colors cursor-pointer"
            >
              Expire
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                void patchLicense("rejected", { status: "rejected" })
              }
              className="h-10 sm:h-8 px-3 rounded-md text-xs font-medium border ivac-badge-suspended hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
            >
              Reject
            </button>

            <button
              type="button"
              disabled={devicesLoading}
              onClick={() => void handleToggleDevices()}
              className={`col-span-2 sm:col-span-1 h-10 sm:h-8 px-3.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                devicesOpen
                  ? "border-primary text-primary bg-primary/10"
                  : "border-glass-border bg-white/5 text-gray-200 hover:border-primary/60 hover:text-primary"
              }`}
            >
              {devicesLoading
                ? "Loading Devices..."
                : devicesOpen
                  ? "Hide Devices"
                  : `Devices (${activeDevicesCount}/${isUnlimitedDevices ? "∞" : currentMaxDev})`}
            </button>
          </div>
        </div>
      )}

      {/* Inline Expandable Devices Box (Spacious Mobile-Friendly Binding & Management) */}
      {devicesOpen && (
        <div className="pt-3.5 border-t border-glass-border space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-gray-400">
              {loadedDevices.length === 0
                ? `0 / ${isUnlimitedDevices ? "∞" : currentMaxDev} devices (Unbound)`
                : `${activeDevicesCount} active · ${loadedDevices.length} total / ${isUnlimitedDevices ? "∞" : currentMaxDev} allowed`}
            </span>
            {loadedDevices.length > 0 && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleResetAllDevices()}
                className="h-9 sm:h-7 px-3 rounded-md text-xs font-medium border border-glass-border bg-white/5 text-gray-200 hover:border-primary/60 hover:text-primary disabled:opacity-50 transition-colors cursor-pointer"
              >
                {busyKey === "reset-all-devices"
                  ? "Resetting..."
                  : "Reset All Devices"}
              </button>
            )}
          </div>

          {loadedDevices.length === 0 ? (
            <div className="rounded-lg border border-glass-border bg-black/20 px-3.5 py-3 text-xs text-gray-400">
              No registered devices yet. Account &amp; subscription remain
              intact.
            </div>
          ) : (
            <div className="space-y-2">
              {loadedDevices.map((dev) => {
                const currentlyRevoked = dev.revoked || !dev.active;
                const stateTag = currentlyRevoked ? "REVOKED" : "ACTIVE";
                const verStr = dev.extensionVersion
                  ? ` · v${dev.extensionVersion}`
                  : "";
                const reasonStr = dev.reason ? ` · ${dev.reason}` : "";

                return (
                  <div
                    key={dev.deviceId}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-lg border border-glass-border bg-black/20 p-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="text-xs font-mono text-white break-all">
                          {dev.deviceId}
                        </code>
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                            currentlyRevoked
                              ? "ivac-badge-suspended"
                              : "ivac-badge-active"
                          }`}
                        >
                          {stateTag}
                        </span>
                      </div>
                      <div className="text-[11px] text-gray-400 break-words">
                        {`${formatLastSeen(dev.lastSeenAt)}${verStr}${reasonStr}`}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleDeviceRevoked(dev)}
                        className={`h-9 sm:h-7 px-3 rounded-md text-xs font-medium border transition-opacity disabled:opacity-50 cursor-pointer ${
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
                        className="h-9 sm:h-7 px-3 rounded-md text-xs font-medium border border-glass-border bg-white/5 text-gray-300 hover:border-primary/60 hover:text-white disabled:opacity-50 transition-colors cursor-pointer"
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

          {/* Spacious Mobile-Friendly Manual Bind Device Form */}
          <div className="rounded-lg border border-glass-border bg-black/20 p-3 space-y-2">
            <label
              htmlFor={`bind-device-${user.uid}`}
              className="block text-xs font-medium text-gray-300"
            >
              Bind Device ID
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id={`bind-device-${user.uid}`}
                type="text"
                value={bindDeviceInput}
                onChange={(e) => setBindDeviceInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && bindDeviceInput.trim()) {
                    e.preventDefault();
                    void handleBindDevice();
                  }
                }}
                placeholder="Paste or type Device ID (dev_...)"
                spellCheck={false}
                autoComplete="off"
                className="w-full sm:flex-1 h-11 sm:h-9 px-3.5 rounded-md text-sm sm:text-xs font-mono bg-black/40 border border-glass-border text-white placeholder:text-gray-500 focus:outline-none focus:border-primary"
              />
              <button
                type="button"
                disabled={busyKey === "bind-dev" || !bindDeviceInput.trim()}
                onClick={() => void handleBindDevice()}
                className="w-full sm:w-auto h-11 sm:h-9 px-4 rounded-md text-sm sm:text-xs font-semibold bg-primary text-black hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer shrink-0"
              >
                {busyKey === "bind-dev" ? "Binding..." : "Bind Device"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function IvacUsersPanel({
  users,
  packages,
  serverTimeMs,
  onUserUpdated,
  onDeviceCountChanged,
  onRefreshAll,
  onToast,
}: IvacUsersPanelProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | IvacUserStatus>(
    "all"
  );
  const [planFilter, setPlanFilter] = useState<PlanFilterKey>("all");
  const [nowMs, setNowMs] = useState<number>(serverTimeMs);

  // Keep remaining validity countdowns synced live against Date.now() every 60s
  useEffect(() => {
    const initTimer = window.setTimeout(() => setNowMs(Date.now()), 0);
    const interval = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, []);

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
      if (planFilter !== "all" && getUserPlanColorKey(u) !== planFilter) {
        return false;
      }
      if (!q) return true;
      const hay =
        `${u.email || ""} ${u.displayName || ""} ${u.uid || ""} ${u.packageName || ""} ${u.planType || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [users, search, statusFilter, planFilter]);

  const { adminAccounts, regularUsers } = useMemo(() => {
    const admins: IvacUser[] = [];
    const regular: IvacUser[] = [];
    for (const u of filteredUsers) {
      if (isAdminAccount(u)) {
        admins.push(u);
      } else {
        regular.push(u);
      }
    }
    return { adminAccounts: admins, regularUsers: regular };
  }, [filteredUsers]);

  function handleEnsureStatusVisible(nextStatus: IvacUserStatus) {
    if (statusFilter !== "all" && statusFilter !== nextStatus) {
      setStatusFilter("all");
    }
  }

  return (
    <div className="rounded-xl border border-glass-border bg-glass-bg p-3.5 sm:p-5 space-y-4">
      {/* Search + Status Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by email, name, UID, or plan..."
          spellCheck={false}
          className="w-full sm:flex-1 h-10 sm:h-9 px-3.5 rounded-md text-sm bg-black/40 border border-glass-border text-white placeholder:text-gray-500 focus:outline-none focus:border-primary"
        />
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as "all" | IvacUserStatus)
          }
          className="w-full sm:w-48 h-10 sm:h-9 px-3 rounded-md text-sm bg-black/40 border border-glass-border text-white focus:outline-none focus:border-primary"
        >
          <option value="all">{`All Statuses (${statusCounts.all})`}</option>
          {USER_LIFECYCLE_STATUSES.map((st) => (
            <option key={st} value={st}>
              {`${st.charAt(0).toUpperCase() + st.slice(1)} (${statusCounts[st]})`}
            </option>
          ))}
        </select>
      </div>

      {/* Status Breakdown Strip */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {(["all", ...USER_LIFECYCLE_STATUSES] as const).map((key) => {
          const active = statusFilter === key;
          const label =
            key === "all" ? "All" : key.charAt(0).toUpperCase() + key.slice(1);
          return (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`h-8 sm:h-7 px-2.5 rounded-md border font-medium transition-colors cursor-pointer ${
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

      {/* Package Color Legend & Quick Filter */}
      <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 mr-1">
          Plans:
        </span>
        {PLAN_LEGEND_ITEMS.map((item) => {
          const active = planFilter === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() =>
                setPlanFilter((prev) => (prev === item.key ? "all" : item.key))
              }
              className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border transition-colors cursor-pointer ${
                active
                  ? PLAN_BADGE_CLASS[item.key]
                  : "border-glass-border bg-white/5 text-gray-300 hover:text-white"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full shrink-0 ${item.dotClass}`}
                aria-hidden="true"
              />
              <span>{item.label}</span>
            </button>
          );
        })}
        {planFilter !== "all" && (
          <button
            type="button"
            onClick={() => setPlanFilter("all")}
            className="h-7 px-2 text-xs text-primary hover:underline cursor-pointer"
          >
            Clear plan filter
          </button>
        )}
      </div>

      {/* Users List (Distinct Admin Section + Registered Users) */}
      {filteredUsers.length === 0 ? (
        <div className="rounded-lg border border-glass-border bg-white/5 px-4 py-8 text-center text-sm text-gray-400">
          {users.length === 0
            ? "No users found in /users collection yet."
            : "No users match the current search, status, or plan filter."}
        </div>
      ) : (
        <div className="space-y-5">
          {adminAccounts.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
                <i className="fas fa-shield-alt text-[11px]" aria-hidden="true" />
                <span>{`Admin Accounts (${adminAccounts.length})`}</span>
              </div>
              <div className="space-y-3">
                {adminAccounts.map((user) => (
                  <IvacUserCard
                    key={user.uid}
                    user={user}
                    packages={packages}
                    nowMs={nowMs}
                    onUserUpdated={onUserUpdated}
                    onDeviceCountChanged={onDeviceCountChanged}
                    onEnsureStatusVisible={handleEnsureStatusVisible}
                    onRefreshAll={onRefreshAll}
                    onToast={onToast}
                  />
                ))}
              </div>
            </div>
          )}

          {regularUsers.length > 0 && (
            <div className="space-y-2.5">
              {adminAccounts.length > 0 && (
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
                  <i className="fas fa-users text-[11px]" aria-hidden="true" />
                  <span>{`Subscribers & Users (${regularUsers.length})`}</span>
                </div>
              )}
              <div className="space-y-3">
                {regularUsers.map((user) => (
                  <IvacUserCard
                    key={user.uid}
                    user={user}
                    packages={packages}
                    nowMs={nowMs}
                    onUserUpdated={onUserUpdated}
                    onDeviceCountChanged={onDeviceCountChanged}
                    onEnsureStatusVisible={handleEnsureStatusVisible}
                    onRefreshAll={onRefreshAll}
                    onToast={onToast}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
