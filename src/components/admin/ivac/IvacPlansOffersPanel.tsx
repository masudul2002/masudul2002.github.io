"use client";

import { useState } from "react";
import {
  IVAC_ANNOUNCEMENT_TYPES,
  IVAC_SERVICE_STATUSES,
  type IvacAnnouncementType,
  type IvacGlobalConfig,
  type IvacPlanOffer,
  type IvacServiceStatus,
} from "@/lib/ivac/types";

interface IvacPlansOffersPanelProps {
  config: IvacGlobalConfig;
  onConfigSaved: (next: IvacGlobalConfig) => void;
  onFeedback: (type: "success" | "error", text: string) => void;
}

function capitalize(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : "";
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

export default function IvacPlansOffersPanel({
  config,
  onConfigSaved,
  onFeedback,
}: IvacPlansOffersPanelProps) {
  const [plans, setPlans] = useState<IvacPlanOffer[]>(config.plans);
  const [extraPrice, setExtraPrice] = useState<string>(String(config.extraDevicePriceBdt));
  const [extraLabel, setExtraLabel] = useState<string>(config.extraDeviceLabel);

  const [serviceStatus, setServiceStatus] = useState<IvacServiceStatus>(config.serviceStatus);
  const [announcementEnabled, setAnnouncementEnabled] = useState<boolean>(
    config.announcementEnabled
  );
  const [announcementTitle, setAnnouncementTitle] = useState<string>(config.announcementTitle);
  const [announcementMessage, setAnnouncementMessage] = useState<string>(
    config.announcementMessage
  );
  const [announcementType, setAnnouncementType] = useState<IvacAnnouncementType>(
    config.announcementType
  );
  const [latestVersion, setLatestVersion] = useState<string>(config.latestVersion);
  const [minSupportedVersion, setMinSupportedVersion] = useState<string>(
    config.minSupportedVersion
  );
  const [updateUrl, setUpdateUrl] = useState<string>(config.updateUrl);
  const [saving, setSaving] = useState(false);

  function updatePlanField<K extends keyof IvacPlanOffer>(
    id: string,
    field: K,
    value: IvacPlanOffer[K]
  ) {
    setPlans((prev) => prev.map((p) => (p.id === id ? { ...p, [field]: value } : p)));
  }

  function addPlan() {
    const suffix = Date.now().toString(36).slice(-4);
    setPlans((prev) => [
      ...prev,
      {
        id: `plan-${suffix}`,
        code: `custom-${suffix}`,
        label: "Custom Offer (30d)",
        durationDays: 30,
        priceBdt: 1000,
        deviceSlots: 1,
        badge: "",
        isActive: true,
      },
    ]);
  }

  function removePlan(id: string) {
    if (plans.length <= 1) {
      onFeedback("error", "At least one subscription plan must remain configured.");
      return;
    }
    setPlans((prev) => prev.filter((p) => p.id !== id));
  }

  async function handleSaveAll(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const priceNum = Math.max(0, Number(extraPrice) || 0);
      const res = await fetch("/api/admin/ivac/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceStatus,
          announcementEnabled,
          announcementTitle,
          announcementMessage,
          announcementType,
          latestVersion,
          minSupportedVersion,
          updateUrl,
          plans,
          extraDevicePriceBdt: priceNum,
          extraDeviceLabel: extraLabel.trim() || `+1 Dev (+${priceNum} BDT)`,
        }),
      });
      const data = (await res.json()) as { config?: IvacGlobalConfig; error?: string };
      if (!res.ok || !data.config) {
        throw new Error(data.error || "Failed to save plans and configuration.");
      }
      setPlans(data.config.plans);
      setExtraPrice(String(data.config.extraDevicePriceBdt));
      setExtraLabel(data.config.extraDeviceLabel);
      onConfigSaved(data.config);
      onFeedback("success", "Plans, offers, device pricing, and global config saved.");
    } catch (err: unknown) {
      onFeedback(
        "error",
        err instanceof Error ? err.message : "Failed to save plans and configuration."
      );
    } finally {
      setSaving(false);
    }
  }

  const inputCls =
    "w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-primary transition-colors";

  return (
    <form onSubmit={handleSaveAll} className="space-y-6">
      {/* Subscription Plans & Offers Card */}
      <div className="rounded-xl bg-glass-bg border border-glass-border p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-glass-border">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white">
              Subscription Plans &amp; Duration Offers
            </h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Plans configured here power the Extend selector in Users &amp; Devices and TrxID
              approvals.
            </p>
          </div>
          <button
            type="button"
            onClick={addPlan}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-primary/10 border border-primary/30 text-primary hover:bg-primary/20 transition-colors inline-flex items-center gap-1.5"
          >
            <i className="fas fa-plus"></i>
            Add Plan / Offer
          </button>
        </div>

        <div className="space-y-3">
          {plans.map((plan) => (
            <div
              key={plan.id}
              className="rounded-lg bg-black/10 border border-glass-border p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end"
            >
              <div className="lg:col-span-3 space-y-1">
                <label className="text-[11px] font-semibold uppercase text-gray-400">Label</label>
                <input
                  type="text"
                  required
                  value={plan.label}
                  onChange={(e) => updatePlanField(plan.id, "label", e.target.value)}
                  placeholder="1 Month (30d)"
                  className={inputCls}
                />
              </div>

              <div className="lg:col-span-2 space-y-1">
                <label className="text-[11px] font-semibold uppercase text-gray-400">Code</label>
                <input
                  type="text"
                  required
                  value={plan.code}
                  onChange={(e) => updatePlanField(plan.id, "code", e.target.value)}
                  placeholder="30d"
                  className={`${inputCls} font-mono`}
                />
              </div>

              <div className="lg:col-span-2 space-y-1">
                <label className="text-[11px] font-semibold uppercase text-gray-400">
                  Days (0=Life)
                </label>
                <input
                  type="number"
                  min={0}
                  max={36500}
                  required
                  value={plan.durationDays}
                  onChange={(e) =>
                    updatePlanField(plan.id, "durationDays", Math.max(0, Number(e.target.value) || 0))
                  }
                  className={`${inputCls} font-mono`}
                />
              </div>

              <div className="lg:col-span-2 space-y-1">
                <label className="text-[11px] font-semibold uppercase text-gray-400">
                  Price (BDT)
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={plan.priceBdt}
                  onChange={(e) =>
                    updatePlanField(plan.id, "priceBdt", Math.max(0, Number(e.target.value) || 0))
                  }
                  className={`${inputCls} font-mono`}
                />
              </div>

              <div className="lg:col-span-2 space-y-1">
                <label className="text-[11px] font-semibold uppercase text-gray-400">Badge</label>
                <input
                  type="text"
                  value={plan.badge}
                  onChange={(e) => updatePlanField(plan.id, "badge", e.target.value)}
                  placeholder="Popular"
                  className={inputCls}
                />
              </div>

              <div className="lg:col-span-1 flex items-center justify-between lg:justify-end gap-2 pb-1">
                <label className="inline-flex items-center gap-1.5 text-xs text-gray-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={plan.isActive}
                    onChange={(e) => updatePlanField(plan.id, "isActive", e.target.checked)}
                    className="w-4 h-4 accent-primary"
                    title="Enable plan"
                  />
                  <span className="lg:hidden">Active</span>
                </label>
                <button
                  type="button"
                  onClick={() => removePlan(plan.id)}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-red-400 hover:bg-red-500/10"
                  title="Delete plan"
                  aria-label={`Delete ${plan.label}`}
                >
                  <i className="fas fa-trash-alt text-xs"></i>
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Extra Device Add-on Pricing */}
        <div className="pt-4 border-t border-glass-border grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-gray-400">
              Extra Device Button Label
            </label>
            <input
              type="text"
              value={extraLabel}
              onChange={(e) => setExtraLabel(e.target.value)}
              placeholder="+1 Dev (+1000 BDT)"
              className={inputCls}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-gray-400">
              Extra Device Add-on Price (BDT)
            </label>
            <input
              type="number"
              min={0}
              value={extraPrice}
              onChange={(e) => setExtraPrice(e.target.value)}
              className={`${inputCls} font-mono`}
            />
          </div>
        </div>
      </div>

      {/* Global Status, Versions & Announcements Card */}
      <div className="rounded-xl bg-glass-bg border border-glass-border p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-glass-border">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white">
              Global Service Status, Versions &amp; Announcements
            </h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Control live extension service status, minimum version rules, and popup notices.
            </p>
          </div>
          {config.updatedAt && (
            <span className="text-xs font-mono text-gray-400">
              Saved: {formatDateTime(config.updatedAt)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-gray-400">
              Global Service Status
            </label>
            <select
              value={serviceStatus}
              onChange={(e) => setServiceStatus(e.target.value as IvacServiceStatus)}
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
              Store / Update URL
            </label>
            <input
              type="text"
              value={updateUrl}
              onChange={(e) => setUpdateUrl(e.target.value)}
              className={inputCls}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-gray-400">
              Latest Extension Version
            </label>
            <input
              type="text"
              required
              value={latestVersion}
              onChange={(e) => setLatestVersion(e.target.value)}
              className={`${inputCls} font-mono`}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-gray-400">
              Minimum Supported Version
            </label>
            <input
              type="text"
              required
              value={minSupportedVersion}
              onChange={(e) => setMinSupportedVersion(e.target.value)}
              className={`${inputCls} font-mono`}
            />
          </div>
        </div>

        <div className="pt-4 border-t border-glass-border space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white">Extension Announcement Banner</h3>
              <p className="text-xs text-gray-400">
                Publish a notice banner shown inside the IVAC SlotFast extension.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold text-white">
              <input
                type="checkbox"
                checked={announcementEnabled}
                onChange={(e) => setAnnouncementEnabled(e.target.checked)}
                className="w-4 h-4 accent-primary"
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
                value={announcementTitle}
                onChange={(e) => setAnnouncementTitle(e.target.value)}
                placeholder="e.g., New Slot Window Update"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                Severity
              </label>
              <select
                value={announcementType}
                onChange={(e) => setAnnouncementType(e.target.value as IvacAnnouncementType)}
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
              value={announcementMessage}
              onChange={(e) => setAnnouncementMessage(e.target.value)}
              placeholder="Write a concise notice for IVAC SlotFast users..."
              className={`${inputCls} resize-y`}
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="bg-primary text-black font-bold py-2.5 px-6 rounded-lg hover:opacity-90 transition-opacity text-sm disabled:opacity-50 inline-flex items-center gap-2"
          >
            <i className={`fas ${saving ? "fa-circle-notch fa-spin" : "fa-save"}`}></i>
            {saving ? "Saving..." : "Save Plans & Config"}
          </button>
        </div>
      </div>
    </form>
  );
}
