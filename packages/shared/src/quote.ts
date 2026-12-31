import {
  encodeAbiParameters,
  encodePacked,
  keccak256,
  type Address,
  type Hex,
  type TypedDataDomain,
} from "viem";

/** Mirrors `DataRoyaltyRegistry.Quote`. Field order matters: it is part of the signed type. */
export const quoteTypes = {
  Quote: [
    { name: "providerId", type: "uint256" },
    { name: "payer", type: "address" },
    { name: "price", type: "uint256" },
    { name: "datasetIdsHash", type: "bytes32" },
    { name: "queryHash", type: "bytes32" },
    { name: "nonce", type: "uint256" },
    { name: "expiry", type: "uint64" },
  ],
} as const;

export type Quote = {
  providerId: bigint;
  payer: Address;
  price: bigint;
  datasetIdsHash: Hex;
  queryHash: Hex;
  nonce: bigint;
  expiry: bigint;
};

/** A quote as it travels over HTTP. JSON has no bigint, so numbers are decimal strings. */
export type QuoteJson = { [K in keyof Quote]: Quote[K] extends bigint ? string : Quote[K] };

export type QuoteResponse = {
  quote: QuoteJson;
  signature: Hex;
  datasetIds: number[];
  datasetNames: string[];
  /** Secret known only to the asker. Needed, with the question, to collect the paid answer. */
  salt: Hex;
};

export type AnswerResponse = {
  answer: string;
  /** Amounts are in token units (6 decimals), as decimal strings. */
  sources: { datasetId: number; name: string; category: string; amount: string }[];
};

/** Ties a signature to one chain and one registry, so a quote cannot be replayed elsewhere. */
export function quoteDomain(chainId: number, registry: Address): TypedDataDomain {
  return { name: "DataRoyalty", version: "1", chainId, verifyingContract: registry };
}

/** Same as `keccak256(abi.encodePacked(datasetIds))` in the contract. */
export function hashDatasetIds(datasetIds: readonly bigint[]): Hex {
  return keccak256(encodePacked(["uint256[]"], [datasetIds]));
}

/**
 * Commits to a question without publishing it. The hash goes on-chain; the random salt stops
 * others from guessing the question, and lets only the asker collect the answer.
 */
export function hashQuery(question: string, payer: Address, salt: Hex): Hex {
  return keccak256(
    encodeAbiParameters([{ type: "string" }, { type: "address" }, { type: "bytes32" }], [question, payer, salt]),
  );
}

export function quoteToJson(quote: Quote): QuoteJson {
  return {
    ...quote,
    providerId: quote.providerId.toString(),
    price: quote.price.toString(),
    nonce: quote.nonce.toString(),
    expiry: quote.expiry.toString(),
  };
}

export function quoteFromJson(json: QuoteJson): Quote {
  return {
    ...json,
    providerId: BigInt(json.providerId),
    price: BigInt(json.price),
    nonce: BigInt(json.nonce),
    expiry: BigInt(json.expiry),
  };
}
