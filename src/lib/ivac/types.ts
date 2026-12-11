import { z } from "zod";

/**
 * Exact 1:1 mirror of IVAC SlotFast extension configuration & Firestore schema
 * Source of truth:
 *   - D:\VS Code\Project\IVAC SlotFast\src\config.js
 *   - D:\VS Code\Project\IVAC SlotFast\src\auth.js
 *   - D:\VS Code\Project\IVAC SlotFast\firestore.rules
 */

export const MAIN_ADMIN_EMAIL = "admin.masudul@gmail.com";
export const LIFETIME_PACKAGE_ID = "lifetime_admin";
export const LIFETIME_PACKAGE_NAME = "Lifetime Admin";
export const LIFETIME_EXPIRY_ISO = "2099-12-31T23:59:59.000Z";
export const DEFAULT_FIREBASE_PROJECT_ID = "ivac-slotfast";
export const DEFAULT_MAX_DEVICES = 1;
export const EXTRA_DEVICE_PRICE_BDT = 1000;
export const DEFAULT_CHECKOUT_URL =
  "https://www.zero-pay.tech/pay/mangostar-01572987240";

export const SUPPORT_LINKS = {
  TELEGRAM_CHANNEL_URL: "https://t.me/IVACSlotFast",
  TELEGRAM_GROUP_URL: "https://t.me/+StgOGGs6r7kzYWI1",
  WHATSAPP_COMMUNITY_URL: "",
  SUPPORT_EMAIL: "admin.masudul@gmail.com",
} as const;

/**
 * Supported subscription durations ONLY: 15d, 30d, 90d, 180d.
 * Matches firestore.rules isValidPlanType(plan) and src/config.js SUBSCRIPTION_PLANS verbatim.
 */
export const SUPPORTED_PLAN_IDS = ["15d", "30d", "90d", "180d"] as const;
export type IvacPlanType = (typeof SUPPORTED_PLAN_IDS)[number];

export interface IvacBasePlan {
  readonly id: IvacPlanType;
  readonly label: string;
  readonly shortLabel: IvacPlanType;
  readonly days: number;
  readonly defaultPrice: number;
  readonly currency: string;
  readonly includedDevices: number;
  readonly offerText: string;
  readonly badge: string;
}

export const SUBSCRIPTION_PLANS: Record<IvacPlanType, IvacBasePlan> = {
  "15d": {
    id: "15d",
    label: "15 Days",
    shortLabel: "15d",
    days: 15,
    defaultPrice: 999,
    currency: "BDT",
    includedDevices: 1,
    offerText: "15 days full automation · 1 active device",
    badge: "",
  },
  "30d": {
    id: "30d",
    label: "1 Month",
    shortLabel: "30d",
    days: 30,
    defaultPrice: 1899,
    currency: "BDT",
    includedDevices: 1,
    offerText: "30 days full automation · 1 active device",
    badge: "",
  },
  "90d": {
    id: "90d",
    label: "3 Months",
    shortLabel: "90d",
    days: 90,
    defaultPrice: 4799,
    currency: "BDT",
    includedDevices: 1,
    offerText: "90 days full automation · Best savings · 1 active device",
    badge: "🔥 HOT DEAL — Most Popular",
  },
  "180d": {
    id: "180d",
    label: "6 Months",
    shortLabel: "180d",
    days: 180,
    defaultPrice: 8999,
    currency: "BDT",
    includedDevices: 1,
    offerText: "180 days full automation · 1 active device",
    badge: "Best Value",
  },
};

export const USER_LIFECYCLE_STATUSES = [
  "pending",
  "active",
  "expired",
  "suspended",
  "rejected",
] as const;
export type IvacUserStatus = (typeof USER_LIFECYCLE_STATUSES)[number];

export const LICENSE_STATUS_LABELS: Record<IvacUserStatus, string> = {
  pending: "Pending Approval",
  active: "Active",
  expired: "Expired",
  suspended: "Suspended",
  rejected: "Rejected",
};

export const PACKAGE_BADGE_OPTIONS = [
  { value: "", label: "No Badge" },
  { value: "🔥 POPULAR", label: "🔥 POPULAR" },
  { value: "🔥 OFFER", label: "🔥 OFFER" },
  { value: "BEST VALUE", label: "BEST VALUE" },
] as const;

export const PAYMENT_REQUEST_STATUSES = [
  "pending",
  "approved",
  "rejected",
] as const;
export type IvacPaymentRequestStatus = (typeof PAYMENT_REQUEST_STATUSES)[number];

export type IvacBackendProvider = "firebase-firestore" | "supabase-fallback";

