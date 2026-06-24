import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "날씨 요일 카드",
  description: "기상청 단기예보 기반 주간 날씨 카드 & MP4 내보내기",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
