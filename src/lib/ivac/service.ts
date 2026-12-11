import crypto from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  firebaseDeleteTrx,
  firebaseDeleteUser,
  firebaseGetConfig,
  firebaseGetTrx,
  firebaseGetUser,
  firebaseListTrx,
  firebaseListUsers,
  firebaseSaveConfig,
  firebaseUpsertTrx,
  firebaseUpsertUser,
  getFirebaseEnvConfig,
  normalizeBoundDevices,
  normalizePlanOffers,
} from "./firebase-rest";
import {
  computeExtendedExpiry,
  computeIvacStats,
  DEFAULT_IVAC_CONFIG,
  DEFAULT_IVAC_PLANS,
  isLifetimePlan,
  IVAC_ANNOUNCEMENT_TYPES,
  IVAC_SERVICE_STATUSES,
  IVAC_TRX_STATUSES,
  IVAC_USER_ROLES,
  IVAC_USER_STATUSES,
  type CreateIvacTrxInput,
  type CreateIvacUserInput,
  type IvacAnnouncementType,
  type IvacBackendProvider,
  type IvacBoundDevice,
  type IvacDashboardPayload,
  type IvacGlobalConfig,
  type IvacServiceStatus,
  type IvacTrxRequest,
  type IvacTrxStatus,
  type IvacUser,
  type IvacUserRole,
  type IvacUserStatus,
  type ReviewIvacTrxInput,
  type UpdateIvacConfigInput,
  type UpdateIvacUserInput,
} from "./types";

interface SupabaseIvacUserRow {
  id: string;
  uid: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  status: string;
  plan: string;
  subscription_expires_at: string | null;
  max_devices?: number | null;
  devices?: unknown;
  device_id: string;
  device_name: string;
  extension_version: string;
  last_active_at: string | null;
  notes: string;
  rejection_reason?: string | null;
  created_at: string | null;
  updated_at: string | null;
}