/** Exact Firestore /users/{uid} schema (+ read-only computed device counts for UI) */
export interface IvacUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: "user" | "admin";
  status: IvacUserStatus;
  planType: IvacPlanType | null;
  packageId: string | null;
  packageName: string | null;
  maxDevices: number | null;
  activeDevicesCount: number;
  totalDevicesCount: number;
  expiresAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  updatedBy: string;
}

export function isMainAdminEmail(email: string | null | undefined): boolean {
  return String(email ?? "").trim().toLowerCase() === MAIN_ADMIN_EMAIL;
}

export function isAdminAccount(user: Pick<IvacUser, "role" | "email">): boolean {
  return user.role === "admin" || isMainAdminEmail(user.email);
}

export function isFarFutureExpiry(iso: string | null | undefined): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  return !Number.isNaN(d.getTime()) && d.getUTCFullYear() >= 2090;
}

export function isLifetimeAccount(
  user: Pick<IvacUser, "role" | "email" | "packageId" | "packageName" | "expiresAt">
): boolean {
  if (isMainAdminEmail(user.email)) return true;
  if (user.packageId === LIFETIME_PACKAGE_ID) return true;
  if (user.packageName && user.packageName.toLowerCase().includes("lifetime")) return true;
  if (isFarFutureExpiry(user.expiresAt)) return true;
  if (user.role === "admin" && !user.expiresAt) return true;
  return false;
}

/** Exact Firestore /users/{uid}/devices/{deviceId} schema */
export interface IvacDevice {
  deviceId: string;
  active: boolean;
  revoked: boolean;
  reason: string;
  extensionVersion: string;
  userAgent: string;
  boundBy: string;
  createdAt: string | null;
  lastSeenAt: string | null;
  updatedAt: string | null;
}

/** Exact Firestore /packages/{packageId} schema */
export interface IvacPackage {
  id: string;
  name: string;
  durationKey: IvacPlanType;
  days: number;
  price: number | null;
  currency: string;
  offerText: string;
  badge: string;
  active: boolean;
  createdAt: string | null;
  updatedAt: string | null;
  createdBy: string;
}

/** Exact Firestore /payment_requests/{requestId} schema */
export interface IvacPaymentRequest {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  deviceId: string;
  planType: IvacPlanType | null;
  packageId: string | null;
  packageName: string | null;
  method: string;
  senderNumber: string;
  trxId: string;
  amount: number | null;
  note: string;
  status: IvacPaymentRequestStatus;
  createdAt: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  rejectReason: string;
}

/** Exact Firestore /app_config/general schema */
export interface IvacAppConfig {
  announcementEnabled: boolean;
  announcementBadge: string;
  announcementTitle: string;
  announcementText: string;
  paymentInstructions: string;
  checkoutUrl: string;
  telegramChannelUrl: string;
  telegramGroupUrl: string;
  whatsappCommunityUrl: string;
  defaultDeviceLimit: number;
  updatedAt: string | null;
  updatedBy: string;
}

export interface IvacAdminKpis {
  totalUsers: number;
  activeSubs: number;
  pendingUsers: number;
  pendingTrx: number;
}

export interface IvacAdminDashboardData {
  provider: IvacBackendProvider;
  providerLabel: string;
  projectId: string;
  users: IvacUser[];
  packages: IvacPackage[];
  requests: IvacPaymentRequest[];
  appConfig: IvacAppConfig;
  kpis: IvacAdminKpis;
  serverTimeMs: number;
}

export const DEFAULT_APP_CONFIG: IvacAppConfig = {
  announcementEnabled: false,
  announcementBadge: "🔥 OFFER",
  announcementTitle: "",
  announcementText: "",
  paymentInstructions: "",
  checkoutUrl: DEFAULT_CHECKOUT_URL,
  telegramChannelUrl: SUPPORT_LINKS.TELEGRAM_CHANNEL_URL,
  telegramGroupUrl: SUPPORT_LINKS.TELEGRAM_GROUP_URL,
  whatsappCommunityUrl: SUPPORT_LINKS.WHATSAPP_COMMUNITY_URL,
  defaultDeviceLimit: 1,
  updatedAt: null,
  updatedBy: "",
};

export function normalizePlanType(raw: unknown): IvacPlanType | null {
  const key = String(raw ?? "").trim().toLowerCase();
  return (SUPPORTED_PLAN_IDS as readonly string[]).includes(key)
    ? (key as IvacPlanType)
    : null;
}

export function normalizeUserStatus(raw: unknown): IvacUserStatus {
  const s = String(raw ?? "pending").trim().toLowerCase();
  return (USER_LIFECYCLE_STATUSES as readonly string[]).includes(s)
    ? (s as IvacUserStatus)
    : "pending";
}

