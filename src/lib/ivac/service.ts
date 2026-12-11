import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  firestoreAdminBindUserDevice,
  firestoreAdminCreatePackage,
  firestoreAdminDeletePackage,
  firestoreAdminGetAppConfig,
  firestoreAdminListPackages,
  firestoreAdminListPaymentRequests,
  firestoreAdminListUserDevices,
  firestoreAdminListUsers,
  firestoreAdminRemoveUserDevice,
  firestoreAdminResetUserDevices,
  firestoreAdminReviewPaymentRequest,
  firestoreAdminSaveAppConfig,
  firestoreAdminSetDeviceRevoked,
  firestoreAdminUpdateUserLicense,
  getFirestoreServiceAccountConfig,
} from "./firebase-rest";
import {
  computeAdminKpis,
  DEFAULT_APP_CONFIG,
  DEFAULT_CHECKOUT_URL,
  DEFAULT_FIREBASE_PROJECT_ID,
  isMainAdminEmail,
  LIFETIME_EXPIRY_ISO,
  LIFETIME_PACKAGE_ID,
  LIFETIME_PACKAGE_NAME,
  MAIN_ADMIN_EMAIL,
  normalizeOptionalHttpsUrl,
  normalizePlanType,
  normalizeUserStatus,
  SUBSCRIPTION_PLANS,
  SUPPORT_LINKS,
  type CreatePackageInput,
  type IvacAdminDashboardData,
  type IvacAppConfig,
  type IvacBackendProvider,
  type IvacDevice,
  type IvacPackage,
  type IvacPaymentRequest,
  type IvacUser,
  type ReviewPaymentRequestInput,
  type SaveAppConfigInput,
  type UpdateUserLicenseInput,
} from "./types";

export function getActiveIvacProvider(): {
  provider: IvacBackendProvider;
  label: string;
  projectId: string;
} {
  const fb = getFirestoreServiceAccountConfig();
  if (fb) {
    return {
      provider: "firebase-firestore",
      label: `Firebase Firestore (${fb.projectId})`,
      projectId: fb.projectId,
    };
  }
  return {
    provider: "supabase-fallback",
    label: "Supabase Fallback (Add Firebase Service Account env vars for live ivac-slotfast Firestore)",
    projectId: DEFAULT_FIREBASE_PROJECT_ID,
  };
}

export async function getAuthenticatedAdminContext(): Promise<{
  supabase: SupabaseClient;
  adminUserId: string;
  adminEmail: string;
} | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  return {
    supabase,
    adminUserId: user.id,
    adminEmail: user.email ?? MAIN_ADMIN_EMAIL,
  };
}

// ---------------------------------------------------------------------------
// Supabase Fallback Mappers (used ONLY when Firebase Admin env vars are absent)
// ---------------------------------------------------------------------------
interface SbUserRow {
  id: string;
  uid: string;
  name: string;
  email: string;
  role: string;
  status: string;
  plan: string;
  subscription_expires_at: string | null;
  max_devices?: number | null;
  devices?: unknown;
  notes?: string;
  created_at: string | null;
  updated_at: string | null;
}

interface SbTrxRow {
  id: string;
  trx_id: string;
  user_uid: string;
  user_email: string;
  user_name: string;
  sender_phone: string;
  payment_method: string;
  amount_bdt: number;
  plan_code: string;
  plan_label: string;
  status: string;
  notes: string;
  rejection_reason: string;
  reviewed_by: string;
  reviewed_at: string | null;
  created_at: string | null;
}

interface SbConfigRow {
  id: string;
  announcement_enabled: boolean;
  announcement_title: string;
  announcement_message: string;
  announcement_type: string;
  update_url: string;
  plans?: unknown;
  updated_at: string | null;
}

function parseSbDevices(raw: unknown): IvacDevice[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === "object"))
    .map((d) => ({
      deviceId: String(d.deviceId ?? d.id ?? ""),
      active: d.active !== false && d.revoked !== true,
      revoked: d.revoked === true || d.active === false,
      reason: String(d.reason ?? ""),
      extensionVersion: String(d.extensionVersion ?? ""),
      userAgent: String(d.userAgent ?? ""),
      boundBy: String(d.boundBy ?? ""),
      createdAt: typeof d.createdAt === "string" ? d.createdAt : null,
      lastSeenAt: typeof d.lastSeenAt === "string" ? d.lastSeenAt : null,
      updatedAt: typeof d.updatedAt === "string" ? d.updatedAt : null,
    }))
    .filter((d) => d.deviceId !== "");
}

