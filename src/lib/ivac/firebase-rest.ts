import crypto from "crypto";
import {
  DEFAULT_IVAC_CONFIG,
  DEFAULT_IVAC_PLANS,
  IVAC_ANNOUNCEMENT_TYPES,
  IVAC_SERVICE_STATUSES,
  IVAC_TRX_STATUSES,
  IVAC_USER_ROLES,
  IVAC_USER_STATUSES,
  type IvacAnnouncementType,
  type IvacBackendProvider,
  type IvacBoundDevice,
  type IvacGlobalConfig,
  type IvacPlanOffer,
  type IvacServiceStatus,
  type IvacTrxRequest,
  type IvacTrxStatus,
  type IvacUser,
  type IvacUserRole,
  type IvacUserStatus,
} from "./types";

export interface FirebaseEnvConfig {
  provider: Exclude<IvacBackendProvider, "supabase">;
  projectId: string;
  clientEmail: string;
  privateKey: string;
  databaseUrl: string;
  databaseSecret: string;
  usersCollection: string;
  trxCollection: string;
  configDoc: string;
  usersPath: string;
  trxPath: string;
  configPath: string;
}

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
}

let cachedToken: CachedToken | null = null;

export function getFirebaseEnvConfig(): FirebaseEnvConfig | null {
  const projectId = (process.env.FIREBASE_PROJECT_ID ?? "").trim();
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL ?? "").trim();
  const rawPrivateKey = (process.env.FIREBASE_PRIVATE_KEY ?? "").trim();
  const privateKey = rawPrivateKey.replace(/\\n/g, "\n");
  const databaseUrl = (process.env.FIREBASE_DATABASE_URL ?? "").trim().replace(/\/+$/, "");
  const databaseSecret = (process.env.FIREBASE_DATABASE_SECRET ?? "").trim();
  const requestedBackend = (process.env.IVAC_FIREBASE_BACKEND ?? "").trim().toLowerCase();

  const hasServiceAccount = Boolean(projectId && clientEmail && privateKey);
  const hasRtdbSecret = Boolean(databaseUrl && databaseSecret);

  if (!hasServiceAccount && !hasRtdbSecret) {
    return null;
  }

  const useRtdb =
    requestedBackend === "rtdb" || (!hasServiceAccount && hasRtdbSecret);

  if (useRtdb && !databaseUrl) {
    return null;
  }

  return {
    provider: useRtdb ? "firebase-rtdb" : "firebase-firestore",
    projectId,
    clientEmail,
    privateKey,
    databaseUrl,
    databaseSecret,
    usersCollection: (process.env.IVAC_USERS_COLLECTION ?? "users").trim() || "users",
    trxCollection: (process.env.IVAC_TRX_COLLECTION ?? "transactions").trim() || "transactions",
    configDoc: (process.env.IVAC_CONFIG_DOC ?? "settings/ivac_slotfast").trim() || "settings/ivac_slotfast",
    usersPath: (process.env.IVAC_USERS_PATH ?? "users").trim().replace(/^\/+|\/+$/g, "") || "users",
    trxPath:
      (process.env.IVAC_TRX_PATH ?? "transactions").trim().replace(/^\/+|\/+$/g, "") ||
      "transactions",
    configPath:
      (process.env.IVAC_CONFIG_PATH ?? "config/ivac_slotfast").trim().replace(/^\/+|\/+$/g, "") ||
      "config/ivac_slotfast",
  };
}

