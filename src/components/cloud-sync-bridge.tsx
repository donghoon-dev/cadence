"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  hasPendingSyncOrAuthIssue,
  syncWithCloud,
  useCadenceStore,
} from "@/lib/workout-store";

const HIDDEN_BANNER_PATHS = ["/sign-in", "/auth", "/privacy", "/changelog"];
const FOREGROUND_SYNC_MIN_GAP_MS = 30_000;

function isHiddenBannerPath(pathname: string | null): boolean {
  if (!pathname) return true;
  return HIDDEN_BANNER_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

export function CloudSyncBridge() {
  const pathname = usePathname();
  const store = useCadenceStore();
  const lastForegroundSyncRef = useRef<number>(0);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    lastForegroundSyncRef.current = Date.now();
    void syncWithCloud();

    function handleResume() {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      const elapsed = now - lastForegroundSyncRef.current;
      // Always re-sync promptly if there are pending edits or an error/auth issue;
      // otherwise refresh at most every 30s on foreground resume to keep cookies fresh.
      if (
        elapsed >= FOREGROUND_SYNC_MIN_GAP_MS ||
        hasPendingSyncOrAuthIssue()
      ) {
        lastForegroundSyncRef.current = now;
        void syncWithCloud();
      }
    }

    function handleOnline() {
      lastForegroundSyncRef.current = Date.now();
      void syncWithCloud();
    }

    document.addEventListener("visibilitychange", handleResume);
    window.addEventListener("online", handleOnline);
    return () => {
      document.removeEventListener("visibilitychange", handleResume);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  if (isHiddenBannerPath(pathname)) {
    return null;
  }

  const showAuthBanner =
    store.account.configured && store.sync.status === "auth_required";
  const showErrorBanner =
    store.account.configured &&
    store.sync.status === "error" &&
    store.sync.pendingCount > 0;

  if (!showAuthBanner && !showErrorBanner) {
    return null;
  }

  const nextParam = encodeURIComponent(pathname || "/today");

  async function handleRetrySync() {
    setRetrying(true);
    try {
      await syncWithCloud();
    } finally {
      setRetrying(false);
    }
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 top-[calc(8px+env(safe-area-inset-top))] z-40 mx-auto max-w-md px-4"
    >
      <div className="animate-sheet-in flex items-center justify-between gap-3 rounded-2xl bg-foreground/94 px-3.5 py-2.5 text-background shadow-[var(--shadow-float)] backdrop-blur-xl">
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-tight">
            {showAuthBanner
              ? store.sync.pendingCount > 0
                ? `로그인이 풀렸어요 · ${store.sync.pendingCount}건 기기에 보관 중`
                : "로그인 세션이 만료됐어요"
              : `클라우드 동기화 대기 중 · ${store.sync.pendingCount}건 보관됨`}
          </p>
          <p className="mt-0.5 text-[11px] text-background/72">
            {showAuthBanner
              ? store.sync.pendingCount > 0
                ? "다시 로그인하면 기기 기록이 자동으로 합쳐져요."
                : "계속 동기화하려면 다시 로그인해 주세요."
              : "네트워크가 연결되면 자동으로 클라우드에 올라가요."}
          </p>
        </div>

        {showAuthBanner ? (
          <Link
            href={`/sign-in?next=${nextParam}`}
            className="pressable shrink-0 rounded-full bg-background px-3 py-1.5 text-xs font-semibold text-foreground"
          >
            다시 로그인
          </Link>
        ) : (
          <button
            type="button"
            disabled={retrying}
            onClick={() => void handleRetrySync()}
            className="pressable shrink-0 rounded-full bg-background px-3 py-1.5 text-xs font-semibold text-foreground disabled:opacity-50"
          >
            {retrying ? "동기화 중..." : "지금 동기화"}
          </button>
        )}
      </div>
    </div>
  );
}