interface SupabaseIvacTrxRow {
  id: string;
  trx_id: string;
  user_id: string;
  user_uid: string;
  user_email: string;
  user_name: string;
  sender_phone: string;
  payment_method: string;
  amount_bdt: number;
  plan_code: string;
  plan_label: string;
  duration_days: number;
  extra_devices: number;
  status: string;
  notes: string;
  rejection_reason: string;
  reviewed_by: string;
  reviewed_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

interface SupabaseIvacConfigRow {
  id: string;
  service_status: string;
  announcement_enabled: boolean;
  announcement_title: string;
  announcement_message: string;
  announcement_type: string;
  latest_version: string;
  min_supported_version: string;
  update_url: string;
  plans?: unknown;
  extra_device_price_bdt?: number | null;
  extra_device_label?: string | null;
  updated_at: string | null;
}

function mapSupabaseUser(row: SupabaseIvacUserRow): IvacUser {
  const status: IvacUserStatus = (IVAC_USER_STATUSES as readonly string[]).includes(row.status)
    ? (row.status as IvacUserStatus)
    : "pending";
  const role: IvacUserRole = (IVAC_USER_ROLES as readonly string[]).includes(row.role)
    ? (row.role as IvacUserRole)
    : "user";

  const devices = normalizeBoundDevices(
    row.devices,
    row.device_id,
    row.device_name,
    row.extension_version,
    row.last_active_at
  );

  return {
    id: row.id,
    uid: row.uid,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role,
    status,
    plan: row.plan || "free",
    subscriptionExpiresAt: row.subscription_expires_at,
    maxDevices: Math.max(1, row.max_devices ?? 1),
    devices,
    deviceId: row.device_id || devices[0]?.id || "",
    deviceName: row.device_name || devices[0]?.name || "",
    extensionVersion: row.extension_version,
    lastActiveAt: row.last_active_at,
    notes: row.notes,
    rejectionReason: row.rejection_reason ?? "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSupabaseTrx(row: SupabaseIvacTrxRow): IvacTrxRequest {
  const status: IvacTrxStatus = (IVAC_TRX_STATUSES as readonly string[]).includes(row.status)
    ? (row.status as IvacTrxStatus)
    : "pending";
  return {
    id: row.id,
    trxId: row.trx_id,
    userId: row.user_id,
    userUid: row.user_uid,
    userEmail: row.user_email,
    userName: row.user_name,
    senderPhone: row.sender_phone,
    paymentMethod: row.payment_method,
    amountBdt: row.amount_bdt ?? 0,
    planCode: row.plan_code,
    planLabel: row.plan_label,
    durationDays: row.duration_days ?? 30,
    extraDevices: row.extra_devices ?? 0,
    status,
    notes: row.notes ?? "",
    rejectionReason: row.rejection_reason ?? "",
    reviewedBy: row.reviewed_by ?? "",
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSupabaseConfig(row: SupabaseIvacConfigRow | null): IvacGlobalConfig {
  if (!row) return { ...DEFAULT_IVAC_CONFIG, plans: [...DEFAULT_IVAC_PLANS] };
  const serviceStatus: IvacServiceStatus = (
    IVAC_SERVICE_STATUSES as readonly string[]
  ).includes(row.service_status)
    ? (row.service_status as IvacServiceStatus)
    : "operational";
  const announcementType: IvacAnnouncementType = (
    IVAC_ANNOUNCEMENT_TYPES as readonly string[]
  ).includes(row.announcement_type)
    ? (row.announcement_type as IvacAnnouncementType)
    : "info";

  const extraDevicePriceBdt = Math.max(0, row.extra_device_price_bdt ?? 1000);
  const extraDeviceLabel =
    row.extra_device_label?.trim() || `+1 Dev (+${extraDevicePriceBdt} BDT)`;

  return {
    id: row.id || "global",
    serviceStatus,
    announcementEnabled: Boolean(row.announcement_enabled),
    announcementTitle: row.announcement_title ?? "",
    announcementMessage: row.announcement_message ?? "",
    announcementType,
    latestVersion: row.latest_version || "1.0.0",
    minSupportedVersion: row.min_supported_version || "1.0.0",
    updateUrl: row.update_url ?? DEFAULT_IVAC_CONFIG.updateUrl,
    plans: normalizePlanOffers(row.plans),
    extraDevicePriceBdt,
    extraDeviceLabel,
    updatedAt: row.updated_at,
  };
}

export function getActiveIvacProvider(): {
  provider: IvacBackendProvider;
  label: string;
} {
  const fb = getFirebaseEnvConfig();
  if (!fb) {
    return { provider: "supabase", label: "Supabase Postgres" };
  }
  return fb.provider === "firebase-rtdb"
    ? { provider: "firebase-rtdb", label: "Firebase Realtime Database" }
    : { provider: "firebase-firestore", label: "Firebase Firestore" };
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
    adminEmail: user.email ?? "",
  };
}

export async function fetchIvacDashboard(
  supabase: SupabaseClient
): Promise<IvacDashboardPayload> {
  const fb = getFirebaseEnvConfig();
  const { provider, label } = getActiveIvacProvider();

  if (fb) {
    const [users, trxQueue, config] = await Promise.all([
      firebaseListUsers(fb),
      firebaseListTrx(fb),
      firebaseGetConfig(fb),
    ]);
    return {
      provider,
      providerLabel: label,
      users,
      trxQueue,
      config,
      stats: computeIvacStats(users, trxQueue),
    };
  }

  const [usersRes, trxRes, configRes] = await Promise.all([
    supabase
      .from("ivac_users")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase
      .from("ivac_trx_queue")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase
      .from("ivac_config")
      .select("*")
      .eq("id", "global")
      .maybeSingle(),
  ]);

  if (usersRes.error) {
    throw new Error(`Failed to load IVAC users: ${usersRes.error.message}`);
  }
  if (trxRes.error) {
    throw new Error(`Failed to load TrxID queue: ${trxRes.error.message}`);
  }
  if (configRes.error) {
    throw new Error(`Failed to load IVAC config: ${configRes.error.message}`);
  }

  const users = ((usersRes.data ?? []) as SupabaseIvacUserRow[]).map(mapSupabaseUser);
  const trxQueue = ((trxRes.data ?? []) as SupabaseIvacTrxRow[]).map(mapSupabaseTrx);
  const config = mapSupabaseConfig((configRes.data as SupabaseIvacConfigRow | null) ?? null);

  return {
    provider,
    providerLabel: label,
    users,
    trxQueue,
    config,
    stats: computeIvacStats(users, trxQueue),
  };
}

export async function createIvacUser(
  supabase: SupabaseClient,
  adminUserId: string,
  input: CreateIvacUserInput
): Promise<IvacUser> {
  const fb = getFirebaseEnvConfig();
  const uid = input.uid?.trim() || `ivac_${crypto.randomBytes(6).toString("hex")}`;

  let expiresAt: string | null = input.subscriptionExpiresAt ?? null;
  if (isLifetimePlan(input.plan)) {
    expiresAt = null;
  } else if (input.extendDays) {
    expiresAt = computeExtendedExpiry(expiresAt, input.extendDays);
  }

  const devices: IvacBoundDevice[] = input.deviceId.trim()
    ? [
        {
          id: input.deviceId.trim(),
          name: input.deviceName.trim() || input.deviceId.trim(),
          platform: "",
          extensionVersion: input.extensionVersion,
          boundAt: new Date().toISOString(),
          lastActiveAt: null,
        },
      ]
    : [];

  if (fb) {
    const nowIso = new Date().toISOString();
    return firebaseUpsertUser(fb, uid, {
      uid,
      name: input.name,
      email: input.email.toLowerCase(),
      phone: input.phone,
      role: input.role,
      status: input.status,
      active: input.status === "active",
      plan: input.plan,
      subscriptionExpiresAt: expiresAt,
      maxDevices: input.maxDevices,
      devices,
      deviceId: input.deviceId,
      deviceName: input.deviceName,
      extensionVersion: input.extensionVersion,
      notes: input.notes,
      rejectionReason: "",
      createdAt: nowIso,
    });
  }

  const { data, error } = await supabase
    .from("ivac_users")
    .insert([
      {
        uid,
        name: input.name,
        email: input.email.toLowerCase(),
        phone: input.phone,
        role: input.role,
        status: input.status,
        plan: input.plan,
        subscription_expires_at: expiresAt,
        max_devices: input.maxDevices,
        devices,
        device_id: input.deviceId,
        device_name: input.deviceName,
        extension_version: input.extensionVersion,
        notes: input.notes,
        rejection_reason: "",
        updated_by: adminUserId,
      },
    ])
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Failed to create IVAC user.");
  }
  return mapSupabaseUser(data as SupabaseIvacUserRow);
}

function computeNextDevices(
  existing: IvacUser,
  input: UpdateIvacUserInput
): { devices: IvacBoundDevice[]; deviceId: string; deviceName: string } | null {
  if (input.resetDevice) {
    return { devices: [], deviceId: "", deviceName: "" };
  }
  if (input.revokeDeviceId) {
    const next = existing.devices.filter((d) => d.id !== input.revokeDeviceId);
    return {
      devices: next,
      deviceId: next[0]?.id ?? "",
      deviceName: next[0]?.name ?? "",
    };
  }
  return null;
}

export async function updateIvacUser(
  supabase: SupabaseClient,
  adminUserId: string,
  id: string,
  input: UpdateIvacUserInput
): Promise<IvacUser> {
  const fb = getFirebaseEnvConfig();

  if (fb) {
    const existing = await firebaseGetUser(fb, id);
    if (!existing) {
      throw new Error("User record not found in Firebase.");
    }

    const patch: Record<string, unknown> = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.email !== undefined) patch.email = input.email.toLowerCase();
    if (input.phone !== undefined) patch.phone = input.phone;
    if (input.role !== undefined) patch.role = input.role;
    if (input.plan !== undefined) patch.plan = input.plan;
    if (input.extensionVersion !== undefined) patch.extensionVersion = input.extensionVersion;
    if (input.notes !== undefined) patch.notes = input.notes;
    if (input.rejectionReason !== undefined) patch.rejectionReason = input.rejectionReason;

    if (input.incrementDevices !== undefined) {
      patch.maxDevices = Math.min(50, Math.max(1, existing.maxDevices + input.incrementDevices));
    } else if (input.maxDevices !== undefined) {
      patch.maxDevices = input.maxDevices;
    }

    const nextDevices = computeNextDevices(existing, input);
    if (nextDevices) {
      patch.devices = nextDevices.devices;
      patch.deviceId = nextDevices.deviceId;
      patch.deviceName = nextDevices.deviceName;
    }

    if (input.expireNow) {
      patch.status = "expired";
      patch.active = false;
      patch.subscriptionExpiresAt = new Date().toISOString();
    } else {
      if (input.status !== undefined) {
        patch.status = input.status;
        patch.active = input.status === "active";
        if (input.status === "active") patch.rejectionReason = "";
      }
      const nextPlan = input.plan ?? existing.plan;
      if (isLifetimePlan(nextPlan)) {
        patch.subscriptionExpiresAt = null;
      } else if (input.extendDays !== undefined) {
        patch.subscriptionExpiresAt = computeExtendedExpiry(
          existing.subscriptionExpiresAt,
          input.extendDays
        );
      } else if (input.subscriptionExpiresAt !== undefined) {
        patch.subscriptionExpiresAt = input.subscriptionExpiresAt;
      }
    }

    return firebaseUpsertUser(fb, id, patch);
  }

  const { data: existingRow, error: readErr } = await supabase
    .from("ivac_users")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (readErr) {
    throw new Error(`Failed to fetch IVAC user: ${readErr.message}`);
  }
  if (!existingRow) {
    throw new Error("User record not found.");
  }

  const existing = mapSupabaseUser(existingRow as SupabaseIvacUserRow);
  const patch: Record<string, unknown> = {
    updated_by: adminUserId,
  };

  if (input.name !== undefined) patch.name = input.name;
  if (input.email !== undefined) patch.email = input.email.toLowerCase();
  if (input.phone !== undefined) patch.phone = input.phone;
  if (input.role !== undefined) patch.role = input.role;
  if (input.plan !== undefined) patch.plan = input.plan;
  if (input.extensionVersion !== undefined) patch.extension_version = input.extensionVersion;
  if (input.notes !== undefined) patch.notes = input.notes;
  if (input.rejectionReason !== undefined) patch.rejection_reason = input.rejectionReason;

  if (input.incrementDevices !== undefined) {
    patch.max_devices = Math.min(50, Math.max(1, existing.maxDevices + input.incrementDevices));
  } else if (input.maxDevices !== undefined) {
    patch.max_devices = input.maxDevices;
  }

  const nextDevices = computeNextDevices(existing, input);
  if (nextDevices) {
    patch.devices = nextDevices.devices;
    patch.device_id = nextDevices.deviceId;
    patch.device_name = nextDevices.deviceName;
  }

  if (input.expireNow) {
    patch.status = "expired";
    patch.subscription_expires_at = new Date().toISOString();
  } else {
    if (input.status !== undefined) {
      patch.status = input.status;
      if (input.status === "active") patch.rejection_reason = "";
    }
    const nextPlan = input.plan ?? existing.plan;
    if (isLifetimePlan(nextPlan)) {
      patch.subscription_expires_at = null;
    } else if (input.extendDays !== undefined) {
      patch.subscription_expires_at = computeExtendedExpiry(
        existing.subscriptionExpiresAt,
        input.extendDays
      );
    } else if (input.subscriptionExpiresAt !== undefined) {
      patch.subscription_expires_at = input.subscriptionExpiresAt;
    }
  }

  const { data: updated, error: updateErr } = await supabase
    .from("ivac_users")
    .update(patch)
    .eq("id", id)
    .select("*")
    .single();

  if (updateErr || !updated) {
    throw new Error(updateErr?.message || "Failed to update IVAC user.");
  }
  return mapSupabaseUser(updated as SupabaseIvacUserRow);
}

export async function deleteIvacUser(
  supabase: SupabaseClient,
  id: string
): Promise<void> {
  const fb = getFirebaseEnvConfig();
  if (fb) {
    await firebaseDeleteUser(fb, id);
    return;
  }

  const { error } = await supabase.from("ivac_users").delete().eq("id", id);
  if (error) {
    throw new Error(`Failed to delete IVAC user: ${error.message}`);
  }
}

// ---------------------------------------------------------------------------
// TrxID Queue Service (List / Create / Approve+Activate / Reject / Delete)
// ---------------------------------------------------------------------------
export async function createIvacTrx(
  supabase: SupabaseClient,
  input: CreateIvacTrxInput
): Promise<IvacTrxRequest> {
  const fb = getFirebaseEnvConfig();
  const nowIso = new Date().toISOString();

  if (fb) {
    const docId = `trx_${crypto.randomBytes(6).toString("hex")}`;
    return firebaseUpsertTrx(fb, docId, {
      trxId: input.trxId.toUpperCase(),
      userId: input.userId,
      userUid: input.userUid,
      userEmail: input.userEmail.toLowerCase(),
      userName: input.userName,
      senderPhone: input.senderPhone,
      paymentMethod: input.paymentMethod,
      amountBdt: input.amountBdt,
      planCode: input.planCode,
      planLabel: input.planLabel,
      durationDays: input.durationDays,
      extraDevices: input.extraDevices,
      status: "pending",
      notes: input.notes,
      rejectionReason: "",
      reviewedBy: "",
      reviewedAt: null,
      createdAt: nowIso,
    });
  }

  const { data, error } = await supabase
    .from("ivac_trx_queue")
    .insert([
      {
        trx_id: input.trxId.toUpperCase(),
        user_id: input.userId,
        user_uid: input.userUid,
        user_email: input.userEmail.toLowerCase(),
        user_name: input.userName,
        sender_phone: input.senderPhone,
        payment_method: input.paymentMethod,
        amount_bdt: input.amountBdt,
        plan_code: input.planCode,
        plan_label: input.planLabel,
        duration_days: input.durationDays,
        extra_devices: input.extraDevices,
        status: "pending",
        notes: input.notes,
      },
    ])
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Failed to log TrxID request.");
  }
  return mapSupabaseTrx(data as SupabaseIvacTrxRow);
}

