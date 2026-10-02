"use client";
import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TraceGridLogo } from "./brand";
import { AuthorizationTagline } from "./authorization-tagline";
const IntelligenceGlobe = dynamic(() => import("./authorization-globe"), { ssr: false });
export function AuthorizationFrame({ children, description }: { children: ReactNode; description: string }) {
  return <main className="relative isolate h-[100svh] overflow-x-hidden overflow-y-auto bg-[#050507]">
    <IntelligenceGlobe />
    <div className="relative z-10 flex min-h-[100svh] w-full items-center justify-center px-4 py-6 sm:px-6">
      <div className="relative w-full max-w-sm">
      <Card className="w-full max-w-sm border-white/[0.12] bg-[#0b0c11]/[0.86] shadow-[0_24px_80px_rgba(0,0,0,0.68),0_0_42px_rgba(139,92,246,0.12)] backdrop-blur-xl">
        <CardHeader className="pb-3 pt-4 text-center"><TraceGridLogo priority className="mx-auto w-44 max-w-full sm:w-48" /><CardTitle className="sr-only">TraceGrid</CardTitle><CardDescription>{description}</CardDescription></CardHeader>
        <CardContent className="px-5 pb-5 sm:px-6">{children}</CardContent>
      </Card>
      <AuthorizationTagline />
      </div>
    </div>
  </main>;
}
