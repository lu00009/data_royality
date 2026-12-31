import type { Address, Chain } from "viem";
import { baseSepolia, foundry } from "viem/chains";
import deployments from "./deployments.json" with { type: "json" };

/** Where the contracts live on one chain. Written by scripts/seed-demo.ts. */
export type Deployment = {
  mockUsdc: Address;
  registry: Address;
  /** Block to start reading events from. */
  deployBlock: number;
  /** On-chain id of the provider that this repo's gateway signs for. */
  providerId: number;
  /** On-chain dataset id of each file in /gateway-data. */
  datasetFiles: Record<string, number>;
};

const chains: Record<number, Chain> = { [foundry.id]: foundry, [baseSepolia.id]: baseSepolia };

export function getChain(chainId: number): Chain {
  const chain = chains[chainId];
  if (!chain) throw new Error(`Unsupported chain ${chainId}. Use 31337 (Anvil) or 84532 (Base Sepolia).`);
  return chain;
}

export function getDeployment(chainId: number): Deployment {
  const deployment = (deployments as unknown as Record<string, Deployment>)[chainId];
  if (!deployment) throw new Error(`No deployment recorded for chain ${chainId}. Run \`pnpm seed\` first.`);
  return deployment;
}
