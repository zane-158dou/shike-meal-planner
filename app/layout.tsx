import type { Metadata, Viewport } from "next";
import "./globals.css";

export const viewport: Viewport = { viewportFit: "cover", interactiveWidget: "resizes-content" };
export const metadata: Metadata = {
  title: "食刻 · 好好吃饭，顺路采购",
  description: "用中式家常菜谱或 AI 安排用餐计划，汇总采购清单，再按采购地点用高德或 Google Maps 查找附近门店。",
  icons: { icon: "/favicon.svg", shortcut: "/favicon.svg" },
};
export default function RootLayout({children}: Readonly<{children: React.ReactNode}>) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}
