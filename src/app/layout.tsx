import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { ServiceWorker } from "../components/service-worker";

export const metadata: Metadata = {
  title: "mind-mirror",
  description: "A daily diary for thoughts, reflections, and tomorrow's actions.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-stone-50 font-sans text-stone-900 antialiased">
        <ServiceWorker />
        {children}
      </body>
    </html>
  );
}
