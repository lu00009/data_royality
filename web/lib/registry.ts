"use client";

import type { registryAbi } from "@dataroyalty/shared";
import { keepPreviousData, useMutation, useQueryClient } from "@tanstack/react-query";
import type { ContractFunctionArgs, ContractFunctionName } from "viem";
import { useConfig, useReadContract, useReadContracts } from "wagmi";
import { getPublicClient, simulateContract, writeContract, type SimulateContractParameters } from "wagmi/actions";
import { FriendlyError } from "./errors";
import { chain, registry } from "./wagmi";

/** Earnings change when other people pay, so refresh them while a page is open. */
export const LIVE = { refetchInterval: 10_000, placeholderData: keepPreviousData } as const;

const idsUpTo = (count: bigint | undefined) => Array.from({ length: Number(count ?? 0n) }, (_, i) => BigInt(i + 1));

/** Every registered dataset, oldest first. */
export function useDatasets() {
  const count = useReadContract({ ...registry, functionName: "datasetCount", query: LIVE });
  const list = useReadContracts({
    contracts: idsUpTo(count.data).map((id) => ({ ...registry, functionName: "getDataset", args: [id] }) as const),
    allowFailure: false,
    query: { ...LIVE, enabled: Boolean(count.data) },
  });
  return { data: count.data === 0n ? [] : list.data, error: count.error ?? list.error };
}

/** Every registered model provider, oldest first. */
export function useProviders() {
  const count = useReadContract({ ...registry, functionName: "providerCount", query: LIVE });
  const list = useReadContracts({
    contracts: idsUpTo(count.data).map((id) => ({ ...registry, functionName: "getProvider", args: [id] }) as const),
    allowFailure: false,
    query: { ...LIVE, enabled: Boolean(count.data) },
  });
  return { data: count.data === 0n ? [] : list.data, error: count.error ?? list.error };
}

type WriteName = ContractFunctionName<typeof registryAbi, "nonpayable">;

/** Sends one registry transaction, waits until it is saved, then refreshes what is on screen. */
export function useRegistryWrite<Name extends WriteName>(functionName: Name) {
  const config = useConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (args: ContractFunctionArgs<typeof registryAbi, "nonpayable", Name>) => {
      // Simulating first turns a contract rejection into a clear message, before the wallet opens.
      // The cast is safe: `args` is already checked against `functionName` by this signature.
      const call = { ...registry, functionName, args } as unknown as SimulateContractParameters;
      const { request } = await simulateContract(config, call);
      const hash = await writeContract(config, request as Parameters<typeof writeContract>[1]);
      const receipt = await getPublicClient(config, { chainId: chain.id })!.waitForTransactionReceipt({ hash });
      if (receipt.status === "reverted") throw new FriendlyError("This didn't go through, and nothing was changed.");
      await queryClient.invalidateQueries();
      return receipt.transactionHash;
    },
  });
}
