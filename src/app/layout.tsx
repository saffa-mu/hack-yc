import type { Metadata } from "next";
import { Bricolage_Grotesque, JetBrains_Mono, Newsreader } from "next/font/google";
import "./globals.css";

const bricolage = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage", display: "swap" });
const newsreader = Newsreader({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-newsreader", display: "swap" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap" });

const description =
  "Clarion builds a crowd of simulated customers from real public comments, backtests it on a real past price change, measures its own error, and only then advises you.";

export const metadata: Metadata = {
  metadataBase: new URL("https://clarion.saffaahmad.com"),
  title: "Clarion: test a price change on a crowd that proved itself first",
  description,
  openGraph: { title: "Clarion", description, url: "https://clarion.saffaahmad.com", siteName: "Clarion", type: "website" },
  twitter: { card: "summary", title: "Clarion", description },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${bricolage.variable} ${newsreader.variable} ${jetbrains.variable}`}>
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
