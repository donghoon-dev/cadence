import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Cadence — 일정한 리듬의 근력·러닝 루틴",
    short_name: "Cadence",
    description:
      "매일·매주 무리하지 않고 일정한 리듬으로 이어가는 맨몸 근력·코어 + 달리기 루틴 모바일 PWA",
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
      { name: "오늘 루틴", short_name: "오늘", url: "/today" },
      { name: "단계 사다리", short_name: "단계", url: "/program" },
      { name: "운동 기록", short_name: "기록", url: "/history" },
    ],
  };
}
