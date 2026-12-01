import type { Metadata, Viewport } from "next";
import { BottomNav } from "@/components/bottom-nav";
import { CloudSyncBridge } from "@/components/cloud-sync-bridge";
import { ServiceWorkerRegister } from "@/components/sw-register";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cadence — 일정한 리듬의 근력·러닝 루틴",
  description:
    "매일·매주 내 호흡에 맞춰 일정한 리듬으로 이어가는 근력·코어 및 러닝 루틴 모바일 PWA",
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