export async function reviewIvacTrx(
  supabase: SupabaseClient,
  adminUserId: string,
  adminEmail: string,
  trxRowId: string,
  input: ReviewIvacTrxInput
): Promise<{ trx: IvacTrxRequest; updatedUser: IvacUser | null }> {
  const fb = getFirebaseEnvConfig();
  const nowIso = new Date().toISOString();

  let existingTrx: IvacTrxRequest | null = null;
  if (fb) {
    existingTrx = await firebaseGetTrx(fb, trxRowId);
  } else {
    const { data, error } = await supabase
      .from("ivac_trx_queue")
      .select("*")
      .eq("id", trxRowId)
      .maybeSingle();
    if (error) throw new Error(`Failed to fetch TrxID: ${error.message}`);
    existingTrx = data ? mapSupabaseTrx(data as SupabaseIvacTrxRow) : null;
  }

  if (!existingTrx) {
    throw new Error("TrxID request not found.");
  }

  let updatedUser: IvacUser | null = null;

  if (input.action === "approve") {
    const days = input.durationDays ?? existingTrx.durationDays;
    const extraDevices = input.extraDevices ?? existingTrx.extraDevices;
    const planCode = input.planCode ?? existingTrx.planCode;

    // Locate matching user by userId, userUid, or userEmail
    const dashboard = await fetchIvacDashboard(supabase);
    const match = dashboard.users.find(
      (u) =>
        (existingTrx.userId && u.id === existingTrx.userId) ||
        (existingTrx.userUid && u.uid === existingTrx.userUid) ||
        (existingTrx.userEmail &&
          u.email.toLowerCase() === existingTrx.userEmail.toLowerCase())
    );

    if (match) {
      updatedUser = await updateIvacUser(supabase, adminUserId, match.id, {
        status: "active",
        plan: days > 0 ? planCode : match.plan,
        extendDays: days > 0 ? days : undefined,
        incrementDevices: extraDevices > 0 ? extraDevices : undefined,
        notes: existingTrx.trxId
          ? [match.notes, `Approved TrxID ${existingTrx.trxId} (${existingTrx.paymentMethod})`]
              .filter(Boolean)
              .join(" | ")
              .slice(0, 1000)
          : match.notes,
      });
    } else if (existingTrx.userEmail) {
      updatedUser = await createIvacUser(supabase, adminUserId, {
        uid: existingTrx.userUid || undefined,
        name: existingTrx.userName || existingTrx.userEmail.split("@")[0] || "IVAC User",
        email: existingTrx.userEmail,
        phone: existingTrx.senderPhone,
        role: "user",
        status: "active",
        plan: planCode,
        extendDays: days > 0 ? days : undefined,
        maxDevices: Math.max(1, 1 + extraDevices),
        deviceId: "",
        deviceName: "",
        extensionVersion: "",
        notes: `Activated from TrxID ${existingTrx.trxId} (${existingTrx.paymentMethod})`,
      });
    }
  }

  const nextStatus: IvacTrxStatus = input.action === "approve" ? "approved" : "rejected";
  const rejectionReason = input.action === "reject" ? input.rejectionReason : "";

  if (fb) {
    const trx = await firebaseUpsertTrx(fb, trxRowId, {
      status: nextStatus,
      rejectionReason,
      reviewedBy: adminEmail,
      reviewedAt: nowIso,
      ...(input.durationDays !== undefined ? { durationDays: input.durationDays } : {}),
      ...(input.extraDevices !== undefined ? { extraDevices: input.extraDevices } : {}),
      ...(input.planCode !== undefined ? { planCode: input.planCode } : {}),
      ...(input.planLabel !== undefined ? { planLabel: input.planLabel } : {}),
    });
    return { trx, updatedUser };
  }

  const { data: savedRow, error: saveErr } = await supabase
    .from("ivac_trx_queue")
    .update({
      status: nextStatus,
      rejection_reason: rejectionReason,
      reviewed_by: adminEmail,
      reviewed_at: nowIso,
      ...(input.durationDays !== undefined ? { duration_days: input.durationDays } : {}),
      ...(input.extraDevices !== undefined ? { extra_devices: input.extraDevices } : {}),
      ...(input.planCode !== undefined ? { plan_code: input.planCode } : {}),
      ...(input.planLabel !== undefined ? { plan_label: input.planLabel } : {}),
    })
    .eq("id", trxRowId)
    .select("*")
    .single();

  if (saveErr || !savedRow) {
    throw new Error(saveErr?.message || "Failed to update TrxID status.");
  }

  return { trx: mapSupabaseTrx(savedRow as SupabaseIvacTrxRow), updatedUser };
}

