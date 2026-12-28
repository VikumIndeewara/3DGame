import type { Metadata } from "next";
import { Pixelify_Sans, Rubik } from "next/font/google";
import type { ReactNode } from "react";
import "./global.css";

export const metadata: Metadata = { title: "Dungeon Escape" };

// Next.js downloads these free fonts when it builds the site. Visitors get them from us.
const titleFont = Pixelify_Sans({ subsets: ["latin"], variable: "--title-font" });
const textFont = Rubik({ subsets: ["latin"], variable: "--text-font" });

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${titleFont.variable} ${textFont.variable}`}>
      <body>{children}</body>
    </html>
  );
}
