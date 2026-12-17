export const dynamic = "force-dynamic";

import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import GoogleAnalytics from "@/components/google-analytics";
import PwaClient from "@/components/pwa-client";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Hilhi Youth Basketball | Hillsboro, OR",
  description:
    "Hilhi Youth Basketball — building champions through leadership, teamwork, and a love for the game. Hillsboro, Oregon.",
  applicationName: "Hilhi Hoops",
  appleWebApp: { capable: true, title: "Hilhi Hoops", statusBarStyle: "black" },
  formatDetection: { telephone: false },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#080D1A",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${inter.variable} font-sans antialiased bg-[#080D1A] text-white`}>
        <GoogleAnalytics />
        {children}
        <PwaClient />
      </body>
    </html>
  );
}
