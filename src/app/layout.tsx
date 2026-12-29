import "./globals.css";
import type { Metadata } from "next";
import Script from "next/script";
import Nav from "@/components/Nav";

export const metadata: Metadata = {
  title: "ReadyHire: know the company before you apply",
  description: "Company background checks, explainable hiring urgency and application tracking for job seekers.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js" strategy="afterInteractive" />
        <Script id="pdfjs-worker" strategy="afterInteractive">{`window.addEventListener("load",function(){if(window.pdfjsLib)pdfjsLib.GlobalWorkerOptions.workerSrc="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js"})`}</Script>
        <Nav />
        <div className="wrap">{children}</div>
      </body>
    </html>
  );
}
