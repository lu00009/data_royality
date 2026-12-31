"use client";

import { dollars } from "@dataroyalty/shared";
import type { Address } from "viem";
import { useReadContract } from "wagmi";
import { friendlyError } from "@/lib/errors";
import { LIVE, useRegistryWrite } from "@/lib/registry";
import { registry } from "@/lib/wagmi";
import { Button } from "./button";
import { Card } from "./card";
import { Notice } from "./notice";
import { Saved } from "./saved";

/** What this wallet can withdraw, next to what it has earned in total. */
export function Earnings({ address, total, totalLabel }: { address: Address; total?: bigint; totalLabel?: string }) {
  const balance = useReadContract({ ...registry, functionName: "balances", args: [address], query: LIVE });
  const write = useRegistryWrite("withdraw");
  return (
    <Card title="Earnings">
      <dl className="grid grid-cols-2 items-end gap-4">
        <div>
          <dt className="text-sm text-muted">Ready to withdraw</dt>
          <dd className="text-3xl font-bold tabular-nums" data-testid="ready">
            {balance.data === undefined ? "…" : dollars(balance.data)}
          </dd>
        </div>
        {totalLabel && (
          <div>
            <dt className="text-sm text-muted">{totalLabel}</dt>
            <dd className="text-3xl font-bold tabular-nums" data-testid="total">
              {total === undefined ? "…" : dollars(total)}
            </dd>
          </div>
        )}
      </dl>
      <Button className="mt-4" disabled={!balance.data || write.isPending} onClick={() => write.mutate([])}>
        {write.isPending ? "Withdrawing… check MetaMask" : "Withdraw to my wallet"}
      </Button>
      <p className="mt-2 text-sm text-muted">Withdraws everything this wallet has earned on DataRoyalty, in any role.</p>
      <div className="mt-4 empty:hidden">
        {balance.error && <Notice kind="error">Your earnings can’t be loaded right now. They are safe on the blockchain.</Notice>}
        {write.error && <Notice kind="error">{friendlyError(write.error)}</Notice>}
      </div>
      {write.data && !write.isPending && <Saved txHash={write.data}>Your earnings are in your wallet.</Saved>}
    </Card>
  );
}
