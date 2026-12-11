"use client";

import { useMemo, useState } from "react";
import {
  computeIvacStats,
  isSubscriptionExpired,
  isSubscriptionExpiringSoon,
  IVAC_ANNOUNCEMENT_TYPES,
  IVAC_PLANS,
  IVAC_SERVICE_STATUSES,
  IVAC_USER_ROLES,
  IVAC_USER_STATUSES,
  type IvacAnnouncementType,
  type IvacDashboardPayload,
  type IvacGlobalConfig,
  type IvacPlan,
  type IvacServiceStatus,
  type IvacUser,
  type IvacUserRole,
  type IvacUserStatus,
} from "@/lib/ivac/types";

interface IvacAdminClientProps {
  adminEmail: string;
  initialData: IvacDashboardPayload;
  initialError: string | null;
}

type StatusFilter =
  | "all"
  | IvacUserStatus
  | "pending_trial_inactive"
  | "expiring_soon"
  | "expired";

type ActiveTab = "users" | "config";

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
  inactive: "ivac-badge-inactive",
  suspended: "ivac-badge-suspended",
};

const SERVICE_STATUS_DOT: Record<IvacServiceStatus, string> = {
  operational: "bg-emerald-500",
  degraded: "bg-amber-500",
  maintenance: "bg-sky-500",
  disabled: "bg-red-500",
};

