import { getChain, getDeployment, mockUsdcAbi, registryAbi } from "@dataroyalty/shared";
import { createConfig, http, injected } from "wagmi";

export const chain = getChain(Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? 31337));
export const chainName = chain.id === 31337 ? "Anvil (local)" : chain.name;

const deployment = getDeployment(chain.id);
export const providerId = BigInt(deployment.providerId);

// chainId is included so that reads use the app's chain even if the wallet is on another one.
export const registry = { address: deployment.registry, abi: registryAbi, chainId: chain.id } as const;
export const usdc = { address: deployment.mockUsdc, abi: mockUsdcAbi, chainId: chain.id } as const;

export const config = createConfig({
  chains: [chain],
  connectors: [injected()],
  transports: { [chain.id]: http(process.env.NEXT_PUBLIC_RPC_URL) },
  ssr: true,
});
