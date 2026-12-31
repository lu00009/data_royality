import type { Hex } from "viem";
import { chain, chainName } from "@/lib/wagmi";

/** Blockchain details, kept out of the way for people who don't need them. */
export function TechnicalDetails({ txHash, rows = [] }: { txHash: Hex; rows?: [label: string, value: string][] }) {
  const explorer = chain.blockExplorers?.default;
  return (
    <details className="text-sm">
      <summary className="min-h-11 cursor-pointer py-3 font-medium">Technical details</summary>
      <dl className="space-y-2">
        {[["Network", chainName], ["Transaction", txHash], ...rows].map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted">{label}</dt>
            <dd className="font-mono break-all">{value}</dd>
          </div>
        ))}
      </dl>
      {explorer ? (
        <a className="mt-3 inline-block underline" href={`${explorer.url}/tx/${txHash}`} target="_blank" rel="noreferrer">
          View on {explorer.name}
        </a>
      ) : (
        <p className="mt-3 text-muted">This is a local test chain, so there is no public explorer page.</p>
      )}
    </details>
  );
}
