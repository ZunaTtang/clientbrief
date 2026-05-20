import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "ClientBrief - GitHub 기반 주간 개발 리포트 자동 생성",
  description:
    "GitHub PR/Issue 데이터를 기반으로 비개발자 친화적인 주간 개발 리포트를 자동 생성하고, 검토/수정/승인 후 이메일로 발송하세요.",
  keywords: ["개발 리포트", "GitHub", "주간 보고서", "PM", "자동화"],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
