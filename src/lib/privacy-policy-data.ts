export interface PolicyMeta {
  readonly extensionName: string;
  readonly targetSite: string;
  readonly targetUrl: string;
  readonly developer: string;
  readonly websiteUrl: string;
  readonly websiteDisplay: string;
  readonly supportEmail: string;
  readonly lastUpdated: string;
  readonly canonicalPath: string;
}

export interface IdentityRow {
  readonly label: string;
  readonly value: string;
  readonly href?: string;
  readonly external?: boolean;
  readonly monospace?: boolean;
}

export interface DataBoundaryItem {
  readonly category: string;
  readonly dataElements: string;
  readonly storageLocation: string;
  readonly transmittedExternally: string;
  readonly purpose: string;
}

export interface PermissionDisclosure {
  readonly permission: string;
  readonly scope: string;
  readonly justification: string;
}

export interface DeletionMethod {
  readonly title: string;
  readonly description: string;
}

export interface TocSection {
  readonly id: string;
  readonly number: string;
  readonly label: string;
}

export interface BanglaSummaryPoint {
  readonly heading: string;
  readonly detail: string;
}

export const IVAC_POLICY_META: PolicyMeta = {
  extensionName: "IVAC SlotFast",
  targetSite: "appointment.ivacbd.com",
  targetUrl: "https://appointment.ivacbd.com",
  developer: "MD. MASUDUL HASAN",
  websiteUrl: "https://www.masudulhasan.me/",
  websiteDisplay: "masudulhasan.me",
  supportEmail: "info@masudulhasan.me",
  lastUpdated: "December 2026",
  canonicalPath: "/privacy",
};

export const POLICY_TOC: readonly TocSection[] = [
  { id: "identity", number: "01", label: "Project & Developer Identity" },
  { id: "local-storage", number: "02", label: "Local-First Data & Storage" },
  { id: "account-license", number: "03", label: "Account, Auth & Licensing" },
  { id: "permissions", number: "04", label: "Permissions & Site Access" },
  { id: "security", number: "05", label: "Security & Third Parties" },
  { id: "rights-deletion", number: "06", label: "Rights, Retention & Deletion" },
  { id: "contact", number: "07", label: "Contact & Policy Updates" },
  { id: "bangla-summary", number: "BN", label: "Bangla Summary (বাংলা)" },
];

export const IDENTITY_ROWS: readonly IdentityRow[] = [
  {
    label: "Extension / Project Name",
    value: "IVAC SlotFast (Browser Extension Helper for appointment.ivacbd.com)",
  },
  {
    label: "Developer / Publisher",
    value: IVAC_POLICY_META.developer,
  },
  {
    label: "Developer Website",
    value: "https://masudulhasan.me/",
    href: "/",
    monospace: true,
  },
  {
    label: "Support & Privacy Email",
    value: IVAC_POLICY_META.supportEmail,
    href: `mailto:${IVAC_POLICY_META.supportEmail}`,
    monospace: true,
  },
  {
    label: "Target Website",
    value: IVAC_POLICY_META.targetSite,
    monospace: true,
  },
  {
    label: "Last Updated",
    value: IVAC_POLICY_META.lastUpdated,
  },
];

export const LOCAL_DATA_ITEMS: readonly string[] = [
  "Applicant profiles (personal details entered by the user for appointment assistance)",
  "Mobile numbers associated with applicant profiles",
  "Portal credentials and workflow preferences configured by the user",
  "Priority dates and appointment scheduling notes",
  "Up to 4 user-selected PDF files per applicant profile stored locally in IndexedDB",
  "Extension UI preferences and local session state",
];

export const DATA_BOUNDARY_ROWS: readonly DataBoundaryItem[] = [
  {
    category: "Applicant Profiles & Preferences",
    dataElements:
      "Applicant profiles, mobile numbers, credentials/preferences, priority dates, and notes",
    storageLocation: "Local device only (Browser Extension Storage)",
    transmittedExternally: "No — never uploaded by IVAC SlotFast",
    purpose: "Assist with user-initiated form steps on appointment.ivacbd.com",
  },
  {
    category: "Applicant PDF Documents",
    dataElements: "Up to 4 user-selected PDF files per profile",
    storageLocation: "Local device only (Browser IndexedDB)",
    transmittedExternally: "No — attached directly from local browser storage only when triggered by the user on appointment.ivacbd.com",
    purpose: "Attach user-chosen PDFs to the appointment portal form on demand",
  },
  {
    category: "JSON Profile Backups",
    dataElements: "User-exported or user-imported JSON profile backup files",
    storageLocation: "User's local file system",
    transmittedExternally: "No — local file export/import only",
    purpose: "Allow users to back up, transfer, or restore profiles locally",
  },
  {
    category: "Account & License Metadata",
    dataElements:
      "Authenticated Google/Firebase account identifier, active device status, and plan/license status",
    storageLocation: "Google / Firebase Authentication & Database",
    transmittedExternally: "Only to official Google / Firebase endpoints over HTTPS",
    purpose: "Verify sign-in identity, active device binding, and subscription/license validity",
  },
];

