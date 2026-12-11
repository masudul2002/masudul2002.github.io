import { z } from "zod";

export const IVAC_USER_STATUSES = [
  "active",
  "pending",
  "trial",
  "expired",
  "inactive",
  "suspended",
  "rejected",
] as const;

export const IVAC_USER_ROLES = ["user", "vip", "reseller", "admin"] as const;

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

export const IVAC_TRX_STATUSES = ["pending", "approved", "rejected"] as const;

export const IVAC_PAYMENT_METHODS = [
  "bKash",
  "Nagad",
  "Rocket",
  "Upay",
  "Bank",
  "Other",
] as const;

export type IvacUserStatus = (typeof IVAC_USER_STATUSES)[number];
export type IvacUserRole = (typeof IVAC_USER_ROLES)[number];
export type IvacServiceStatus = (typeof IVAC_SERVICE_STATUSES)[number];
export type IvacAnnouncementType = (typeof IVAC_ANNOUNCEMENT_TYPES)[number];
export type IvacTrxStatus = (typeof IVAC_TRX_STATUSES)[number];
export type IvacBackendProvider =
  | "supabase"
  | "firebase-firestore"
  | "firebase-rtdb";

export interface IvacBoundDevice {
  id: string;
  name: string;
  platform: string;
  extensionVersion: string;
  boundAt: string | null;
  lastActiveAt: string | null;
}

export interface IvacPlanOffer {
  id: string;
  code: string;
  label: string;
  durationDays: number;
  priceBdt: number;
  deviceSlots: number;
  badge: string;
  isActive: boolean;
}

