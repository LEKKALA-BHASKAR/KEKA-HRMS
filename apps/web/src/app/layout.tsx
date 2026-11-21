import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BOSS-HR — HR & Payroll",
  description: "Multi-tenant HR and payroll platform with Indian statutory compliance",
  // The name under the icon when added to an iPhone or iPad home screen (Android reads the manifest).
  appleWebApp: { capable: true, title: "BOSS-HR", statusBarStyle: "default" },
};

/** The app is light only: browser chrome and form controls follow suit. */
export const viewport: Viewport = {
  colorScheme: "light",
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" style={{ colorScheme: "light" }}>
      <body>{children}</body>
    </html>
  );
}