function parseSbPackages(raw: unknown): IvacPackage[] {
  if (!Array.isArray(raw)) return [];
  const out: IvacPackage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const durationKey = normalizePlanType(r.durationKey ?? r.code);
    if (!durationKey) continue;
    const rawPrice = r.price ?? r.priceBdt;
    out.push({
      id: String(r.id ?? `pkg_${durationKey}`),
      name: String(r.name ?? r.label ?? SUBSCRIPTION_PLANS[durationKey].label),
      durationKey,
      days: SUBSCRIPTION_PLANS[durationKey].days,
      price: typeof rawPrice === "number" && Number.isFinite(rawPrice) ? rawPrice : null,
      currency: String(r.currency ?? "BDT"),
      offerText: String(r.offerText ?? ""),
      badge: String(r.badge ?? ""),
      active: r.active !== false && r.isActive !== false,
      createdAt: typeof r.createdAt === "string" ? r.createdAt : null,
      updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : null,
      createdBy: String(r.createdBy ?? MAIN_ADMIN_EMAIL),
    });
  }
  out.sort((a, b) => a.days - b.days || a.name.localeCompare(b.name));
  return out;
}

function parseSbAppConfig(row: SbConfigRow | null): IvacAppConfig {
  if (!row) return { ...DEFAULT_APP_CONFIG };
  // If extra metadata was stored as JSON in announcement_type/update_url, preserve gracefully
  let extra: Partial<IvacAppConfig> = {};
  if (row.announcement_message.startsWith("{")) {
    try {
      extra = JSON.parse(row.announcement_message) as Partial<IvacAppConfig>;
    } catch {
      extra = {};
    }
  }
  return {
    announcementEnabled: Boolean(extra.announcementEnabled ?? row.announcement_enabled),
    announcementBadge: extra.announcementBadge ?? "🔥 OFFER",
    announcementTitle: extra.announcementTitle ?? row.announcement_title ?? "",
    announcementText: extra.announcementText ?? (row.announcement_message.startsWith("{") ? "" : row.announcement_message),
    paymentInstructions: extra.paymentInstructions ?? "",
    checkoutUrl: extra.checkoutUrl || row.update_url || DEFAULT_CHECKOUT_URL,
    telegramChannelUrl: extra.telegramChannelUrl || SUPPORT_LINKS.TELEGRAM_CHANNEL_URL,
    telegramGroupUrl: extra.telegramGroupUrl || SUPPORT_LINKS.TELEGRAM_GROUP_URL,
    whatsappCommunityUrl: extra.whatsappCommunityUrl ?? "",
    defaultDeviceLimit:
      typeof extra.defaultDeviceLimit === "number" && extra.defaultDeviceLimit >= 1
        ? extra.defaultDeviceLimit
        : 1,
    updatedAt: row.updated_at,
    updatedBy: extra.updatedBy ?? "",
  };
}

// ---------------------------------------------------------------------------
// Unified Public Service Functions (Firestore primary, Supabase fallback)
// ---------------------------------------------------------------------------

