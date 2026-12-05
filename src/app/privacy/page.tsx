import type { Metadata } from "next";
import Link from "next/link";
import {
  BANGLA_SUMMARY_POINTS,
  DATA_BOUNDARY_ROWS,
  DELETION_METHODS,
  IDENTITY_ROWS,
  IVAC_POLICY_META,
  LOCAL_DATA_ITEMS,
  PERMISSION_DISCLOSURES,
  POLICY_TOC,
} from "@/lib/privacy-policy-data";
import { PrivacyToc } from "@/components/privacy/PrivacyToc";

export const metadata: Metadata = {
  title: "Privacy Policy — IVAC SlotFast",
  description:
    "Official Privacy Policy for IVAC SlotFast (browser extension helper for appointment.ivacbd.com) developed by MD. MASUDUL HASAN. Local-first profile and PDF storage, Firebase license checks, and permission disclosures.",
  alternates: {
    canonical: "/privacy",
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: "Privacy Policy — IVAC SlotFast | MD. MASUDUL HASAN",
    description:
      "Local-first data storage, Firebase account & license verification, browser permissions justification, and data deletion controls for IVAC SlotFast.",
    url: "https://www.masudulhasan.me/privacy",
    type: "article",
  },
  twitter: {
    card: "summary",
    title: "Privacy Policy — IVAC SlotFast",
    description:
      "Privacy Policy and browser permission disclosures for IVAC SlotFast by MD. MASUDUL HASAN.",
  },
};