export const PERMISSION_DISCLOSURES: readonly PermissionDisclosure[] = [
  {
    permission: "storage",
    scope: "Local browser storage & IndexedDB",
    justification:
      "Stores applicant profiles, mobile numbers, credentials/preferences, priority dates, notes, extension settings, and up to 4 PDF files per profile locally on the user's device.",
  },
  {
    permission: "activeTab & scripting",
    scope: "Active appointment.ivacbd.com tab",
    justification:
      "Interacts with the currently active appointment.ivacbd.com page to assist with OTP splitting, form/step navigation, and attaching user-selected local PDF files when initiated by the user.",
  },
  {
    permission: "identity",
    scope: "Google / Firebase sign-in",
    justification:
      "Authenticates the user's account and verifies active license entitlements and device status through Google / Firebase authentication services.",
  },
  {
    permission: "debugger",
    scope: "Fallback input dispatch on appointment.ivacbd.com",
    justification:
      "Used strictly as a fallback input dispatch mechanism when standard synthetic DOM click or input events are not registered by the appointment.ivacbd.com web UI. Never used to monitor browsing history or inspect unrelated pages.",
  },
  {
    permission: "host_permissions",
    scope: "appointment.ivacbd.com & required Google/Firebase endpoints",
    justification:
      "Limits extension access strictly to appointment.ivacbd.com for appointment workflow assistance and to required Google / Firebase authentication and database endpoints for account sign-in and plan/license checks.",
  },
];

export const DELETION_METHODS: readonly DeletionMethod[] = [
  {
    title: "Delete Profiles or PDFs in Dashboard",
    description:
      "Remove individual applicant profiles, notes, priority dates, or attached local PDF files directly from the IVAC SlotFast dashboard at any time.",
  },
  {
    title: "Manage Local JSON Backups",
    description:
      "Export or import JSON backups locally whenever needed, and permanently delete any backup JSON files saved on your computer.",
  },
  {
    title: "Uninstall the Extension",
    description:
      "Uninstalling IVAC SlotFast from your browser automatically removes all extension-managed browser storage and IndexedDB PDF data stored on that device.",
  },
  {
    title: "Request Account or License Deletion",
    description:
      "Email info@masudulhasan.me from your registered account email to request removal of your Firebase authentication and license/device status records.",
  },
];

export const BANGLA_SUMMARY_POINTS: readonly BanglaSummaryPoint[] = [
  {
    heading: "প্রজেক্ট ও ডেভেলপার পরিচিতি",
    detail:
      "IVAC SlotFast হলো appointment.ivacbd.com-এর জন্য একটি ব্রাউজার এক্সটেনশন হেল্পার, যার ডেভেলপার MD. MASUDUL HASAN (ওয়েবসাইট: masudulhasan.me, ইমেইল: info@masudulhasan.me)। এটি কোনো সরকারি বা IVAC-এর অফিসিয়াল এক্সটেনশন নয়।",
  },
  {
    heading: "লোকাল-ফার্স্ট ডেটা ও PDF স্টোরেজ",
    detail:
      "আবেদনকারীর প্রোফাইল, মোবাইল নম্বর, ক্রেডেনশিয়াল/সেটিংস, প্রায়োরিটি ডেট, নোট এবং প্রতিটি প্রোফাইলের সর্বোচ্চ ৪টি PDF ফাইল সম্পূর্ণ আপনার নিজস্ব ডিভাইসে (ব্রাউজার স্টোরেজ ও IndexedDB) সংরক্ষিত থাকে। এক্সটেনশন এসব প্রোফাইল বা PDF কোনো এক্সটার্নাল সার্ভারে আপলোড করে না। আপনি যেকোনো সময় লোকালি JSON ব্যাকআপ এক্সপোর্ট/ইমপোর্ট করতে এবং ড্যাশবোর্ড থেকে প্রোফাইল বা PDF মুছে ফেলতে পারেন।",
  },
  {
    heading: "অ্যাকাউন্ট ও লাইসেন্স যাচাই",
    detail:
      "শুধুমাত্র ইউজার লগইন, অ্যাক্টিভ ডিভাইস স্ট্যাটাস এবং প্ল্যান/লাইসেন্স যাচাইয়ের জন্য Google / Firebase অথেনটিকেশন ও ডেটাবেস সার্ভিস ব্যবহৃত হয়। আমরা কখনোই ইউজার ডেটা বিক্রি করি না এবং আবেদনকারীর ডকুমেন্ট কোনো বিজ্ঞাপনদাতা বা তৃতীয় পক্ষের সাথে শেয়ার করি না।",
  },
  {
    heading: "ব্রাউজার পারমিশন ব্যবহারের কারণ",
    detail:
      "storage (লোকাল প্রোফাইল, সেটিংস ও IndexedDB PDF সংরক্ষণ), activeTab ও scripting (appointment.ivacbd.com ট্যাবে OTP স্প্লিটিং, ফর্ম/স্টেপ সহায়তা ও ইউজারের নির্বাচিত PDF সংযুক্ত করা), identity (অ্যাকাউন্ট লগইন ও লাইসেন্স/ডিভাইস যাচাই), debugger (ওয়েব UI-তে সাধারণ DOM ক্লিক কাজ না করলে ফলব্যাক ইনপুট ডিসপ্যাচ), এবং host_permissions (শুধুমাত্র appointment.ivacbd.com ও প্রয়োজনীয় Google/Firebase এন্ডপয়েন্ট)।",
  },
  {
    heading: "ডেটা মুছে ফেলা ও যোগাযোগ",
    detail:
      "ড্যাশবোর্ড থেকে প্রোফাইল/PDF ডিলিট করে বা এক্সটেনশন আনইনস্টল করে যেকোনো সময় লোকাল ডেটা মুছে ফেলতে পারেন। অ্যাকাউন্ট বা প্রাইভেসি সংক্রান্ত যেকোনো অনুরোধের জন্য info@masudulhasan.me-এ ইমেইল করুন।",
  },
];
