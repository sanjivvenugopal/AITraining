import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Hearth & Grain — Buyer Portal",
  description: "Browse the catalogue and place orders against your balance.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
