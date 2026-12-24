import type { Metadata, Viewport } from "next";
import { Libre_Caslon_Display, Libre_Caslon_Text } from "next/font/google";
import { leadText } from "@/lib/lead";
import { site } from "@/lib/site";
import "./site.css";

const text = Libre_Caslon_Text({
  variable: "--font-text",
  subsets: ["latin"],
  weight: ["400", "700"],
  style: "normal",
  display: "swap",
});

const display = Libre_Caslon_Display({
  variable: "--font-display",
  subsets: ["latin"],
  weight: "400",
  display: "swap",
});

const ORIGIN = "https://kohjunhao.com";

export const metadata: Metadata = {
  title: {
    default: site.name,
    template: `%s · ${site.name}`,
  },
  description: leadText,
  metadataBase: new URL(ORIGIN),
  openGraph: {
    title: site.name,
    description: leadText,
    url: ORIGIN,
    siteName: site.name,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: site.name,
    description: leadText,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f1e8d2",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The front script marks this element before React loads.
    <html lang="en" className={`${text.variable} ${display.variable}`} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
