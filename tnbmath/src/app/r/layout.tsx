import type { Metadata } from "next";

// 학부모 리포트 링크: 검색에 안 나오게, 다른 사이트로 주소(토큰)가 새지 않게
export const metadata: Metadata = {
  title: "학습 리포트 · T&BEDU 수학",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ReportLinkLayout({ children }: { children: React.ReactNode }) {
  return children;
}
