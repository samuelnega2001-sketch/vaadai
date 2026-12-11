import * as React from "react";

import { cn } from "@/lib/utils";

function Alert({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"div"> & { variant?: "default" | "destructive" | "success" }) {
  return (
    <div
      role={variant === "destructive" ? "alert" : "status"}
      className={cn(
        "rounded-2xl border px-4 py-3 text-sm",
        variant === "destructive" && "border-red-400/30 bg-red-500/10 text-red-200",
        variant === "success" && "border-emerald-400/30 bg-emerald-500/10 text-emerald-200",
        className,
      )}
      {...props}
    />
  );
}

export { Alert };
