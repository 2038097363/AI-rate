import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "论文原创表达工作台",
  description: "支持用户自带 API Key 的论文 AI 风格风险分析与学术表达优化工具。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