function base64UrlEncode(input: string | Buffer): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function getGoogleAccessToken(cfg: FirebaseEnvConfig): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAtMs - 60_000) {
    return cachedToken.accessToken;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const scope =
    cfg.provider === "firebase-rtdb"
      ? "https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email"
      : "https://www.googleapis.com/auth/datastore";
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: cfg.clientEmail,
      scope,
      aud: "https://oauth2.googleapis.com/token",
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );

  const signingInput = `${header}.${claim}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(cfg.privateKey));
  const assertion = `${signingInput}.${signature}`;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
    cache: "no-store",
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text().catch(() => "Unknown OAuth error");
    throw new Error(`Firebase OAuth token request failed (${tokenRes.status}): ${errText}`);
  }

  const tokenJson = (await tokenRes.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!tokenJson.access_token) {
    throw new Error("Firebase OAuth response missing access_token.");
  }

  cachedToken = {
    accessToken: tokenJson.access_token,
    expiresAtMs: Date.now() + (tokenJson.expires_in ?? 3600) * 1000,
  };
  return cachedToken.accessToken;
}

// ---------------------------------------------------------------------------
// Generic field normalizers (tolerant of existing extension Firebase schemas)
// ---------------------------------------------------------------------------
function toIsoOrNull(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value < 1e12 ? value * 1000 : value;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (typeof value === "string") {
    const num = Number(value);
    if (!Number.isNaN(num) && value.trim() !== "") {
      return toIsoOrNull(num);
    }
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
  }
  return null;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : typeof value === "number" ? String(value) : fallback;
}

function asInt(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value);
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    if (Number.isFinite(n)) return Math.round(n);
  }
  return fallback;
}

function pickStatus(raw: Record<string, unknown>): IvacUserStatus {
  const statusStr = asString(raw.status || raw.subscriptionStatus).toLowerCase();
  if ((IVAC_USER_STATUSES as readonly string[]).includes(statusStr)) {
    return statusStr as IvacUserStatus;
  }
  if (raw.rejected === true) return "rejected";
  if (raw.suspended === true || raw.banned === true) return "suspended";
  if (raw.expired === true) return "expired";
  if (raw.isActive === true || raw.active === true || raw.approved === true) return "active";
  if (raw.isActive === false || raw.active === false) return "inactive";
  return "pending";
}

function pickRole(raw: Record<string, unknown>): IvacUserRole {
  const roleStr = asString(raw.role).toLowerCase();
  if ((IVAC_USER_ROLES as readonly string[]).includes(roleStr)) {
    return roleStr as IvacUserRole;
  }
  return "user";
}

function pickPlan(raw: Record<string, unknown>): string {
  const planStr = asString(raw.plan || raw.planCode || raw.tier || raw.subscriptionPlan).trim();
  return planStr || "free";
}

export function normalizeBoundDevices(
  rawDevices: unknown,
  legacyDeviceId = "",
  legacyDeviceName = "",
  legacyVersion = "",
  legacyLastActive: string | null = null
): IvacBoundDevice[] {
  const out: IvacBoundDevice[] = [];
  const seen = new Set<string>();

  const pushDevice = (id: string, obj: Record<string, unknown>) => {
    const trimmedId = id.trim();
    if (!trimmedId || seen.has(trimmedId)) return;
    seen.add(trimmedId);
    out.push({
      id: trimmedId,
      name: asString(obj.name || obj.deviceName || obj.label || obj.hostname, trimmedId),
      platform: asString(obj.platform || obj.browser || obj.os || obj.userAgent),
      extensionVersion: asString(obj.extensionVersion || obj.version, legacyVersion),
      boundAt: toIsoOrNull(obj.boundAt ?? obj.createdAt ?? obj.addedAt),
      lastActiveAt: toIsoOrNull(obj.lastActiveAt ?? obj.lastSeen ?? obj.updatedAt),
    });
  };

  if (Array.isArray(rawDevices)) {
    for (const item of rawDevices) {
      if (typeof item === "string") {
        pushDevice(item, { name: item });
      } else if (item && typeof item === "object") {
        const rec = item as Record<string, unknown>;
        const id = asString(rec.id || rec.deviceId || rec.fingerprint || rec.name);
        pushDevice(id, rec);
      }
    }
  } else if (rawDevices && typeof rawDevices === "object") {
    for (const [key, val] of Object.entries(rawDevices as Record<string, unknown>)) {
      if (val && typeof val === "object") {
        const rec = val as Record<string, unknown>;
        pushDevice(asString(rec.id || rec.deviceId, key), rec);
      } else if (val === true || typeof val === "string") {
        pushDevice(key, { name: typeof val === "string" ? val : key });
      }
    }
  }

  if (out.length === 0 && legacyDeviceId.trim()) {
    pushDevice(legacyDeviceId, {
      name: legacyDeviceName || legacyDeviceId,
      extensionVersion: legacyVersion,
      lastActiveAt: legacyLastActive,
    });
  }

  return out;
}

export function normalizePlanOffers(rawPlans: unknown): IvacPlanOffer[] {
  if (!Array.isArray(rawPlans) || rawPlans.length === 0) {
    return [...DEFAULT_IVAC_PLANS];
  }
  const normalized: IvacPlanOffer[] = [];
  for (let i = 0; i < rawPlans.length; i += 1) {
    const item = rawPlans[i];
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const code = asString(rec.code || rec.id, `plan-${i + 1}`).trim();
    const label = asString(rec.label || rec.name, code).trim();
    normalized.push({
      id: asString(rec.id, `plan-${code}`),
      code,
      label,
      durationDays: Math.max(0, asInt(rec.durationDays ?? rec.days, 30)),
      priceBdt: Math.max(0, asInt(rec.priceBdt ?? rec.price, 0)),
      deviceSlots: Math.max(1, asInt(rec.deviceSlots ?? rec.maxDevices, 1)),
      badge: asString(rec.badge),
      isActive: rec.isActive === undefined ? true : Boolean(rec.isActive),
    });
  }
  return normalized.length > 0 ? normalized : [...DEFAULT_IVAC_PLANS];
}

function normalizeFirebaseUser(docId: string, raw: Record<string, unknown>): IvacUser {
  const uid = asString(raw.uid) || docId;
  const legacyDeviceId = asString(
    raw.deviceId || raw.device_id || raw.activeDeviceId || raw.activeDevice
  );
  const legacyDeviceName = asString(raw.deviceName || raw.device_name || raw.browserInfo);
  const extensionVersion = asString(raw.extensionVersion || raw.extension_version || raw.version);
  const lastActiveAt = toIsoOrNull(
    raw.lastActiveAt ?? raw.last_active_at ?? raw.lastSeen ?? raw.lastLoginAt
  );
  const devices = normalizeBoundDevices(
    raw.devices ?? raw.boundDevices ?? raw.activeDevices,
    legacyDeviceId,
    legacyDeviceName,
    extensionVersion,
    lastActiveAt
  );
  const maxDevices = Math.max(
    1,
    asInt(raw.maxDevices ?? raw.max_devices ?? raw.deviceLimit ?? raw.allowedDevices, 1)
  );

  return {
    id: docId,
    uid,
    name: asString(raw.name || raw.displayName || raw.fullName, "Unnamed User"),
    email: asString(raw.email),
    phone: asString(raw.phone || raw.mobile || raw.phoneNumber),
    role: pickRole(raw),
    status: pickStatus(raw),
    plan: pickPlan(raw),
    subscriptionExpiresAt: toIsoOrNull(
      raw.subscriptionExpiresAt ??
        raw.subscription_expires_at ??
        raw.expiresAt ??
        raw.validUntil ??
        raw.expiryDate
    ),
    maxDevices,
    devices,
    deviceId: legacyDeviceId || devices[0]?.id || "",
    deviceName: legacyDeviceName || devices[0]?.name || "",
    extensionVersion,
    lastActiveAt,
    notes: asString(raw.notes || raw.adminNote),
    rejectionReason: asString(raw.rejectionReason || raw.rejection_reason || raw.rejectReason),
    createdAt: toIsoOrNull(raw.createdAt ?? raw.created_at ?? raw.registeredAt),
    updatedAt: toIsoOrNull(raw.updatedAt ?? raw.updated_at),
  };
}

function normalizeFirebaseTrx(docId: string, raw: Record<string, unknown>): IvacTrxRequest {
  const statusStr = asString(raw.status, "pending").toLowerCase();
  const status: IvacTrxStatus = (IVAC_TRX_STATUSES as readonly string[]).includes(statusStr)
    ? (statusStr as IvacTrxStatus)
    : "pending";
  return {
    id: docId,
    trxId: asString(raw.trxId || raw.trx_id || raw.transactionId || raw.txId, docId),
    userId: asString(raw.userId || raw.user_id),
    userUid: asString(raw.userUid || raw.user_uid || raw.uid),
    userEmail: asString(raw.userEmail || raw.user_email || raw.email),
    userName: asString(raw.userName || raw.user_name || raw.name || raw.displayName),
    senderPhone: asString(raw.senderPhone || raw.sender_phone || raw.phone || raw.senderNumber),
    paymentMethod: asString(raw.paymentMethod || raw.payment_method || raw.method, "bKash"),
    amountBdt: Math.max(0, asInt(raw.amountBdt ?? raw.amount_bdt ?? raw.amount ?? raw.price, 0)),
    planCode: asString(raw.planCode || raw.plan_code || raw.plan, "30d"),
    planLabel: asString(raw.planLabel || raw.plan_label || raw.planName, "1 Month (30d)"),
    durationDays: Math.max(0, asInt(raw.durationDays ?? raw.duration_days ?? raw.days, 30)),
    extraDevices: Math.max(0, asInt(raw.extraDevices ?? raw.extra_devices ?? raw.addDevices, 0)),
    status,
    notes: asString(raw.notes || raw.note),
    rejectionReason: asString(raw.rejectionReason || raw.rejection_reason || raw.reason),
    reviewedBy: asString(raw.reviewedBy || raw.reviewed_by),
    reviewedAt: toIsoOrNull(raw.reviewedAt ?? raw.reviewed_at),
    createdAt: toIsoOrNull(raw.createdAt ?? raw.created_at ?? raw.submittedAt),
    updatedAt: toIsoOrNull(raw.updatedAt ?? raw.updated_at),
  };
}

function normalizeFirebaseConfig(raw: Record<string, unknown> | null): IvacGlobalConfig {
  if (!raw) return { ...DEFAULT_IVAC_CONFIG, plans: [...DEFAULT_IVAC_PLANS] };
  const statusStr = asString(
    raw.serviceStatus || raw.service_status || raw.status,
    "operational"
  ).toLowerCase();
  const serviceStatus: IvacServiceStatus = (
    IVAC_SERVICE_STATUSES as readonly string[]
  ).includes(statusStr)
    ? (statusStr as IvacServiceStatus)
    : "operational";

  const typeStr = asString(raw.announcementType || raw.announcement_type, "info").toLowerCase();
  const announcementType: IvacAnnouncementType = (
    IVAC_ANNOUNCEMENT_TYPES as readonly string[]
  ).includes(typeStr)
    ? (typeStr as IvacAnnouncementType)
    : "info";

  const extraDevicePriceBdt = Math.max(
    0,
    asInt(raw.extraDevicePriceBdt ?? raw.extra_device_price_bdt, 1000)
  );
  const extraDeviceLabel = asString(
    raw.extraDeviceLabel ?? raw.extra_device_label,
    `+1 Dev (+${extraDevicePriceBdt} BDT)`
  );

  return {
    id: "global",
    serviceStatus,
    announcementEnabled: Boolean(raw.announcementEnabled ?? raw.announcement_enabled ?? false),
    announcementTitle: asString(raw.announcementTitle ?? raw.announcement_title),
    announcementMessage: asString(
      raw.announcementMessage ?? raw.announcement_message ?? raw.notice
    ),
    announcementType,
    latestVersion: asString(raw.latestVersion ?? raw.latest_version, "1.0.0"),
    minSupportedVersion: asString(raw.minSupportedVersion ?? raw.min_supported_version, "1.0.0"),
    updateUrl: asString(raw.updateUrl ?? raw.update_url, DEFAULT_IVAC_CONFIG.updateUrl),
    plans: normalizePlanOffers(raw.plans ?? raw.offers),
    extraDevicePriceBdt,
    extraDeviceLabel,
    updatedAt: toIsoOrNull(raw.updatedAt ?? raw.updated_at),
  };
}

// ---------------------------------------------------------------------------
// Firestore REST Value Codec (full primitive + nested array/map support)
// ---------------------------------------------------------------------------
interface FirestoreValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
  nullValue?: null;
  mapValue?: { fields?: Record<string, FirestoreValue> };
  arrayValue?: { values?: FirestoreValue[] };
}

interface FirestoreDocument {
  name?: string;
  fields?: Record<string, FirestoreValue>;
  createTime?: string;
  updateTime?: string;
}

function decodeFirestoreValue(val: FirestoreValue): unknown {
  if ("stringValue" in val) return val.stringValue ?? "";
  if ("booleanValue" in val) return Boolean(val.booleanValue);
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("timestampValue" in val) return val.timestampValue ?? null;
  if ("nullValue" in val) return null;
  if ("mapValue" in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue?.fields ?? {})) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  if ("arrayValue" in val) {
    return (val.arrayValue?.values ?? []).map(decodeFirestoreValue);
  }
  return null;
}

function decodeFirestoreDoc(doc: FirestoreDocument): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields ?? {})) {
    out[k] = decodeFirestoreValue(v);
  }
  if (!out.createdAt && doc.createTime) out.createdAt = doc.createTime;
  if (!out.updatedAt && doc.updateTime) out.updatedAt = doc.updateTime;
  return out;
}

function encodeFirestoreValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(encodeFirestoreValue) } };
  }
  if (typeof val === "object") {
    return { mapValue: { fields: encodeFirestoreFields(val as Record<string, unknown>) } };
  }
  return { stringValue: String(val) };
}

function encodeFirestoreFields(obj: Record<string, unknown>): Record<string, FirestoreValue> {
  const fields: Record<string, FirestoreValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      fields[k] = encodeFirestoreValue(v);
    }
  }
  return fields;
}

function firestoreBaseUrl(cfg: FirebaseEnvConfig): string {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents`;
}

