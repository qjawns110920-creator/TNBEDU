import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import Sidebar from "@/components/layout/Sidebar";
import Header from "@/components/layout/Header";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "TNBMath",
  description: "T&BEDU 수학 교사용 문제은행·학습지·숙제 관리 (TNBMath)",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "TNBMath",
  },
};

// 휴대폰에서 글씨가 작으면 손가락으로 키울 수 있게 확대를 막지 않는다
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#245B3E",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ko"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/icon.svg" />
      </head>
      <body className="min-h-full flex flex-col bg-gray-50">
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function () {
                var KEY = "chunk-reload";
                var COOLDOWN = 30000;
                function shouldReload(msg) {
                  if (!msg) return false;
                  msg = String(msg);
                  return (
                    msg.indexOf("ChunkLoadError") !== -1 ||
                    msg.indexOf("Loading chunk") !== -1 ||
                    msg.indexOf("Failed to fetch dynamically imported module") !== -1 ||
                    msg.indexOf("module factory is not available") !== -1
                  );
                }
                function reloadOnce() {
                  try {
                    var last = Number(sessionStorage.getItem(KEY) || 0);
                    if (Date.now() - last < COOLDOWN) return;
                    sessionStorage.setItem(KEY, String(Date.now()));
                  } catch (e) {}
                  location.reload();
                }
                window.addEventListener("error", function (e) {
                  var msg = (e.error && e.error.message) || e.message;
                  if (shouldReload(msg)) {
                    e.preventDefault();
                    reloadOnce();
                  }
                }, true);
                window.addEventListener("unhandledrejection", function (e) {
                  var r = e.reason;
                  var msg = (r && r.message) || r;
                  if (shouldReload(msg)) {
                    e.preventDefault();
                    reloadOnce();
                  }
                });
              })();
              if ('serviceWorker' in navigator) {
                navigator.serviceWorker.getRegistrations().then(function (regs) {
                  regs.forEach(function (reg) { reg.update(); });
                });
                navigator.serviceWorker.register('/sw.js');
              }
            `,
          }}
        />
        {/* 위: 큰 메뉴(수업 준비 · 수업 · 관리) / 아래: 왼쪽 세부 메뉴 + 본문 */}
        <Header />
        <div className="flex-1 flex min-w-0">
          <Sidebar />
          <main className="flex-1 min-w-0 p-4 md:p-8">{children}</main>
        </div>
      </body>
    </html>
  );
}
