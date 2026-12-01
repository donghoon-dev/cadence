import Link from "next/link";
import { CHANGELOG_RELEASES } from "@/data/changelog";

export default function ChangelogPage() {
  return (
    <div className="mx-auto max-w-md px-4 pt-6 pb-32">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">업데이트 내역</h1>
          <p className="mt-0.5 text-xs text-muted">Cadence 버전별 주요 변경점</p>
        </div>
        <Link
          href="/history"
          className="inline-flex min-h-[40px] items-center rounded-xl border border-border bg-surface px-3 text-xs font-medium"
        >
          돌아가기
        </Link>
      </header>

      <div className="mt-4 space-y-3">
        {CHANGELOG_RELEASES.map((release) => (
          <section
            key={release.version}
            className="rounded-2xl border border-border bg-surface p-4"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-sm font-semibold text-accent">
                {release.version}
              </span>
              <span className="font-mono text-xs text-muted">
                {release.date}
              </span>
            </div>
            <h2 className="mt-1 text-sm font-semibold">{release.title}</h2>
            <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-muted">
              {release.items.map((item) => (
                <li key={item} className="flex gap-2">
                  <span aria-hidden="true" className="text-foreground/50">
                    ·
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
