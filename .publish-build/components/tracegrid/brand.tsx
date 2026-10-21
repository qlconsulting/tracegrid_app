import Image from "next/image";
import { cn } from "@/lib/utils";

const logoClassName = "aspect-square shrink-0 select-none rounded-xl object-contain mix-blend-screen drop-shadow-[0_0_18px_rgba(139,92,246,0.25)]";

const markSizes = {
  sm: { pixels: 28, className: "size-7" },
  md: { pixels: 32, className: "size-8" },
  lg: { pixels: 36, className: "size-9" },
} as const;

export function TraceGridMark({ size = "md", className, priority = false, transparent = false }: { size?: keyof typeof markSizes; className?: string; priority?: boolean; transparent?: boolean }) {
  const mark = markSizes[size];
  return <Image src={transparent ? "/tracegrid-logo-transparent.svg" : "/tracegrid-logo.png"} alt="" aria-hidden width={mark.pixels} height={mark.pixels} priority={priority} draggable={false} className={cn(logoClassName, "rounded-md", mark.className, transparent && "rounded-none mix-blend-normal", className)} />;
}

export function TraceGridLogo({ className, priority = false, transparent = false }: { className?: string; priority?: boolean; transparent?: boolean }) {
  return <Image src={transparent ? "/tracegrid-logo-transparent.svg" : "/tracegrid-logo.png"} alt="TraceGrid" width={1254} height={1254} priority={priority} draggable={false} className={cn(logoClassName, "h-auto", transparent && "rounded-none mix-blend-normal", className)} />;
}