async function rtdbHeadersAndQuery(
  cfg: FirebaseEnvConfig
): Promise<{ headers: Record<string, string>; authQuery: string }> {
  if (cfg.clientEmail && cfg.privateKey) {
    const token = await getGoogleAccessToken(cfg);
    return {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      authQuery: "",
    };
  }
  return {
    headers: { "Content-Type": "application/json" },
    authQuery: `?auth=${encodeURIComponent(cfg.databaseSecret)}`,
  };
}

// ---------------------------------------------------------------------------
// Firebase Users Operations
// ---------------------------------------------------------------------------
export async function firebaseListUsers(cfg: FirebaseEnvConfig): Promise<IvacUser[]> {
  if (cfg.provider === "firebase-rtdb") {
    const { headers, authQuery } = await rtdbHeadersAndQuery(cfg);
    const res = await fetch(`${cfg.databaseUrl}/${cfg.usersPath}.json${authQuery}`, {
      headers,
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`Firebase RTDB list users failed (${res.status})`);
    }
    const raw = (await res.json()) as Record<string, Record<string, unknown>> | null;
    if (!raw || typeof raw !== "object") return [];
    return Object.entries(raw)
      .filter(([, value]) => value && typeof value === "object")
      .map(([key, value]) => normalizeFirebaseUser(key, value))
      .sort((a, b) => (Date.parse(b.createdAt ?? "") || 0) - (Date.parse(a.createdAt ?? "") || 0));
  }

  const token = await getGoogleAccessToken(cfg);
  const res = await fetch(`${firestoreBaseUrl(cfg)}/${cfg.usersCollection}?pageSize=500`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (res.status === 404) return [];
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Firestore list users failed (${res.status}): ${errText}`);
  }
  const json = (await res.json()) as { documents?: FirestoreDocument[] };
  return (json.documents ?? [])
    .map((doc) => {
      const id = doc.name?.split("/").pop() ?? "";
      return normalizeFirebaseUser(id, decodeFirestoreDoc(doc));
    })
    .sort((a, b) => (Date.parse(b.createdAt ?? "") || 0) - (Date.parse(a.createdAt ?? "") || 0));
}

export async function firebaseGetUser(
  cfg: FirebaseEnvConfig,
  id: string
): Promise<IvacUser | null> {
  if (cfg.provider === "firebase-rtdb") {
    const { headers, authQuery } = await rtdbHeadersAndQuery(cfg);
    const res = await fetch(
      `${cfg.databaseUrl}/${cfg.usersPath}/${encodeURIComponent(id)}.json${authQuery}`,
      { headers, cache: "no-store" }
    );
    if (!res.ok) return null;
    const raw = (await res.json()) as Record<string, unknown> | null;
    if (!raw || typeof raw !== "object") return null;
    return normalizeFirebaseUser(id, raw);
  }

  const token = await getGoogleAccessToken(cfg);
  const res = await fetch(
    `${firestoreBaseUrl(cfg)}/${cfg.usersCollection}/${encodeURIComponent(id)}`,
    { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }
  );
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Firestore get user failed (${res.status})`);
  }
  const doc = (await res.json()) as FirestoreDocument;
  return normalizeFirebaseUser(id, decodeFirestoreDoc(doc));
}

