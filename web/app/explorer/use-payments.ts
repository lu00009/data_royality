"use client";

import { listPayments } from "@dataroyalty/shared";
import { keepPreviousData, useQueries } from "@tanstack/react-query";
import { useConfig, useReadContract, useReadContracts } from "wagmi";
import { getPublicClient } from "wagmi/actions";
import { chain, registry } from "@/lib/wagmi";

/**
 * The newest payments, straight from the contract's events. Public nodes only allow short event
 * searches, so instead of scanning, this asks the contract which blocks hold the payments and
 * fetches exactly those blocks.
 */
export function usePayments(limit: number) {
  const config = useConfig();
  const count = useReadContract({ ...registry, functionName: "queryCount", query: { refetchInterval: 3_000 } });

  const total = Number(count.data ?? 0n);
  const numbers = Array.from({ length: Math.min(limit, total) }, (_, i) => BigInt(total - i));
  const blocks = useReadContracts({
    contracts: numbers.map((number) => ({ ...registry, functionName: "queryBlocks", args: [number] }) as const),
    allowFailure: false,
    query: { enabled: total > 0, placeholderData: keepPreviousData },
  });

  const uniqueBlocks = [...new Set(blocks.data ?? [])];
  const pages = useQueries({
    queries: uniqueBlocks.map((blockNumber) => ({
      queryKey: ["payments", chain.id, registry.address, blockNumber.toString()],
      staleTime: Infinity, // a saved block never changes
      retry: 8,
      retryDelay: 1_500,
      queryFn: async () => {
        const client = getPublicClient(config, { chainId: chain.id })!;
        const [logs, block] = await Promise.all([
          client.getLogs({ address: registry.address, fromBlock: blockNumber, toBlock: blockNumber }),
          client.getBlock({ blockNumber }),
        ]);
        const payments = listPayments(logs, registry.address);
        // A node that is slightly behind returns nothing for a new block. Throwing makes it retry.
        if (payments.length === 0) throw new Error(`No payments found yet in block ${blockNumber}`);
        return payments.reverse().map((payment) => ({ ...payment, blockNumber, paidAt: Number(block.timestamp) }));
      },
    })),
  });

  return {
    total: count.data,
    payments: pages.flatMap((page) => page.data ?? []),
    loading: count.isLoading || blocks.isLoading || pages.some((page) => page.isLoading),
    failed: Boolean(count.error ?? blocks.error) || pages.some((page) => page.isError),
  };
}

export type ListedPayment = ReturnType<typeof usePayments>["payments"][number];
