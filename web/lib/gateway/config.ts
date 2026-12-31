import "server-only";
import { getChain, getDeployment } from "@dataroyalty/shared";
import { createPublicClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

/** Reads the environment on each call, so a missing setting fails a request and not the build. */
export function getGateway() {
  const key = process.env.GATEWAY_PRIVATE_KEY;
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) {
    throw new Error("GATEWAY_PRIVATE_KEY is missing or malformed. See web/.env.example.");
  }
  const chainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? 31337);
  return {
    chainId,
    deployment: getDeployment(chainId),
    signer: privateKeyToAccount(key as Hex),
    client: createPublicClient({ chain: getChain(chainId), transport: http(process.env.RPC_URL) }),
  };
}

export type Gateway = ReturnType<typeof getGateway>;
