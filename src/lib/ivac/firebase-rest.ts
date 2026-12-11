import crypto from "crypto";
import {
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
  type IvacAppConfig,
  type IvacDevice,
  type IvacPackage,
  type IvacPaymentRequest,
  type IvacPaymentRequestStatus,
  type IvacUser,
  type ReviewPaymentRequestInput,
  type SaveAppConfigInput,
  type UpdateUserLicenseInput,
} from "./types";

const FIRESTORE_BASE = "https://firestore.googleapis.com/v1";

export interface FirestoreServiceAccountConfig {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
}

let cachedToken: CachedToken | null = null;

/**
 * Read Firebase Admin service account credentials from server-only env vars.
 * Defaults projectId to "ivac-slotfast" (matching IVAC SlotFast src/config.js)
 * whenever FIREBASE_CLIENT_EMAIL & FIREBASE_PRIVATE_KEY are provided.
 */
export function getFirestoreServiceAccountConfig(): FirestoreServiceAccountConfig | null {
  const projectId =
    (process.env.FIREBASE_PROJECT_ID ?? "").trim() || DEFAULT_FIREBASE_PROJECT_ID;
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL ?? "").trim();
  const rawKey = (process.env.FIREBASE_PRIVATE_KEY ?? "").trim();
  const privateKey = rawKey.replace(/\\n/g, "\n");

  if (!clientEmail || !privateKey) {
    return null;
  }

  return { projectId, clientEmail, privateKey };
}