export default function PrivacyPolicyPage() {
  return (
    <div className="policy-page min-h-screen pt-24 pb-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        {/* Top Bar / Breadcrumb */}
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="policy-back-btn inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium transition-colors"
          >
            <span aria-hidden="true">&larr;</span>
            <span>Back to masudulhasan.me</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="policy-badge rounded-md px-2.5 py-1 font-mono font-medium">
              Browser Extension Policy
            </span>
            <span className="policy-meta-pill rounded-md px-2.5 py-1 font-mono">
              Last Updated: {IVAC_POLICY_META.lastUpdated}
            </span>
          </div>
        </div>

        {/* Document Header */}
        <header className="policy-card mb-8 rounded-lg p-6 sm:p-8">
          <p className="policy-kicker mb-2">Official Privacy Disclosure</p>
          <h1 className="policy-heading text-2xl font-bold tracking-tight sm:text-4xl">
            Privacy Policy — {IVAC_POLICY_META.extensionName}
          </h1>
          <p className="policy-body mt-4 max-w-3xl text-sm leading-relaxed sm:text-base">
            This Privacy Policy explains how{" "}
            <strong className="policy-strong">{IVAC_POLICY_META.extensionName}</strong>, a
            local-first browser extension helper for{" "}
            <code className="policy-code">{IVAC_POLICY_META.targetSite}</code> developed by{" "}
            <strong className="policy-strong">{IVAC_POLICY_META.developer}</strong>, handles user
            data, local browser storage, account authentication, license verification, and browser
            permissions.
          </p>

          {/* Key Commitments Strip */}
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="policy-subtle-box rounded-md p-3.5">
              <p className="policy-kicker">Applicant Profiles &amp; PDFs</p>
              <p className="policy-strong mt-1 text-sm font-semibold">
                100% Local on Your Device
              </p>
              <p className="policy-muted mt-1 text-xs leading-relaxed">
                Stored in browser storage and IndexedDB. Never uploaded to external servers.
              </p>
            </div>
            <div className="policy-subtle-box rounded-md p-3.5">
              <p className="policy-kicker">Auth &amp; License Checks</p>
              <p className="policy-strong mt-1 text-sm font-semibold">
                Firebase / Google Services Only
              </p>
              <p className="policy-muted mt-1 text-xs leading-relaxed">
                Strictly limited to account login, active device status, and plan validation.
              </p>
            </div>
            <div className="policy-subtle-box rounded-md p-3.5">
              <p className="policy-kicker">Data Monetization</p>
              <p className="policy-strong mt-1 text-sm font-semibold">
                Never Sold or Shared for Ads
              </p>
              <p className="policy-muted mt-1 text-xs leading-relaxed">
                Zero ad trackers, zero data brokers, and full user deletion control at any time.
              </p>
            </div>
          </div>
        </header>

        {/* Mobile Quick Jump Links */}
        <div className="policy-card mb-8 rounded-lg p-4 lg:hidden">
          <p className="policy-kicker mb-2.5">Jump to Section</p>
          <div className="flex flex-wrap gap-2">
            {POLICY_TOC.map((section) => (
              <a
                key={section.id}
                href={`#${section.id}`}
                className="policy-chip rounded-md px-2.5 py-1 text-xs font-medium transition-colors"
              >
                {section.number}. {section.label}
              </a>
            ))}
          </div>
        </div>

        {/* Main Content + Sticky Desktop TOC */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start">
          <aside className="hidden lg:sticky lg:top-24 lg:block">
            <div className="policy-card rounded-lg p-4">
              <PrivacyToc sections={POLICY_TOC} />
            </div>
          </aside>

          <article className="space-y-6">
            {/* 1. Project & Developer Identity */}
            <section id="identity" className="policy-card scroll-mt-24 rounded-lg p-6 sm:p-8">
              <div className="mb-4 flex items-center gap-3">
                <span className="policy-section-num rounded px-2 py-0.5 font-mono text-xs font-semibold">
                  01
                </span>
                <h2 className="policy-heading text-lg font-semibold sm:text-xl">
                  Project &amp; Developer Identity
                </h2>
              </div>

              <dl className="policy-divider divide-y">
                {IDENTITY_ROWS.map((row) => (
                  <div
                    key={row.label}
                    className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-[220px_1fr] sm:gap-4"
                  >
                    <dt className="policy-muted text-xs font-medium uppercase tracking-wider sm:pt-0.5">
                      {row.label}
                    </dt>
                    <dd
                      className={`policy-strong text-sm font-medium ${
                        row.monospace ? "font-mono" : ""
                      }`}
                    >
                      {row.href ? (
                        row.href.startsWith("/") ? (
                          <Link href={row.href} className="policy-link">
                            {row.value}
                          </Link>
                        ) : (
                          <a href={row.href} className="policy-link">
                            {row.value}
                          </a>
                        )
                      ) : (
                        row.value
                      )}
                    </dd>
                  </div>
                ))}
              </dl>

              <p className="policy-muted mt-4 text-xs leading-relaxed">
                Independent Utility Notice: {IVAC_POLICY_META.extensionName} is an independent
                productivity extension created by {IVAC_POLICY_META.developer} to assist users on{" "}
                <code className="policy-code">{IVAC_POLICY_META.targetSite}</code>. It is not
                affiliated with, endorsed by, or operated by IVAC Bangladesh or any government
                authority.
              </p>
            </section>

            {/* 2. Local-First Data & Storage */}
            <section id="local-storage" className="policy-card scroll-mt-24 rounded-lg p-6 sm:p-8">
              <div className="mb-4 flex items-center gap-3">
                <span className="policy-section-num rounded px-2 py-0.5 font-mono text-xs font-semibold">
                  02
                </span>
                <h2 className="policy-heading text-lg font-semibold sm:text-xl">
                  Local-First Data &amp; Storage
                </h2>
              </div>

              <p className="policy-body text-sm leading-relaxed">
                {IVAC_POLICY_META.extensionName} is engineered with a{" "}
                <strong className="policy-strong">local-first architecture</strong>. All sensitive
                applicant records and supporting PDF files remain strictly on your own device using
                standard browser extension storage and <code className="policy-code">IndexedDB</code>
                :
              </p>

              <ul className="policy-body mt-4 list-disc space-y-2 pl-5 text-sm leading-relaxed">
                {LOCAL_DATA_ITEMS.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>

              <div className="policy-callout mt-5 rounded-md p-4">
                <p className="policy-strong text-sm font-semibold">
                  No Server Upload of Applicant Profiles or PDFs
                </p>
                <p className="policy-body mt-1 text-sm leading-relaxed">
                  Applicant profiles, mobile numbers, credentials/preferences, priority dates,
                  notes, and local PDF files (up to 4 PDFs per profile) are{" "}
                  <strong className="policy-strong">not uploaded</strong> to external servers by{" "}
                  {IVAC_POLICY_META.extensionName}. PDFs are read locally only when you explicitly
                  attach them to the official{" "}
                  <code className="policy-code">{IVAC_POLICY_META.targetSite}</code> form.
                </p>
              </div>

              <p className="policy-body mt-4 text-sm leading-relaxed">
                <strong className="policy-strong">Local Backup &amp; Dashboard Control:</strong>{" "}
                You can export and import profile JSON backups locally on your own computer at any
                time, and you can delete individual profiles or stored local PDFs directly from the
                extension dashboard whenever you choose.
              </p>
            </section>

            {/* 3. Account, Authentication & License Verification */}
            <section
              id="account-license"
              className="policy-card scroll-mt-24 rounded-lg p-6 sm:p-8"
            >
              <div className="mb-4 flex items-center gap-3">
                <span className="policy-section-num rounded px-2 py-0.5 font-mono text-xs font-semibold">
                  03
                </span>
                <h2 className="policy-heading text-lg font-semibold sm:text-xl">
                  Account, Authentication &amp; License Verification
                </h2>
              </div>

              <p className="policy-body text-sm leading-relaxed">
                To support account access, active device status verification, and plan/license
                checks, {IVAC_POLICY_META.extensionName} uses{" "}
                <strong className="policy-strong">
                  Firebase / Google authentication and database services
                </strong>{" "}
                exclusively for account and license management.
              </p>

              <ul className="policy-body mt-4 list-disc space-y-2 pl-5 text-sm leading-relaxed">
                <li>
                  <strong className="policy-strong">Purpose Limitation:</strong> Account identity,
                  active device status, and license/plan records are used strictly to authenticate
                  authorized users, verify subscription entitlements, and prevent unauthorized
                  concurrent device misuse.
                </li>
                <li>
                  <strong className="policy-strong">Strict Non-Sale &amp; Non-Advertising:</strong>{" "}
                  We never sell, rent, or trade user data, and we never share applicant profiles,
                  personal details, or PDF documents with third-party advertisers, ad networks, or
                  data brokers.
                </li>
              </ul>

              {/* Data Boundary Table */}
              <div className="mt-6 overflow-x-auto rounded-md policy-table-wrap">
                <table className="w-full min-w-[600px] border-collapse text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="policy-table-head">
                      <th className="px-4 py-3 font-semibold">Data Category</th>
                      <th className="px-4 py-3 font-semibold">What Is Included</th>
                      <th className="px-4 py-3 font-semibold">Storage Location</th>
                      <th className="px-4 py-3 font-semibold">External Transmission</th>
                    </tr>
                  </thead>
                  <tbody className="policy-divider divide-y">
                    {DATA_BOUNDARY_ROWS.map((row) => (
                      <tr key={row.category} className="align-top">
                        <td className="policy-strong px-4 py-3 font-medium">{row.category}</td>
                        <td className="policy-body px-4 py-3 leading-relaxed">
                          {row.dataElements}
                        </td>
                        <td className="policy-body px-4 py-3 leading-relaxed">
                          {row.storageLocation}
                        </td>
                        <td className="policy-body px-4 py-3 leading-relaxed">
                          {row.transmittedExternally}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* 4. Browser Permissions & Target Site Interaction */}
            <section id="permissions" className="policy-card scroll-mt-24 rounded-lg p-6 sm:p-8">
              <div className="mb-4 flex items-center gap-3">
                <span className="policy-section-num rounded px-2 py-0.5 font-mono text-xs font-semibold">
                  04
                </span>
                <h2 className="policy-heading text-lg font-semibold sm:text-xl">
                  Browser Permissions &amp; Target Site Interaction
                </h2>
              </div>

              <p className="policy-body text-sm leading-relaxed">
                {IVAC_POLICY_META.extensionName} requests only the minimum browser permissions
                required to operate reliably on{" "}
                <code className="policy-code">{IVAC_POLICY_META.targetSite}</code> and verify user
                licensing. Each permission and its exact operational purpose are disclosed below:
              </p>

              <div className="mt-5 overflow-x-auto rounded-md policy-table-wrap">
                <table className="w-full min-w-[560px] border-collapse text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="policy-table-head">
                      <th className="px-4 py-3 font-semibold">Permission</th>
                      <th className="px-4 py-3 font-semibold">Scope</th>
                      <th className="px-4 py-3 font-semibold">Why It Is Requested</th>
                    </tr>
                  </thead>
                  <tbody className="policy-divider divide-y">
                    {PERMISSION_DISCLOSURES.map((item) => (
                      <tr key={item.permission} className="align-top">
                        <td className="px-4 py-3">
                          <code className="policy-code whitespace-nowrap">{item.permission}</code>
                        </td>
                        <td className="policy-strong px-4 py-3 font-medium">{item.scope}</td>
                        <td className="policy-body px-4 py-3 leading-relaxed">
                          {item.justification}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* 5. Security & Third-Party Services */}
            <section id="security" className="policy-card scroll-mt-24 rounded-lg p-6 sm:p-8">
              <div className="mb-4 flex items-center gap-3">
                <span className="policy-section-num rounded px-2 py-0.5 font-mono text-xs font-semibold">
                  05
                </span>
                <h2 className="policy-heading text-lg font-semibold sm:text-xl">
                  Security &amp; Third-Party Services
                </h2>
              </div>

              <div className="policy-body space-y-3 text-sm leading-relaxed">
                <p>
                  <strong className="policy-strong">Local Sandbox Protection:</strong> Local
                  profiles, settings, and PDF files are isolated inside your browser&apos;s
                  extension storage and <code className="policy-code">IndexedDB</code> container. If
                  you export JSON backups to your computer, please keep those files stored securely.
                </p>
                <p>
                  <strong className="policy-strong">Encrypted Account Communication:</strong> All
                  authentication, active device checks, and plan/license requests use encrypted
                  HTTPS connections directly to official Google / Firebase endpoints.
                </p>
                <p>
                  <strong className="policy-strong">No Third-Party Trackers:</strong>{" "}
                  {IVAC_POLICY_META.extensionName} does not embed advertising SDKs, behavioral
                  trackers, or third-party marketing scripts.
                </p>
              </div>
            </section>

            {/* 6. User Rights, Retention & Deletion */}
            <section
              id="rights-deletion"
              className="policy-card scroll-mt-24 rounded-lg p-6 sm:p-8"
            >
              <div className="mb-4 flex items-center gap-3">
                <span className="policy-section-num rounded px-2 py-0.5 font-mono text-xs font-semibold">
                  06
                </span>
                <h2 className="policy-heading text-lg font-semibold sm:text-xl">
                  User Rights, Retention &amp; Data Deletion
                </h2>
              </div>

              <p className="policy-body text-sm leading-relaxed">
                You remain in full control of your data at all times. Local applicant profiles and
                PDF files stay on your device only for as long as you choose to keep them, and
                account/license records are retained only while needed to provide license
                verification and active device management.
              </p>

              <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {DELETION_METHODS.map((method) => (
                  <div key={method.title} className="policy-subtle-box rounded-md p-4">
                    <h3 className="policy-strong text-sm font-semibold">{method.title}</h3>
                    <p className="policy-muted mt-1.5 text-xs leading-relaxed">
                      {method.description}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {/* 7. Contact & Policy Updates */}
            <section id="contact" className="policy-card scroll-mt-24 rounded-lg p-6 sm:p-8">
              <div className="mb-4 flex items-center gap-3">
                <span className="policy-section-num rounded px-2 py-0.5 font-mono text-xs font-semibold">
                  07
                </span>
                <h2 className="policy-heading text-lg font-semibold sm:text-xl">
                  Contact &amp; Policy Updates
                </h2>
              </div>

              <p className="policy-body text-sm leading-relaxed">
                If you have questions about this Privacy Policy, browser permissions, or wish to
                request deletion of your account/license record, please contact the developer
                directly:
              </p>

              <address className="policy-subtle-box mt-4 rounded-md p-4 not-italic">
                <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
                  <div>
                    <p className="policy-kicker">Developer / Publisher</p>
                    <p className="policy-strong mt-1 font-semibold">
                      {IVAC_POLICY_META.developer}
                    </p>
                  </div>
                  <div>
                    <p className="policy-kicker">Support Email</p>
                    <p className="mt-1 font-mono text-sm">
                      <a
                        href={`mailto:${IVAC_POLICY_META.supportEmail}`}
                        className="policy-link"
                      >
                        {IVAC_POLICY_META.supportEmail}
                      </a>
                    </p>
                  </div>
                  <div>
                    <p className="policy-kicker">Website</p>
                    <p className="mt-1 text-sm">
                      <Link href="/" className="policy-link">
                        {IVAC_POLICY_META.websiteDisplay}
                      </Link>{" "}
                      <span className="policy-muted text-xs">
                        (
                        <Link href="/#contact" className="policy-link">
                          Contact Form
                        </Link>
                        )
                      </span>
                    </p>
                  </div>
                </div>
              </address>

              <p className="policy-muted mt-4 text-xs leading-relaxed">
                We may update this Privacy Policy periodically to reflect improvements to{" "}
                {IVAC_POLICY_META.extensionName} or store compliance requirements. Any revisions will
                be posted on this page with an updated &ldquo;Last Updated&rdquo; date (current:{" "}
                <strong className="policy-strong">{IVAC_POLICY_META.lastUpdated}</strong>).
              </p>
            </section>

            {/* Optional Bangla Summary */}
            <section
              id="bangla-summary"
              lang="bn"
              className="policy-card scroll-mt-24 rounded-lg p-6 sm:p-8"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="policy-section-num rounded px-2 py-0.5 font-mono text-xs font-semibold">
                    BN
                  </span>
                  <h2 className="policy-heading text-lg font-semibold sm:text-xl">
                    বাংলা সারসংক্ষেপ (Bangla Summary)
                  </h2>
                </div>
                <span className="policy-muted text-xs">
                  Informational summary — English sections above govern store review
                </span>
              </div>

              <div className="space-y-4">
                {BANGLA_SUMMARY_POINTS.map((item) => (
                  <div key={item.heading} className="policy-subtle-box rounded-md p-4">
                    <h3 className="policy-strong text-sm font-semibold">{item.heading}</h3>
                    <p className="policy-body mt-1.5 text-sm leading-relaxed">{item.detail}</p>
                  </div>
                ))}
              </div>
            </section>
          </article>
        </div>
      </div>
    </div>
  );
}
