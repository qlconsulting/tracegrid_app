import type React from "react"
import type { Metadata } from "next"
import { Toaster } from "@/components/ui/sonner"
import "./globals.css"
import { ErrorReporter, ConsoleReporter, ReactErrorBoundary } from "@/components/error-reporter"
import { AppAnalytics } from "@/components/app-analytics"
import MainLayout from "@/components/tracegrid/components/layout/MainLayout"
import { WorkspaceProvider } from "@/components/tracegrid/WorkspaceProvider"
import { AuthorizationScreen } from "@/components/tracegrid/authorization-screen"
import { platformIdentity } from "@/lib/tracegrid/runtime/bootstrap"
import { AUTHORIZED_EMAIL } from "@/lib/tracegrid/access-policy"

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
  const identity = await platformIdentity.authenticate();
  const authorized = identity?.role === "administrator" && identity.email.trim().toLowerCase() === AUTHORIZED_EMAIL;
  return (
    <html lang="en" className="dark">
      <body className="font-sans antialiased overflow-hidden bg-navy-950 text-slate-300">
        <ReactErrorBoundary>
          {authorized ? (
            <WorkspaceProvider>
              <MainLayout>{children}</MainLayout>
            </WorkspaceProvider>
          ) : <AuthorizationScreen />}
        </ReactErrorBoundary>
        <Toaster />
        <ErrorReporter />
        <ConsoleReporter />
        <AppAnalytics />
      </body>
    </html>
  );
}
