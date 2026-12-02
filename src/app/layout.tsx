import type { Metadata, Viewport } from "next";
import { BottomNav } from "@/components/bottom-nav";
import { CloudSyncBridge } from "@/components/cloud-sync-bridge";
import { ServiceWorkerRegister } from "@/components/sw-register";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cadence — 매일 쌓는 4대 운동 기록",
  description:
    "팔굽혀펴기·스쿼트·풀업·달리기 개수와 시간을 가볍게 누적하고 증감을 확인하는 모바일 PWA",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Cadence",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f5f1" },
    { media: "(prefers-color-scheme: dark)", color: "#121312" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className="min-h-dvh bg-background text-foreground antialiased">
        <ServiceWorkerRegister />
        <CloudSyncBridge />
        <main>{children}</main>
        <BottomNav />
      </body>
    </html>
  );
}
