import type { ReactNode } from "react";

export function Page({ title, wide = false, children }: { title: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={`mx-auto space-y-5 ${wide ? "max-w-6xl" : "max-w-2xl"}`}>
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      {children}
    </div>
  );
}
