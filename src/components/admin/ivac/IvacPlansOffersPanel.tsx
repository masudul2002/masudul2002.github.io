"use client";

import { useState, type FormEvent } from "react";
import {
  PACKAGE_BADGE_OPTIONS,
  SUBSCRIPTION_PLANS,
  SUPPORTED_PLAN_IDS,
  type IvacAppConfig,
  type IvacPackage,
  type IvacPlanType,
} from "@/lib/ivac/types";

interface IvacPlansOffersPanelProps {
  packages: IvacPackage[];
  appConfig: IvacAppConfig;
  onRefreshAll: () => Promise<void>;
  onConfigSaved: (nextConfig: IvacAppConfig) => void;
  onToast: (type: "success" | "error", text: string) => void;
}

interface AppConfigFormProps {
  appConfig: IvacAppConfig;
  onConfigSaved: (nextConfig: IvacAppConfig) => void;
  onToast: (type: "success" | "error", text: string) => void;
}

function IvacAppConfigForm({
  appConfig,
  onConfigSaved,
  onToast,
}: AppConfigFormProps) {
  const [announcementEnabled, setAnnouncementEnabled] = useState(
    appConfig.announcementEnabled
  );
  const [announcementBadge, setAnnouncementBadge] = useState(
    appConfig.announcementBadge || "🔥 OFFER"
  );
  const [announcementTitle, setAnnouncementTitle] = useState(
    appConfig.announcementTitle
  );
  const [announcementText, setAnnouncementText] = useState(
    appConfig.announcementText
  );
  const [paymentInstructions, setPaymentInstructions] = useState(
    appConfig.paymentInstructions
  );
  const [checkoutUrl, setCheckoutUrl] = useState(appConfig.checkoutUrl);
  const [defaultDeviceLimit, setDefaultDeviceLimit] = useState(
    String(appConfig.defaultDeviceLimit || 1)
  );
  const [telegramChannelUrl, setTelegramChannelUrl] = useState(
    appConfig.telegramChannelUrl
  );
  const [telegramGroupUrl, setTelegramGroupUrl] = useState(
    appConfig.telegramGroupUrl
  );
  const [whatsappCommunityUrl, setWhatsappCommunityUrl] = useState(
    appConfig.whatsappCommunityUrl
  );
  const [savingConfig, setSavingConfig] = useState(false);

  async function handleSaveAppConfig(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingConfig(true);
    try {
      const parsedLimit = Number(defaultDeviceLimit);
      const safeLimit =
        Number.isInteger(parsedLimit) && parsedLimit >= 1 && parsedLimit <= 20
          ? parsedLimit
          : 1;

      const res = await fetch("/api/admin/ivac/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          announcementEnabled,
          announcementBadge,
          announcementTitle,
          announcementText,
          paymentInstructions,
          checkoutUrl,
          telegramChannelUrl,
          telegramGroupUrl,
          whatsappCommunityUrl,
          defaultDeviceLimit: safeLimit,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        appConfig?: IvacAppConfig;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onToast("error", data.error || "Failed to save settings.");
        return;
      }
      if (data.appConfig) {
        onConfigSaved(data.appConfig);
      }
      onToast("success", data.message || "Settings saved.");
    } catch (err: unknown) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Network error saving settings."
      );
    } finally {
      setSavingConfig(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void handleSaveAppConfig(e)}
      autoComplete="off"
      className="grid grid-cols-1 sm:grid-cols-2 gap-3.5"
    >
      {/* Announcement toggle */}
      <label
        htmlFor="adminAnnounceToggle"
        className="sm:col-span-2 flex items-center justify-between gap-4 rounded-lg border border-glass-border bg-white/5 p-3 cursor-pointer"
      >
        <div>
          <div className="text-sm font-medium text-white">
            Show Live Promotional Offer / Announcement Banner
          </div>
          <div className="text-xs text-gray-400 mt-0.5">
            Displays a compact highlighted offer banner across the user
            Dashboard and Popup.
          </div>
        </div>
        <input
          id="adminAnnounceToggle"
          type="checkbox"
          checked={announcementEnabled}
          onChange={(e) => setAnnouncementEnabled(e.target.checked)}
          className="h-4 w-4 accent-primary shrink-0 cursor-pointer"
        />
      </label>

      <div className="space-y-1">
        <label
          htmlFor="adminAnnounceBadgeInput"
          className="block text-xs font-medium text-gray-300"
        >
          Offer Badge Text
        </label>
        <input
          id="adminAnnounceBadgeInput"
          type="text"
          value={announcementBadge}
          onChange={(e) => setAnnouncementBadge(e.target.value)}
          placeholder="e.g. 🔥 POPULAR / OFFER"
          className="w-full h-10 sm:h-9 px-3 rounded-md text-sm bg-black/40 border border-glass-border text-white placeholder:text-gray-500 focus:outline-none focus:border-primary"
        />
      </div>

      <div className="space-y-1">
        <label
          htmlFor="adminAnnounceTitleInput"
          className="block text-xs font-medium text-gray-300"
        >
          Offer / Banner Title
        </label>
        <input
          id="adminAnnounceTitleInput"
          type="text"
          value={announcementTitle}
          onChange={(e) => setAnnouncementTitle(e.target.value)}
          placeholder="e.g. Limited-Time SlotFast Discount"
          className="w-full h-10 sm:h-9 px-3 rounded-md text-sm bg-black/40 border border-glass-border text-white placeholder:text-gray-500 focus:outline-none focus:border-primary"
        />
      </div>

      <div className="space-y-1 sm:col-span-2">
        <label
          htmlFor="adminAnnounceTextInput"
          className="block text-xs font-medium text-gray-300"
        >
          Promo / Announcement Note
        </label>
        <input
          id="adminAnnounceTextInput"
          type="text"
          value={announcementText}
          onChange={(e) => setAnnouncementText(e.target.value)}
          placeholder="e.g. Save 20% on 90d & 180d plans — submit TrxID below for instant activation."
          className="w-full h-10 sm:h-9 px-3 rounded-md text-sm bg-black/40 border border-glass-border text-white placeholder:text-gray-500 focus:outline-none focus:border-primary"
        />
      </div>

      <div className="space-y-1 sm:col-span-2">
        <label
          htmlFor="adminPaymentInstructionsInput"
          className="block text-xs font-medium text-gray-300"
        >
          Payment Instructions (bKash / Nagad / Rocket)
        </label>
        <textarea
          id="adminPaymentInstructionsInput"
          rows={2}
          value={paymentInstructions}
          onChange={(e) => setPaymentInstructions(e.target.value)}
          placeholder="e.g. Send Money to bKash/Nagad 01XXXXXXXXX (Personal), then submit your Sender Number and TrxID below."
          className="w-full px-3 py-2 rounded-md text-sm bg-black/40 border border-glass-border text-white placeholder:text-gray-500 focus:outline-none focus:border-primary"
        />
      </div>

      <div className="space-y-1">
        <label
          htmlFor="adminCheckoutUrlInput"
          className="block text-xs font-medium text-gray-300"
        >
          Checkout / Payment Link (Optional https://)
        </label>
        <input
          id="adminCheckoutUrlInput"
          type="url"
          value={checkoutUrl}
          onChange={(e) => setCheckoutUrl(e.target.value)}
          placeholder="https://..."
          spellCheck={false}
          className="w-full h-10 sm:h-9 px-3 rounded-md text-sm bg-black/40 border border-glass-border text-white placeholder:text-gray-500 focus:outline-none focus:border-primary"
        />
      </div>

      <div className="space-y-1">
        <label
          htmlFor="adminDefaultDeviceLimitInput"
          className="block text-xs font-medium text-gray-300"
        >
          Default Max Devices per User (1 = Single Device)
        </label>
        <input
          id="adminDefaultDeviceLimitInput"
          type="number"
          min={1}
          max={20}
          value={defaultDeviceLimit}
          onChange={(e) => setDefaultDeviceLimit(e.target.value)}
          className="w-full h-10 sm:h-9 px-3 rounded-md text-sm bg-black/40 border border-glass-border text-white focus:outline-none focus:border-primary"
        />
      </div>

      <div className="space-y-1">
        <label
          htmlFor="adminTelegramChannelInput"
          className="block text-xs font-medium text-gray-300"
        >
          Telegram Channel URL
        </label>
        <input
          id="adminTelegramChannelInput"
          type="url"
          value={telegramChannelUrl}
          onChange={(e) => setTelegramChannelUrl(e.target.value)}
          placeholder="https://t.me/IVACSlotFast"
          spellCheck={false}
          className="w-full h-10 sm:h-9 px-3 rounded-md text-sm bg-black/40 border border-glass-border text-white placeholder:text-gray-500 focus:outline-none focus:border-primary"
        />
      </div>

      <div className="space-y-1">
        <label
          htmlFor="adminTelegramGroupInput"
          className="block text-xs font-medium text-gray-300"
        >
          Telegram Support Group URL
        </label>
        <input
          id="adminTelegramGroupInput"
          type="url"
          value={telegramGroupUrl}
          onChange={(e) => setTelegramGroupUrl(e.target.value)}
          placeholder="https://t.me/..."
          spellCheck={false}
          className="w-full h-10 sm:h-9 px-3 rounded-md text-sm bg-black/40 border border-glass-border text-white placeholder:text-gray-500 focus:outline-none focus:border-primary"
        />
      </div>

      <div className="space-y-1 sm:col-span-2">
        <label
          htmlFor="adminWhatsappInput"
          className="block text-xs font-medium text-gray-300"
        >
          WhatsApp Community URL (Optional https://)
        </label>
        <input
          id="adminWhatsappInput"
          type="url"
          value={whatsappCommunityUrl}
          onChange={(e) => setWhatsappCommunityUrl(e.target.value)}
          placeholder="https://chat.whatsapp.com/..."
          spellCheck={false}
          className="w-full h-10 sm:h-9 px-3 rounded-md text-sm bg-black/40 border border-glass-border text-white placeholder:text-gray-500 focus:outline-none focus:border-primary"
        />
      </div>

      <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="submit"
          disabled={savingConfig}
          className="w-full sm:w-auto h-10 sm:h-9 px-4 rounded-md text-sm font-semibold bg-primary text-black hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
        >
          {savingConfig
            ? "Saving..."
            : "Save Offers, Links & Payment Settings"}
        </button>
        {appConfig.updatedAt && (
          <span className="text-xs text-gray-400">
            Last saved: {new Date(appConfig.updatedAt).toLocaleString()}
          </span>
        )}
      </div>
    </form>
  );
}

export default function IvacPlansOffersPanel({
  packages,
  appConfig,
  onRefreshAll,
  onConfigSaved,
  onToast,
}: IvacPlansOffersPanelProps) {
  // Panel 1: Create 15d/30d/90d/180d package form (1:1 with dashboard.html)
  const [pkgName, setPkgName] = useState("");
  const [pkgDuration, setPkgDuration] = useState<IvacPlanType>("30d");
  const [pkgPrice, setPkgPrice] = useState("");
  const [pkgCurrency, setPkgCurrency] = useState("BDT");
  const [pkgOffer, setPkgOffer] = useState("");
  const [pkgBadge, setPkgBadge] = useState("");
  const [creatingPkg, setCreatingPkg] = useState(false);
  const [deletingPkgId, setDeletingPkgId] = useState<string | null>(null);

  async function handleCreatePackage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreatingPkg(true);
    try {
      const res = await fetch("/api/admin/ivac/packages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: pkgName,
          durationKey: pkgDuration,
          price: pkgPrice.trim() === "" ? null : pkgPrice,
          currency: pkgCurrency,
          offerText: pkgOffer,
          badge: pkgBadge,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onToast("error", data.error || "Failed to create package.");
        return;
      }
      onToast("success", data.message || "Package saved.");
      setPkgName("");
      setPkgPrice("");
      setPkgOffer("");
      setPkgBadge("");
      await onRefreshAll();
    } catch (err: unknown) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Network error creating package."
      );
    } finally {
      setCreatingPkg(false);
    }
  }

  async function handleDeletePackage(pkgId: string) {
    setDeletingPkgId(pkgId);
    try {
      const res = await fetch(
        `/api/admin/ivac/packages/${encodeURIComponent(pkgId)}`,
        { method: "DELETE" }
      );
      const data = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onToast("error", data.error || "Failed to delete package.");
        return;
      }
      onToast("success", data.message || "Package removed.");
      await onRefreshAll();
    } catch (err: unknown) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Network error deleting package."
      );
    } finally {
      setDeletingPkgId(null);
    }
  }

  const configFormKey = [
    appConfig.updatedAt ?? "initial",
    appConfig.announcementEnabled ? "1" : "0",
    appConfig.checkoutUrl,
    appConfig.whatsappCommunityUrl,
    appConfig.defaultDeviceLimit,
  ].join("|");

  return (
    <div className="space-y-5">
      {/* Panel 1: Subscription Plans & Offers (15d / 30d / 90d / 180d only) */}
      <div className="rounded-xl border border-glass-border bg-glass-bg p-4 sm:p-5 space-y-4">
        <div className="text-xs font-semibold uppercase tracking-wider text-gray-400">
          Subscription Plans &amp; Offers (15d / 30d / 90d / 180d only)
        </div>

        <form
          onSubmit={(e) => void handleCreatePackage(e)}
          autoComplete="off"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
        >
          <div className="space-y-1">
            <label
              htmlFor="adminPkgNameInput"
              className="block text-xs font-medium text-gray-300"
            >
              Plan Label
            </label>
            <input
              id="adminPkgNameInput"
              type="text"
              value={pkgName}
              onChange={(e) => setPkgName(e.target.value)}
              placeholder="e.g. Monthly Pro"
              spellCheck={false}
              className="w-full h-10 sm:h-9 px-3 rounded-md text-sm bg-black/40 border border-glass-border text-white placeholder:text-gray-500 focus:outline-none focus:border-primary"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="adminPkgDurationSelect"
              className="block text-xs font-medium text-gray-300"
            >
              Duration
            </label>
            <select
              id="adminPkgDurationSelect"
              value={pkgDuration}
              onChange={(e) => setPkgDuration(e.target.value as IvacPlanType)}
              className="w-full h-10 sm:h-9 px-3 rounded-md text-sm bg-black/40 border border-glass-border text-white focus:outline-none focus:border-primary"
            >
              {SUPPORTED_PLAN_IDS.map((id) => (
                <option key={id} value={id}>
                  {`${SUBSCRIPTION_PLANS[id].label} (${id})`}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="adminPkgPriceInput"
              className="block text-xs font-medium text-gray-300"
            >
              Price
            </label>
            <input
              id="adminPkgPriceInput"
              type="number"
              min={0}
              step="any"
              value={pkgPrice}
              onChange={(e) => setPkgPrice(e.target.value)}
              placeholder="e.g. 499"
              className="w-full h-10 sm:h-9 px-3 rounded-md text-sm bg-black/40 border border-glass-border text-white placeholder:text-gray-500 focus:outline-none focus:border-primary"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="adminPkgCurrencyInput"
              className="block text-xs font-medium text-gray-300"
            >
              Currency
            </label>
            <input
              id="adminPkgCurrencyInput"
              type="text"
              maxLength={8}
              value={pkgCurrency}
              onChange={(e) => setPkgCurrency(e.target.value)}
              placeholder="BDT"
              className="w-full h-10 sm:h-9 px-3 rounded-md text-sm bg-black/40 border border-glass-border text-white placeholder:text-gray-500 focus:outline-none focus:border-primary"
            />
          </div>

          <div className="space-y-1 sm:col-span-2">
            <label
              htmlFor="adminPkgOfferInput"
              className="block text-xs font-medium text-gray-300"
            >
              Discount / Promo Note
            </label>
            <input
              id="adminPkgOfferInput"
              type="text"
              value={pkgOffer}
              onChange={(e) => setPkgOffer(e.target.value)}
              placeholder="e.g. Save 20% · Priority support"
              spellCheck={false}
              className="w-full h-10 sm:h-9 px-3 rounded-md text-sm bg-black/40 border border-glass-border text-white placeholder:text-gray-500 focus:outline-none focus:border-primary"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="adminPkgBadgeSelect"
              className="block text-xs font-medium text-gray-300"
            >
              Offer Badge
            </label>
            <select
              id="adminPkgBadgeSelect"
              value={pkgBadge}
              onChange={(e) => setPkgBadge(e.target.value)}
              className="w-full h-10 sm:h-9 px-3 rounded-md text-sm bg-black/40 border border-glass-border text-white focus:outline-none focus:border-primary"
            >
              {PACKAGE_BADGE_OPTIONS.map((opt) => (
                <option key={opt.value || "none"} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={creatingPkg}
              className="w-full h-10 sm:h-9 px-4 rounded-md text-sm font-semibold bg-primary text-black hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
            >
              {creatingPkg ? "Adding..." : "+ Add Plan"}
            </button>
          </div>
        </form>

        {/* Custom Packages Chip List (1:1 with renderAdminPackagesList) */}
        <div className="pt-2 border-t border-glass-border">
          {packages.length === 0 ? (
            <p className="text-xs text-gray-400">
              No custom packages created yet (base 15d / 30d / 90d / 180d
              durations always available).
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {packages.map((pkg) => {
                const parts: string[] = [pkg.durationKey];
                if (pkg.price !== null)
                  parts.push(`${pkg.price} ${pkg.currency}`);
                if (pkg.offerText) parts.push(pkg.offerText);
                if (pkg.badge) parts.push(`[${pkg.badge}]`);

                return (
                  <div
                    key={pkg.id}
                    className="inline-flex items-center gap-2 rounded-md border border-glass-border bg-white/5 px-2.5 py-1.5 text-xs text-white"
                  >
                    <span>{`${pkg.name} (${parts.join(" · ")})`}</span>
                    <button
                      type="button"
                      title="Delete package"
                      disabled={deletingPkgId === pkg.id}
                      onClick={() => void handleDeletePackage(pkg.id)}
                      className="h-5 w-5 inline-flex items-center justify-center rounded border ivac-badge-suspended text-xs font-bold leading-none hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Panel 2: Promotional Offers, Community Links & Payment Settings (/app_config/general) */}
      <div className="rounded-xl border border-glass-border bg-glass-bg p-4 sm:p-5 space-y-4">
        <div className="text-xs font-semibold uppercase tracking-wider text-gray-400">
          Promotional Offers, Community Links &amp; Payment Settings (Firestore
          /app_config/general)
        </div>

        <IvacAppConfigForm
          key={configFormKey}
          appConfig={appConfig}
          onConfigSaved={onConfigSaved}
          onToast={onToast}
        />
      </div>
    </div>
  );
}
