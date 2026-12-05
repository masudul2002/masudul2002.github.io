"use client";

import { useEffect, useState } from "react";
import type { TocSection } from "@/lib/privacy-policy-data";

interface PrivacyTocProps {
  readonly sections: readonly TocSection[];
}

export function PrivacyToc({ sections }: PrivacyTocProps) {
  const [activeId, setActiveId] = useState<string>(sections[0]?.id ?? "identity");

  useEffect(() => {
    const elements = sections
      .map((section) => document.getElementById(section.id))
      .filter((el): el is HTMLElement => el !== null);

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);

        if (visible[0]?.target.id) {
          setActiveId(visible[0].target.id);
        }
      },
      {
        rootMargin: "-104px 0px -60% 0px",
        threshold: 0,
      }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [sections]);

  return (
    <nav aria-label="Privacy policy sections" className="policy-toc">
      <p className="policy-kicker mb-3">On this page</p>
      <ul className="space-y-1">
        {sections.map((section) => {
          const isActive = activeId === section.id;
          return (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                onClick={() => setActiveId(section.id)}
                className={`policy-toc-link flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs font-medium transition-colors ${
                  isActive ? "policy-toc-link-active" : ""
                }`}
              >
                <span className="font-mono text-[11px] opacity-70">{section.number}</span>
                <span className="truncate">{section.label}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
