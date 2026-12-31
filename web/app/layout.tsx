import type { Metadata } from "next";
import { Schibsted_Grotesk } from "next/font/google";
import type { ReactNode } from "react";
import { Header } from "@/components/header";
import "./globals.css";
import { Providers } from "./providers";

const font = Schibsted_Grotesk({ subsets: ["latin"], variable: "--font-schibsted" });

export const metadata: Metadata = {
  title: { default: "DataRoyalty", template: "%s | DataRoyalty" },
  description: "Every paid AI question pays the people whose data was used.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={font.variable}>
      <body className="min-h-screen bg-page font-sans text-ink antialiased">
        <Providers>
          <Header />
          <main className="mx-auto max-w-2xl px-4 pt-8 pb-20">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
