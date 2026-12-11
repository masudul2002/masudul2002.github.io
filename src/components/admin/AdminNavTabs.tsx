"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

interface AdminTab {
  href: string;
  label: string;
  icon: string;
  match: (pathname: string) => boolean;
}

const ADMIN_TABS: readonly AdminTab[] = [
  {
    href: "/admin",
    label: "Messages",
    icon: "fas fa-inbox",
    match: (p) => p === "/admin",
  },
  {
    href: "/admin/content",
    label: "Content (CMS)",
    icon: "fas fa-cog",
    match: (p) => p.startsWith("/admin/content"),
  },
  {
    href: "/admin/ivac-slotfast",
    label: "IVAC SlotFast",
    icon: "fas fa-bolt",
    match: (p) => p.startsWith("/admin/ivac-slotfast"),
  },
  {
    href: "/admin/bd-jobs-autofill",
    label: "BD Jobs Autofill",
    icon: "fas fa-file-signature",
    match: (p) => p.startsWith("/admin/bd-jobs-autofill"),
  },
  {
    href: "/",
    label: "View Site",
    icon: "fas fa-globe",
    match: () => false,
  },
];

export default function AdminNavTabs() {
  const pathname = usePathname() ?? "/admin";

  return (
    <nav
      aria-label="Admin sections"
      className="pt-16 border-b border-glass-border bg-black/30"
    >
      <div className="max-w-6xl mx-auto px-4 flex gap-5 sm:gap-6 overflow-x-auto">
        {ADMIN_TABS.map((tab) => {
          const active = tab.match(pathname);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`py-3 px-1 text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                active
                  ? "text-primary border-primary"
                  : "text-gray-400 border-transparent hover:text-primary"
              }`}
            >
              <i className={`${tab.icon} mr-1.5`}></i>
              {tab.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