const QUICK_EXTEND_OPTIONS = [
  { label: "+7 Days", days: 7 },
  { label: "+30 Days", days: 30 },
  { label: "+90 Days", days: 90 },
  { label: "+1 Year", days: 365 },
] as const;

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

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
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
  const [config, setConfig] = useState<IvacGlobalConfig>(initialData.config);
  const [activeTab, setActiveTab] = useState<ActiveTab>("users");

  // Search & filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [planFilter, setPlanFilter] = useState<"all" | IvacPlan>("all");

  // Busy & notification states
  const [refreshing, setRefreshing] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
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
  const [newPlan, setNewPlan] = useState<IvacPlan>("monthly");
  const [newDurationDays, setNewDurationDays] = useState<string>("30");
  const [newNotes, setNewNotes] = useState("");

  // Edit / subscription modal state
  const [editingUser, setEditingUser] = useState<IvacUser | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const [editPlan, setEditPlan] = useState<IvacPlan>("monthly");
  const [editStatus, setEditStatus] = useState<IvacUserStatus>("active");
  const [editRole, setEditRole] = useState<IvacUserRole>("user");
  const [editExpiryInput, setEditExpiryInput] = useState("");
  const [editResetDevice, setEditResetDevice] = useState(false);
  const [editNotes, setEditNotes] = useState("");

  // Confirm modal state
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Config form draft
  const [cfgStatus, setCfgStatus] = useState<IvacServiceStatus>(config.serviceStatus);
  const [cfgEnabled, setCfgEnabled] = useState<boolean>(config.announcementEnabled);
  const [cfgTitle, setCfgTitle] = useState<string>(config.announcementTitle);
  const [cfgMessage, setCfgMessage] = useState<string>(config.announcementMessage);
  const [cfgType, setCfgType] = useState<IvacAnnouncementType>(config.announcementType);
  const [cfgLatest, setCfgLatest] = useState<string>(config.latestVersion);
  const [cfgMin, setCfgMin] = useState<string>(config.minSupportedVersion);
  const [cfgUrl, setCfgUrl] = useState<string>(config.updateUrl);

  const stats = useMemo(() => computeIvacStats(users), [users]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (q) {
        const haystack = `${u.name} ${u.email} ${u.uid} ${u.phone} ${u.deviceName} ${u.deviceId}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      if (planFilter !== "all" && u.plan !== planFilter) return false;

      if (statusFilter === "all") return true;
      if (statusFilter === "pending_trial_inactive") {
        return u.status !== "active";
      }
      if (statusFilter === "expiring_soon") {
        return isSubscriptionExpiringSoon(u.subscriptionExpiresAt, u.plan);
      }
      if (statusFilter === "expired") {
        return isSubscriptionExpired(u.subscriptionExpiresAt, u.plan);
      }
      return u.status === statusFilter;
    });
  }, [users, search, statusFilter, planFilter]);

  function syncConfigForm(next: IvacGlobalConfig) {
    setConfig(next);
    setCfgStatus(next.serviceStatus);
    setCfgEnabled(next.announcementEnabled);
    setCfgTitle(next.announcementTitle);
    setCfgMessage(next.announcementMessage);
    setCfgType(next.announcementType);
    setCfgLatest(next.latestVersion);
    setCfgMin(next.minSupportedVersion);
    setCfgUrl(next.updateUrl);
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
      if (data.config) syncConfigForm(data.config);
      if (data.providerLabel) setProviderLabel(data.providerLabel);
      setFeedback({ type: "success", text: "IVAC SlotFast data refreshed." });
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to refresh data.",
      });
    } finally {
      setRefreshing(false);
    }
  }

  async function patchUser(
    userId: string,
    payload: Record<string, unknown>,
    successMsg: string
  ) {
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
      setFeedback({ type: "success", text: successMsg });
      return updatedUser;
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update user.",
      });
      return null;
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleQuickActivate(user: IvacUser) {
    await patchUser(
      user.id,
      { status: "active" },
      `Activated access for ${user.name || user.email}.`
    );
  }

  function promptSuspend(user: IvacUser) {
    setConfirmDialog({
      title: "Suspend User Access",
      message: `Suspend IVAC SlotFast access for ${user.name} (${user.email})? They will be blocked on the next license check until re-activated.`,
      confirmLabel: "Suspend Access",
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

  function promptDelete(user: IvacUser) {
    setConfirmDialog({
      title: "Delete & Revoke Access",
      message: `Permanently delete ${user.name} (${user.email}, UID: ${user.uid}) and revoke all IVAC SlotFast access? This cannot be undone.`,
      confirmLabel: "Delete Permanently",
      danger: true,
      onConfirm: async () => {
        setBusyUserId(user.id);
        setFeedback(null);
        try {
          const res = await fetch(`/api/admin/ivac/users/${encodeURIComponent(user.id)}`, {
            method: "DELETE",
          });
          const data = (await res.json()) as { deleted?: boolean; error?: string };
          if (!res.ok || data.error) {
            throw new Error(data.error || "Failed to revoke/delete user.");
          }
          setUsers((prev) => prev.filter((u) => u.id !== user.id));
          setFeedback({
            type: "success",
            text: `Deleted and revoked access for ${user.name || user.email}.`,
          });
        } catch (err: unknown) {
          setFeedback({
            type: "error",
            text: err instanceof Error ? err.message : "Failed to delete user.",
          });
        } finally {
          setBusyUserId(null);
        }
      },
    });
  }

  function openEditModal(user: IvacUser) {
    setEditingUser(user);
    setEditPlan(user.plan);
    setEditStatus(user.status);
    setEditRole(user.role);
    setEditExpiryInput(toDatetimeLocalValue(user.subscriptionExpiresAt));
    setEditResetDevice(false);
    setEditNotes(user.notes);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setEditBusy(true);
    const payload: Record<string, unknown> = {
      plan: editPlan,
      status: editStatus,
      role: editRole,
      subscriptionExpiresAt:
        editPlan === "lifetime"
          ? null
          : editExpiryInput
          ? new Date(editExpiryInput).toISOString()
          : null,
      resetDevice: editResetDevice,
      notes: editNotes,
    };
    const updated = await patchUser(
      editingUser.id,
      payload,
      `Updated subscription & access settings for ${editingUser.name || editingUser.email}.`
    );
    setEditBusy(false);
    if (updated) {
      setEditingUser(null);
    }
  }

  async function handleQuickExtendFromModal(days: number) {
    if (!editingUser) return;
    setEditBusy(true);
    const updated = await patchUser(
      editingUser.id,
      {
        status: "active",
        plan: editPlan === "free" ? "monthly" : editPlan,
        extendDays: days,
      },
      `Extended subscription by +${days} days for ${editingUser.name || editingUser.email}.`
    );
    setEditBusy(false);
    if (updated) {
      setEditingUser(updated);
      setEditPlan(updated.plan);
      setEditStatus(updated.status);
      setEditExpiryInput(toDatetimeLocalValue(updated.subscriptionExpiresAt));
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setAddBusy(true);
    setFeedback(null);
    try {
      const daysNum = Number(newDurationDays);
      const body: Record<string, unknown> = {
        name: newName.trim(),
        email: newEmail.trim(),
        phone: newPhone.trim(),
        role: newRole,
        status: newStatus,
        plan: newPlan,
        notes: newNotes.trim(),
      };
      if (newUid.trim()) body.uid = newUid.trim();
      if (newPlan !== "lifetime" && Number.isInteger(daysNum) && daysNum > 0) {
        body.extendDays = daysNum;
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
      setFeedback({
        type: "success",
        text: `Registered ${data.user.name} (${data.user.email}).`,
      });
      setAddOpen(false);
      setNewName("");
      setNewEmail("");
      setNewUid("");
      setNewPhone("");
      setNewRole("user");
      setNewStatus("active");
      setNewPlan("monthly");
      setNewDurationDays("30");
      setNewNotes("");
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to register user.",
      });
    } finally {
      setAddBusy(false);
    }
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    setSavingConfig(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/ivac/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceStatus: cfgStatus,
          announcementEnabled: cfgEnabled,
          announcementTitle: cfgTitle,
          announcementMessage: cfgMessage,
          announcementType: cfgType,
          latestVersion: cfgLatest,
          minSupportedVersion: cfgMin,
          updateUrl: cfgUrl,
        }),
      });
      const data = (await res.json()) as { config?: IvacGlobalConfig; error?: string };
      if (!res.ok || !data.config) {
        throw new Error(data.error || "Failed to save configuration.");
      }
      syncConfigForm(data.config);
      setFeedback({
        type: "success",
        text: "IVAC SlotFast global configuration and announcement saved.",
      });
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save configuration.",
      });
    } finally {
      setSavingConfig(false);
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
    "w-full bg-white/5 border border-white/10 rounded-lg px-3.5 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-primary transition-colors";

  const activePercent =
    stats.totalUsers > 0 ? Math.round((stats.activeUsers / stats.totalUsers) * 100) : 0;

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 sm:py-10">
      {/* Page Header */}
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
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-bold text-white">
                IVAC SlotFast
              </h1>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold px-2.5 py-0.5 rounded-md bg-white/5 border border-white/10 text-gray-400">
                <span className={`w-2 h-2 rounded-full ${SERVICE_STATUS_DOT[config.serviceStatus]}`}></span>
                {capitalize(config.serviceStatus)}
              </span>
              <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-md bg-primary/10 border border-primary/30 text-primary">
                {providerLabel}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-gray-400 mt-1">
              Manage extension users, licenses, active devices, and global notices. Signed in as{" "}
              <span className="text-primary">{adminEmail}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href="/ivac-slotfast-privacy.html"
            target="_blank"
            rel="noopener noreferrer"
            className="bg-white/5 border border-white/10 text-gray-300 font-semibold py-2 px-3.5 rounded-lg hover:border-primary/40 hover:text-primary transition-colors text-xs sm:text-sm inline-flex items-center gap-1.5"
          >
            <i className="fas fa-shield-alt text-xs"></i>
            <span className="hidden sm:inline">Privacy Policy</span>
          </a>
          <button
            type="button"
            onClick={refreshAll}
            disabled={refreshing}
            className="bg-white/5 border border-white/10 text-gray-300 font-semibold py-2 px-3.5 rounded-lg hover:bg-white/10 transition-colors text-xs sm:text-sm inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <i className={`fas fa-sync-alt text-xs ${refreshing ? "fa-spin" : ""}`}></i>
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="bg-primary text-black font-bold py-2 px-4 rounded-lg hover:opacity-90 transition-opacity text-xs sm:text-sm inline-flex items-center gap-1.5"
          >
            <i className="fas fa-user-plus text-xs"></i>
            Add User
          </button>
        </div>
      </div>

      {/* Inline Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`mb-6 rounded-xl border px-4 py-3 text-xs sm:text-sm flex items-center justify-between gap-3 ${
            feedback.type === "success"
              ? "ivac-badge-active"
              : "ivac-badge-suspended"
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

      {/* Overview / KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
        <div className="rounded-xl bg-glass-bg border border-glass-border p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
              Total Users
            </p>
            <i className="fas fa-users text-primary text-sm"></i>
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-white mt-2 font-mono">
            {stats.totalUsers}
          </p>
          <p className="text-xs text-gray-400 mt-1">
            Registered extension accounts
          </p>
        </div>

        <div className="rounded-xl bg-glass-bg border border-glass-border p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
              Active Users
            </p>
            <i className="fas fa-user-check text-emerald-500 text-sm"></i>
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-white mt-2 font-mono">
            {stats.activeUsers}
          </p>
          <p className="text-xs text-gray-400 mt-1">
            {activePercent}% of total registered
          </p>
        </div>

        <div className="rounded-xl bg-glass-bg border border-glass-border p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
              Pending / Trial / Inactive
            </p>
            <i className="fas fa-user-clock text-amber-500 text-sm"></i>
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-white mt-2 font-mono">
            {stats.pendingTrialInactiveUsers}
          </p>
          <p className="text-xs text-gray-400 mt-1">
            {stats.pendingUsers} pending · {stats.trialUsers} trial ·{" "}
            {stats.suspendedOrInactiveUsers} suspended/off
          </p>
        </div>

        <div className="rounded-xl bg-glass-bg border border-glass-border p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
              Subscriptions
            </p>
            <i className="fas fa-key text-sky-500 text-sm"></i>
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-white mt-2 font-mono">
            {stats.activeSubscriptions}
          </p>
          <p className="text-xs text-gray-400 mt-1">
            {stats.expiringSoonSubscriptions} expiring ≤7d · {stats.expiredSubscriptions} expired
          </p>
        </div>
      </div>

      {/* Sub-Section Switcher */}
      <div className="flex flex-wrap items-center gap-2 mb-6">
        <button
          type="button"
          onClick={() => setActiveTab("users")}
          className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold border transition-colors inline-flex items-center gap-2 ${
            activeTab === "users"
              ? "bg-primary/15 border-primary/40 text-primary"
              : "bg-glass-bg border-glass-border text-gray-400 hover:text-white"
          }`}
        >
          <i className="fas fa-user-shield text-xs"></i>
          Users &amp; Access ({users.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("config")}
          className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold border transition-colors inline-flex items-center gap-2 ${
            activeTab === "config"
              ? "bg-primary/15 border-primary/40 text-primary"
              : "bg-glass-bg border-glass-border text-gray-400 hover:text-white"
          }`}
        >
          <i className="fas fa-bullhorn text-xs"></i>
          Global Config &amp; Notices
          {config.announcementEnabled && (
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
          )}
        </button>
      </div>

      {activeTab === "users" ? (
        <>
          {/* Search & Filter Toolbar */}
          <div className="rounded-xl bg-glass-bg border border-glass-border p-4 mb-5">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <div className="md:col-span-5 relative">
                <i className="fas fa-search absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-gray-400"></i>
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, email, UID, phone, or device..."
                  className={`${inputCls} pl-9`}
                />
              </div>

              <div className="md:col-span-3">
                <select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                  className={inputCls}
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="pending">Pending Approval</option>
                  <option value="trial">Trial</option>
                  <option value="pending_trial_inactive">Pending / Trial / Inactive</option>
                  <option value="expiring_soon">Expiring Soon (≤ 7d)</option>
                  <option value="expired">Expired Plans</option>
                  <option value="inactive">Inactive</option>
                  <option value="suspended">Suspended</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <select
                  aria-label="Filter by plan"
                  value={planFilter}
                  onChange={(e) => setPlanFilter(e.target.value as "all" | IvacPlan)}
                  className={inputCls}
                >
                  <option value="all">All Plans</option>
                  {IVAC_PLANS.map((p) => (
                    <option key={p} value={p}>
                      {capitalize(p)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2 text-xs text-gray-400 md:text-right font-mono">
                Showing <span className="text-white font-bold">{filteredUsers.length}</span> /{" "}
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
                  ? "No IVAC SlotFast users registered yet"
                  : "No users match your current filters"}
              </h2>
              <p className="text-xs sm:text-sm text-gray-400 mt-1 max-w-md mx-auto">
                {users.length === 0
                  ? `Currently connected to ${providerLabel}. Register a user manually below, or add your Firebase Admin env vars to sync live extension users.`
                  : "Try clearing the search query or switching status/plan filters."}
              </p>
              <div className="mt-5 flex justify-center gap-3 flex-wrap">
                {users.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => setAddOpen(true)}
                    className="bg-primary text-black font-bold py-2 px-4 rounded-lg text-xs sm:text-sm inline-flex items-center gap-1.5"
                  >
                    <i className="fas fa-user-plus text-xs"></i>
                    Add First User
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setStatusFilter("all");
                      setPlanFilter("all");
                    }}
                    className="bg-white/5 border border-white/10 text-gray-300 font-semibold py-2 px-4 rounded-lg text-xs sm:text-sm hover:bg-white/10"
                  >
                    Clear Filters
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden lg:block rounded-xl bg-glass-bg border border-glass-border overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-glass-border bg-black/20 text-[11px] uppercase tracking-wider text-gray-400">
                        <th className="py-3.5 px-4 font-semibold">User &amp; UID</th>
                        <th className="py-3.5 px-4 font-semibold">Role &amp; Status</th>
                        <th className="py-3.5 px-4 font-semibold">Plan &amp; Validity</th>
                        <th className="py-3.5 px-4 font-semibold">Device &amp; Activity</th>
                        <th className="py-3.5 px-4 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-glass-border/60">
                      {filteredUsers.map((user) => {
                        const isBusy = busyUserId === user.id;
                        const expired = isSubscriptionExpired(
                          user.subscriptionExpiresAt,
                          user.plan
                        );
                        const expiringSoon = isSubscriptionExpiringSoon(
                          user.subscriptionExpiresAt,
                          user.plan
                        );
                        const daysLeft = getDaysRemaining(user.subscriptionExpiresAt);

                        return (
                          <tr
                            key={user.id}
                            className="hover:bg-white/[0.02] transition-colors align-top"
                          >
                            {/* User & UID */}
                            <td className="py-4 px-4">
                              <div className="font-semibold text-white">{user.name}</div>
                              <div className="text-xs text-gray-400 break-all">{user.email}</div>
                              <div className="mt-1 flex items-center gap-2 text-[11px] font-mono text-gray-500">
                                <span title={user.uid}>
                                  UID: {user.uid.length > 18 ? `${user.uid.slice(0, 18)}…` : user.uid}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => copyUid(user.uid)}
                                  className="text-primary hover:underline"
                                  title="Copy UID"
                                >
                                  {copiedUid === user.uid ? "Copied" : "Copy"}
                                </button>
                              </div>
                              {user.phone && (
                                <div className="text-[11px] text-gray-400 mt-0.5">
                                  <i className="fas fa-phone mr-1 opacity-70"></i>
                                  {user.phone}
                                </div>
                              )}
                            </td>

                            {/* Role & Status */}
                            <td className="py-4 px-4">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                                    STATUS_BADGE_MAP[user.status]
                                  }`}
                                >
                                  {capitalize(user.status)}
                                </span>
                                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-gray-400 uppercase">
                                  {user.role}
                                </span>
                              </div>
                              {user.notes && (
                                <p
                                  className="text-[11px] text-gray-400 mt-1.5 line-clamp-2 max-w-[200px]"
                                  title={user.notes}
                                >
                                  {user.notes}
                                </p>
                              )}
                            </td>

                            {/* Plan & Validity */}
                            <td className="py-4 px-4">
                              <div className="font-semibold text-white text-xs uppercase tracking-wide">
                                {user.plan}
                              </div>
                              <div className="text-xs text-gray-400 mt-0.5">
                                {user.plan === "lifetime" ? (
                                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                    Lifetime access
                                  </span>
                                ) : user.subscriptionExpiresAt ? (
                                  <>
                                    <span>Until {formatDateShort(user.subscriptionExpiresAt)}</span>
                                    {expired && (
                                      <span className="ml-1.5 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ivac-badge-suspended">
                                        Expired
                                      </span>
                                    )}
                                    {!expired && expiringSoon && daysLeft !== null && (
                                      <span className="ml-1.5 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ivac-badge-pending">
                                        {daysLeft}d left
                                      </span>
                                    )}
                                  </>
                                ) : (
                                  "No expiry set"
                                )}
                              </div>
                            </td>

                            {/* Device & Activity */}
                            <td className="py-4 px-4 text-xs text-gray-400">
                              <div className="flex items-center gap-1.5">
                                <i className="fas fa-desktop text-[11px] opacity-70"></i>
                                <span className="text-gray-300 truncate max-w-[160px]">
                                  {user.deviceName || user.deviceId || "Unbound"}
                                </span>
                              </div>
                              {user.extensionVersion && (
                                <div className="font-mono text-[11px] text-gray-500 mt-0.5">
                                  v{user.extensionVersion}
                                </div>
                              )}
                              <div className="text-[11px] text-gray-500 mt-0.5">
                                Last active: {formatDateTime(user.lastActiveAt)}
                              </div>
                            </td>

                            {/* Actions */}
                            <td className="py-4 px-4">
                              <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                {user.status !== "active" ? (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleQuickActivate(user)}
                                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border ivac-badge-active hover:opacity-85 transition-opacity disabled:opacity-50"
                                    title="Activate / Approve user"
                                  >
                                    {isBusy ? "..." : "Approve"}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => promptSuspend(user)}
                                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border ivac-badge-pending hover:opacity-85 transition-opacity disabled:opacity-50"
                                    title="Deactivate / Suspend user"
                                  >
                                    Suspend
                                  </button>
                                )}

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => openEditModal(user)}
                                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-primary/10 border border-primary/30 text-primary hover:bg-primary/20 transition-colors disabled:opacity-50"
                                  title="Set or extend subscription & validity"
                                >
                                  Plan / Extend
                                </button>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => promptDelete(user)}
                                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border ivac-badge-suspended hover:opacity-85 transition-opacity disabled:opacity-50"
                                  title="Delete and revoke access"
                                >
                                  Revoke
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile / Tablet Card List */}
              <div className="lg:hidden space-y-3">
                {filteredUsers.map((user) => {
                  const isBusy = busyUserId === user.id;
                  const expired = isSubscriptionExpired(user.subscriptionExpiresAt, user.plan);
                  const expiringSoon = isSubscriptionExpiringSoon(
                    user.subscriptionExpiresAt,
                    user.plan
                  );
                  const daysLeft = getDaysRemaining(user.subscriptionExpiresAt);

                  return (
                    <div
                      key={user.id}
                      className="rounded-xl bg-glass-bg border border-glass-border p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-semibold text-white truncate">{user.name}</h3>
                          <p className="text-xs text-gray-400 break-all">{user.email}</p>
                          <p className="text-[11px] font-mono text-gray-500 mt-0.5 break-all">
                            UID: {user.uid}
                          </p>
                        </div>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border shrink-0 ${
                            STATUS_BADGE_MAP[user.status]
                          }`}
                        >
                          {capitalize(user.status)}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-glass-border/50">
                        <div>
                          <span className="text-[10px] uppercase tracking-wider text-gray-500 block">
                            Plan &amp; Role
                          </span>
                          <span className="text-white font-semibold uppercase">
                            {user.plan}
                          </span>{" "}
                          <span className="text-gray-400">· {user.role}</span>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase tracking-wider text-gray-500 block">
                            Validity
                          </span>
                          <span className="text-gray-300">
                            {user.plan === "lifetime"
                              ? "Lifetime"
                              : user.subscriptionExpiresAt
                              ? formatDateShort(user.subscriptionExpiresAt)
                              : "No expiry"}
                          </span>
                          {expired && (
                            <span className="ml-1 text-[10px] font-bold text-red-500">
                              (Expired)
                            </span>
                          )}
                          {!expired && expiringSoon && daysLeft !== null && (
                            <span className="ml-1 text-[10px] font-bold text-amber-500">
                              ({daysLeft}d left)
                            </span>
                          )}
                        </div>
                        <div>
                          <span className="text-[10px] uppercase tracking-wider text-gray-500 block">
                            Device / Version
                          </span>
                          <span className="text-gray-300 truncate block">
                            {user.deviceName || user.deviceId || "Unbound"}
                            {user.extensionVersion ? ` · v${user.extensionVersion}` : ""}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase tracking-wider text-gray-500 block">
                            Last Active
                          </span>
                          <span className="text-gray-300">
                            {formatDateTime(user.lastActiveAt)}
                          </span>
                        </div>
                      </div>

                      {user.notes && (
                        <p className="text-xs text-gray-400 bg-black/10 rounded-lg px-3 py-2 border border-glass-border/40">
                          {user.notes}
                        </p>
                      )}

                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-glass-border/50">
                        {user.status !== "active" ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleQuickActivate(user)}
                            className="py-2 px-2 rounded-lg text-xs font-semibold border ivac-badge-active disabled:opacity-50"
                          >
                            {isBusy ? "..." : "Approve"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => promptSuspend(user)}
                            className="py-2 px-2 rounded-lg text-xs font-semibold border ivac-badge-pending disabled:opacity-50"
                          >
                            Suspend
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openEditModal(user)}
                          className="py-2 px-2 rounded-lg text-xs font-semibold bg-primary/10 border border-primary/30 text-primary disabled:opacity-50"
                        >
                          Plan / Edit
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => promptDelete(user)}
                          className="py-2 px-2 rounded-lg text-xs font-semibold border ivac-badge-suspended disabled:opacity-50"
                        >
                          Revoke
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </>
      ) : (
        /* Global Configuration & Announcements Panel */
        <form
          onSubmit={handleSaveConfig}
          className="rounded-xl bg-glass-bg border border-glass-border p-5 sm:p-7 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-glass-border">
            <div>
              <h2 className="text-lg font-bold text-white">
                Global Service Status, Version &amp; Announcements
              </h2>
              <p className="text-xs text-gray-400 mt-0.5">
                Control extension-wide operational status, version enforcement, and user notices.
              </p>
            </div>
            {config.updatedAt && (
              <span className="text-xs font-mono text-gray-400">
                Updated: {formatDateTime(config.updatedAt)}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                Global Service Status
              </label>
              <select
                value={cfgStatus}
                onChange={(e) => setCfgStatus(e.target.value as IvacServiceStatus)}
                className={inputCls}
              >
                {IVAC_SERVICE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {capitalize(s)}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                Update / Store URL
              </label>
              <input
                type="text"
                value={cfgUrl}
                onChange={(e) => setCfgUrl(e.target.value)}
                placeholder="https://www.masudulhasan.me/ivac-slotfast-privacy.html"
                className={inputCls}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                Latest Extension Version
              </label>
              <input
                type="text"
                value={cfgLatest}
                onChange={(e) => setCfgLatest(e.target.value)}
                placeholder="1.0.0"
                required
                className={`${inputCls} font-mono`}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                Minimum Supported Version
              </label>
              <input
                type="text"
                value={cfgMin}
                onChange={(e) => setCfgMin(e.target.value)}
                placeholder="1.0.0"
                required
                className={`${inputCls} font-mono`}
              />
            </div>
          </div>

          {/* Announcement Banner Settings */}
          <div className="pt-4 border-t border-glass-border space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">Extension Announcement Banner</h3>
                <p className="text-xs text-gray-400">
                  Display an optional notice inside the IVAC SlotFast popup/dashboard.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold text-white">
                <input
                  type="checkbox"
                  checked={cfgEnabled}
                  onChange={(e) => setCfgEnabled(e.target.checked)}
                  className="w-4 h-4 accent-primary rounded"
                />
                Enable Announcement
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2 space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                  Announcement Title
                </label>
                <input
                  type="text"
                  value={cfgTitle}
                  onChange={(e) => setCfgTitle(e.target.value)}
                  placeholder="e.g., Slot Window Notice or New Update Available"
                  className={inputCls}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                  Banner Severity
                </label>
                <select
                  value={cfgType}
                  onChange={(e) => setCfgType(e.target.value as IvacAnnouncementType)}
                  className={inputCls}
                >
                  {IVAC_ANNOUNCEMENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {capitalize(t)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                Announcement Message
              </label>
              <textarea
                rows={3}
                value={cfgMessage}
                onChange={(e) => setCfgMessage(e.target.value)}
                placeholder="Write a concise notice for IVAC SlotFast users..."
                className={`${inputCls} resize-y`}
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="submit"
              disabled={savingConfig}
              className="bg-primary text-black font-bold py-2.5 px-6 rounded-lg hover:opacity-90 transition-opacity text-sm disabled:opacity-50 inline-flex items-center gap-2"
            >
              <i className={`fas ${savingConfig ? "fa-circle-notch fa-spin" : "fa-save"}`}></i>
              {savingConfig ? "Saving..." : "Save Configuration"}
            </button>
          </div>
        </form>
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
                    placeholder="Applicant / User Name"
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                    value={newPlan}
                    onChange={(e) => setNewPlan(e.target.value as IvacPlan)}
                    className={inputCls}
                  >
                    {IVAC_PLANS.map((p) => (
                      <option key={p} value={p}>
                        {capitalize(p)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {newPlan !== "lifetime" && (
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-400 uppercase">
                    Initial Validity (Days)
                  </label>
                  <select
                    value={newDurationDays}
                    onChange={(e) => setNewDurationDays(e.target.value)}
                    className={inputCls}
                  >
                    <option value="0">No expiry set</option>
                    <option value="7">7 Days (Trial / Weekly)</option>
                    <option value="30">30 Days (Monthly)</option>
                    <option value="90">90 Days (Quarterly)</option>
                    <option value="365">365 Days (Yearly)</option>
                  </select>
                </div>
              )}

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

      {/* EDIT / SUBSCRIPTION VALIDITY MODAL */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-ivac-user-title"
        >
          <div className="admin-modal-card bg-[#0f1523] border border-glass-border rounded-xl p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-glass-border">
              <div>
                <h2 id="edit-ivac-user-title" className="font-bold text-base text-white">
                  Subscription &amp; Access — {editingUser.name}
                </h2>
                <p className="text-xs text-gray-400 font-mono">{editingUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="text-gray-400 hover:text-white p-1"
                aria-label="Close modal"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            {/* One-Click Subscription Extension */}
            <div className="mb-4 p-3.5 rounded-lg bg-black/15 border border-glass-border">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-2">
                Quick Extend Validity (Activates &amp; Adds Days)
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {QUICK_EXTEND_OPTIONS.map((opt) => (
                  <button
                    key={opt.days}
                    type="button"
                    disabled={editBusy}
                    onClick={() => handleQuickExtendFromModal(opt.days)}
                    className="py-1.5 px-2 rounded-lg text-xs font-semibold bg-primary/10 border border-primary/30 text-primary hover:bg-primary hover:text-black transition-colors disabled:opacity-50"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-400 uppercase">Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as IvacUserStatus)}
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
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as IvacUserRole)}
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
                    value={editPlan}
                    onChange={(e) => setEditPlan(e.target.value as IvacPlan)}
                    className={inputCls}
                  >
                    {IVAC_PLANS.map((p) => (
                      <option key={p} value={p}>
                        {capitalize(p)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {editPlan !== "lifetime" && (
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-400 uppercase">
                    Exact Subscription Expiry
                  </label>
                  <input
                    type="datetime-local"
                    value={editExpiryInput}
                    onChange={(e) => setEditExpiryInput(e.target.value)}
                    className={inputCls}
                  />
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-semibold text-gray-400 uppercase">Admin Notes</label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className={inputCls}
                />
              </div>

              <label className="flex items-center gap-2.5 text-xs text-gray-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={editResetDevice}
                  onChange={(e) => setEditResetDevice(e.target.checked)}
                  className="w-4 h-4 accent-primary rounded"
                />
                Reset bound active device ({editingUser.deviceName || editingUser.deviceId || "none"})
              </label>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-lg border border-glass-border text-gray-300 text-xs sm:text-sm hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editBusy}
                  className="px-5 py-2 rounded-lg bg-primary text-black font-bold text-xs sm:text-sm disabled:opacity-50"
                >
                  {editBusy ? "Saving..." : "Save Changes"}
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