export async function firebaseUpsertUser(
  cfg: FirebaseEnvConfig,
  id: string,
  payload: Record<string, unknown>
): Promise<IvacUser> {
  const nowIso = new Date().toISOString();
  const dataWithTimestamps: Record<string, unknown> = {
    ...payload,
    updatedAt: nowIso,
  };

  if (cfg.provider === "firebase-rtdb") {
    const { headers, authQuery } = await rtdbHeadersAndQuery(cfg);
    const res = await fetch(
      `${cfg.databaseUrl}/${cfg.usersPath}/${encodeURIComponent(id)}.json${authQuery}`,
      {
        method: "PATCH",
        headers,
        body: JSON.stringify(dataWithTimestamps),
      }
    );
    if (!res.ok) {
      throw new Error(`Firebase RTDB patch user failed (${res.status})`);
    }
    const updated = await firebaseGetUser(cfg, id);
    if (!updated) throw new Error("Failed to read back updated Firebase RTDB user.");
    return updated;
  }

  const token = await getGoogleAccessToken(cfg);
  const fieldPaths = Object.keys(dataWithTimestamps)
    .filter((k) => dataWithTimestamps[k] !== undefined)
    .map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`)
    .join("&");

  const res = await fetch(
    `${firestoreBaseUrl(cfg)}/${cfg.usersCollection}/${encodeURIComponent(id)}?${fieldPaths}`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ fields: encodeFirestoreFields(dataWithTimestamps) }),
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Firestore patch user failed (${res.status}): ${errText}`);
  }
  const doc = (await res.json()) as FirestoreDocument;
  return normalizeFirebaseUser(id, decodeFirestoreDoc(doc));
}