export async function fetchIvacAdminDashboard(
  supabase: SupabaseClient
): Promise<IvacAdminDashboardData> {
  const fb = getFirestoreServiceAccountConfig();
  const providerInfo = getActiveIvacProvider();

  if (fb) {
    const [usersRes, packages, requests, appConfig] = await Promise.all([
      firestoreAdminListUsers(fb),
      firestoreAdminListPackages(fb),
      firestoreAdminListPaymentRequests(fb),
      firestoreAdminGetAppConfig(fb),
    ]);

    return {
      provider: providerInfo.provider,
      providerLabel: providerInfo.label,
      projectId: fb.projectId,
      users: usersRes.users,
      packages,
      requests,
      appConfig,
      kpis: computeAdminKpis(usersRes.users, requests),
      serverTimeMs: usersRes.serverTimeMs,
    };
  }

  // Supabase fallback when Firebase Service Account env vars are not yet configured
  const [usersRes, trxRes, cfgRes] = await Promise.all([
    supabase.from("ivac_users").select("*").order("updated_at", { ascending: false }),
    supabase.from("ivac_trx_queue").select("*").order("created_at", { ascending: false }),
    supabase.from("ivac_config").select("*").eq("id", "global").maybeSingle(),
  ]);

  if (usersRes.error) throw new Error(usersRes.error.message);
  if (trxRes.error) throw new Error(trxRes.error.message);
  if (cfgRes.error) throw new Error(cfgRes.error.message);

  const users: IvacUser[] = ((usersRes.data ?? []) as SbUserRow[]).map((r) => {
    const devs = parseSbDevices(r.devices);
    const activeDevicesCount = devs.filter((d) => d.active && !d.revoked).length;
    const role: "user" | "admin" =
      r.role === "admin" || isMainAdminEmail(r.email) ? "admin" : "user";
    const isLifetime =
      r.plan === "lifetime" ||
      r.plan === LIFETIME_PACKAGE_ID ||
      (role === "admin" && !r.subscription_expires_at);
    const planType = normalizePlanType(r.plan);
    return {
      uid: r.uid,
      email: r.email,
      displayName: r.name,
      photoURL: "",
      role,
      status: normalizeUserStatus(r.status),
      planType,
      packageId: isLifetime ? LIFETIME_PACKAGE_ID : null,
      packageName: isLifetime
        ? LIFETIME_PACKAGE_NAME
        : planType
          ? SUBSCRIPTION_PLANS[planType].label
          : null,
      maxDevices:
        role === "admin" && (r.max_devices === null || r.max_devices === undefined)
          ? null
          : Math.max(1, r.max_devices ?? 1),
      activeDevicesCount,
      totalDevicesCount: devs.length,
      expiresAt: r.subscription_expires_at,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      updatedBy: "",
    };
  });

  const requests: IvacPaymentRequest[] = ((trxRes.data ?? []) as SbTrxRow[]).map((r) => ({
    id: r.id,
    uid: r.user_uid,
    email: r.user_email,
    displayName: r.user_name,
    deviceId: "",
    planType: normalizePlanType(r.plan_code),
    packageId: null,
    packageName: r.plan_label || null,
    method: r.payment_method,
    senderNumber: r.sender_phone,
    trxId: r.trx_id,
    amount: r.amount_bdt ?? null,
    note: r.notes,
    status:
      r.status === "approved" || r.status === "rejected" ? r.status : "pending",
    createdAt: r.created_at,
    reviewedAt: r.reviewed_at,
    reviewedBy: r.reviewed_by || null,
    rejectReason: r.rejection_reason,
  }));

  const cfgRow = (cfgRes.data as SbConfigRow | null) ?? null;
  const packages = parseSbPackages(cfgRow?.plans);
  const appConfig = parseSbAppConfig(cfgRow);

  return {
    provider: providerInfo.provider,
    providerLabel: providerInfo.label,
    projectId: providerInfo.projectId,
    users,
    packages,
    requests,
    appConfig,
    kpis: computeAdminKpis(users, requests),
    serverTimeMs: Date.now(),
  };
}

