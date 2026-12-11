import Link from "next/link";
import { requireAdminUser } from "@/lib/supabase/guard";

export const metadata = {
  title: "BD Jobs Autofill | Admin",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const PLANNED_MODULES = [
  {
    icon: "fas fa-users",
    title: "Google OAuth User Directory",
    description:
      "Search registered extension accounts by Google email or UID, inspect signup dates, and manage user status.",
  },
  {
    icon: "fas fa-wallet",
    title: "Credit Wallet & Usage Ledger",
    description:
      "View user credit balances, adjust application credits, and audit autofill usage counts across portals.",
  },
  {
    icon: "fas fa-receipt",
    title: "Manual Recharge Verification",
    description:
      "Review voluntarily submitted bKash/Nagad transaction IDs and sender phone numbers for one-click credit top-ups.",
  },
  {
    icon: "fas fa-bullhorn",
    title: "Portal Selectors & Maintenance Notices",
    description:
      "Publish live notices and version compatibility updates for Teletalk (*.teletalk.com.bd) and BDJobs portals.",
  },
] as const;

export default async function BdJobsAutofillAdminPage() {
  const user = await requireAdminUser();

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 sm:py-10">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 mb-8">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-white border border-glass-border p-1.5 flex items-center justify-center shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/bd-jobs-autofill.svg"
              alt="BD Jobs Autofill"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-bold text-white">
                BD Jobs Autofill
              </h1>
              <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-md border ivac-badge-active">
                Module Ready · Next Phase
              </span>
            </div>
            <p className="text-sm text-gray-400 mt-1">
              Dedicated administration workspace for BD Jobs Autofill extension. Signed in as{" "}
              <span className="text-primary">{user.email}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href="/bdjob-privacy.html"
            target="_blank"
            rel="noopener noreferrer"
            className="bg-white/5 border border-white/10 text-gray-300 font-semibold py-2 px-4 rounded-lg hover:border-primary/40 hover:text-primary transition-colors text-xs sm:text-sm inline-flex items-center gap-1.5"
          >
            <i className="fas fa-shield-alt text-xs"></i>
            Privacy Policy
          </a>
          <Link
            href="/admin/ivac-slotfast"
            className="bg-primary/10 border border-primary/30 text-primary font-semibold py-2 px-4 rounded-lg hover:bg-primary hover:text-black transition-colors text-xs sm:text-sm inline-flex items-center gap-1.5"
          >
            <i className="fas fa-bolt text-xs"></i>
            Open IVAC SlotFast
          </Link>
        </div>
      </div>

      {/* Status Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-8">
        <div className="rounded-xl bg-glass-bg border border-glass-border p-4 sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
            Extension Status
          </p>
          <p className="text-xl sm:text-2xl font-bold text-white mt-2 flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"></span>
            Live
          </p>
          <p className="text-xs text-gray-400 mt-1">Published privacy &amp; portfolio card</p>
        </div>

        <div className="rounded-xl bg-glass-bg border border-glass-border p-4 sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
            Supported Portals
          </p>
          <p className="text-xl sm:text-2xl font-bold text-white mt-2">2 Portals</p>
          <p className="text-xs text-gray-400 mt-1">Teletalk &amp; BDJobs</p>
        </div>

        <div className="rounded-xl bg-glass-bg border border-glass-border p-4 sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
            Applicant Data
          </p>
          <p className="text-xl sm:text-2xl font-bold text-white mt-2">Local-First</p>
          <p className="text-xs text-gray-400 mt-1">IndexedDB profiles, 300×300 photos</p>
        </div>

        <div className="rounded-xl bg-glass-bg border border-glass-border p-4 sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
            Admin Controls
          </p>
          <p className="text-xl sm:text-2xl font-bold text-primary mt-2">Phase 2</p>
          <p className="text-xs text-gray-400 mt-1">Awaiting wallet backend hookup</p>
        </div>
      </div>

      {/* Coming Soon / Phase 2 Ready Banner */}
      <div className="rounded-xl bg-glass-bg border border-glass-border p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 mb-6 border-b border-glass-border">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2.5">
              <i className="fas fa-layer-group text-primary"></i>
              Coming Soon — Module Ready for Next Phase
            </h2>
            <p className="text-sm text-gray-400 mt-1 max-w-2xl">
              The navigation structure, authentication guard, and route layout for{" "}
              <span className="font-semibold text-white">BD Jobs Autofill</span> are active inside
              your unified Control Center. Full user, credit wallet, and recharge verification tools
              will plug directly into this module in the next phase without modifying existing admin
              routes.
            </p>
          </div>
          <span className="text-xs font-mono px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-gray-400">
            /admin/bd-jobs-autofill
          </span>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          {PLANNED_MODULES.map((item) => (
            <div
              key={item.title}
              className="rounded-lg bg-black/10 dark:bg-white/[0.02] border border-glass-border p-4 flex items-start gap-3.5"
            >
              <div className="w-9 h-9 rounded-lg bg-primary/10 border border-primary/25 text-primary flex items-center justify-center shrink-0 mt-0.5">
                <i className={`${item.icon} text-sm`}></i>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white">{item.title}</h3>
                <p className="text-xs text-gray-400 mt-1 leading-relaxed">{item.description}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
