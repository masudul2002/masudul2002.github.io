"use client";

import { useMemo, useState } from "react";
import {
  computeIvacStats,
  isLifetimePlan,
  isSubscriptionExpired,
  isSubscriptionExpiringSoon,
  IVAC_USER_ROLES,
  IVAC_USER_STATUSES,
  type IvacDashboardPayload,
  type IvacGlobalConfig,
  type IvacServiceStatus,
  type IvacTrxRequest,
  type IvacUser,
  type IvacUserRole,
  type IvacUserStatus,
} from "@/lib/ivac/types";
import IvacDevicesModal from "@/components/admin/ivac/IvacDevicesModal";
import IvacTrxQueuePanel from "@/components/admin/ivac/IvacTrxQueuePanel";
import IvacPlansOffersPanel from "@/components/admin/ivac/IvacPlansOffersPanel";

interface IvacAdminClientProps {
  adminEmail: string;
  initialData: IvacDashboardPayload;
  initialError: string | null;
}

type StatusFilter =
  | "all"
  | IvacUserStatus
  | "expiring_soon"
  | "expired_or_past";

type SubTab = "users" | "trx" | "plans";

interface FeedbackBanner {
  type: "success" | "error";
  text: string;
}

interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
  onConfirm: () => Promise<void>;
}

const STATUS_BADGE_MAP: Record<IvacUserStatus, string> = {
  active: "ivac-badge-active",
  pending: "ivac-badge-pending",
  trial: "ivac-badge-trial",
  expired: "ivac-badge-suspended",
  inactive: "ivac-badge-inactive",
  suspended: "ivac-badge-suspended",
  rejected: "ivac-badge-suspended",
};

const SERVICE_STATUS_DOT: Record<IvacServiceStatus, string> = {
  operational: "bg-emerald-500",
  degraded: "bg-amber-500",
  maintenance: "bg-sky-500",
  disabled: "bg-red-500",
};

function formatDateShort(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Never";
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getDaysRemaining(iso: string | null): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  return Math.ceil((ms - Date.now()) / (24 * 60 * 60 * 1000));
}

function capitalize(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : "";
}