export async function deleteIvacTrx(
  supabase: SupabaseClient,
  id: string
): Promise<void> {
  const fb = getFirebaseEnvConfig();
  if (fb) {
    await firebaseDeleteTrx(fb, id);
    return;
  }
  const { error } = await supabase.from("ivac_trx_queue").delete().eq("id", id);
  if (error) throw new Error(`Failed to delete TrxID: ${error.message}`);
}

export async function updateIvacConfig(
  supabase: SupabaseClient,
  adminUserId: string,
  input: UpdateIvacConfigInput
): Promise<IvacGlobalConfig> {
  const fb = getFirebaseEnvConfig();

  if (fb) {
    return firebaseSaveConfig(fb, {
      serviceStatus: input.serviceStatus,
      announcementEnabled: input.announcementEnabled,
      announcementTitle: input.announcementTitle,
      announcementMessage: input.announcementMessage,
      announcementType: input.announcementType,
      latestVersion: input.latestVersion,
      minSupportedVersion: input.minSupportedVersion,
      updateUrl: input.updateUrl,
      ...(input.plans !== undefined ? { plans: input.plans } : {}),
      ...(input.extraDevicePriceBdt !== undefined
        ? { extraDevicePriceBdt: input.extraDevicePriceBdt }
        : {}),
      ...(input.extraDeviceLabel !== undefined
        ? { extraDeviceLabel: input.extraDeviceLabel }
        : {}),
    });
  }

  const upsertPayload: Record<string, unknown> = {
    id: "global",
    service_status: input.serviceStatus,
    announcement_enabled: input.announcementEnabled,
    announcement_title: input.announcementTitle,
    announcement_message: input.announcementMessage,
    announcement_type: input.announcementType,
    latest_version: input.latestVersion,
    min_supported_version: input.minSupportedVersion,
    update_url: input.updateUrl,
    updated_by: adminUserId,
  };
  if (input.plans !== undefined) upsertPayload.plans = input.plans;
  if (input.extraDevicePriceBdt !== undefined) {
    upsertPayload.extra_device_price_bdt = input.extraDevicePriceBdt;
  }
  if (input.extraDeviceLabel !== undefined) {
    upsertPayload.extra_device_label = input.extraDeviceLabel;
  }

  const { data, error } = await supabase
    .from("ivac_config")
    .upsert([upsertPayload], { onConflict: "id" })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Failed to save IVAC SlotFast config.");
  }
  return mapSupabaseConfig(data as SupabaseIvacConfigRow);
}
