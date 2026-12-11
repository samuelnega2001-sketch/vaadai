import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

const tones = {
  violet: "bg-violet-400/15 text-violet-300 ring-1 ring-violet-300/20",
  teal: "bg-teal-400/15 text-teal-300 ring-1 ring-teal-300/20",
  pink: "bg-pink-400/15 text-pink-300 ring-1 ring-pink-300/20",
  amber: "bg-amber-400/15 text-amber-300 ring-1 ring-amber-300/20",
  sky: "bg-sky-400/15 text-sky-300 ring-1 ring-sky-300/20",
  emerald: "bg-emerald-400/15 text-emerald-300 ring-1 ring-emerald-300/20",
} as const;

export type IconTone = keyof typeof tones;

/** A soft coloured square behind an icon: gives each section its own colour. */
export function IconChip({
  icon: Icon,
  tone = "violet",
  className,
}: {
  icon: LucideIcon;
  tone?: IconTone;
  className?: string;
}) {
  return (
    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-2xl", tones[tone], className)}>
      <Icon className="size-5" aria-hidden />
    </span>
  );
}
