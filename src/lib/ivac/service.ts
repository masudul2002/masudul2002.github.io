import crypto from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  firebaseDeleteUser,
  firebaseGetConfig,
  firebaseGetUser,
  firebaseListUsers,
  firebaseSaveConfig,
  firebaseUpsertUser,
  getFirebaseEnvConfig,
} from "./firebase-rest";
import {
  computeExtendedExpiry,
  computeIvacStats,
  DEFAULT_IVAC_CONFIG,
  IVAC_ANNOUNCEMENT_TYPES,
  IVAC_PLANS,
  IVAC_SERVICE_STATUSES,
  IVAC_USER_ROLES,
  IVAC_USER_STATUSES,
  type CreateIvacUserInput,
  type IvacAnnouncementType,
  type IvacBackendProvider,
  type IvacDashboardPayload,
  type IvacGlobalConfig,
  type IvacPlan,
  type IvacServiceStatus,
  type IvacUser,
  type IvacUserRole,
  type IvacUserStatus,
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
  device_id: string;
  device_name: string;
  extension_version: string;
  last_active_at: string | null;
  notes: string;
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
  updated_at: string | null;
}

function mapSupabaseUser(row: SupabaseIvacUserRow): IvacUser {
  const status: IvacUserStatus = (IVAC_USER_STATUSES as readonly string[]).includes(row.status)
    ? (row.status as IvacUserStatus)
    : "pending";
  const role: IvacUserRole = (IVAC_USER_ROLES as readonly string[]).includes(row.role)
    ? (row.role as IvacUserRole)
    : "user";
  const plan: IvacPlan = (IVAC_PLANS as readonly string[]).includes(row.plan)
    ? (row.plan as IvacPlan)
    : "free";

  return {
    id: row.id,
    uid: row.uid,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role,
    status,
    plan,
    subscriptionExpiresAt: row.subscription_expires_at,
    deviceId: row.device_id,
    deviceName: row.device_name,
    extensionVersion: row.extension_version,
    lastActiveAt: row.last_active_at,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSupabaseConfig(row: SupabaseIvacConfigRow | null): IvacGlobalConfig {
  if (!row) return { ...DEFAULT_IVAC_CONFIG };
  const serviceStatus: IvacServiceStatus = (IVAC_SERVICE_STATUSES as readonly string[]).includes(
    row.service_status
  )
    ? (row.service_status as IvacServiceStatus)
    : "operational";
  const announcementType: IvacAnnouncementType = (
    IVAC_ANNOUNCEMENT_TYPES as readonly string[]
  ).includes(row.announcement_type)
    ? (row.announcement_type as IvacAnnouncementType)
    : "info";

  return {
    id: row.id || "global",
    serviceStatus,
    announcementEnabled: Boolean(row.announcement_enabled),
    announcementTitle: row.announcement_title ?? "",
    announcementMessage: row.announcement_message ?? "",
    announcementType,
    latestVersion: row.latest_version || "1.0.0",
    minSupportedVersion: row.min_supported_version || "1.0.0",
    updateUrl: row.update_url ?? "",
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
    const [users, config] = await Promise.all([
      firebaseListUsers(fb),
      firebaseGetConfig(fb),
    ]);
    return {
      provider,
      providerLabel: label,
      users,
      config,
      stats: computeIvacStats(users),
    };
  }

  const [usersRes, configRes] = await Promise.all([
    supabase
      .from("ivac_users")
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
  if (configRes.error) {
    throw new Error(`Failed to load IVAC config: ${configRes.error.message}`);
  }

  const users = ((usersRes.data ?? []) as SupabaseIvacUserRow[]).map(mapSupabaseUser);
  const config = mapSupabaseConfig((configRes.data as SupabaseIvacConfigRow | null) ?? null);

  return {
    provider,
    providerLabel: label,
    users,
    config,
    stats: computeIvacStats(users),
  };
}

export async function createIvacUser(
  supabase: SupabaseClient,
  adminUserId: string,
  input: CreateIvacUserInput
): Promise<IvacUser> {
  const fb = getFirebaseEnvConfig();
  const uid =
    input.uid?.trim() ||
    `ivac_${crypto.randomBytes(6).toString("hex")}`;

  let expiresAt: string | null = input.subscriptionExpiresAt ?? null;
  if (input.plan === "lifetime") {
    expiresAt = null;
  } else if (input.extendDays) {
    expiresAt = computeExtendedExpiry(expiresAt, input.extendDays);
  }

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
      deviceId: input.deviceId,
      deviceName: input.deviceName,
      extensionVersion: input.extensionVersion,
      notes: input.notes,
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
        device_id: input.deviceId,
        device_name: input.deviceName,
        extension_version: input.extensionVersion,
        notes: input.notes,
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
    if (input.status !== undefined) {
      patch.status = input.status;
      patch.active = input.status === "active";
    }
    if (input.plan !== undefined) patch.plan = input.plan;
    if (input.extensionVersion !== undefined) patch.extensionVersion = input.extensionVersion;
    if (input.notes !== undefined) patch.notes = input.notes;
    if (input.resetDevice) {
      patch.deviceId = "";
      patch.deviceName = "";
    }

    const nextPlan = input.plan ?? existing.plan;
    if (nextPlan === "lifetime") {
      patch.subscriptionExpiresAt = null;
    } else if (input.extendDays !== undefined) {
      patch.subscriptionExpiresAt = computeExtendedExpiry(
        existing.subscriptionExpiresAt,
        input.extendDays
      );
    } else if (input.subscriptionExpiresAt !== undefined) {
      patch.subscriptionExpiresAt = input.subscriptionExpiresAt;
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
  if (input.status !== undefined) patch.status = input.status;
  if (input.plan !== undefined) patch.plan = input.plan;
  if (input.extensionVersion !== undefined) patch.extension_version = input.extensionVersion;
  if (input.notes !== undefined) patch.notes = input.notes;
  if (input.resetDevice) {
    patch.device_id = "";
    patch.device_name = "";
  }

  const nextPlan = input.plan ?? existing.plan;
  if (nextPlan === "lifetime") {
    patch.subscription_expires_at = null;
  } else if (input.extendDays !== undefined) {
    patch.subscription_expires_at = computeExtendedExpiry(
      existing.subscriptionExpiresAt,
      input.extendDays
    );
  } else if (input.subscriptionExpiresAt !== undefined) {
    patch.subscription_expires_at = input.subscriptionExpiresAt;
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
    });
  }

  const { data, error } = await supabase
    .from("ivac_config")
    .upsert(
      [
        {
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
        },
      ],
      { onConflict: "id" }
    )
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Failed to save IVAC SlotFast config.");
  }
  return mapSupabaseConfig(data as SupabaseIvacConfigRow);
}
