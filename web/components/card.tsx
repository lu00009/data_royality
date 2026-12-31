import type { ReactNode } from "react";
import { Icon } from "./icon";

export function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="animate-rise rounded-xl border border-line bg-white p-4 sm:p-6">
      <h2 className="mb-3 text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function Working({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="flex items-center gap-2 text-muted">
      <Icon name="clock" className="motion-safe:animate-pulse" />
      {children}
    </p>
  );
}
