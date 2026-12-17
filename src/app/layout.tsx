import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "Daily Tech AI — Automated Publishing Platform",
  description:
    "AI-powered technology research, image generation, and automated Facebook Page publishing platform.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body
        className={`${inter.variable} ${jetbrainsMono.variable} min-h-screen bg-[#070709] font-sans text-zinc-100 antialiased selection:bg-zinc-800 selection:text-white`}
      >
        {children}
      </body>
    </html>
  );
}