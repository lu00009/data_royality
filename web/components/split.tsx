"use client";

import { dollars } from "@dataroyalty/shared";
import { useEffect, useState } from "react";
import { Icon, type IconName } from "./icon";

export type SplitPart = { key: string; name: string; role: "provider" | "dataset" | "protocol"; amount: bigint };

export const splitRoles: Record<SplitPart["role"], { label: string; icon: IconName; bar: string; text: string }> = {
  provider: { label: "Model provider", icon: "model", bar: "bg-provider", text: "text-provider" },
  dataset: { label: "Data contributor", icon: "data", bar: "bg-dataset", text: "text-dataset" },
  protocol: { label: "Protocol fee", icon: "protocol", bar: "bg-protocol", text: "text-protocol" },
};

/** Counts from zero up to `target` once, or shows it at once when motion is off. */
function useCountUp(target: bigint, animate: boolean): bigint {
  const [progress, setProgress] = useState(animate ? 0 : 1);
  useEffect(() => {
    if (!animate || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setProgress(1);
      return;
    }
    const start = performance.now() + 600; // let the bar pull apart first
    let frame = requestAnimationFrame(function tick(now) {
      const next = Math.min(1, Math.max(0, (now - start) / 900));
      setProgress(next);
      if (next < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [animate]);
  // Count in whole cents, then land on the exact amount.
  return progress === 1 ? target : (BigInt(Math.round(Number(target) * progress)) / 10_000n) * 10_000n;
}

function Amount({ value, animate }: { value: bigint; animate: boolean }) {
  return <span className="font-semibold tabular-nums">{dollars(useCountUp(value, animate))}</span>;
}

/** The payment as a bar, cut in proportion. Decorative: always list the amounts as text too. */
export function SplitBar({ parts, animate = false, className = "" }: { parts: SplitPart[]; animate?: boolean; className?: string }) {
  return (
    <div aria-hidden className={`flex gap-1 ${animate ? "animate-split-bar" : ""} ${className}`}>
      {parts
        .filter((part) => part.amount > 0n)
        .map((part) => (
          <div
            key={part.key}
            style={{ flexGrow: Number(part.amount) }}
            className={`min-w-2 basis-0 rounded-sm ${splitRoles[part.role].bar} ${animate ? "animate-split-part" : ""}`}
          />
        ))}
    </div>
  );
}

/** Shows how one payment divides. With `animate`, a solid bar pulls apart into the shares. */
export function Split({ parts, animate = false }: { parts: SplitPart[]; animate?: boolean }) {
  return (
    <div>
      <SplitBar parts={parts} animate={animate} className="h-12" />
      <ul className="mt-3 divide-y divide-line">
        {parts.map((part) => (
          <li key={part.key} className="flex items-center gap-3 py-2.5">
            <Icon name={splitRoles[part.role].icon} className={splitRoles[part.role].text} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{part.name}</span>
              <span className="block text-sm text-muted">{splitRoles[part.role].label}</span>
            </span>
            <Amount value={part.amount} animate={animate} />
          </li>
        ))}
      </ul>
    </div>
  );
}
