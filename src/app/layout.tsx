import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AICO · 多 AI 协作",
  description: "在同一个聊天室里连接多个 AI，一起分工、讨论并汇总结果。",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
