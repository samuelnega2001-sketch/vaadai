import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

const tones = {
  violet: "bg-violet-100 text-violet-700",
  teal: "bg-teal-100 text-teal-700",
  pink: "bg-pink-100 text-pink-700",
  amber: "bg-amber-100 text-amber-700",
  sky: "bg-sky-100 text-sky-700",
  emerald: "bg-emerald-100 text-emerald-700",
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
