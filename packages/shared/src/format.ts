import { formatUnits } from "viem";

/** Formats stablecoin units as dollars, with 2 to 6 decimals. */
export function dollars(amount: bigint): string {
  const [whole = "0", fraction = ""] = formatUnits(amount, 6).split(".");
  return `$${BigInt(whole).toLocaleString("en-US")}.${fraction.padEnd(2, "0")}`;
}
