import { Suspense } from "react";
import { SignInCard } from "@/components/sign-in-card";

export default function SignInPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-background" />}>
      <SignInCard />
    </Suspense>
  );
}
