import { findPayment, getChain, type Payment } from "@dataroyalty/shared";
import {
  createPublicClient,
  createWalletClient,
  formatUnits,
  http,
  publicActions,
  type Address,
  type Hex,
  type Log,
} from "viem";
import { mnemonicToAccount } from "viem/accounts";

export const APP_URL = process.env.APP_URL ?? "http://localhost:3000";

const chain = getChain(31337);
const transport = http(process.env.RPC_URL);

// Anvil's public test mnemonic. These accounts must never hold real funds.
const account = (addressIndex: number) =>
  mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex });

export const accounts = {
  admin: account(0),
  chef: account(1),
  doctor: account(2),
  lawyer: account(3),
  provider: account(4),
  developer: account(5),
  gateway: account(6),
};

export const publicClient = createPublicClient({ chain, transport });

export const walletFor = (name: keyof typeof accounts) =>
  createWalletClient({ account: accounts[name], chain, transport }).extend(publicActions);

/** Formats token units as dollars, with 2 to 6 decimals. */
export function dollars(amount: bigint): string {
  const [whole, fraction = ""] = formatUnits(amount, 6).split(".");
  return `$${whole}.${fraction.padEnd(2, "0")}`;
}

/** Waits for a transaction and fails loudly if it reverted. */
export async function confirm(hash: Hex) {
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`Transaction ${hash} reverted`);
  return receipt;
}

/** Reads the split from the on-chain events, checks that it adds up, and prints it. */
export function printSplit(logs: Log[], registry: Address, queryHash: Hex, names: Record<number, string>): Payment {
  const payment = findPayment(logs, registry, queryHash);
  if (!payment) throw new Error("No QueryPaid event found");
  const datasetTotal = payment.datasets.reduce((sum, dataset) => sum + dataset.amount, 0n);
  if (
    datasetTotal !== payment.contributorAmount ||
    payment.providerAmount + payment.contributorAmount + payment.protocolAmount !== payment.price
  ) {
    throw new Error("The split does not add up to the price");
  }
  console.log(`  Paid              ${dollars(payment.price)}`);
  console.log(`  Provider          ${dollars(payment.providerAmount)}`);
  for (const { datasetId, amount } of payment.datasets) {
    console.log(`  ${(names[Number(datasetId)] ?? `Dataset ${datasetId}`).padEnd(17)} ${dollars(amount)}`);
  }
  console.log(`  Protocol          ${dollars(payment.protocolAmount)}`);
  return payment;
}