export async function adminUpdateUserLicense(
  supabase: SupabaseClient,
  adminEmail: string,
  uid: string,
  input: UpdateUserLicenseInput
): Promise<{ user: IvacUser; message: string }> {
  const fb = getFirestoreServiceAccountConfig();
  if (fb) {
    return firestoreAdminUpdateUserLicense(fb, adminEmail, uid, input);
  }

  const { data: existing, error: readErr } = await supabase
    .from("ivac_users")
    .select("*")
    .eq("uid", uid)
    .maybeSingle();
  if (readErr) throw new Error(readErr.message);
  if (!existing) throw new Error("User not found.");

  const row = existing as SbUserRow;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const cleanStatus = (input.status ?? "").trim().toLowerCase();
  const patch: Record<string, unknown> = {};

  if (input.lifetimeAdmin) {
    patch.role = "admin";
    patch.status = "active";
    patch.plan = "lifetime";
    patch.subscription_expires_at = isMainAdminEmail(row.email)
      ? null
      : LIFETIME_EXPIRY_ISO;
    patch.max_devices = null;
  } else {
    if (input.role) patch.role = input.role;
    if (cleanStatus) patch.status = cleanStatus;
    if (input.maxDevices !== undefined) patch.max_devices = input.maxDevices;

    if (cleanStatus === "active") {
      const validPlan = normalizePlanType(input.planType);
      if (!validPlan) throw new Error("Choose a valid plan duration: 15d, 30d, 90d, or 180d.");
      const durationMs = SUBSCRIPTION_PLANS[validPlan].days * 24 * 60 * 60 * 1000;
      const prevMs = row.subscription_expires_at ? Date.parse(row.subscription_expires_at) : NaN;
      const baseMs =
        input.extendExisting && Number.isFinite(prevMs) && prevMs > nowMs ? prevMs : nowMs;
      patch.plan = validPlan;
      patch.subscription_expires_at = new Date(baseMs + durationMs).toISOString();
    } else if (cleanStatus === "expired") {
      patch.subscription_expires_at = nowIso;
    }
  }

  const { data: updated, error: updErr } = await supabase
    .from("ivac_users")
    .update(patch)
    .eq("uid", uid)
    .select("*")
    .single();
  if (updErr || !updated) throw new Error(updErr?.message || "Update failed.");

  const u = updated as SbUserRow;
  const devs = parseSbDevices(u.devices);
  const activeDevicesCount = devs.filter((d) => d.active && !d.revoked).length;
  const planKey = normalizePlanType(u.plan);
  const role: "user" | "admin" =
    u.role === "admin" || isMainAdminEmail(u.email) ? "admin" : "user";
  const isLifetime = input.lifetimeAdmin || u.plan === "lifetime";
  return {
    user: {
      uid: u.uid,
      email: u.email,
      displayName: u.name,
      photoURL: "",
      role,
      status: normalizeUserStatus(u.status),
      planType: planKey,
      packageId: isLifetime ? LIFETIME_PACKAGE_ID : (input.packageId ?? null),
      packageName: isLifetime
        ? LIFETIME_PACKAGE_NAME
        : (input.packageName ?? (planKey ? SUBSCRIPTION_PLANS[planKey].label : null)),
      maxDevices:
        role === "admin" && (u.max_devices === null || u.max_devices === undefined)
          ? null
          : Math.max(1, u.max_devices ?? 1),
      activeDevicesCount,
      totalDevicesCount: devs.length,
      expiresAt: u.subscription_expires_at,
      createdAt: u.created_at,
      updatedAt: u.updated_at,
      updatedBy: adminEmail,
    },
    message: input.lifetimeAdmin
      ? `Assigned Permanent Lifetime Admin to ${u.email || u.uid}.`
      : cleanStatus === "active"
        ? `${input.extendExisting ? "Extended" : "Activated"} (${input.packageName ?? planKey})`
        : input.maxDevices !== undefined && !cleanStatus
          ? `Device limit updated (${input.maxDevices ?? "Unlimited"})`
          : `User marked ${cleanStatus}`,
  };
}

export async function adminListUserDevices(
  supabase: SupabaseClient,
  uid: string
): Promise<IvacDevice[]> {
  const fb = getFirestoreServiceAccountConfig();
  if (fb) return firestoreAdminListUserDevices(fb, uid);

  const { data, error } = await supabase
    .from("ivac_users")
    .select("devices")
    .eq("uid", uid)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return parseSbDevices((data as { devices?: unknown } | null)?.devices);
}

export async function adminBindUserDevice(
  supabase: SupabaseClient,
  adminEmail: string,
  uid: string,
  deviceId: string
): Promise<{ message: string }> {
  const fb = getFirestoreServiceAccountConfig();
  if (fb) return firestoreAdminBindUserDevice(fb, adminEmail, uid, deviceId);

  const current = await adminListUserDevices(supabase, uid);
  const nowIso = new Date().toISOString();
  const next: IvacDevice[] = [
    ...current.filter((d) => d.deviceId !== deviceId),
    {
      deviceId,
      active: true,
      revoked: false,
      reason: "",
      extensionVersion: "",
      userAgent: "",
      boundBy: adminEmail,
      createdAt: nowIso,
      lastSeenAt: nowIso,
      updatedAt: nowIso,
    },
  ];
  const { error } = await supabase
    .from("ivac_users")
    .update({ devices: next, device_id: deviceId })
    .eq("uid", uid);
  if (error) throw new Error(error.message);
  return { message: `Device ${deviceId} bound & activated.` };
}

