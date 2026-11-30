import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[75dvh] max-w-md flex-col items-start justify-center px-5">
      <p className="font-mono text-xs font-medium text-muted">404</p>
      <h1 className="mt-1 text-xl font-semibold tracking-tight">
        찾으시는 페이지가 없어요
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        주소가 변경되었거나 존재하지 않는 경로예요. 오늘의 루틴 화면으로 이동해
        이어서 진행할 수 있어요.
      </p>
      <Link
        href="/today"
        className="mt-6 inline-flex min-h-[48px] items-center justify-center rounded-2xl bg-accent px-5 text-sm font-semibold text-accent-foreground"
      >
        오늘의 루틴으로 이동
      </Link>
    </div>
  );
}
