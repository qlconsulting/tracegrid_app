import type React from "react"
import type { Metadata } from "next"
import { Toaster } from "@/components/ui/sonner"
import "./globals.css"
import { ErrorReporter, ConsoleReporter, ReactErrorBoundary } from "@/components/error-reporter"
import { AppAnalytics } from "@/components/app-analytics"

export const metadata: Metadata = {
  title: "TraceGrid — Intelligence Operations",
  description: "Intelligence collection, mission planning, agent operations, evidence validation, and entity analysis in one operational workspace.",
  icons: "/tracegrid-mark.png",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <head>
        {/* CloudFilt.com */}
        <script async src="https://srv22166.cloudfilt.com/analyz.js?render=Wh9ILNMzGTu1Aptw5JMg" />
      </head>
      <body className="font-sans antialiased overflow-hidden bg-navy-950 text-slate-300">
        <ReactErrorBoundary>
          {children}
        </ReactErrorBoundary>
        <Toaster />
        <ErrorReporter />
        <ConsoleReporter />
        <AppAnalytics />
      </body>
    </html>
  );
}
