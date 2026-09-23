import Image from "next/image";
import { cn } from "@/lib/utils";

const markSizes = {
  sm: { pixels: 28, className: "size-7" },
  md: { pixels: 32, className: "size-8" },
  lg: { pixels: 36, className: "size-9" },
} as const;

export function TraceGridMark({ size = "md", className, priority = false }: { size?: keyof typeof markSizes; className?: string; priority?: boolean }) {
  const mark = markSizes[size];
  return <Image src="/tracegrid-mark.png" alt="" aria-hidden width={mark.pixels} height={mark.pixels} priority={priority} className={cn("shrink-0 rounded-full border border-violet-400/30 bg-black object-cover", mark.className, className)} />;
}

export function TraceGridLogo({ className, priority = false }: { className?: string; priority?: boolean }) {
  return <Image src="/tracegrid-logo.png" alt="TraceGrid" width={1254} height={1254} priority={priority} className={cn("h-auto object-contain", className)} />;
}
