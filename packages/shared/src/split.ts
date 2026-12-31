const BPS = 10_000n;

/**
 * Same arithmetic as `computeSplit` in the contract, for instant previews. The contract always
 * decides real payments; a gateway test checks that both give the same result.
 */
export function computeSplit(price: bigint, feeBps: number, shareBps: number, datasetsUsed: number) {
  const count = BigInt(datasetsUsed);
  const remaining = price - (price * BigInt(feeBps)) / BPS;
  const perDataset = (remaining * BigInt(shareBps)) / BPS / count;
  const providerAmount = (remaining * (BPS - BigInt(shareBps))) / BPS;
  return { providerAmount, perDataset, protocolAmount: price - providerAmount - perDataset * count };
}
