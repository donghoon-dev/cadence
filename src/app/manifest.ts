import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Cadence — 매일 쌓는 4대 운동 기록",
    short_name: "Cadence",
    description:
      "팔굽혀펴기·스쿼트·풀업·달리기 개수와 시간을 가볍게 누적하고 증감을 확인하는 모바일 PWA",
    id: "/",
    start_url: "/today",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f6f5f1",
    theme_color: "#1d3b2f",
    categories: ["fitness", "health", "lifestyle"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      { name: "오늘 기록", short_name: "오늘", url: "/today" },
      { name: "누적 추이", short_name: "기록", url: "/history" },
    ],
  };
}
