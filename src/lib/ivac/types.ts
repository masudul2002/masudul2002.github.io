import { z } from "zod";

export const IVAC_USER_STATUSES = [
  "active",
  "pending",
  "trial",
  "inactive",
  "suspended",
] as const;

export const IVAC_USER_ROLES = ["user", "vip", "reseller", "admin"] as const;

export const IVAC_PLANS = [
  "free",
  "trial",
  "monthly",
  "quarterly",
  "yearly",
  "lifetime",
  "custom",
] as const;

export const IVAC_SERVICE_STATUSES = [
  "operational",
  "degraded",
  "maintenance",
  "disabled",
] as const;

export const IVAC_ANNOUNCEMENT_TYPES = [
  "info",
  "success",
  "warning",
  "critical",
] as const;

export type IvacUserStatus = (typeof IVAC_USER_STATUSES)[number];
export type IvacUserRole = (typeof IVAC_USER_ROLES)[number];
export type IvacPlan = (typeof IVAC_PLANS)[number];
export type IvacServiceStatus = (typeof IVAC_SERVICE_STATUSES)[number];
export type IvacAnnouncementType = (typeof IVAC_ANNOUNCEMENT_TYPES)[number];
export type IvacBackendProvider =
  | "supabase"
  | "firebase-firestore"
  | "firebase-rtdb";

export interface IvacUser {
  id: string;
  uid: string;
  name: string;
  email: string;
  phone: string;
  role: IvacUserRole;
  status: IvacUserStatus;
  plan: IvacPlan;
  subscriptionExpiresAt: string | null;
  deviceId: string;
  deviceName: string;
  extensionVersion: string;
  lastActiveAt: string | null;
  notes: string;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface IvacGlobalConfig {
  id: string;
  serviceStatus: IvacServiceStatus;
  announcementEnabled: boolean;
  announcementTitle: string;
  announcementMessage: string;
  announcementType: IvacAnnouncementType;
  latestVersion: string;
  minSupportedVersion: string;
  updateUrl: string;
  updatedAt: string | null;
}

export interface IvacDashboardStats {
  totalUsers: number;
  activeUsers: number;
  pendingTrialInactiveUsers: number;
  pendingUsers: number;
  trialUsers: number;
  suspendedOrInactiveUsers: number;
  activeSubscriptions: number;
  expiringSoonSubscriptions: number;
  expiredSubscriptions: number;
}

export interface IvacDashboardPayload {
  provider: IvacBackendProvider;
  providerLabel: string;
  users: IvacUser[];
  config: IvacGlobalConfig;
  stats: IvacDashboardStats;
}

const optionalIsoDateSchema = z
  .string()
  .trim()
  .refine((val) => val === "" || !Number.isNaN(Date.parse(val)), {
    message: "Must be a valid ISO date/time string or empty.",
  })
  .transform((val) => (val === "" ? null : new Date(val).toISOString()))
  .nullable()
  .optional();

export const createIvacUserSchema = z.object({
  uid: z.string().trim().min(2, "UID must be at least 2 characters").max(160).optional(),
  name: z.string().trim().min(1, "Name is required").max(120),
  email: z
    .string()
    .trim()
    .email("Valid email address is required")
    .max(180),
  phone: z.string().trim().max(40).optional().default(""),
  role: z.enum(IVAC_USER_ROLES).optional().default("user"),
  status: z.enum(IVAC_USER_STATUSES).optional().default("pending"),
  plan: z.enum(IVAC_PLANS).optional().default("trial"),
  subscriptionExpiresAt: optionalIsoDateSchema,
  extendDays: z.number().int().min(1).max(3650).optional(),
  deviceId: z.string().trim().max(160).optional().default(""),
  deviceName: z.string().trim().max(120).optional().default(""),
  extensionVersion: z.string().trim().max(32).optional().default(""),
  notes: z.string().trim().max(1000).optional().default(""),
});

export const updateIvacUserSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  email: z.string().trim().email("Valid email address is required").max(180).optional(),
  phone: z.string().trim().max(40).optional(),
  role: z.enum(IVAC_USER_ROLES).optional(),
  status: z.enum(IVAC_USER_STATUSES).optional(),
  plan: z.enum(IVAC_PLANS).optional(),
  subscriptionExpiresAt: optionalIsoDateSchema,
  extendDays: z.number().int().min(1).max(3650).optional(),
  resetDevice: z.boolean().optional(),
  extensionVersion: z.string().trim().max(32).optional(),
  notes: z.string().trim().max(1000).optional(),
});