export function computeAdminKpis(
  users: readonly IvacUser[],
  requests: readonly IvacPaymentRequest[]
): IvacAdminKpis {
  return {
    totalUsers: users.length,
    activeSubs: users.filter((u) => u.status === "active").length,
    pendingUsers: users.filter((u) => u.status === "pending").length,
    pendingTrx: requests.filter((r) => r.status === "pending").length,
  };
}

// ---------------------------------------------------------------------------
// Strict Zod Validation Schemas (Aligned 1:1 with firestore.rules)
// ---------------------------------------------------------------------------

export function normalizeOptionalHttpsUrl(raw: string, label: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error(`${label} must be a valid https:// URL.`);
  }
  if (parsed.protocol !== "https:") {
    throw new Error(`${label} must use https://`);
  }
  return parsed.toString();
}

export const updateUserLicenseSchema = z.object({
  status: z.union([z.literal(""), z.enum(USER_LIFECYCLE_STATUSES)]).optional().default(""),
  planType: z.enum(SUPPORTED_PLAN_IDS).nullable().optional(),
  packageId: z.string().trim().max(100).nullable().optional(),
  packageName: z.string().trim().max(120).nullable().optional(),
  extendExisting: z.boolean().optional().default(false),
  maxDevices: z.number().int().min(1).max(20).nullable().optional(),
  lifetimeAdmin: z.boolean().optional(),
  role: z.enum(["user", "admin"]).optional(),
});

export const bindDeviceSchema = z.object({
  deviceId: z
    .string()
    .trim()
    .min(1, "Device ID is required")
    .max(128, "Device ID must be <= 128 characters"),
});

export const setDeviceRevokedSchema = z.object({
  deviceId: z.string().trim().min(1, "Device ID is required").max(128),
  revoked: z.boolean(),
});

export const removeDeviceSchema = z
  .object({
    deviceId: z.string().trim().min(1).max(128).optional(),
    resetAll: z.boolean().optional().default(false),
  })
  .refine((d) => d.resetAll || Boolean(d.deviceId), {
    message: "Provide a deviceId to unbind or set resetAll: true.",
  });

export const createPackageSchema = z.object({
  name: z.string().trim().max(120).optional().default(""),
  durationKey: z.enum(SUPPORTED_PLAN_IDS),
  price: z
    .union([z.number().min(0), z.string().trim(), z.null()])
    .optional()
    .transform((v): number | null => {
      if (v === null || v === undefined || v === "") return null;
      const n = typeof v === "number" ? v : Number(v);
      return Number.isFinite(n) ? n : Number.NaN;
    })
    .refine((v) => v === null || (Number.isFinite(v) && v >= 0), {
      message: "Price must be a valid non-negative number (or leave blank).",
    }),
  currency: z.string().trim().max(12).optional().default("BDT"),
  offerText: z.string().trim().max(120).optional().default(""),
  badge: z.string().trim().max(40).optional().default(""),
});

export const reviewPaymentRequestSchema = z.object({
  action: z.enum(["approve", "reject"]),
  rejectReason: z.string().trim().max(200).optional().default(""),
});

export const saveAppConfigSchema = z.object({
  announcementEnabled: z.boolean().default(false),
  announcementBadge: z.string().trim().max(40).default("🔥 OFFER"),
  announcementTitle: z.string().trim().max(100).default(""),
  announcementText: z.string().trim().max(300).default(""),
  paymentInstructions: z.string().trim().max(600).default(""),
  checkoutUrl: z.string().trim().max(500).default(""),
  telegramChannelUrl: z.string().trim().max(500).default(SUPPORT_LINKS.TELEGRAM_CHANNEL_URL),
  telegramGroupUrl: z.string().trim().max(500).default(SUPPORT_LINKS.TELEGRAM_GROUP_URL),
  whatsappCommunityUrl: z.string().trim().max(500).default(""),
  defaultDeviceLimit: z.number().int().min(1).max(20).default(1),
});

export type UpdateUserLicenseInput = z.infer<typeof updateUserLicenseSchema>;
export type BindDeviceInput = z.infer<typeof bindDeviceSchema>;
export type SetDeviceRevokedInput = z.infer<typeof setDeviceRevokedSchema>;
export type RemoveDeviceInput = z.infer<typeof removeDeviceSchema>;
export type CreatePackageInput = z.infer<typeof createPackageSchema>;
export type ReviewPaymentRequestInput = z.infer<typeof reviewPaymentRequestSchema>;
export type SaveAppConfigInput = z.infer<typeof saveAppConfigSchema>;

export function formatZodError(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
      return `${path}${issue.message}`;
    })
    .join("; ");
}
