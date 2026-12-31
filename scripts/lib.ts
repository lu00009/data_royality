import { dollars, findPayment, getChain, type Payment } from "@dataroyalty/shared";
import {
  createPublicClient,
  concat,
  createWalletClient,
  http,
  keccak256,
  publicActions,
  stringToHex,
  toHex,
  type Address,
  type Hex,
  type Log,
} from "viem";
import { mnemonicToAccount, nonceManager, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";

export const APP_URL = process.env.APP_URL ?? "http://localhost:3000";

/** 31337 (Anvil) unless CHAIN_ID says otherwise. */
export const chain = getChain(Number(process.env.CHAIN_ID ?? 31337));
export const isLocal = chain.id === 31337;
const transport = http(process.env.RPC_URL);

const roles = ["admin", "chef", "doctor", "lawyer", "provider", "developer", "gateway"] as const;
export type Role = (typeof roles)[number];

/**
 * The key for each demo role. On Anvil these are its public test accounts 0 to 6. On a public
 * testnet they are all derived from DEPLOYER_PRIVATE_KEY, so only that one has to be kept and
 * funded. Hashing goes one way: a leaked role key does not reveal the deployer's key.
 */
function keyFor(role: Role): Hex {
  if (isLocal) {
    const { privateKey } = mnemonicToAccount("test test test test test test test test test test test junk", {
      addressIndex: roles.indexOf(role),
    }).getHdKey();
    return toHex(privateKey!);
  }
  const deployerKey = process.env.DEPLOYER_PRIVATE_KEY;
  if (!deployerKey || !/^0x[0-9a-fA-F]{64}$/.test(deployerKey)) {
    throw new Error("DEPLOYER_PRIVATE_KEY is missing or malformed. Run `pnpm seed:base` to create one.");
  }
  if (role === "admin") return deployerKey as Hex;
  return keccak256(concat([deployerKey as Hex, stringToHex(`dataroyalty demo ${role}`)]));
}

export const keys = Object.fromEntries(roles.map((role) => [role, keyFor(role)])) as Record<Role, Hex>;

// The nonce manager counts transactions locally, because public nodes can lag behind each other.
export const accounts = Object.fromEntries(
  roles.map((role) => [role, privateKeyToAccount(keys[role], { nonceManager })]),
) as Record<Role, PrivateKeyAccount>;

export const publicClient = createPublicClient({ chain, transport });

export const walletFor = (role: Role) =>
  createWalletClient({ account: accounts[role], chain, transport }).extend(publicActions);

/** Waits for a transaction and fails loudly if it reverted. */
export async function confirm(hash: Hex) {
  const receipt = await publicClient.waitForTransactionReceipt({
    hash,
    // Extra blocks give every public node time to catch up before the next step.
    confirmations: isLocal ? 1 : 3,
  });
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
