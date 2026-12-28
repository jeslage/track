import { cn } from "@/lib/utils";

/** Pulsing "recording" dot. */
export function PingDot({ className }: { className?: string }) {
  return (
    <span className={cn("relative flex size-2.5", className)}>
      <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-500 opacity-75" />
      <span className="relative inline-flex size-full rounded-full bg-red-500" />
    </span>
  );
}
