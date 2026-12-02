import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://pinggrid.vercel.app"),
  title: "PingGrid — Uptime & API Health Monitor",
  description:
    "Full-stack HTTP endpoint monitoring, latency percentile telemetry (P50/P95), automatic incident tracking, signed HMAC webhooks, and public status pages.",
  openGraph: {
    title: "PingGrid — Uptime & API Health Monitor",
    description:
      "Live HTTP health probes, P50/P95 latency analytics, automatic incident timelines, HMAC-SHA256 webhooks, and shareable public status pages.",
    type: "website",
    url: "https://pinggrid.vercel.app",
    images: [
      {
        url: "/og-dashboard.png",
        width: 1440,
        height: 900,
        alt: "PingGrid Uptime & API Health Monitor Dashboard",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "PingGrid — Uptime & API Health Monitor",
    description:
      "Live HTTP health probes, P50/P95 latency analytics, automatic incident timelines, and shareable public status pages.",
    images: ["/og-dashboard.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body className="min-h-screen bg-[#0B0C0F] text-[#F2F4F8] antialiased selection:bg-emerald-500/25 selection:text-emerald-200">
        {children}
      </body>
    </html>
  );
}