function base64UrlEncode(input: string | Buffer): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function getGoogleDatastoreAccessToken(
  cfg: FirestoreServiceAccountConfig
): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAtMs - 60_000) {
    return cachedToken.accessToken;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: cfg.clientEmail,
      scope: "https://www.googleapis.com/auth/datastore",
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

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${signingInput}.${signature}`,
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "OAuth error");
    throw new Error(`Firebase OAuth token failed (HTTP ${res.status}): ${errText}`);
  }

  const json = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!json.access_token) {
    throw new Error("Firebase OAuth response missing access_token.");
  }

  cachedToken = {
    accessToken: json.access_token,
    expiresAtMs: Date.now() + (json.expires_in ?? 3600) * 1000,
  };
  return cachedToken.accessToken;
}

// ---------------------------------------------------------------------------
// Firestore REST Value Codec (Exact 1:1 with IVAC SlotFast src/auth.js)
// ---------------------------------------------------------------------------
interface FirestoreValue {
  nullValue?: null;
  booleanValue?: boolean;
  integerValue?: string;
  doubleValue?: number;
  timestampValue?: string;
  stringValue?: string;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
}

interface FirestoreDoc {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}

function toFirestoreValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  if (typeof val === "string") return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === "object") {
    return { mapValue: { fields: toFirestoreFields(val as Record<string, unknown>) } };
  }
  return { stringValue: String(val) };
}

function toFirestoreFields(obj: Record<string, unknown>): Record<string, FirestoreValue> {
  const fields: Record<string, FirestoreValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    fields[k] = toFirestoreValue(v);
  }
  return fields;
}

function fromFirestoreValue(v: FirestoreValue | undefined): unknown {
  if (!v || typeof v !== "object") return null;
  if ("nullValue" in v) return null;
  if ("booleanValue" in v) return Boolean(v.booleanValue);
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("timestampValue" in v) return String(v.timestampValue ?? "");
  if ("stringValue" in v) return String(v.stringValue ?? "");
  if ("arrayValue" in v) {
    return Array.isArray(v.arrayValue?.values)
      ? v.arrayValue.values.map(fromFirestoreValue)
      : [];
  }
  if ("mapValue" in v) {
    return fromFirestoreFields(v.mapValue?.fields ?? {});
  }
  return null;
}

function fromFirestoreFields(
  fields: Record<string, FirestoreValue> | undefined
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields ?? {})) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

function docUrl(projectId: string, docPath: string): string {
  return `${FIRESTORE_BASE}/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${docPath}`;
}

interface FirestoreHttpResponse {
  ok: boolean;
  status: number;
  json: Record<string, unknown> | null;
  serverTimeMs: number;
}

async function firestoreFetch(
  cfg: FirestoreServiceAccountConfig,
  url: string,
  init: RequestInit = {}
): Promise<FirestoreHttpResponse> {
  const token = await getGoogleDatastoreAccessToken(cfg);
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      ...(init.headers ?? {}),
    },
    cache: "no-store",
  });

  const dateHeader = res.headers.get("date");
  const parsedDate = dateHeader ? Date.parse(dateHeader) : NaN;
  const serverTimeMs = Number.isFinite(parsedDate) ? parsedDate : Date.now();
  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = null;
    }
  }
  return { ok: res.ok, status: res.status, json, serverTimeMs };
}

function extractFirestoreErr(res: FirestoreHttpResponse, fallback: string): string {
  const errObj = res.json?.error as { message?: string } | undefined;
  return errObj?.message || `${fallback} (HTTP ${res.status})`;
}

async function firestoreGetDoc(
  cfg: FirestoreServiceAccountConfig,
  docPath: string
): Promise<{ exists: boolean; data: Record<string, unknown> | null; serverTimeMs: number }> {
  const res = await firestoreFetch(cfg, docUrl(cfg.projectId, docPath), { method: "GET" });
  if (res.status === 404) {
    return { exists: false, data: null, serverTimeMs: res.serverTimeMs };
  }
  if (!res.ok) {
    throw new Error(extractFirestoreErr(res, `Firestore read failed on ${docPath}`));
  }
  const doc = res.json as FirestoreDoc | null;
  return {
    exists: true,
    data: fromFirestoreFields(doc?.fields),
    serverTimeMs: res.serverTimeMs,
  };
}

async function firestorePatchDoc(
  cfg: FirestoreServiceAccountConfig,
  docPath: string,
  data: Record<string, unknown>,
  fieldMask?: string[],
  options?: { requireExists?: boolean }
): Promise<{ data: Record<string, unknown>; serverTimeMs: number }> {
  const params: string[] = [];
  if (fieldMask && fieldMask.length > 0) {
    for (const f of fieldMask) {
      params.push(`updateMask.fieldPaths=${encodeURIComponent(f)}`);
    }
  }
  if (options?.requireExists) {
    params.push("currentDocument.exists=true");
  }
  const base = docUrl(cfg.projectId, docPath);
  const url = params.length > 0 ? `${base}?${params.join("&")}` : base;

  const res = await firestoreFetch(cfg, url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields: toFirestoreFields(data) }),
  });
  if (!res.ok) {
    throw new Error(extractFirestoreErr(res, `Firestore write failed on ${docPath}`));
  }
  const doc = res.json as FirestoreDoc | null;
  return {
    data: fromFirestoreFields(doc?.fields),
    serverTimeMs: res.serverTimeMs,
  };
}

/**
 * List all documents in a Firestore collection, automatically following nextPageToken
 * so no users, devices, packages, or TrxID requests are ever truncated.
 */
async function firestoreListCollectionAll(
  cfg: FirestoreServiceAccountConfig,
  collectionPath: string,
  pageSize = 200,
  maxPages = 25
): Promise<{ docs: FirestoreDoc[]; serverTimeMs: number }> {
  const docs: FirestoreDoc[] = [];
  let pageToken = "";
  let serverTimeMs = Date.now();

  for (let page = 0; page < maxPages; page += 1) {
    const query = pageToken
      ? `?pageSize=${pageSize}&pageToken=${encodeURIComponent(pageToken)}`
      : `?pageSize=${pageSize}`;
    const res = await firestoreFetch(cfg, `${docUrl(cfg.projectId, collectionPath)}${query}`, {
      method: "GET",
    });
    serverTimeMs = res.serverTimeMs;
    if (res.status === 404) {
      return { docs: [], serverTimeMs };
    }
    if (!res.ok) {
      throw new Error(extractFirestoreErr(res, `Could not list /${collectionPath}`));
    }
    if (Array.isArray(res.json?.documents)) {
      docs.push(...(res.json.documents as FirestoreDoc[]));
    }
    const nextToken = typeof res.json?.nextPageToken === "string" ? res.json.nextPageToken : "";
    if (!nextToken) break;
    pageToken = nextToken;
  }

  return { docs, serverTimeMs };
}

// ---------------------------------------------------------------------------
// Parsers matching IVAC SlotFast src/auth.js 1:1
// ---------------------------------------------------------------------------
function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function nullableStr(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function parseUserDoc(
  doc: FirestoreDoc,
  counts?: { active: number; total: number }
): IvacUser {
  const data = fromFirestoreFields(doc.fields);
  const uidFromName = String(doc.name ?? "").split("/").pop() ?? "";
  const email = str(data.email);
  const role: "user" | "admin" =
    data.role === "admin" || isMainAdminEmail(email) ? "admin" : "user";
  const rawMax = data.maxDevices === null || data.maxDevices === undefined ? null : Number(data.maxDevices);
  const maxDevices: number | null =
    rawMax !== null && Number.isInteger(rawMax) && rawMax >= 1
      ? rawMax
      : role === "admin" && data.maxDevices === null
        ? null
        : 1;

  return {
    uid: str(data.uid) || uidFromName,
    email,
    displayName: str(data.displayName),
    photoURL: str(data.photoURL),
    role,
    status: normalizeUserStatus(data.status),
    planType: normalizePlanType(data.planType),
    packageId: nullableStr(data.packageId),
    packageName: nullableStr(data.packageName),
    maxDevices,
    activeDevicesCount: counts?.active ?? 0,
    totalDevicesCount: counts?.total ?? 0,
    expiresAt: nullableStr(data.expiresAt),
    createdAt: nullableStr(data.createdAt),
    updatedAt: nullableStr(data.updatedAt),
    updatedBy: str(data.updatedBy),
  };
}

function parsePackageDoc(doc: FirestoreDoc): IvacPackage | null {
  const data = fromFirestoreFields(doc.fields);
  const idFromName = String(doc.name ?? "").split("/").pop() ?? "";
  const durationKey = normalizePlanType(data.durationKey || data.planType);
  if (!durationKey) return null;
  const rawPrice = data.price;
  return {
    id: str(data.id) || idFromName,
    name: str(data.name) || SUBSCRIPTION_PLANS[durationKey].label,
    durationKey,
    days: SUBSCRIPTION_PLANS[durationKey].days,
    price: typeof rawPrice === "number" && Number.isFinite(rawPrice) ? rawPrice : null,
    currency: str(data.currency).trim() || "BDT",
    offerText: str(data.offerText).trim(),
    badge: str(data.badge).trim(),
    active: data.active !== false,
    createdAt: nullableStr(data.createdAt),
    updatedAt: nullableStr(data.updatedAt),
    createdBy: str(data.createdBy),
  };
}

function parsePaymentRequestDoc(doc: FirestoreDoc): IvacPaymentRequest {
  const data = fromFirestoreFields(doc.fields);
  const idFromName = String(doc.name ?? "").split("/").pop() ?? "";
  const rawStatus = str(data.status, "pending").toLowerCase();
  const status: IvacPaymentRequestStatus =
    rawStatus === "approved" || rawStatus === "rejected" ? rawStatus : "pending";
  return {
    id: str(data.id) || idFromName,
    uid: str(data.uid),
    email: str(data.email),
    displayName: str(data.displayName),
    deviceId: str(data.deviceId),
    planType: normalizePlanType(data.planType),
    packageId: nullableStr(data.packageId),
    packageName: nullableStr(data.packageName),
    method: str(data.method),
    senderNumber: str(data.senderNumber),
    trxId: str(data.trxId),
    amount: typeof data.amount === "number" && Number.isFinite(data.amount) ? data.amount : null,
    note: str(data.note),
    status,
    createdAt: nullableStr(data.createdAt),
    reviewedAt: nullableStr(data.reviewedAt),
    reviewedBy: nullableStr(data.reviewedBy),
    rejectReason: str(data.rejectReason),
  };
}

function parseAppConfigData(data: Record<string, unknown> | null): IvacAppConfig {
  if (!data) return { ...DEFAULT_APP_CONFIG };
  const rawLimit = Number(data.defaultDeviceLimit);
  return {
    announcementEnabled: Boolean(data.announcementEnabled),
    announcementBadge: str(data.announcementBadge).trim() || "🔥 OFFER",
    announcementTitle: str(data.announcementTitle).trim(),
    announcementText: str(data.announcementText).trim(),
    paymentInstructions: str(data.paymentInstructions).trim(),
    checkoutUrl: str(data.checkoutUrl).trim() || DEFAULT_CHECKOUT_URL,
    telegramChannelUrl:
      str(data.telegramChannelUrl).trim() || SUPPORT_LINKS.TELEGRAM_CHANNEL_URL,
    telegramGroupUrl:
      str(data.telegramGroupUrl).trim() || SUPPORT_LINKS.TELEGRAM_GROUP_URL,
    whatsappCommunityUrl: str(data.whatsappCommunityUrl).trim(),
    defaultDeviceLimit: Number.isInteger(rawLimit) && rawLimit >= 1 ? rawLimit : 1,
    updatedAt: nullableStr(data.updatedAt),
    updatedBy: str(data.updatedBy),
  };
}

// ---------------------------------------------------------------------------
// Exact 1:1 Firestore Admin Operations (Ported from src/auth.js)
// ---------------------------------------------------------------------------

/**
 * Fetch active/total device counts per user UID via a single collectionGroup runQuery
 * on `devices` (no composite index required), falling back to bounded per-user list calls.
 */
async function firestoreCountDevicesByUser(
  cfg: FirestoreServiceAccountConfig,
  uids: string[]
): Promise<Map<string, { active: number; total: number }>> {
  const map = new Map<string, { active: number; total: number }>();
  if (uids.length === 0) return map;

  try {
    const queryUrl = `${FIRESTORE_BASE}/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents:runQuery`;
    const res = await firestoreFetch(cfg, queryUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: "devices", allDescendants: true }],
          select: {
            fields: [{ fieldPath: "active" }, { fieldPath: "revoked" }],
          },
        },
      }),
    });

    if (res.ok && Array.isArray(res.json)) {
      const rows = res.json as Array<{ document?: FirestoreDoc }>;
      for (const row of rows) {
        const doc = row.document;
        if (!doc?.name) continue;
        // Path format: projects/{p}/databases/(default)/documents/users/{uid}/devices/{deviceId}
        const match = /\/documents\/users\/([^/]+)\/devices\/[^/]+$/.exec(doc.name);
        if (!match) continue;
        const uid = decodeURIComponent(match[1]);
        const fields = fromFirestoreFields(doc.fields);
        const isActive = fields.active !== false && fields.revoked !== true;
        const prev = map.get(uid) ?? { active: 0, total: 0 };
        prev.total += 1;
        if (isActive) prev.active += 1;
        map.set(uid, prev);
      }
      return map;
    }
  } catch {
    // Fall back to bounded parallel reads below
  }

  // Fallback: bounded concurrency per-user device counts
  const batchSize = 8;
  for (let i = 0; i < uids.length; i += batchSize) {
    const chunk = uids.slice(i, i + batchSize);
    await Promise.all(
      chunk.map(async (uid) => {
        try {
          const devs = await firestoreAdminListUserDevices(cfg, uid);
          const active = devs.filter((d) => d.active && !d.revoked).length;
          map.set(uid, { active, total: devs.length });
        } catch {
          // Ignore individual failures so user list still loads cleanly
        }
      })
    );
  }

  return map;
}

export async function firestoreAdminListUsers(
  cfg: FirestoreServiceAccountConfig
): Promise<{ users: IvacUser[]; serverTimeMs: number }> {
  const { docs, serverTimeMs } = await firestoreListCollectionAll(cfg, "users", 200);
  const rawUsers = docs.map((d) => parseUserDoc(d));
  const countsMap = await firestoreCountDevicesByUser(
    cfg,
    rawUsers.map((u) => u.uid)
  );
  const users = rawUsers.map((u) => {
    const counts = countsMap.get(u.uid);
    return counts
      ? { ...u, activeDevicesCount: counts.active, totalDevicesCount: counts.total }
      : u;
  });
  users.sort((a, b) => String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? "")));
  return { users, serverTimeMs };
}

export async function firestoreAdminUpdateUserLicense(
  cfg: FirestoreServiceAccountConfig,
  adminEmail: string,
  uid: string,
  input: UpdateUserLicenseInput
): Promise<{ user: IvacUser; message: string }> {
  const cleanUid = uid.trim();
  const cleanStatus = (input.status ?? "").trim().toLowerCase();
  const userPath = `users/${encodeURIComponent(cleanUid)}`;

  const existing = await firestoreGetDoc(cfg, userPath);
  if (!existing.exists) {
    throw new Error(`User "${cleanUid}" not found in /users.`);
  }
  const nowMs = existing.serverTimeMs || Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const existingEmail = str(existing.data?.email);

  const patch: Record<string, unknown> = {
    updatedAt: nowIso,
    updatedBy: adminEmail || MAIN_ADMIN_EMAIL,
  };

  if (input.lifetimeAdmin) {
    // Permanent / Lifetime Admin assignment — strictly compliant with firestore.rules
    patch.role = "admin";
    patch.status = "active";
    patch.planType = null;
    patch.packageId = LIFETIME_PACKAGE_ID;
    patch.packageName = LIFETIME_PACKAGE_NAME;
    patch.expiresAt = isMainAdminEmail(existingEmail) ? null : LIFETIME_EXPIRY_ISO;
    patch.maxDevices = null;
  } else {
    if (input.role) {
      patch.role = input.role;
    }

    if (cleanStatus) {
      patch.status = cleanStatus;
    }

    if (input.maxDevices !== undefined) {
      patch.maxDevices = input.maxDevices;
    }

    if (cleanStatus === "active") {
      const validPlan = normalizePlanType(input.planType);
      if (!validPlan) {
        throw new Error("Choose a valid plan duration: 15d, 30d, 90d, or 180d.");
      }
      const durationMs = SUBSCRIPTION_PLANS[validPlan].days * 24 * 60 * 60 * 1000;
      const prevExpStr = nullableStr(existing.data?.expiresAt);
      const prevExpMs = prevExpStr ? Date.parse(prevExpStr) : NaN;
      const baseMs =
        input.extendExisting && Number.isFinite(prevExpMs) && prevExpMs > nowMs
          ? prevExpMs
          : nowMs;
      patch.planType = validPlan;
      patch.packageId = input.packageId ? input.packageId.trim() : null;
      patch.packageName = input.packageName
        ? input.packageName.trim()
        : SUBSCRIPTION_PLANS[validPlan].label;
      patch.expiresAt = new Date(baseMs + durationMs).toISOString();
    } else if (cleanStatus === "expired") {
      patch.expiresAt = nowIso;
    }
  }

  // Strictly non-destructive partial PATCH: ONLY updates fields in patch, preserving
  // email, displayName, photoURL, role, createdAt, subscription fields, and /devices subcollection.
  const fieldMask = Object.keys(patch);
  const [updated, devices] = await Promise.all([
    firestorePatchDoc(cfg, userPath, patch, fieldMask, { requireExists: true }),
    firestoreAdminListUserDevices(cfg, cleanUid).catch(() => [] as IvacDevice[]),
  ]);
  const mergedDoc: FirestoreDoc = {
    name: `projects/${cfg.projectId}/databases/(default)/documents/${userPath}`,
    fields: toFirestoreFields({ ...(existing.data ?? {}), ...updated.data, uid: cleanUid }),
  };

  const activeCount = devices.filter((d) => d.active && !d.revoked).length;
  const message = input.lifetimeAdmin
    ? `Assigned Permanent Lifetime Admin to ${existingEmail || cleanUid}.`
    : cleanStatus === "active"
      ? `${input.extendExisting ? "Extended" : "Activated"} (${String(patch.packageName)} · ${String(patch.planType)})`
      : input.maxDevices !== undefined && !cleanStatus
        ? `Device limit updated (${input.maxDevices ?? "Unlimited"})`
        : `User marked ${cleanStatus}`;

  return {
    user: parseUserDoc(mergedDoc, { active: activeCount, total: devices.length }),
    message,
  };
}

export async function firestoreAdminListUserDevices(
  cfg: FirestoreServiceAccountConfig,
  uid: string
): Promise<IvacDevice[]> {
  const path = `users/${encodeURIComponent(uid.trim())}/devices`;
  const { docs } = await firestoreListCollectionAll(cfg, path, 50, 10);
  return docs.map((doc) => {
    const data = fromFirestoreFields(doc.fields);
    const idFromName = String(doc.name ?? "").split("/").pop() ?? "";
    return {
      deviceId: str(data.deviceId) || idFromName,
      active: data.active !== false,
      revoked: data.revoked === true,
      reason: str(data.reason),
      extensionVersion: str(data.extensionVersion),
      userAgent: str(data.userAgent),
      boundBy: str(data.boundBy),
      createdAt: nullableStr(data.createdAt),
      lastSeenAt: nullableStr(data.lastSeenAt),
      updatedAt: nullableStr(data.updatedAt),
    };
  });
}

export async function firestoreAdminBindUserDevice(
  cfg: FirestoreServiceAccountConfig,
  adminEmail: string,
  uid: string,
  deviceId: string
): Promise<{ message: string }> {
  const cleanUid = uid.trim();
  const cleanDeviceId = deviceId.trim();
  const userPath = `users/${encodeURIComponent(cleanUid)}`;
  const parent = await firestoreGetDoc(cfg, userPath);
  if (!parent.exists) {
    throw new Error(`User "${cleanUid}" not found in /users.`);
  }

  const nowIso = new Date(parent.serverTimeMs || Date.now()).toISOString();
  const devicePath = `${userPath}/devices/${encodeURIComponent(cleanDeviceId)}`;
  const existingDev = await firestoreGetDoc(cfg, devicePath);

  if (existingDev.exists) {
    // Non-destructive update preserving createdAt, extensionVersion, and userAgent
    await firestorePatchDoc(
      cfg,
      devicePath,
      {
        deviceId: cleanDeviceId,
        active: true,
        revoked: false,
        reason: "",
        boundBy: adminEmail || MAIN_ADMIN_EMAIL,
        lastSeenAt: nowIso,
        updatedAt: nowIso,
      },
      ["deviceId", "active", "revoked", "reason", "boundBy", "lastSeenAt", "updatedAt"],
      { requireExists: true }
    );
  } else {
    await firestorePatchDoc(cfg, devicePath, {
      deviceId: cleanDeviceId,
      active: true,
      revoked: false,
      reason: "",
      boundBy: adminEmail || MAIN_ADMIN_EMAIL,
      createdAt: nowIso,
      lastSeenAt: nowIso,
      updatedAt: nowIso,
    });
  }

  return { message: `Device ${cleanDeviceId} bound & activated.` };
}

export async function firestoreAdminSetDeviceRevoked(
  cfg: FirestoreServiceAccountConfig,
  uid: string,
  deviceId: string,
  revoked: boolean
): Promise<{ message: string }> {
  const cleanUid = uid.trim();
  const cleanDeviceId = deviceId.trim();
  const isRevoked = Boolean(revoked);
  const path = `users/${encodeURIComponent(cleanUid)}/devices/${encodeURIComponent(cleanDeviceId)}`;

  await firestorePatchDoc(
    cfg,
    path,
    {
      revoked: isRevoked,
      active: !isRevoked,
      updatedAt: new Date().toISOString(),
    },
    ["revoked", "active", "updatedAt"],
    { requireExists: true }
  );

  return {
    message: isRevoked
      ? `Device ${cleanDeviceId} revoked.`
      : `Device ${cleanDeviceId} restored.`,
  };
}

/**
 * Safely unbind/remove a single device document ONLY under /users/{uid}/devices/{deviceId}.
 * NEVER deletes or modifies the parent /users/{uid} document.
 */
export async function firestoreAdminRemoveUserDevice(
  cfg: FirestoreServiceAccountConfig,
  uid: string,
  deviceId: string
): Promise<{ message: string }> {
  const cleanUid = uid.trim();
  const cleanDeviceId = deviceId.trim();
  if (!cleanUid || !cleanDeviceId) {
    throw new Error("Both user UID and Device ID are required.");
  }

  // Hard path safety invariant: strictly scoped to the /devices subcollection doc
  const devicePath = `users/${encodeURIComponent(cleanUid)}/devices/${encodeURIComponent(cleanDeviceId)}`;
  if (!devicePath.includes("/devices/")) {
    throw new Error("Refusing unsafe device delete path.");
  }

  const res = await firestoreFetch(cfg, docUrl(cfg.projectId, devicePath), {
    method: "DELETE",
  });
  if (!res.ok && res.status !== 404) {
    throw new Error(extractFirestoreErr(res, `Failed to unbind device ${cleanDeviceId}`));
  }

  return {
    message: `Device ${cleanDeviceId} unbound. User account and subscription preserved.`,
  };
}

/**
 * Safely reset all bound devices for a user by removing ONLY documents in /users/{uid}/devices/*.
 * NEVER deletes or modifies the parent /users/{uid} document.
 */
export async function firestoreAdminResetUserDevices(
  cfg: FirestoreServiceAccountConfig,
  uid: string
): Promise<{ removedCount: number; message: string }> {
  const cleanUid = uid.trim();
  if (!cleanUid) throw new Error("User UID is required.");

  const parent = await firestoreGetDoc(cfg, `users/${encodeURIComponent(cleanUid)}`);
  if (!parent.exists) {
    throw new Error(`User "${cleanUid}" not found in /users.`);
  }

  const devices = await firestoreAdminListUserDevices(cfg, cleanUid);
  let removedCount = 0;
  for (const dev of devices) {
    if (!dev.deviceId) continue;
    await firestoreAdminRemoveUserDevice(cfg, cleanUid, dev.deviceId);
    removedCount += 1;
  }

  return {
    removedCount,
    message:
      removedCount > 0
        ? `Reset ${removedCount} bound device${removedCount === 1 ? "" : "s"}. User account preserved.`
        : "No bound devices to reset. User account preserved.",
  };
}

export async function firestoreAdminListPackages(
  cfg: FirestoreServiceAccountConfig
): Promise<IvacPackage[]> {
  const { docs } = await firestoreListCollectionAll(cfg, "packages", 100, 10);
  const packages = docs.map(parsePackageDoc).filter((p): p is IvacPackage => p !== null);
  packages.sort((a, b) => a.days - b.days || a.name.localeCompare(b.name));
  return packages;
}

export async function firestoreAdminCreatePackage(
  cfg: FirestoreServiceAccountConfig,
  adminEmail: string,
  input: CreatePackageInput
): Promise<{ pkg: IvacPackage; message: string }> {
  const validDuration = input.durationKey;
  const cleanName = input.name.trim() || SUBSCRIPTION_PLANS[validDuration].label;
  const cleanCurrency = (input.currency || "BDT").trim().toUpperCase().slice(0, 8) || "BDT";
  const cleanOfferText = input.offerText.trim().slice(0, 80);
  const cleanBadge = input.badge.trim().slice(0, 24);
  const pkgId = `pkg_${validDuration}_${Date.now().toString(36)}`;
  const nowIso = new Date().toISOString();

  const doc: IvacPackage = {
    id: pkgId,
    name: cleanName,
    durationKey: validDuration,
    days: SUBSCRIPTION_PLANS[validDuration].days,
    price: input.price,
    currency: cleanCurrency,
    offerText: cleanOfferText,
    badge: cleanBadge,
    active: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    createdBy: adminEmail || MAIN_ADMIN_EMAIL,
  };

  await firestorePatchDoc(
    cfg,
    `packages/${encodeURIComponent(pkgId)}`,
    doc as unknown as Record<string, unknown>
  );

  return { pkg: doc, message: `Package "${cleanName}" (${validDuration}) created.` };
}

export async function firestoreAdminDeletePackage(
  cfg: FirestoreServiceAccountConfig,
  packageId: string
): Promise<{ message: string }> {
  const res = await firestoreFetch(
    cfg,
    docUrl(cfg.projectId, `packages/${encodeURIComponent(packageId.trim())}`),
    { method: "DELETE" }
  );
  if (!res.ok && res.status !== 404) {
    throw new Error(extractFirestoreErr(res, "Failed to delete package"));
  }
  return { message: "Package deleted." };
}

export async function firestoreAdminListPaymentRequests(
  cfg: FirestoreServiceAccountConfig
): Promise<IvacPaymentRequest[]> {
  const { docs } = await firestoreListCollectionAll(cfg, "payment_requests", 100, 15);
  const requests = docs.map(parsePaymentRequestDoc);

  // Sort pending requests first, then newest first (exact match to src/auth.js:1934)
  requests.sort((a, b) => {
    const aPend = a.status === "pending" ? 0 : 1;
    const bPend = b.status === "pending" ? 0 : 1;
    if (aPend !== bPend) return aPend - bPend;
    return String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? ""));
  });
  return requests;
}

export async function firestoreAdminReviewPaymentRequest(
  cfg: FirestoreServiceAccountConfig,
  adminEmail: string,
  requestId: string,
  input: ReviewPaymentRequestInput
): Promise<{ message: string }> {
  const cleanId = requestId.trim();
  const reqPath = `payment_requests/${encodeURIComponent(cleanId)}`;
  const reqGet = await firestoreGetDoc(cfg, reqPath);
  if (!reqGet.exists || !reqGet.data) {
    throw new Error("Payment request not found.");
  }

  const reqData = reqGet.data;
  const nowIso = new Date(reqGet.serverTimeMs || Date.now()).toISOString();
  const reqTrxId = str(reqData.trxId);
  const reqEmail = str(reqData.email);
  const reqUid = str(reqData.uid);
  const validPlan = normalizePlanType(reqData.planType);

  if (input.action === "approve") {
    if (!validPlan) throw new Error("Payment request has an invalid plan duration.");
    if (!reqUid) throw new Error("Payment request is missing user UID.");

    await firestoreAdminUpdateUserLicense(cfg, adminEmail, reqUid, {
      status: "active",
      planType: validPlan,
      packageId: nullableStr(reqData.packageId),
      packageName: nullableStr(reqData.packageName) ?? SUBSCRIPTION_PLANS[validPlan].label,
      extendExisting: true,
    });
  }

  const patch: Record<string, unknown> = {
    status: input.action === "approve" ? "approved" : "rejected",
    reviewedAt: nowIso,
    reviewedBy: adminEmail || MAIN_ADMIN_EMAIL,
  };
  const mask = ["status", "reviewedAt", "reviewedBy"];
  if (input.action === "reject") {
    patch.rejectReason = input.rejectReason.trim().slice(0, 140);
    mask.push("rejectReason");
  }

  await firestorePatchDoc(cfg, reqPath, patch, mask);

  return {
    message:
      input.action === "approve"
        ? `Approved TrxID ${reqTrxId} — activated ${validPlan ?? ""} for ${reqEmail || reqUid}.`
        : `Rejected TrxID ${reqTrxId}.`,
  };
}

export async function firestoreAdminGetAppConfig(
  cfg: FirestoreServiceAccountConfig
): Promise<IvacAppConfig> {
  const res = await firestoreGetDoc(cfg, "app_config/general");
  return parseAppConfigData(res.exists ? res.data : null);
}

export async function firestoreAdminSaveAppConfig(
  cfg: FirestoreServiceAccountConfig,
  adminEmail: string,
  input: SaveAppConfigInput
): Promise<{ appConfig: IvacAppConfig; message: string }> {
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

  const doc: IvacAppConfig = {
    announcementEnabled: Boolean(input.announcementEnabled),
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
    updatedBy: adminEmail || MAIN_ADMIN_EMAIL,
  };

  await firestorePatchDoc(
    cfg,
    "app_config/general",
    doc as unknown as Record<string, unknown>
  );

  return {
    appConfig: doc,
    message: "Offers, community links & payment settings saved.",
  };
}
