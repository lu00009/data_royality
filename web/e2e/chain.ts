import {
  getDeployment,
  hashDatasetIds,
  mockUsdcAbi,
  quoteDomain,
  quoteTypes,
  registryAbi,
} from "@dataroyalty/shared";
import { createWalletClient, http, publicActions, toHex } from "viem";
import { foundry } from "viem/chains";
import { anvilAccount } from "./wallet";

const deployment = getDeployment(foundry.id);
const registry = { address: deployment.registry, abi: registryAbi } as const;
const usdc = { address: deployment.mockUsdc, abi: mockUsdcAbi } as const;
const GATEWAY_ACCOUNT = 6; // the seeded provider's quote signer

export async function lastDatasetId(): Promise<bigint> {
  const client = createWalletClient({ chain: foundry, transport: http() }).extend(publicActions);
  return client.readContract({ ...registry, functionName: "datasetCount" });
}

/** Pays OpenModel for one question that used `datasetIds`, without going through the app. */
export async function payFor(datasetIds: bigint[], payerIndex: number) {
  const account = anvilAccount(payerIndex);
  const client = createWalletClient({ account, chain: foundry, transport: http() }).extend(publicActions);
  const wait = async (hash: `0x${string}`) => {
    const { status } = await client.waitForTransactionReceipt({ hash });
    if (status !== "success") throw new Error(`Transaction ${hash} reverted`);
  };
  const { pricePerQuery: price } = await client.readContract({
    ...registry,
    functionName: "getProvider",
    args: [BigInt(deployment.providerId)],
  });
  await wait(await client.writeContract({ ...usdc, functionName: "faucet" }));
  await wait(await client.writeContract({ ...usdc, functionName: "approve", args: [registry.address, price] }));

  const random = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const quote = {
    providerId: BigInt(deployment.providerId),
    payer: account.address,
    price,
    datasetIdsHash: hashDatasetIds(datasetIds),
    queryHash: random,
    nonce: BigInt(random),
    expiry: BigInt(Math.floor(Date.now() / 1000) + 3_600),
  };
  const signature = await anvilAccount(GATEWAY_ACCOUNT).signTypedData({
    domain: quoteDomain(foundry.id, registry.address),
    types: quoteTypes,
    primaryType: "Quote",
    message: quote,
  });
  await wait(await client.writeContract({ ...registry, functionName: "payForQuery", args: [quote, signature, datasetIds] }));
}
