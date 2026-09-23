"use client";

import dynamic from "next/dynamic";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TraceGridLogo } from "@/components/tracegrid/brand";
import { AUTHORIZED_EMAIL } from "@/lib/tracegrid/access-policy";

const IntelligenceGlobe = dynamic(() => import("./authorization-globe"), { ssr: false });

/** The reference screen, blocked until Teable's own login can be provisioned.
 * This component does not issue sessions, send fake OTPs, or implement a login bypass.
 */
export function AuthorizationScreen() {
  return (
    <main className="relative isolate min-h-[100svh] overflow-hidden bg-[#050507]">
      <IntelligenceGlobe />
      <div className="relative z-10 flex min-h-[100svh] w-full items-center justify-center px-4 py-6 sm:px-6">
        <Card className="w-full max-w-sm border-white/[0.12] bg-[#0b0c11]/[0.86] shadow-[0_24px_80px_rgba(0,0,0,0.68),0_0_42px_rgba(139,92,246,0.12)] backdrop-blur-xl">
          <CardHeader className="pb-3 pt-4 text-center">
            <TraceGridLogo priority className="mx-auto w-44 max-w-full sm:w-48" />
            <CardTitle className="sr-only">TraceGrid</CardTitle>
            <CardDescription>Sign in to continue</CardDescription>
          </CardHeader>
          <CardContent className="px-5 pb-5 sm:px-6">
            <div role="status" className="mb-4 rounded-md border border-violet-400/20 bg-violet-500/10 p-3 text-sm text-violet-200">
              Sign-in is not configured. This base needs a Users table before Teable can verify your email. Access remains locked.
            </div>
            <form className="space-y-4" onSubmit={event => event.preventDefault()}>
              <div className="space-y-2">
                <Label htmlFor="email">Authorized email</Label>
                <Input id="email" type="email" autoComplete="email" value={AUTHORIZED_EMAIL} readOnly />
              </div>
              <Button type="submit" className="w-full" disabled>
                <Mail className="size-4" aria-hidden="true" /> Send verification code
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
