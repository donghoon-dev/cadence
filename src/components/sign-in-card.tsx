"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { safeNext } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/client";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { PENDING_QUEUE_STORAGE_KEY } from "@/lib/workout-store";

export function SignInCard() {
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const deleted = searchParams.get("deleted") === "1";
  const callbackError = searchParams.get("error") === "callback";
  const nextPath = safeNext(searchParams.get("next"), "/today");
  const configured = hasSupabaseEnv();

  useEffect(() => {
    if (deleted && typeof window !== "undefined") {
      try {
        window.localStorage.removeItem("cadence:store:v1");
        window.localStorage.removeItem("cadence:store:v2");
        window.localStorage.removeItem("cadence:store:v3");
        window.localStorage.removeItem(PENDING_QUEUE_STORAGE_KEY);
      } catch {
        // Ignore storage errors.
      }
    }
  }, [deleted]);

  async function handleGoogleSignIn() {
    if (!configured) {
      setErrorMsg("Supabase 환경변수가 아직 설정되지 않았어요.");
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const supabase = createClient();
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(
        nextPath,
      )}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo },
      });
      if (error) {
        setErrorMsg(error.message);
        setLoading(false);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "로그인 요청에 실패했어요.",
      );
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-between px-5 py-10">
      <div className="mt-10">
        <p className="text-xs font-medium tracking-widest text-muted uppercase">
          Cadence
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          오늘 한 운동만
          <br />
          가볍게 쌓는 기록
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          팔굽혀펴기·스쿼트·풀업·달리기 중 오늘 한 종목의 개수와 시간을 바로
          더하고, 직전 기록 대비 증감을 한눈에 확인해요.
        </p>

        {deleted && (
          <div className="mt-5 rounded-2xl border border-border bg-surface p-3.5 text-xs text-foreground">
            저장된 모든 Cadence 운동 기록이 즉시 삭제되었어요.
          </div>
        )}

        {(callbackError || errorMsg) && (
          <div className="mt-5 rounded-2xl bg-warning-bg p-3.5 text-xs text-warning-fg">
            {errorMsg ??
              "로그인 인증 처리 중 문제가 발생했어요. 다시 시도해 주세요."}
          </div>
        )}

        <div className="mt-8 space-y-3">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGoogleSignIn()}
            className="flex min-h-[50px] w-full items-center justify-center gap-2.5 rounded-2xl bg-accent px-4 text-sm font-semibold text-accent-foreground disabled:opacity-50"
          >
            <span>{loading ? "연결 중..." : "Google 계정으로 시작하기"}</span>
          </button>

          {!configured && (
            <Link
              href="/today"
              className="flex min-h-[48px] w-full items-center justify-center rounded-2xl border border-border bg-surface text-xs font-medium text-foreground"
            >
              로컬 모드로 둘러보기
            </Link>
          )}
        </div>
      </div>

      <footer className="space-y-2 border-t border-border pt-4 text-xs text-muted">
        <p>
          건강검진·혈액 수치·체성분 등 민감한 의료정보는 다루지 않으며, 직접
          기록한 운동 데이터(개수·거리·시간)만 계정별로 안전하게 보관합니다.
        </p>
        <div>
          <Link href="/privacy" className="underline underline-offset-4">
            개인정보 처리방침
          </Link>
        </div>
      </footer>
    </div>
  );
}
