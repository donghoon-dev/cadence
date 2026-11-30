"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV_ITEMS = [
  {
    href: "/today",
    label: "오늘",
    icon: (active: boolean) => (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="h-5 w-5"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 2.2 : 1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="4" y="4" width="16" height="16" rx="3.5" />
        <path d="M8.5 12.2l2.4 2.4 4.8-5" />
      </svg>
    ),
  },
  {
    href: "/program",
    label: "단계",
    icon: (active: boolean) => (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="h-5 w-5"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 2.2 : 1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M5 17h4v-4h4V9h6" />
        <path d="M16 9h3v3" />
      </svg>
    ),
  },
  {
    href: "/history",
    label: "기록",
    icon: (active: boolean) => (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="h-5 w-5"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 2.2 : 1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M6 18V12" />
        <path d="M12 18V8" />
        <path d="M18 18V5" />
      </svg>
    ),
  },
] as const;

export function BottomNav() {
  const pathname = usePathname();

  if (pathname?.startsWith("/sign-in") || pathname?.startsWith("/auth")) {
    return null;
  }

  return (
    <nav
      aria-label="주요 메뉴"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid max-w-md grid-cols-3 px-2">
        {NAV_ITEMS.map((item) => {
          const active =
            pathname === item.href || pathname?.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors ${
                active ? "text-accent" : "text-muted hover:text-foreground"
              }`}
            >
              {item.icon(Boolean(active))}
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