export async function adminSetDeviceRevoked(
  supabase: SupabaseClient,
  uid: string,
  deviceId: string,
  revoked: boolean
): Promise<{ message: string }> {
  const fb = getFirestoreServiceAccountConfig();
  if (fb) return firestoreAdminSetDeviceRevoked(fb, uid, deviceId, revoked);

  const current = await adminListUserDevices(supabase, uid);
  const nowIso = new Date().toISOString();
  const next = current.map((d) =>
    d.deviceId === deviceId
      ? { ...d, revoked, active: !revoked, updatedAt: nowIso }
      : d
  );
  const { error } = await supabase
    .from("ivac_users")
    .update({ devices: next })
    .eq("uid", uid);
  if (error) throw new Error(error.message);
  return {
    message: revoked ? `Device ${deviceId} revoked.` : `Device ${deviceId} restored.`,
  };
}

export async function adminRemoveUserDevice(
  supabase: SupabaseClient,
  uid: string,
  deviceId: string
): Promise<{ message: string }> {
  const fb = getFirestoreServiceAccountConfig();
  if (fb) return firestoreAdminRemoveUserDevice(fb, uid, deviceId);

  const current = await adminListUserDevices(supabase, uid);
  const next = current.filter((d) => d.deviceId !== deviceId);
  const { error } = await supabase
    .from("ivac_users")
    .update({ devices: next, device_id: next[0]?.deviceId ?? "" })
    .eq("uid", uid);
  if (error) throw new Error(error.message);
  return {
    message: `Device ${deviceId} unbound. User account and subscription preserved.`,
  };
}

export async function adminResetUserDevices(
  supabase: SupabaseClient,
  uid: string
): Promise<{ removedCount: number; message: string }> {
  const fb = getFirestoreServiceAccountConfig();
  if (fb) return firestoreAdminResetUserDevices(fb, uid);

  const current = await adminListUserDevices(supabase, uid);
  const { error } = await supabase
    .from("ivac_users")
    .update({ devices: [], device_id: "" })
    .eq("uid", uid);
  if (error) throw new Error(error.message);
  const removedCount = current.length;
  return {
    removedCount,
    message:
      removedCount > 0
        ? `Reset ${removedCount} bound device${removedCount === 1 ? "" : "s"}. User account preserved.`
        : "No bound devices to reset. User account preserved.",
  };
}

export async function adminCreatePackage(
  supabase: SupabaseClient,
  adminEmail: string,
  input: CreatePackageInput
): Promise<{ pkg: IvacPackage; message: string }> {
  const fb = getFirestoreServiceAccountConfig();
  if (fb) return firestoreAdminCreatePackage(fb, adminEmail, input);

  const { data: cfgRow } = await supabase
    .from("ivac_config")
    .select("plans")
    .eq("id", "global")
    .maybeSingle();
  const current = parseSbPackages((cfgRow as { plans?: unknown } | null)?.plans);
  const validDuration = input.durationKey;
  const cleanName = input.name.trim() || SUBSCRIPTION_PLANS[validDuration].label;
  const pkgId = `pkg_${validDuration}_${Date.now().toString(36)}`;
  const nowIso = new Date().toISOString();

  const pkg: IvacPackage = {
    id: pkgId,
    name: cleanName,
    durationKey: validDuration,
    days: SUBSCRIPTION_PLANS[validDuration].days,
    price: input.price,
    currency: (input.currency || "BDT").trim().toUpperCase().slice(0, 8) || "BDT",
    offerText: input.offerText.trim().slice(0, 80),
    badge: input.badge.trim().slice(0, 24),
    active: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    createdBy: adminEmail,
  };

  const { error } = await supabase
    .from("ivac_config")
    .upsert([{ id: "global", plans: [...current, pkg] }], { onConflict: "id" });
  if (error) throw new Error(error.message);
  return { pkg, message: `Package "${cleanName}" (${validDuration}) created.` };
}

export async function adminDeletePackage(
  supabase: SupabaseClient,
  packageId: string
): Promise<{ message: string }> {
  const fb = getFirestoreServiceAccountConfig();
  if (fb) return firestoreAdminDeletePackage(fb, packageId);

  const { data: cfgRow } = await supabase
    .from("ivac_config")
    .select("plans")
    .eq("id", "global")
    .maybeSingle();
  const current = parseSbPackages((cfgRow as { plans?: unknown } | null)?.plans);
  const next = current.filter((p) => p.id !== packageId);
  const { error } = await supabase
    .from("ivac_config")
    .upsert([{ id: "global", plans: next }], { onConflict: "id" });
  if (error) throw new Error(error.message);
  return { message: "Package deleted." };
}