export interface IvacUser {
  id: string;
  uid: string;
  name: string;
  email: string;
  phone: string;
  role: IvacUserRole;
  status: IvacUserStatus;
  plan: string;
  subscriptionExpiresAt: string | null;
  maxDevices: number;
  devices: IvacBoundDevice[];
  deviceId: string;
  deviceName: string;
  extensionVersion: string;
  lastActiveAt: string | null;
  notes: string;
  rejectionReason: string;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface IvacTrxRequest {
  id: string;
  trxId: string;
  userId: string;
  userUid: string;
  userEmail: string;
  userName: string;
  senderPhone: string;
  paymentMethod: string;
  amountBdt: number;
  planCode: string;
  planLabel: string;
  durationDays: number;
  extraDevices: number;
  status: IvacTrxStatus;
  notes: string;
  rejectionReason: string;
  reviewedBy: string;
  reviewedAt: string | null;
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
  plans: IvacPlanOffer[];
  extraDevicePriceBdt: number;
  extraDeviceLabel: string;
  updatedAt: string | null;
}

export interface IvacDashboardStats {
  totalUsers: number;
  activeUsers: number;
  pendingUsers: number;
  trialUsers: number;
  suspendedOrInactiveUsers: number;
  rejectedUsers: number;
  activeSubscriptions: number;
  expiringSoonSubscriptions: number;
  expiredSubscriptions: number;
  pendingTrxCount: number;
  approvedTrxCount: number;
  rejectedTrxCount: number;
  totalPendingApprovals: number;
}

export interface IvacDashboardPayload {
  provider: IvacBackendProvider;
  providerLabel: string;
  users: IvacUser[];
  trxQueue: IvacTrxRequest[];
  config: IvacGlobalConfig;
  stats: IvacDashboardStats;
}

export const DEFAULT_IVAC_PLANS: readonly IvacPlanOffer[] = [
  {
    id: "plan-15d",
    code: "15d",
    label: "15 Days (15d)",
    durationDays: 15,
    priceBdt: 500,
    deviceSlots: 1,
    badge: "Starter",
    isActive: true,
  },
  {
    id: "plan-30d",
    code: "30d",
    label: "1 Month (30d)",
    durationDays: 30,
    priceBdt: 1000,
    deviceSlots: 1,
    badge: "Popular",
    isActive: true,
  },
  {
    id: "plan-90d",
    code: "90d",
    label: "3 Months (90d)",
    durationDays: 90,
    priceBdt: 2500,
    deviceSlots: 1,
    badge: "Best Value",
    isActive: true,
  },
  {
    id: "plan-180d",
    code: "180d",
    label: "6 Months (180d)",
    durationDays: 180,
    priceBdt: 4500,
    deviceSlots: 1,
    badge: "Pro",
    isActive: true,
  },
];

export const DEFAULT_IVAC_CONFIG: IvacGlobalConfig = {
  id: "global",
  serviceStatus: "operational",
  announcementEnabled: false,
  announcementTitle: "",
  announcementMessage: "",
  announcementType: "info",
  latestVersion: "1.0.0",
  minSupportedVersion: "1.0.0",
  updateUrl:
    "https://microsoftedge.microsoft.com/addons/detail/ivac-slotfast/gkcaemiopidomifgpjpnhgohdfnlaaoj",
  plans: [...DEFAULT_IVAC_PLANS],
  extraDevicePriceBdt: 1000,
  extraDeviceLabel: "+1 Dev (+1000 BDT)",
  updatedAt: null,
};

const optionalIsoDateSchema = z
  .string()
  .trim()
  .refine((val) => val === "" || !Number.isNaN(Date.parse(val)), {
    message: "Must be a valid ISO date/time string or empty.",
  })
  .transform((val) => (val === "" ? null : new Date(val).toISOString()))
  .nullable()
  .optional();

export const ivacPlanOfferSchema = z.object({
  id: z.string().trim().min(1).max(60),
  code: z.string().trim().min(1, "Plan code is required").max(40),
  label: z.string().trim().min(1, "Plan label is required").max(80),
  durationDays: z.number().int().min(0).max(36500),
  priceBdt: z.number().int().min(0).max(1_000_000),
  deviceSlots: z.number().int().min(1).max(50).default(1),
  badge: z.string().trim().max(32).default(""),
  isActive: z.boolean().default(true),
});

export const createIvacUserSchema = z.object({
  uid: z.string().trim().min(2, "UID must be at least 2 characters").max(160).optional(),
  name: z.string().trim().min(1, "Name is required").max(120),
  email: z.string().trim().email("Valid email address is required").max(180),
  phone: z.string().trim().max(40).optional().default(""),
  role: z.enum(IVAC_USER_ROLES).optional().default("user"),
  status: z.enum(IVAC_USER_STATUSES).optional().default("pending"),
  plan: z.string().trim().min(1).max(60).optional().default("30d"),
  subscriptionExpiresAt: optionalIsoDateSchema,
  extendDays: z.number().int().min(1).max(3650).optional(),
  maxDevices: z.number().int().min(1).max(50).optional().default(1),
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
  plan: z.string().trim().min(1).max(60).optional(),
  subscriptionExpiresAt: optionalIsoDateSchema,
  extendDays: z.number().int().min(1).max(36500).optional(),
  maxDevices: z.number().int().min(1).max(50).optional(),
  incrementDevices: z.number().int().min(-10).max(10).optional(),
  revokeDeviceId: z.string().trim().min(1).max(200).optional(),
  resetDevice: z.boolean().optional(),
  expireNow: z.boolean().optional(),
  extensionVersion: z.string().trim().max(32).optional(),
  notes: z.string().trim().max(1000).optional(),
  rejectionReason: z.string().trim().max(500).optional(),
});

export const createIvacTrxSchema = z.object({
  trxId: z.string().trim().min(3, "TrxID must be at least 3 characters").max(100),
  userId: z.string().trim().max(160).optional().default(""),
  userUid: z.string().trim().max(160).optional().default(""),
  userEmail: z.string().trim().email("Valid user email is required").max(180),
  userName: z.string().trim().max(120).optional().default(""),
  senderPhone: z.string().trim().max(40).optional().default(""),
  paymentMethod: z.string().trim().min(1).max(40).optional().default("bKash"),
  amountBdt: z.number().int().min(0).max(1_000_000).optional().default(1000),
  planCode: z.string().trim().min(1).max(40).optional().default("30d"),
  planLabel: z.string().trim().min(1).max(80).optional().default("1 Month (30d)"),
  durationDays: z.number().int().min(0).max(3650).optional().default(30),
  extraDevices: z.number().int().min(0).max(20).optional().default(0),
  notes: z.string().trim().max(500).optional().default(""),
});

export const reviewIvacTrxSchema = z.object({
  action: z.enum(["approve", "reject"]),
  durationDays: z.number().int().min(0).max(3650).optional(),
  extraDevices: z.number().int().min(0).max(20).optional(),
  planCode: z.string().trim().min(1).max(40).optional(),
  planLabel: z.string().trim().min(1).max(80).optional(),
  rejectionReason: z.string().trim().max(500).optional().default(""),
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
  plans: z.array(ivacPlanOfferSchema).min(1, "At least one plan is required").max(20).optional(),
  extraDevicePriceBdt: z.number().int().min(0).max(1_000_000).optional(),
  extraDeviceLabel: z.string().trim().min(1).max(60).optional(),
});

export type CreateIvacUserInput = z.infer<typeof createIvacUserSchema>;
export type UpdateIvacUserInput = z.infer<typeof updateIvacUserSchema>;
export type CreateIvacTrxInput = z.infer<typeof createIvacTrxSchema>;
export type ReviewIvacTrxInput = z.infer<typeof reviewIvacTrxSchema>;
export type UpdateIvacConfigInput = z.infer<typeof updateIvacConfigSchema>;

export function isLifetimePlan(plan: string): boolean {
  return plan.trim().toLowerCase() === "lifetime";
}

export function isSubscriptionExpiringSoon(
  expiresAt: string | null,
  plan: string,
  nowMs: number = Date.now()
): boolean {
  if (isLifetimePlan(plan) || !expiresAt) return false;
  const expiryMs = Date.parse(expiresAt);
  if (Number.isNaN(expiryMs)) return false;
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  return expiryMs > nowMs && expiryMs - nowMs <= sevenDaysMs;
}

export function isSubscriptionExpired(
  expiresAt: string | null,
  plan: string,
  nowMs: number = Date.now()
): boolean {
  if (isLifetimePlan(plan) || !expiresAt) return false;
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

export function computeIvacStats(
  users: readonly IvacUser[],
  trxQueue: readonly IvacTrxRequest[] = []
): IvacDashboardStats {
  const nowMs = Date.now();
  let activeUsers = 0;
  let pendingUsers = 0;
  let trialUsers = 0;
  let suspendedOrInactiveUsers = 0;
  let rejectedUsers = 0;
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
    } else if (user.status === "rejected") {
      rejectedUsers += 1;
    } else {
      suspendedOrInactiveUsers += 1;
    }

    const isFree = user.plan.trim().toLowerCase() === "free";
    if (!isFree) {
      if (isLifetimePlan(user.plan)) {
        if (user.status === "active") {
          activeSubscriptions += 1;
        }
      } else if (user.subscriptionExpiresAt) {
        if (
          user.status === "expired" ||
          isSubscriptionExpired(user.subscriptionExpiresAt, user.plan, nowMs)
        ) {
          expiredSubscriptions += 1;
        } else if (user.status === "active" || user.status === "trial") {
          activeSubscriptions += 1;
          if (isSubscriptionExpiringSoon(user.subscriptionExpiresAt, user.plan, nowMs)) {
            expiringSoonSubscriptions += 1;
          }
        }
      }
    }
  }

  let pendingTrxCount = 0;
  let approvedTrxCount = 0;
  let rejectedTrxCount = 0;
  for (const trx of trxQueue) {
    if (trx.status === "pending") pendingTrxCount += 1;
    else if (trx.status === "approved") approvedTrxCount += 1;
    else rejectedTrxCount += 1;
  }

  return {
    totalUsers: users.length,
    activeUsers,
    pendingUsers,
    trialUsers,
    suspendedOrInactiveUsers,
    rejectedUsers,
    activeSubscriptions,
    expiringSoonSubscriptions,
    expiredSubscriptions,
    pendingTrxCount,
    approvedTrxCount,
    rejectedTrxCount,
    totalPendingApprovals: pendingUsers + pendingTrxCount,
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
