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
        className="h-[21px] w-[21px] transition-transform duration-200"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 2.1 : 1.65}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.5v4.5l3 1.8" />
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
        className="h-[21px] w-[21px] transition-transform duration-200"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 2.1 : 1.65}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M6.5 18v-5.5" />
        <path d="M12 18V9" />
        <path d="M17.5 18V5.5" />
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
      className="fixed inset-x-0 bottom-0 z-40 border-t border-hairline bg-background/82 backdrop-blur-xl pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid max-w-md grid-cols-2 px-6">
        {NAV_ITEMS.map((item) => {
          const active =
            pathname === item.href || pathname?.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`pressable flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[11px] tracking-tight transition-colors ${
                active
                  ? "font-semibold text-foreground"
                  : "font-medium text-muted/55 hover:text-foreground"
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
