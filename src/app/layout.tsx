
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
 // metadataBase: new URL("https://shah-times-news.com"),
  title: {
    default: "Shah Times | News Control Panel",
    template: "%s | Shah Times CMS",
  },
  description: "Shah Times editorial and news management system.",
  robots: {
    index: false,
    follow: false,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#55131b",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