export async function adminReviewPaymentRequest(
  supabase: SupabaseClient,
  adminEmail: string,
  requestId: string,
  input: ReviewPaymentRequestInput
): Promise<{ message: string }> {
  const fb = getFirestoreServiceAccountConfig();
  if (fb) return firestoreAdminReviewPaymentRequest(fb, adminEmail, requestId, input);

  const { data: reqRow, error: readErr } = await supabase
    .from("ivac_trx_queue")
    .select("*")
    .eq("id", requestId)
    .maybeSingle();
  if (readErr) throw new Error(readErr.message);
  if (!reqRow) throw new Error("Payment request not found.");

  const r = reqRow as SbTrxRow;
  const planKey = normalizePlanType(r.plan_code);
  if (input.action === "approve") {
    if (!planKey) throw new Error("Payment request has an invalid plan duration.");
    if (r.user_uid) {
      await adminUpdateUserLicense(supabase, adminEmail, r.user_uid, {
        status: "active",
        planType: planKey,
        packageId: null,
        packageName: r.plan_label || SUBSCRIPTION_PLANS[planKey].label,
        extendExisting: true,
      });
    }
  }

  const { error: updErr } = await supabase
    .from("ivac_trx_queue")
    .update({
      status: input.action === "approve" ? "approved" : "rejected",
      reviewed_by: adminEmail,
      reviewed_at: new Date().toISOString(),
      rejection_reason: input.action === "reject" ? input.rejectReason.slice(0, 140) : "",
    })
    .eq("id", requestId);
  if (updErr) throw new Error(updErr.message);

  return {
    message:
      input.action === "approve"
        ? `Approved TrxID ${r.trx_id} — activated ${planKey ?? ""} for ${r.user_email}.`
        : `Rejected TrxID ${r.trx_id}.`,
  };
}

export async function adminSaveAppConfig(
  supabase: SupabaseClient,
  adminEmail: string,
  input: SaveAppConfigInput
): Promise<{ appConfig: IvacAppConfig; message: string }> {
  const fb = getFirestoreServiceAccountConfig();
  if (fb) return firestoreAdminSaveAppConfig(fb, adminEmail, input);

  const cleanCheckoutUrl =
    normalizeOptionalHttpsUrl(input.checkoutUrl, "Checkout URL") || DEFAULT_CHECKOUT_URL;
  const cleanTelegramChannel =
    normalizeOptionalHttpsUrl(input.telegramChannelUrl, "Telegram Channel URL") ||
    SUPPORT_LINKS.TELEGRAM_CHANNEL_URL;
  const cleanTelegramGroup =
    normalizeOptionalHttpsUrl(input.telegramGroupUrl, "Telegram Support Group URL") ||
    SUPPORT_LINKS.TELEGRAM_GROUP_URL;
  const cleanWhatsapp = normalizeOptionalHttpsUrl(
    input.whatsappCommunityUrl,
    "WhatsApp Community URL"
  );
  const nowIso = new Date().toISOString();

  const appConfig: IvacAppConfig = {
    announcementEnabled: input.announcementEnabled,
    announcementBadge: input.announcementBadge.trim().slice(0, 28) || "OFFER",
    announcementTitle: input.announcementTitle.trim().slice(0, 80),
    announcementText: input.announcementText.trim().slice(0, 260),
    paymentInstructions: input.paymentInstructions.trim().slice(0, 500),
    checkoutUrl: cleanCheckoutUrl,
    telegramChannelUrl: cleanTelegramChannel,
    telegramGroupUrl: cleanTelegramGroup,
    whatsappCommunityUrl: cleanWhatsapp,
    defaultDeviceLimit: input.defaultDeviceLimit,
    updatedAt: nowIso,
    updatedBy: adminEmail,
  };

  const { error } = await supabase.from("ivac_config").upsert(
    [
      {
        id: "global",
        announcement_enabled: appConfig.announcementEnabled,
        announcement_title: appConfig.announcementTitle,
        announcement_message: JSON.stringify(appConfig),
        update_url: appConfig.checkoutUrl,
      },
    ],
    { onConflict: "id" }
  );
  if (error) throw new Error(error.message);

  return {
    appConfig,
    message: "Offers, community links & payment settings saved.",
  };
}
