import {
  hashDatasetIds,
  hashQuery,
  quoteDomain,
  quoteToJson,
  quoteTypes,
  registryAbi,
  type Quote,
  type QuoteResponse,
} from "@dataroyalty/shared";
import { bytesToBigInt, getAddress, isAddress, isAddressEqual, toHex } from "viem";
import { z } from "zod";
import { getGateway } from "@/lib/gateway/config";
import { matchDatasets } from "@/lib/gateway/datasets";
import { GatewayError, postRoute } from "@/lib/gateway/http";

const QUOTE_LIFETIME_SECONDS = 5n * 60n;

const inputSchema = z.object({
  question: z.string().trim().min(3).max(500),
  payer: z
    .string()
    .refine((value) => isAddress(value, { strict: false }), "must be a wallet address")
    .transform((value) => getAddress(value)),
});

const randomBytes = () => crypto.getRandomValues(new Uint8Array(32));

/** Picks the datasets, then signs an offer that only `payer` can pay. Never returns the answer. */
export const POST = postRoute(inputSchema, 20, async ({ question, payer }): Promise<QuoteResponse> => {
  const gateway = getGateway();
  const { chainId, client, deployment, signer } = gateway;

  const [datasets, provider, paused, block] = await Promise.all([
    matchDatasets(gateway, question),
    client.readContract({
      address: deployment.registry,
      abi: registryAbi,
      functionName: "getProvider",
      args: [BigInt(deployment.providerId)],
    }),
    client.readContract({ address: deployment.registry, abi: registryAbi, functionName: "paused" }),
    client.getBlock(),
  ]);

  if (paused) throw new GatewayError(503, "paused", "Payments are paused right now. Please try again later.");
  if (!provider.active) throw new GatewayError(503, "provider_inactive", "This model is not taking questions right now.");
  if (!isAddressEqual(provider.gatewaySigner, signer.address)) {
    throw new Error(`GATEWAY_PRIVATE_KEY belongs to ${signer.address}, but the provider's signer is ${provider.gatewaySigner}`);
  }
  if (datasets.length === 0) {
    throw new GatewayError(422, "no_matching_dataset", "No licensed dataset covers this question, so there is nothing to pay for. Try asking about cooking, health or contracts.");
  }

  // The contract compares expiry with chain time. An idle local chain reports the time of its last
  // block, which can be hours old, so use whichever clock is ahead.
  const serverTime = BigInt(Math.floor(Date.now() / 1000));
  const now = block.timestamp > serverTime ? block.timestamp : serverTime;

  const datasetIds = datasets.map((dataset) => dataset.id);
  const salt = toHex(randomBytes());
  const quote: Quote = {
    providerId: provider.id,
    payer,
    price: provider.pricePerQuery,
    datasetIdsHash: hashDatasetIds(datasetIds.map(BigInt)),
    queryHash: hashQuery(question, payer, salt),
    nonce: bytesToBigInt(randomBytes()), // random, so no counter has to be stored
    expiry: now + QUOTE_LIFETIME_SECONDS,
  };
  const signature = await signer.signTypedData({
    domain: quoteDomain(chainId, deployment.registry),
    types: quoteTypes,
    primaryType: "Quote",
    message: quote,
  });

  return { quote: quoteToJson(quote), signature, datasetIds, datasetNames: datasets.map((d) => d.name), salt };
});