export async function firebaseDeleteUser(
  cfg: FirebaseEnvConfig,
  id: string
): Promise<void> {
  if (cfg.provider === "firebase-rtdb") {
    const { headers, authQuery } = await rtdbHeadersAndQuery(cfg);
    const res = await fetch(
      `${cfg.databaseUrl}/${cfg.usersPath}/${encodeURIComponent(id)}.json${authQuery}`,
      { method: "DELETE", headers }
    );
    if (!res.ok) {
      throw new Error(`Firebase RTDB delete user failed (${res.status})`);
    }
    return;
  }

  const token = await getGoogleAccessToken(cfg);
  const res = await fetch(
    `${firestoreBaseUrl(cfg)}/${cfg.usersCollection}/${encodeURIComponent(id)}`,
    { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok && res.status !== 404) {
    throw new Error(`Firestore delete user failed (${res.status})`);
  }
}

// ---------------------------------------------------------------------------
// Firebase TrxID Queue Operations
// ---------------------------------------------------------------------------
export async function firebaseListTrx(cfg: FirebaseEnvConfig): Promise<IvacTrxRequest[]> {
  if (cfg.provider === "firebase-rtdb") {
    const { headers, authQuery } = await rtdbHeadersAndQuery(cfg);
    const res = await fetch(`${cfg.databaseUrl}/${cfg.trxPath}.json${authQuery}`, {
      headers,
      cache: "no-store",
    });
    if (!res.ok) return [];
    const raw = (await res.json()) as Record<string, Record<string, unknown>> | null;
    if (!raw || typeof raw !== "object") return [];
    return Object.entries(raw)
      .filter(([, value]) => value && typeof value === "object")
      .map(([key, value]) => normalizeFirebaseTrx(key, value))
      .sort((a, b) => (Date.parse(b.createdAt ?? "") || 0) - (Date.parse(a.createdAt ?? "") || 0));
  }

  const token = await getGoogleAccessToken(cfg);
  const res = await fetch(`${firestoreBaseUrl(cfg)}/${cfg.trxCollection}?pageSize=500`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (res.status === 404) return [];
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Firestore list TrxIDs failed (${res.status}): ${errText}`);
  }
  const json = (await res.json()) as { documents?: FirestoreDocument[] };
  return (json.documents ?? [])
    .map((doc) => {
      const id = doc.name?.split("/").pop() ?? "";
      return normalizeFirebaseTrx(id, decodeFirestoreDoc(doc));
    })
    .sort((a, b) => (Date.parse(b.createdAt ?? "") || 0) - (Date.parse(a.createdAt ?? "") || 0));
}

export async function firebaseGetTrx(
  cfg: FirebaseEnvConfig,
  id: string
): Promise<IvacTrxRequest | null> {
  if (cfg.provider === "firebase-rtdb") {
    const { headers, authQuery } = await rtdbHeadersAndQuery(cfg);
    const res = await fetch(
      `${cfg.databaseUrl}/${cfg.trxPath}/${encodeURIComponent(id)}.json${authQuery}`,
      { headers, cache: "no-store" }
    );
    if (!res.ok) return null;
    const raw = (await res.json()) as Record<string, unknown> | null;
    if (!raw || typeof raw !== "object") return null;
    return normalizeFirebaseTrx(id, raw);
  }

  const token = await getGoogleAccessToken(cfg);
  const res = await fetch(
    `${firestoreBaseUrl(cfg)}/${cfg.trxCollection}/${encodeURIComponent(id)}`,
    { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Firestore get TrxID failed (${res.status})`);
  const doc = (await res.json()) as FirestoreDocument;
  return normalizeFirebaseTrx(id, decodeFirestoreDoc(doc));
}

export async function firebaseUpsertTrx(
  cfg: FirebaseEnvConfig,
  id: string,
  payload: Record<string, unknown>
): Promise<IvacTrxRequest> {
  const nowIso = new Date().toISOString();
  const data: Record<string, unknown> = { ...payload, updatedAt: nowIso };

  if (cfg.provider === "firebase-rtdb") {
    const { headers, authQuery } = await rtdbHeadersAndQuery(cfg);
    const res = await fetch(
      `${cfg.databaseUrl}/${cfg.trxPath}/${encodeURIComponent(id)}.json${authQuery}`,
      { method: "PATCH", headers, body: JSON.stringify(data) }
    );
    if (!res.ok) throw new Error(`Firebase RTDB patch TrxID failed (${res.status})`);
    const updated = await firebaseGetTrx(cfg, id);
    if (!updated) throw new Error("Failed to read back TrxID from Firebase RTDB.");
    return updated;
  }

  const token = await getGoogleAccessToken(cfg);
  const fieldPaths = Object.keys(data)
    .filter((k) => data[k] !== undefined)
    .map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`)
    .join("&");

  const res = await fetch(
    `${firestoreBaseUrl(cfg)}/${cfg.trxCollection}/${encodeURIComponent(id)}?${fieldPaths}`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ fields: encodeFirestoreFields(data) }),
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Firestore patch TrxID failed (${res.status}): ${errText}`);
  }
  const doc = (await res.json()) as FirestoreDocument;
  return normalizeFirebaseTrx(id, decodeFirestoreDoc(doc));
}

