import type { ReactNode } from "react";
import { Icon } from "./icon";

/** A message with an icon and text, so meaning never depends on colour alone. */
export function Notice({ kind, children }: { kind: "error" | "info"; children: ReactNode }) {
  const isError = kind === "error";
  return (
    <div
      role={isError ? "alert" : "status"}
      className={`flex gap-3 rounded-lg border bg-white p-3 ${isError ? "border-danger text-danger" : "border-line"}`}
    >
      <Icon name={isError ? "alert" : "info"} className="mt-0.5" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
