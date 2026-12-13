import type { Metadata, Viewport } from "next";
import { Caveat } from "next/font/google";
import "./globals.css";

const caveat = Caveat({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-hand",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Schema Board — visual database design",
  description:
    "Sketch relational and non-relational schemas, wire foreign keys, and export SQL, Mongo, CQL, DynamoDB or a Mermaid ER diagram.",
};

export const viewport: Viewport = {
  themeColor: "#090a0f",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`dark ${caveat.variable}`}>
      <body>{children}</body>
    </html>
  );
}
