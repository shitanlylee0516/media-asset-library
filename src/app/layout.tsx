import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "素材库",
  description: "视频素材管理系统",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh">
      <body>
        <a href="#main-content" className="skip-link">跳转到主要内容</a>
        {children}
      </body>
    </html>
  );
}