export default function IvacAdminClient({
  adminEmail,
  initialData,
  initialError,
}: IvacAdminClientProps) {
  const [providerLabel, setProviderLabel] = useState(initialData.providerLabel);
  const [users, setUsers] = useState<IvacUser[]>(initialData.users);
  const [trxQueue, setTrxQueue] = useState<IvacTrxRequest[]>(initialData.trxQueue);
  const [config, setConfig] = useState<IvacGlobalConfig>(initialData.config);
  const [subTab, setSubTab] = useState<SubTab>("users");

  // Search & filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  // Per-user extend controls (plan code + multiplier count)
  const activePlans = useMemo(
    () => config.plans.filter((p) => p.isActive),
    [config.plans]
  );
  const defaultPlanCode = useMemo(() => {
    const thirty = activePlans.find((p) => p.durationDays === 30);
    return thirty?.code ?? activePlans[0]?.code ?? "30d";
  }, [activePlans]);

  const [selectedPlanByUser, setSelectedPlanByUser] = useState<Record<string, string>>({});
  const [multiplierByUser, setMultiplierByUser] = useState<Record<string, number>>({});

  // Busy & notification states
  const [refreshing, setRefreshing] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(
    initialError ? { type: "error", text: initialError } : null
  );
  const [copiedUid, setCopiedUid] = useState<string | null>(null);

  // Add user modal state
  const [addOpen, setAddOpen] = useState(false);
  const [addBusy, setAddBusy] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newUid, setNewUid] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newRole, setNewRole] = useState<IvacUserRole>("user");
  const [newStatus, setNewStatus] = useState<IvacUserStatus>("active");
  const [newPlanCode, setNewPlanCode] = useState<string>(defaultPlanCode);
  const [newMaxDevices, setNewMaxDevices] = useState<string>("1");
  const [newNotes, setNewNotes] = useState("");

  // Devices modal state
  const [devicesUserId, setDevicesUserId] = useState<string | null>(null);
  const devicesUser = useMemo(
    () => users.find((u) => u.id === devicesUserId) ?? null,
    [users, devicesUserId]
  );

  // Reject user modal state
  const [rejectUser, setRejectUser] = useState<IvacUser | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectBusy, setRejectBusy] = useState(false);

  // Confirm modal state
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const stats = useMemo(() => computeIvacStats(users, trxQueue), [users, trxQueue]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (q) {
        const deviceHay = u.devices.map((d) => `${d.id} ${d.name} ${d.platform}`).join(" ");
        const haystack = `${u.name} ${u.email} ${u.uid} ${u.phone} ${u.deviceName} ${u.deviceId} ${deviceHay}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      if (statusFilter === "all") return true;
      if (statusFilter === "expiring_soon") {
        return isSubscriptionExpiringSoon(u.subscriptionExpiresAt, u.plan);
      }
      if (statusFilter === "expired_or_past") {
        return (
          u.status === "expired" ||
          isSubscriptionExpired(u.subscriptionExpiresAt, u.plan)
        );
      }
      return u.status === statusFilter;
    });
  }, [users, search, statusFilter]);

  function pushFeedback(type: "success" | "error", text: string) {
    setFeedback({ type, text });
  }

  async function refreshAll() {
    setRefreshing(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/ivac/users", { cache: "no-store" });
      const data = (await res.json()) as Partial<IvacDashboardPayload> & { error?: string };
      if (!res.ok || data.error) {
        throw new Error(data.error || "Failed to refresh IVAC SlotFast data.");
      }
      if (data.users) setUsers(data.users);
      if (data.trxQueue) setTrxQueue(data.trxQueue);
      if (data.config) setConfig(data.config);
      if (data.providerLabel) setProviderLabel(data.providerLabel);
      pushFeedback("success", "IVAC SlotFast dashboard refreshed.");
    } catch (err: unknown) {
      pushFeedback("error", err instanceof Error ? err.message : "Failed to refresh data.");
    } finally {
      setRefreshing(false);
    }
  }

  async function patchUser(
    userId: string,
    payload: Record<string, unknown>,
    successMsg: string
  ): Promise<IvacUser | null> {
    setBusyUserId(userId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/ivac/users/${encodeURIComponent(userId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { user?: IvacUser; error?: string };
      if (!res.ok || !data.user) {
        throw new Error(data.error || "Failed to update user.");
      }
      const updatedUser = data.user;
      setUsers((prev) => prev.map((u) => (u.id === updatedUser.id ? updatedUser : u)));
      pushFeedback("success", successMsg);
      return updatedUser;
    } catch (err: unknown) {
      pushFeedback("error", err instanceof Error ? err.message : "Failed to update user.");
      return null;
    } finally {
      setBusyUserId(null);
    }
  }

  function getSelectedPlan(userId: string) {
    const code = selectedPlanByUser[userId] ?? defaultPlanCode;
    return (
      activePlans.find((p) => p.code === code) ??
      config.plans.find((p) => p.code === code) ??
      activePlans[0] ??
      config.plans[0]
    );
  }

  function getMultiplier(userId: string): number {
    const val = multiplierByUser[userId];
    return typeof val === "number" && Number.isFinite(val) && val >= 1 ? val : 1;
  }

  async function handleExtendUser(user: IvacUser) {
    const plan = getSelectedPlan(user.id);
    const count = getMultiplier(user.id);
    if (!plan) return;

    if (plan.durationDays === 0 || isLifetimePlan(plan.code)) {
      await patchUser(
        user.id,
        { status: "active", plan: "lifetime", subscriptionExpiresAt: null },
        `Activated Lifetime access for ${user.name || user.email}.`
      );
      return;
    }

    const totalDays = plan.durationDays * count;
    await patchUser(
      user.id,
      {
        status: "active",
        plan: plan.code,
        extendDays: totalDays,
      },
      `Extended ${user.name || user.email} by +${totalDays} days (${count} × ${plan.label}).`
    );
  }

  async function handleIncrementDevice(user: IvacUser) {
    await patchUser(
      user.id,
      { incrementDevices: 1 },
      `Added +1 device slot for ${user.name || user.email} (max ${user.maxDevices + 1}).`
    );
  }

  async function handleSetPending(user: IvacUser) {
    await patchUser(
      user.id,
      { status: "pending" },
      `Moved ${user.name || user.email} to Pending status.`
    );
  }

  function promptSuspend(user: IvacUser) {
    setConfirmDialog({
      title: "Suspend User Access",
      message: `Suspend IVAC SlotFast access for ${user.name} (${user.email})? They will be blocked on the next license check.`,
      confirmLabel: "Suspend",
      danger: true,
      onConfirm: async () => {
        await patchUser(
          user.id,
          { status: "suspended" },
          `Suspended access for ${user.name || user.email}.`
        );
      },
    });
  }

  function promptExpire(user: IvacUser) {
    setConfirmDialog({
      title: "Expire Subscription Immediately",
      message: `Immediately expire the active subscription for ${user.name} (${user.email}) and mark their status as Expired?`,
      confirmLabel: "Expire Now",
      danger: true,
      onConfirm: async () => {
        await patchUser(
          user.id,
          { expireNow: true },
          `Expired subscription immediately for ${user.name || user.email}.`
        );
      },
    });
  }

  function promptDelete(user: IvacUser) {
    setConfirmDialog({
      title: "Delete User Permanently",
      message: `Permanently delete ${user.name} (${user.email}, UID: ${user.uid}) and revoke all IVAC SlotFast access?`,
      confirmLabel: "Delete User",
      danger: true,
      onConfirm: async () => {
        setBusyUserId(user.id);
        try {
          const res = await fetch(`/api/admin/ivac/users/${encodeURIComponent(user.id)}`, {
            method: "DELETE",
          });
          const data = (await res.json()) as { deleted?: boolean; error?: string };
          if (!res.ok || data.error) {
            throw new Error(data.error || "Failed to delete user.");
          }
          setUsers((prev) => prev.filter((u) => u.id !== user.id));
          pushFeedback("success", `Deleted user ${user.name || user.email}.`);
        } catch (err: unknown) {
          pushFeedback("error", err instanceof Error ? err.message : "Failed to delete user.");
        } finally {
          setBusyUserId(null);
        }
      },
    });
  }

  async function handleConfirmRejectUser(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectUser) return;
    setRejectBusy(true);
    const updated = await patchUser(
      rejectUser.id,
      {
        status: "rejected",
        rejectionReason: rejectReason.trim() || "Access request rejected by admin",
      },
      `Rejected ${rejectUser.name || rejectUser.email}.`
    );
    setRejectBusy(false);
    if (updated) {
      setRejectUser(null);
      setRejectReason("");
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setAddBusy(true);
    setFeedback(null);
    try {
      const chosenPlan =
        config.plans.find((p) => p.code === newPlanCode) ?? config.plans[0];
      const body: Record<string, unknown> = {
        name: newName.trim(),
        email: newEmail.trim(),
        phone: newPhone.trim(),
        role: newRole,
        status: newStatus,
        plan: chosenPlan?.code ?? newPlanCode,
        maxDevices: Math.max(1, Number(newMaxDevices) || 1),
        notes: newNotes.trim(),
      };
      if (newUid.trim()) body.uid = newUid.trim();
      if (chosenPlan && chosenPlan.durationDays > 0 && newStatus === "active") {
        body.extendDays = chosenPlan.durationDays;
      }

      const res = await fetch("/api/admin/ivac/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { user?: IvacUser; error?: string };
      if (!res.ok || !data.user) {
        throw new Error(data.error || "Failed to register user.");
      }
      setUsers((prev) => [data.user!, ...prev]);
      pushFeedback("success", `Registered ${data.user.name} (${data.user.email}).`);
      setAddOpen(false);
      setNewName("");
      setNewEmail("");
      setNewUid("");
      setNewPhone("");
      setNewRole("user");
      setNewStatus("active");
      setNewPlanCode(defaultPlanCode);
      setNewMaxDevices("1");
      setNewNotes("");
    } catch (err: unknown) {
      pushFeedback("error", err instanceof Error ? err.message : "Failed to register user.");
    } finally {
      setAddBusy(false);
    }
  }

  async function runConfirmDialog() {
    if (!confirmDialog) return;
    setConfirmBusy(true);
    try {
      await confirmDialog.onConfirm();
    } finally {
      setConfirmBusy(false);
      setConfirmDialog(null);
    }
  }

  function copyUid(uid: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(uid);
      setCopiedUid(uid);
      setTimeout(() => setCopiedUid((prev) => (prev === uid ? null : prev)), 1500);
    }
  }

  const inputCls =
    "w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-primary transition-colors";

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 sm:py-10">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-white border border-glass-border p-1.5 flex items-center justify-center shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/ivac-slotfast.svg"
              alt="IVAC SlotFast"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-bold text-white">
                IVAC SlotFast Super Admin
              </h1>
              <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-md bg-primary/10 border border-primary/30 text-primary">
                {providerLabel}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-gray-400 mt-1">
              Full license, device slot, TrxID queue, and plan offer management for{" "}
              <span className="font-mono text-gray-300">appointment.ivacbd.com</span> extension.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="https://microsoftedge.microsoft.com/addons/detail/ivac-slotfast/gkcaemiopidomifgpjpnhgohdfnlaaoj"
            target="_blank"
            rel="noopener noreferrer"
            className="bg-white/5 border border-white/10 text-gray-300 font-semibold py-2 px-3 rounded-lg hover:border-primary/40 hover:text-primary transition-colors text-xs inline-flex items-center gap-1.5"
          >
            <i className="fab fa-edge"></i>
            <span className="hidden sm:inline">Edge Store</span>
          </a>
          <a
            href="/ivac-slotfast-privacy.html"
            target="_blank"
            rel="noopener noreferrer"
            className="bg-white/5 border border-white/10 text-gray-300 font-semibold py-2 px-3 rounded-lg hover:border-primary/40 hover:text-primary transition-colors text-xs inline-flex items-center gap-1.5"
          >
            <i className="fas fa-shield-alt"></i>
            <span className="hidden sm:inline">Privacy</span>
          </a>
          <button
            type="button"
            onClick={refreshAll}
            disabled={refreshing}
            className="bg-white/5 border border-white/10 text-gray-300 font-semibold py-2 px-3 rounded-lg hover:bg-white/10 transition-colors text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <i className={`fas fa-sync-alt ${refreshing ? "fa-spin" : ""}`}></i>
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="bg-primary text-black font-bold py-2 px-3.5 rounded-lg hover:opacity-90 transition-opacity text-xs inline-flex items-center gap-1.5"
          >
            <i className="fas fa-user-plus"></i>
            Add User
          </button>
        </div>
      </div>

      {/* Inline Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`mb-6 rounded-xl border px-4 py-3 text-xs sm:text-sm flex items-center justify-between gap-3 ${
            feedback.type === "success" ? "ivac-badge-active" : "ivac-badge-suspended"
          }`}
        >
          <span className="flex items-center gap-2 font-medium">
            <i
              className={`fas ${
                feedback.type === "success" ? "fa-check-circle" : "fa-exclamation-circle"
              }`}
            ></i>
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100 p-1"
            aria-label="Dismiss notification"
          >
            <i className="fas fa-times"></i>
          </button>
        </div>
      )}

      {/* Top 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
        {/* 1. Total Users */}
        <div className="rounded-xl bg-glass-bg border border-glass-border p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
              Total Users
            </p>
            <i className="fas fa-users text-primary text-sm"></i>
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-white mt-2 font-mono">
            {stats.totalUsers}
          </p>
          <p className="text-xs text-gray-400 mt-1">
            {stats.activeUsers} active · {stats.suspendedOrInactiveUsers + stats.rejectedUsers}{" "}
            off/rejected
          </p>
        </div>

        {/* 2. Active Subscriptions */}
        <div className="rounded-xl bg-glass-bg border border-glass-border p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
              Active Subscriptions
            </p>
            <i className="fas fa-key text-emerald-500 text-sm"></i>
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-white mt-2 font-mono">
            {stats.activeSubscriptions}
          </p>
          <p className="text-xs text-gray-400 mt-1">
            {stats.expiringSoonSubscriptions} expiring ≤7d · {stats.expiredSubscriptions} expired
          </p>
        </div>

        {/* 3. Pending Approvals / TrxIDs */}
        <div className="rounded-xl bg-glass-bg border border-glass-border p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
              Pending Approvals / TrxIDs
            </p>
            <i className="fas fa-clock text-amber-500 text-sm"></i>
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-white mt-2 font-mono">
            {stats.totalPendingApprovals}
          </p>
          <p className="text-xs text-gray-400 mt-1">
            <button
              type="button"
              onClick={() => {
                setSubTab("users");
                setStatusFilter("pending");
              }}
              className="hover:text-primary underline underline-offset-2"
            >
              {stats.pendingUsers} users
            </button>{" "}
            ·{" "}
            <button
              type="button"
              onClick={() => setSubTab("trx")}
              className="hover:text-primary underline underline-offset-2"
            >
              {stats.pendingTrxCount} TrxIDs
            </button>
          </p>
        </div>

        {/* 4. Active Admin / System Status */}
        <div className="rounded-xl bg-glass-bg border border-glass-border p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
              Admin / System Status
            </p>
            <span
              className={`w-2.5 h-2.5 rounded-full ${SERVICE_STATUS_DOT[config.serviceStatus]}`}
              title={config.serviceStatus}
            ></span>
          </div>
          <p className="text-base sm:text-lg font-bold text-white mt-2 truncate">
            {capitalize(config.serviceStatus)} · v{config.latestVersion}
          </p>
          <p className="text-xs text-gray-400 mt-1 truncate" title={adminEmail}>
            Admin: <span className="text-primary">{adminEmail || "Authenticated"}</span>
          </p>
        </div>
      </div>

      {/* Sub-Tabs Navigation: Users & Devices | TrxID Queue | Plans & Offers */}
      <div className="flex gap-2 overflow-x-auto pb-1 mb-6">
        <button
          type="button"
          onClick={() => setSubTab("users")}
          className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold border whitespace-nowrap shrink-0 transition-colors inline-flex items-center gap-2 ${
            subTab === "users"
              ? "bg-primary/15 border-primary/40 text-primary"
              : "bg-glass-bg border-glass-border text-gray-400 hover:text-white"
          }`}
        >
          <i className="fas fa-users-cog text-xs"></i>
          Users &amp; Devices
          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-white/10">
            {users.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab("trx")}
          className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold border whitespace-nowrap shrink-0 transition-colors inline-flex items-center gap-2 ${
            subTab === "trx"
              ? "bg-primary/15 border-primary/40 text-primary"
              : "bg-glass-bg border-glass-border text-gray-400 hover:text-white"
          }`}
        >
          <i className="fas fa-receipt text-xs"></i>
          TrxID Queue
          {stats.pendingTrxCount > 0 ? (
            <span className="font-mono text-[11px] px-1.5 py-0.5 rounded border ivac-badge-pending">
              {stats.pendingTrxCount}
            </span>
          ) : (
            <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-white/10">
              {trxQueue.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab("plans")}
          className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold border whitespace-nowrap shrink-0 transition-colors inline-flex items-center gap-2 ${
            subTab === "plans"
              ? "bg-primary/15 border-primary/40 text-primary"
              : "bg-glass-bg border-glass-border text-gray-400 hover:text-white"
          }`}
        >
          <i className="fas fa-tags text-xs"></i>
          Plans &amp; Offers
          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-white/10">
            {config.plans.length}
          </span>
        </button>
      </div>

      {/* SUB-TAB 1: USERS & DEVICES */}
      {subTab === "users" && (
        <div className="space-y-4">
          {/* Search & Status Filter */}
          <div className="rounded-xl bg-glass-bg border border-glass-border p-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <div className="md:col-span-6 relative">
                <i className="fas fa-search absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-gray-400"></i>
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search email, name, UID, phone, or bound device..."
                  className={`${inputCls} pl-9`}
                />
              </div>

              <div className="md:col-span-4">
                <select
                  aria-label="Filter users by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                  className={inputCls}
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="pending">Pending Approval</option>
                  <option value="trial">Trial</option>
                  <option value="expiring_soon">Expiring Soon (≤ 7d)</option>
                  <option value="expired_or_past">Expired</option>
                  <option value="suspended">Suspended</option>
                  <option value="rejected">Rejected</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>

              <div className="md:col-span-2 text-xs text-gray-400 md:text-right font-mono">
                Showing <strong className="text-white">{filteredUsers.length}</strong> /{" "}
                {users.length}
              </div>
            </div>
          </div>

          {/* Empty State */}
          {filteredUsers.length === 0 ? (
            <div className="rounded-xl bg-glass-bg border border-glass-border p-10 text-center">
              <div className="w-12 h-12 rounded-xl bg-primary/10 border border-primary/25 text-primary flex items-center justify-center mx-auto mb-3">
                <i className="fas fa-users-slash text-lg"></i>
              </div>
              <h2 className="text-base font-bold text-white">
                {users.length === 0
                  ? "No IVAC SlotFast users loaded yet"
                  : "No users match your search or status filter"}
              </h2>
              <p className="text-xs sm:text-sm text-gray-400 mt-1 max-w-md mx-auto">
                {users.length === 0
                  ? `Active backend: ${providerLabel}. Add a user directly below, or configure Firebase Admin env vars in Vercel to load live extension users.`
                  : "Reset your search text or switch the status dropdown to view other users."}
              </p>
              <div className="mt-5 flex justify-center gap-2.5 flex-wrap">
                {users.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => setAddOpen(true)}
                    className="bg-primary text-black font-bold py-2 px-4 rounded-lg text-xs sm:text-sm inline-flex items-center gap-1.5"
                  >
                    <i className="fas fa-user-plus"></i>
                    Register First User
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setStatusFilter("all");
                    }}
                    className="bg-white/5 border border-white/10 text-gray-300 font-semibold py-2 px-4 rounded-lg text-xs sm:text-sm hover:bg-white/10"
                  >
                    Clear Filters
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredUsers.map((user) => {
                const isBusy = busyUserId === user.id;
                const expired =
                  user.status === "expired" ||
                  isSubscriptionExpired(user.subscriptionExpiresAt, user.plan);
                const expiringSoon = isSubscriptionExpiringSoon(
                  user.subscriptionExpiresAt,
                  user.plan
                );
                const daysLeft = getDaysRemaining(user.subscriptionExpiresAt);
                const chosenPlanCode = selectedPlanByUser[user.id] ?? defaultPlanCode;
                const multiplier = getMultiplier(user.id);

                return (
                  <div
                    key={user.id}
                    className="rounded-xl bg-glass-bg border border-glass-border p-4 sm:p-5 space-y-4"
                  >
                    {/* Top Row: User Info + Subscription + Device Meta */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
                      <div className="lg:col-span-5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm sm:text-base font-bold text-white truncate">
                            {user.name}
                          </h3>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                              STATUS_BADGE_MAP[user.status]
                            }`}
                          >
                            {capitalize(user.status)}
                          </span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-gray-400 uppercase">
                            {user.role}
                          </span>
                        </div>
                        <p className="text-xs text-gray-400 break-all mt-0.5">{user.email}</p>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono text-gray-500 mt-1">
                          <span title={user.uid}>
                            UID: {user.uid.length > 22 ? `${user.uid.slice(0, 22)}…` : user.uid}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyUid(user.uid)}
                            className="text-primary hover:underline"
                          >
                            {copiedUid === user.uid ? "Copied" : "Copy"}
                          </button>
                          {user.phone && <span>· {user.phone}</span>}
                        </div>
                      </div>

                      <div className="lg:col-span-4 text-xs space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-gray-500 uppercase text-[10px] font-semibold">
                            Plan:
                          </span>
                          <span className="font-mono font-semibold text-white uppercase">
                            {user.plan}
                          </span>
                          {expired && (
                            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ivac-badge-suspended">
                              Expired
                            </span>
                          )}
                          {!expired && expiringSoon && daysLeft !== null && (
                            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ivac-badge-pending">
                              {daysLeft}d left
                            </span>
                          )}
                        </div>
                        <div className="text-gray-400">
                          Validity:{" "}
                          <strong className="text-gray-200">
                            {isLifetimePlan(user.plan)
                              ? "Lifetime"
                              : user.subscriptionExpiresAt
                              ? formatDateShort(user.subscriptionExpiresAt)
                              : "No expiry set"}
                          </strong>
                        </div>
                        {user.rejectionReason && (
                          <p className="text-[11px] text-red-400">
                            Rejected: {user.rejectionReason}
                          </p>
                        )}
                      </div>

                      <div className="lg:col-span-3 text-xs space-y-1 lg:text-right">
                        <div className="text-gray-300 font-mono">
                          Devices:{" "}
                          <strong className="text-white">
                            {user.devices.length} / {user.maxDevices}
                          </strong>
                          {user.extensionVersion && (
                            <span className="text-gray-500 ml-1.5">v{user.extensionVersion}</span>
                          )}
                        </div>
                        <div className="text-[11px] text-gray-500">
                          Last active: {formatDateTime(user.lastActiveAt)}
                        </div>
                        {user.notes && (
                          <p className="text-[11px] text-gray-400 truncate" title={user.notes}>
                            Note: {user.notes}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Super Admin Inline Action Controls */}
                    <div className="pt-3 border-t border-glass-border/60 flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
                      {/* Left: Plan selector + Multiplier + Extend + +1 Dev */}
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label={`Select plan for ${user.name}`}
                          value={chosenPlanCode}
                          onChange={(e) =>
                            setSelectedPlanByUser((prev) => ({
                              ...prev,
                              [user.id]: e.target.value,
                            }))
                          }
                          className="bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-primary"
                        >
                          {(activePlans.length > 0 ? activePlans : config.plans).map((p) => (
                            <option key={p.id} value={p.code}>
                              {p.label}
                            </option>
                          ))}
                          <option value="lifetime">Lifetime</option>
                        </select>

                        <input
                          type="number"
                          aria-label={`Multiplier count for ${user.name}`}
                          min={1}
                          max={24}
                          value={multiplier}
                          onChange={(e) =>
                            setMultiplierByUser((prev) => ({
                              ...prev,
                              [user.id]: Math.max(1, Math.min(24, Number(e.target.value) || 1)),
                            }))
                          }
                          className="w-14 bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs font-mono text-center text-white focus:outline-none focus:border-primary"
                        />

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleExtendUser(user)}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold border ivac-badge-active hover:opacity-85 transition-opacity disabled:opacity-50 inline-flex items-center gap-1"
                        >
                          <i className="fas fa-calendar-plus text-[11px]"></i>
                          {isBusy ? "..." : "Extend"}
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleIncrementDevice(user)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border ivac-badge-trial hover:opacity-85 transition-opacity disabled:opacity-50"
                          title="Add 1 extra device slot"
                        >
                          {config.extraDeviceLabel}
                        </button>
                      </div>

                      {/* Right: Pending, Suspend, Expire, Reject, Devices, Delete */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy || user.status === "pending"}
                          onClick={() => void handleSetPending(user)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border ivac-badge-pending hover:opacity-85 disabled:opacity-40"
                        >
                          Pending
                        </button>

                        <button
                          type="button"
                          disabled={isBusy || user.status === "suspended"}
                          onClick={() => promptSuspend(user)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border ivac-badge-suspended hover:opacity-85 disabled:opacity-40"
                        >
                          Suspend
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => promptExpire(user)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border ivac-badge-inactive hover:opacity-85 disabled:opacity-40"
                        >
                          Expire
                        </button>

                        <button
                          type="button"
                          disabled={isBusy || user.status === "rejected"}
                          onClick={() => {
                            setRejectUser(user);
                            setRejectReason(user.rejectionReason || "");
                          }}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border ivac-badge-suspended hover:opacity-85 disabled:opacity-40"
                        >
                          Reject
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setDevicesUserId(user.id)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-primary/10 border border-primary/30 text-primary hover:bg-primary/20 transition-colors disabled:opacity-50 inline-flex items-center gap-1"
                        >
                          <i className="fas fa-laptop text-[11px]"></i>
                          Devices ({user.devices.length}/{user.maxDevices})
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => promptDelete(user)}
                          className="p-1.5 rounded-lg text-xs text-gray-400 hover:text-red-400 hover:bg-red-500/10 border border-transparent hover:border-red-500/25 disabled:opacity-40"
                          title="Delete user permanently"
                          aria-label={`Delete ${user.name}`}
                        >
                          <i className="fas fa-trash-alt"></i>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: TRXID QUEUE */}
      {subTab === "trx" && (
        <IvacTrxQueuePanel
          trxQueue={trxQueue}
          plans={config.plans}
          extraDevicePriceBdt={config.extraDevicePriceBdt}
          onTrxCreated={(trx) => setTrxQueue((prev) => [trx, ...prev])}
          onTrxReviewed={(trx, updatedUser) => {
            setTrxQueue((prev) => prev.map((item) => (item.id === trx.id ? trx : item)));
            if (updatedUser) {
              setUsers((prev) => {
                const exists = prev.some((u) => u.id === updatedUser.id);
                return exists
                  ? prev.map((u) => (u.id === updatedUser.id ? updatedUser : u))
                  : [updatedUser, ...prev];
              });
            }
          }}
          onTrxDeleted={(id) => setTrxQueue((prev) => prev.filter((item) => item.id !== id))}
          onFeedback={pushFeedback}
        />
      )}

      {/* SUB-TAB 3: PLANS & OFFERS + GLOBAL CONFIG */}
      {subTab === "plans" && (
        <IvacPlansOffersPanel
          config={config}
          onConfigSaved={(next) => setConfig(next)}
          onFeedback={pushFeedback}
        />
      )}

      {/* DEVICES MANAGEMENT MODAL */}
      {devicesUser && (
        <IvacDevicesModal
          user={devicesUser}
          extraDeviceLabel={config.extraDeviceLabel}
          busy={busyUserId === devicesUser.id}
          onClose={() => setDevicesUserId(null)}
          onAdjustSlots={async (delta) => {
            await patchUser(
              devicesUser.id,
              { incrementDevices: delta },
              `Updated max device slots for ${devicesUser.name} (${Math.max(
                1,
                devicesUser.maxDevices + delta
              )}).`
            );
          }}
          onRevokeDevice={async (deviceId) => {
            await patchUser(
              devicesUser.id,
              { revokeDeviceId: deviceId },
              `Unbound device ${deviceId} from ${devicesUser.name}.`
            );
          }}
          onRevokeAll={async () => {
            await patchUser(
              devicesUser.id,
              { resetDevice: true },
              `Revoked all bound devices for ${devicesUser.name}.`
            );
          }}
        />
      )}

      {/* ADD USER MODAL */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-ivac-user-title"
        >
          <div className="admin-modal-card bg-[#0f1523] border border-glass-border rounded-xl p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-glass-border">
              <h2 id="add-ivac-user-title" className="font-bold text-base text-white">
                Register IVAC SlotFast User
              </h2>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="text-gray-400 hover:text-white p-1"
                aria-label="Close modal"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-400 uppercase">Name *</label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="User Name"
                    className={inputCls}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-400 uppercase">Email *</label>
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
                  <label className="text-xs font-semibold text-gray-400 uppercase">
                    Firebase UID (optional)
                  </label>
                  <input
                    type="text"
                    value={newUid}
                    onChange={(e) => setNewUid(e.target.value)}
                    placeholder="Auto-generated if blank"
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-400 uppercase">Phone</label>
                  <input
                    type="text"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="+880 1XXX-XXXXXX"
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-400 uppercase">Status</label>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value as IvacUserStatus)}
                    className={inputCls}
                  >
                    {IVAC_USER_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {capitalize(s)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-400 uppercase">Role</label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as IvacUserRole)}
                    className={inputCls}
                  >
                    {IVAC_USER_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {capitalize(r)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-400 uppercase">Plan</label>
                  <select
                    value={newPlanCode}
                    onChange={(e) => setNewPlanCode(e.target.value)}
                    className={inputCls}
                  >
                    {config.plans.map((p) => (
                      <option key={p.id} value={p.code}>
                        {p.label}
                      </option>
                    ))}
                    <option value="lifetime">Lifetime</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-400 uppercase">
                    Max Devs
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={newMaxDevices}
                    onChange={(e) => setNewMaxDevices(e.target.value)}
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-gray-400 uppercase">Notes</label>
                <textarea
                  rows={2}
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Optional payment reference or admin note..."
                  className={inputCls}
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="px-4 py-2 rounded-lg border border-glass-border text-gray-300 text-xs sm:text-sm hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addBusy}
                  className="px-5 py-2 rounded-lg bg-primary text-black font-bold text-xs sm:text-sm disabled:opacity-50"
                >
                  {addBusy ? "Registering..." : "Register User"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REJECT USER MODAL */}
      {rejectUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject-user-title"
        >
          <div className="admin-modal-card bg-[#0f1523] border border-glass-border rounded-xl p-6 w-full max-w-md">
            <h2 id="reject-user-title" className="text-base font-bold text-white">
              Reject User — {rejectUser.name}
            </h2>
            <p className="text-xs text-gray-400 mt-1">
              Reject access for {rejectUser.email} and optionally record a reason.
            </p>
            <form onSubmit={handleConfirmRejectUser} className="space-y-4 mt-4">
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Reason for rejection (optional)..."
                className={inputCls}
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={rejectBusy}
                  onClick={() => setRejectUser(null)}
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

      {/* CONFIRMATION DIALOG MODAL */}
      {confirmDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
        >
          <div className="admin-modal-card bg-[#0f1523] border border-glass-border rounded-xl p-6 w-full max-w-md">
            <h2 id="confirm-dialog-title" className="text-base font-bold text-white">
              {confirmDialog.title}
            </h2>
            <p className="text-sm text-gray-400 mt-2 leading-relaxed">
              {confirmDialog.message}
            </p>
            <div className="flex justify-end gap-2.5 mt-5">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmDialog(null)}
                className="px-4 py-2 rounded-lg border border-glass-border text-gray-300 text-xs sm:text-sm hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={runConfirmDialog}
                className={`px-4 py-2 rounded-lg font-bold text-xs sm:text-sm disabled:opacity-50 ${
                  confirmDialog.danger
                    ? "bg-red-600 text-white hover:bg-red-700"
                    : "bg-primary text-black"
                }`}
              >
                {confirmBusy ? "Working..." : confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
