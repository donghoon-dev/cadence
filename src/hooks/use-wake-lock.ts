"use client";

import { useEffect, useRef, useState } from "react";

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
}

/**
 * Holds a Screen Wake Lock while `active` is true (e.g., during rest or side-plank timers)
 * and re-acquires it automatically if the page returns to visibility.
 */
export function useWakeLock(active: boolean): boolean {
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);
  const [isLocked, setIsLocked] = useState(false);

  useEffect(() => {
    if (!active) {
      if (sentinelRef.current && !sentinelRef.current.released) {
        void sentinelRef.current.release().catch(() => undefined);
      }
      sentinelRef.current = null;
      return;
    }

    let cancelled = false;

    async function acquire() {
      if (cancelled || typeof navigator === "undefined") return;
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
      };
      if (!nav.wakeLock) return;

      try {
        const sentinel = await nav.wakeLock.request("screen");
        if (cancelled) {
          await sentinel.release();
          return;
        }
        sentinelRef.current = sentinel;
        setIsLocked(true);
      } catch {
        setIsLocked(false);
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "visible" && active) {
        void acquire();
      } else {
        setIsLocked(false);
      }
    }

    void acquire();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (sentinelRef.current && !sentinelRef.current.released) {
        void sentinelRef.current.release().catch(() => undefined);
      }
      sentinelRef.current = null;
      setIsLocked(false);
    };
  }, [active]);

  return active && isLocked;
}
