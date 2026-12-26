import type { Metadata, Viewport } from "next";
import { Overpass } from "next/font/google";
import "./globals.css";

const overpass = Overpass({
  variable: "--font-overpass",
  // "latin-ext" holds the rupee sign.
  subsets: ["latin", "latin-ext"],
});

const title = "Ripple: from the news to your costs";
const description =
  "Trace a news event to the things your business buys, and see the quote behind each step.";

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, type: "website" },
};

export const viewport: Viewport = { themeColor: "#12309a" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en-IN"
      data-scroll-behavior="smooth"
      className={`${overpass.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-page font-sans text-[17px] leading-[26px] text-ink">
        {children}
      </body>
    </html>
  );
}
