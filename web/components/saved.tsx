import type { ReactNode } from "react";
import type { Hex } from "viem";
import { Icon } from "./icon";
import { TechnicalDetails } from "./technical-details";

/** Confirms that something is on the blockchain. */
export function Saved({ txHash, children }: { txHash: Hex; children: ReactNode }) {
  return (
    <div className="mt-4">
      <p role="status" className="flex items-start gap-2 text-dataset">
        <Icon name="check" className="mt-0.5" />
        {children}
      </p>
      <TechnicalDetails txHash={txHash} />
    </div>
  );
}
