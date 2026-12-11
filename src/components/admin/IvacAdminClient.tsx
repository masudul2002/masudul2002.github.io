"use client";

import { useCallback, useMemo, useState } from "react";
import {
  computeAdminKpis,
  MAIN_ADMIN_EMAIL,
  type IvacAdminDashboardData,
  type IvacAppConfig,
  type IvacPackage,
  type IvacPaymentRequest,
  type IvacUser,
} from "@/lib/ivac/types";
import IvacUsersPanel from "@/components/admin/ivac/IvacUsersPanel";
import IvacTrxQueuePanel from "@/components/admin/ivac/IvacTrxQueuePanel";
import IvacPlansOffersPanel from "@/components/admin/ivac/IvacPlansOffersPanel";

interface IvacAdminClientProps {
  adminEmail: string;
  initialData: IvacAdminDashboardData;
  initialError: string | null;
}

type AdminTab = "users" | "trx" | "plans";

interface ToastState {
  type: "success" | "error";
  text: string;
}

export default function IvacAdminClient({
  adminEmail,
  initialData,
  initialError,
}: IvacAdminClientProps) {
  const [provider, setProvider] = useState(initialData.provider);
  const [providerLabel, setProviderLabel] = useState(initialData.providerLabel);
  const [projectId, setProjectId] = useState(initialData.projectId);
  const [users, setUsers] = useState<IvacUser[]>(initialData.users);
  const [packages, setPackages] = useState<IvacPackage[]>(initialData.packages);
  const [requests, setRequests] = useState<IvacPaymentRequest[]>(
    initialData.requests
  );
  const [appConfig, setAppConfig] = useState<IvacAppConfig>(
    initialData.appConfig
  );
  const [serverTimeMs, setServerTimeMs] = useState<number>(
    initialData.serverTimeMs
  );

  const [activeTab, setActiveTab] = useState<AdminTab>("users");
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(
    initialError ? { type: "error", text: initialError } : null
  );

  const activeAdminDisplay = adminEmail.trim() || MAIN_ADMIN_EMAIL;

  const kpis = useMemo(
    () => computeAdminKpis(users, requests),
    [users, requests]
  );

  const showToast = useCallback((type: "success" | "error", text: string) => {
    setToast({ type, text });
  }, []);

  const handleUserUpdated = useCallback((updatedUser: IvacUser) => {
    if (!updatedUser || !updatedUser.uid) return;
    setUsers((prev) => {
      const idx = prev.findIndex((u) => u.uid === updatedUser.uid);
      if (idx === -1) return [updatedUser, ...prev];
      const next = [...prev];
      next[idx] = updatedUser;
      return next;
    });
  }, []);

  const handleDeviceCountChanged = useCallback(
    (uid: string, activeCount: number, totalCount: number) => {
      setUsers((prev) =>
        prev.map((u) =>
          u.uid === uid
            ? {
                ...u,
                activeDevicesCount: activeCount,
                totalDevicesCount: totalCount,
              }
            : u
        )
      );
    },
    []
  );

  const refreshAll = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/admin/ivac/users", { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as
        | (IvacAdminDashboardData & { error?: string })
        | null;
      if (!res.ok || !data) {
        showToast(
          "error",
          data?.error || `Admin load error (HTTP ${res.status}).`
        );
        return;
      }
      setProvider(data.provider);
      setProviderLabel(data.providerLabel);
      setProjectId(data.projectId);
      if (Array.isArray(data.users)) setUsers(data.users);
      if (Array.isArray(data.packages)) setPackages(data.packages);
      if (Array.isArray(data.requests)) setRequests(data.requests);
      if (data.appConfig) setAppConfig(data.appConfig);
      if (typeof data.serverTimeMs === "number" && data.serverTimeMs > 0) {
        setServerTimeMs(data.serverTimeMs);
      }
    } catch (err: unknown) {
      showToast(
        "error",
        `Admin load error: ${err instanceof Error ? err.message : "Network error"}`
      );
    } finally {
      setRefreshing(false);
    }
  }, [showToast]);

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 pb-16 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Super Admin Dashboard
            </h1>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ivac-badge-active">
              {activeAdminDisplay}
            </span>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                provider === "firebase-firestore"
                  ? "ivac-badge-trial"
                  : "ivac-badge-pending"
              }`}
            >
              {provider === "firebase-firestore"
                ? `Firestore: ${projectId}`
                : "Supabase Fallback"}
            </span>
          </div>
          <p className="text-sm text-gray-400 leading-relaxed">
            Manage users, verify TrxID renewals, configure 15d/30d/90d/180d
            offers, and bind or revoke devices. User profiles &amp; PDFs stay
            strictly local.
          </p>
        </div>

        <button
          type="button"
          disabled={refreshing}
          onClick={() => void refreshAll()}
          className="h-10 sm:h-9 w-full sm:w-auto px-4 rounded-md text-sm font-medium border border-glass-border bg-white/5 text-white hover:border-primary/60 hover:text-primary disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
        >
          {refreshing ? "Loading..." : "Refresh All"}
        </button>
      </div>

      {/* Live Firestore connection notice when env vars are not yet set */}
      {provider === "supabase-fallback" && (
        <div className="rounded-lg border ivac-badge-pending px-3.5 py-2.5 text-xs leading-relaxed">
          <span className="font-semibold">Backend: {providerLabel}.</span> Set{" "}
          <code className="font-mono">FIREBASE_PROJECT_ID=ivac-slotfast</code>,{" "}
          <code className="font-mono">FIREBASE_CLIENT_EMAIL</code>, and{" "}
          <code className="font-mono">FIREBASE_PRIVATE_KEY</code> in Vercel
          Environment Variables to manage live IVAC SlotFast Firestore
          collections (<code className="font-mono">/users</code>,{" "}
          <code className="font-mono">/users/&#123;uid&#125;/devices</code>,{" "}
          <code className="font-mono">/packages</code>,{" "}
          <code className="font-mono">/payment_requests</code>,{" "}
          <code className="font-mono">/app_config/general</code>).
        </div>
      )}

      {/* Toast / Feedback Banner */}
      {toast && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-sm ${
            toast.type === "success"
              ? "ivac-badge-active"
              : "ivac-badge-suspended"
          }`}
        >
          <span className="break-words">{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="h-7 w-7 inline-flex items-center justify-center rounded text-xs font-semibold opacity-80 hover:opacity-100 cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {/* 4 Compact KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-glass-border bg-glass-bg p-3.5">
          <div className="text-xs font-medium text-gray-400">Total Users</div>
          <div className="text-2xl font-bold text-white mt-1 tabular-nums">
            {kpis.totalUsers}
          </div>
        </div>

        <div className="rounded-xl border border-glass-border bg-glass-bg p-3.5">
          <div className="text-xs font-medium text-gray-400">
            Active Subscriptions
          </div>
          <div className="text-2xl font-bold text-primary mt-1 tabular-nums">
            {kpis.activeSubs}
          </div>
        </div>

        <div className="rounded-xl border border-glass-border bg-glass-bg p-3.5">
          <div className="text-xs font-medium text-gray-400">
            Pending Approvals / TrxIDs
          </div>
          <div className="text-2xl font-bold text-amber-400 mt-1 tabular-nums">
            {`${kpis.pendingUsers} / ${kpis.pendingTrx}`}
          </div>
        </div>

        <div className="rounded-xl border border-glass-border bg-glass-bg p-3.5 min-w-0">
          <div className="text-xs font-medium text-gray-400">Active Admin</div>
          <div className="text-sm font-semibold text-white mt-2 truncate">
            {activeAdminDisplay}
          </div>
        </div>
      </div>

      {/* 3 Admin Navigation Tabs (Mobile-friendly tap targets) */}
      <div
        role="tablist"
        aria-label="IVAC SlotFast Admin sections"
        className="flex flex-wrap gap-2 border-b border-glass-border pb-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "users"}
          onClick={() => setActiveTab("users")}
          className={`h-10 sm:h-9 px-3.5 rounded-md text-sm font-semibold border transition-colors cursor-pointer ${
            activeTab === "users"
              ? "bg-primary text-black border-primary"
              : "bg-white/5 text-gray-300 border-glass-border hover:text-white hover:border-primary/50"
          }`}
        >
          Users &amp; Devices
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "trx"}
          onClick={() => setActiveTab("trx")}
          className={`inline-flex items-center gap-2 h-10 sm:h-9 px-3.5 rounded-md text-sm font-semibold border transition-colors cursor-pointer ${
            activeTab === "trx"
              ? "bg-primary text-black border-primary"
              : "bg-white/5 text-gray-300 border-glass-border hover:text-white hover:border-primary/50"
          }`}
        >
          <span>TrxID Queue</span>
          <span
            className={`inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full text-xs font-bold ${
              activeTab === "trx"
                ? "bg-black/20 text-black"
                : "ivac-badge-pending border"
            }`}
          >
            {kpis.pendingTrx}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "plans"}
          onClick={() => setActiveTab("plans")}
          className={`h-10 sm:h-9 px-3.5 rounded-md text-sm font-semibold border transition-colors cursor-pointer ${
            activeTab === "plans"
              ? "bg-primary text-black border-primary"
              : "bg-white/5 text-gray-300 border-glass-border hover:text-white hover:border-primary/50"
          }`}
        >
          Plans &amp; Offers
        </button>
      </div>

      {/* Tab Panes */}
      {activeTab === "users" && (
        <IvacUsersPanel
          users={users}
          packages={packages}
          serverTimeMs={serverTimeMs}
          onUserUpdated={handleUserUpdated}
          onDeviceCountChanged={handleDeviceCountChanged}
          onRefreshAll={refreshAll}
          onToast={showToast}
        />
      )}

      {activeTab === "trx" && (
        <IvacTrxQueuePanel
          requests={requests}
          onRefreshAll={refreshAll}
          onToast={showToast}
        />
      )}

      {activeTab === "plans" && (
        <IvacPlansOffersPanel
          packages={packages}
          appConfig={appConfig}
          onRefreshAll={refreshAll}
          onConfigSaved={setAppConfig}
          onToast={showToast}
        />
      )}
    </div>
  );
}