export const updateIvacConfigSchema = z.object({
  serviceStatus: z.enum(IVAC_SERVICE_STATUSES),
  announcementEnabled: z.boolean(),
  announcementTitle: z.string().trim().max(140).default(""),
  announcementMessage: z.string().trim().max(1000).default(""),
  announcementType: z.enum(IVAC_ANNOUNCEMENT_TYPES).default("info"),
  latestVersion: z.string().trim().min(1, "Latest version is required").max(32),
  minSupportedVersion: z.string().trim().min(1, "Min supported version is required").max(32),
  updateUrl: z
    .string()
    .trim()
    .max(500)
    .refine(
      (val) =>
        val === "" ||
        val.startsWith("https://") ||
        val.startsWith("http://") ||
        val.startsWith("/"),
      { message: "Update URL must start with https://, http://, or /" }
    )
    .default(""),
});

export type CreateIvacUserInput = z.infer<typeof createIvacUserSchema>;
export type UpdateIvacUserInput = z.infer<typeof updateIvacUserSchema>;
export type UpdateIvacConfigInput = z.infer<typeof updateIvacConfigSchema>;

export const DEFAULT_IVAC_CONFIG: IvacGlobalConfig = {
  id: "global",
  serviceStatus: "operational",
  announcementEnabled: false,
  announcementTitle: "",
  announcementMessage: "",
  announcementType: "info",
  latestVersion: "1.0.0",
  minSupportedVersion: "1.0.0",
  updateUrl: "https://www.masudulhasan.me/ivac-slotfast-privacy.html",
  updatedAt: null,
};

export function isSubscriptionExpiringSoon(
  expiresAt: string | null,
  plan: IvacPlan,
  nowMs: number = Date.now()
): boolean {
  if (plan === "lifetime" || !expiresAt) return false;
  const expiryMs = Date.parse(expiresAt);
  if (Number.isNaN(expiryMs)) return false;
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  return expiryMs > nowMs && expiryMs - nowMs <= sevenDaysMs;
}

export function isSubscriptionExpired(
  expiresAt: string | null,
  plan: IvacPlan,
  nowMs: number = Date.now()
): boolean {
  if (plan === "lifetime" || !expiresAt) return false;
  const expiryMs = Date.parse(expiresAt);
  if (Number.isNaN(expiryMs)) return false;
  return expiryMs <= nowMs;
}

export function computeExtendedExpiry(
  currentExpiresAt: string | null,
  extendDays: number,
  nowMs: number = Date.now()
): string {
  const currentMs = currentExpiresAt ? Date.parse(currentExpiresAt) : NaN;
  const baseMs = !Number.isNaN(currentMs) && currentMs > nowMs ? currentMs : nowMs;
  return new Date(baseMs + extendDays * 24 * 60 * 60 * 1000).toISOString();
}

export function computeIvacStats(users: readonly IvacUser[]): IvacDashboardStats {
  const nowMs = Date.now();
  let activeUsers = 0;
  let pendingUsers = 0;
  let trialUsers = 0;
  let suspendedOrInactiveUsers = 0;
  let activeSubscriptions = 0;
  let expiringSoonSubscriptions = 0;
  let expiredSubscriptions = 0;

  for (const user of users) {
    if (user.status === "active") {
      activeUsers += 1;
    } else if (user.status === "pending") {
      pendingUsers += 1;
    } else if (user.status === "trial") {
      trialUsers += 1;
    } else {
      suspendedOrInactiveUsers += 1;
    }

    const isPaidOrLifetime = user.plan !== "free";
    if (isPaidOrLifetime) {
      if (user.plan === "lifetime") {
        if (user.status === "active") {
          activeSubscriptions += 1;
        }
      } else if (user.subscriptionExpiresAt) {
        if (isSubscriptionExpired(user.subscriptionExpiresAt, user.plan, nowMs)) {
          expiredSubscriptions += 1;
        } else {
          activeSubscriptions += 1;
          if (isSubscriptionExpiringSoon(user.subscriptionExpiresAt, user.plan, nowMs)) {
            expiringSoonSubscriptions += 1;
          }
        }
      }
    }
  }

  return {
    totalUsers: users.length,
    activeUsers,
    pendingTrialInactiveUsers: pendingUsers + trialUsers + suspendedOrInactiveUsers,
    pendingUsers,
    trialUsers,
    suspendedOrInactiveUsers,
    activeSubscriptions,
    expiringSoonSubscriptions,
    expiredSubscriptions,
  };
}

export function formatZodError(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
      return `${path}${issue.message}`;
    })
    .join("; ");
}