export async function firebaseDeleteTrx(
  cfg: FirebaseEnvConfig,
  id: string
): Promise<void> {
  if (cfg.provider === "firebase-rtdb") {
    const { headers, authQuery } = await rtdbHeadersAndQuery(cfg);
    const res = await fetch(
      `${cfg.databaseUrl}/${cfg.trxPath}/${encodeURIComponent(id)}.json${authQuery}`,
      { method: "DELETE", headers }
    );
    if (!res.ok) throw new Error(`Firebase RTDB delete TrxID failed (${res.status})`);
    return;
  }

  const token = await getGoogleAccessToken(cfg);
  const res = await fetch(
    `${firestoreBaseUrl(cfg)}/${cfg.trxCollection}/${encodeURIComponent(id)}`,
    { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok && res.status !== 404) {
    throw new Error(`Firestore delete TrxID failed (${res.status})`);
  }
}

// ---------------------------------------------------------------------------
// Firebase Global Config & Plans Operations
// ---------------------------------------------------------------------------
export async function firebaseGetConfig(cfg: FirebaseEnvConfig): Promise<IvacGlobalConfig> {
  if (cfg.provider === "firebase-rtdb") {
    const { headers, authQuery } = await rtdbHeadersAndQuery(cfg);
    const res = await fetch(`${cfg.databaseUrl}/${cfg.configPath}.json${authQuery}`, {
      headers,
      cache: "no-store",
    });
    if (!res.ok) return { ...DEFAULT_IVAC_CONFIG, plans: [...DEFAULT_IVAC_PLANS] };
    const raw = (await res.json()) as Record<string, unknown> | null;
    return normalizeFirebaseConfig(raw);
  }

  const token = await getGoogleAccessToken(cfg);
  const res = await fetch(`${firestoreBaseUrl(cfg)}/${cfg.configDoc}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (res.status === 404) return { ...DEFAULT_IVAC_CONFIG, plans: [...DEFAULT_IVAC_PLANS] };
  if (!res.ok) {
    throw new Error(`Firestore get config failed (${res.status})`);
  }
  const doc = (await res.json()) as FirestoreDocument;
  return normalizeFirebaseConfig(decodeFirestoreDoc(doc));
}

export async function firebaseSaveConfig(
  cfg: FirebaseEnvConfig,
  payload: Record<string, unknown>
): Promise<IvacGlobalConfig> {
  const nowIso = new Date().toISOString();
  const data: Record<string, unknown> = { ...payload, updatedAt: nowIso };

  if (cfg.provider === "firebase-rtdb") {
    const { headers, authQuery } = await rtdbHeadersAndQuery(cfg);
    const res = await fetch(`${cfg.databaseUrl}/${cfg.configPath}.json${authQuery}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      throw new Error(`Firebase RTDB save config failed (${res.status})`);
    }
    return firebaseGetConfig(cfg);
  }

  const token = await getGoogleAccessToken(cfg);
  const fieldPaths = Object.keys(data)
    .filter((k) => data[k] !== undefined)
    .map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`)
    .join("&");

  const res = await fetch(`${firestoreBaseUrl(cfg)}/${cfg.configDoc}?${fieldPaths}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ fields: encodeFirestoreFields(data) }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Firestore save config failed (${res.status}): ${errText}`);
  }
  const doc = (await res.json()) as FirestoreDocument;
  return normalizeFirebaseConfig(decodeFirestoreDoc(doc));
}
