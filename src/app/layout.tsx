import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Inter, Russo_One } from "next/font/google";
import "./globals.css";
import "./lobby.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-inter",
});

const barlowCondensed = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800", "900"],
  style: ["normal", "italic"],
  variable: "--font-barlow-condensed",
});

const russoOne = Russo_One({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-russo-one",
});

export const metadata: Metadata = {
  title: "Rustyard Tanks",
  description:
    "A 3D browser tank battle game on a large hilly forest map. Drive, pick weapons from a selection wheel, watch the minimap and fight waves of enemy tanks with keyboard and mouse or touch sticks.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${barlowCondensed.variable} ${russoOne.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
