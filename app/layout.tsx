import type React from "react"
import type { Metadata } from "next"
import { Toaster } from "@/components/ui/sonner"
import "./globals.css"
import { ErrorReporter, ConsoleReporter, ReactErrorBoundary } from "@/components/error-reporter"
import { AppAnalytics } from "@/components/app-analytics"
import MainLayout from "@/components/tracegrid/components/layout/MainLayout"
import { WorkspaceProvider } from "@/components/tracegrid/WorkspaceProvider"

export const metadata: Metadata = {
  title: "TraceGrid — Intelligence Operations",
  description: "Intelligence collection, mission planning, agent operations, evidence validation, and entity analysis in one operational workspace.",
  icons: "/favicon.ico",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="font-sans antialiased overflow-hidden bg-navy-950 text-slate-300">
        <ReactErrorBoundary>
          <WorkspaceProvider>
            <MainLayout>{children}</MainLayout>
          </WorkspaceProvider>
        </ReactErrorBoundary>
        <Toaster />
        <ErrorReporter />
        <ConsoleReporter />
        <AppAnalytics />
      </body>
    </html>
  );
}
