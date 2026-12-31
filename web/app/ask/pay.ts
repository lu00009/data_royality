import { findPayment, quoteFromJson, type Payment, type QuoteResponse } from "@dataroyalty/shared";
import type { Hex } from "viem";
import type { Config } from "wagmi";
import {
  getBalance,
  getPublicClient,
  readContract,
  simulateContract,
  waitForTransactionReceipt,
  writeContract,
} from "wagmi/actions";
import { FriendlyError, NO_ETH_MESSAGE } from "@/lib/errors";
import { pendingAnswer } from "@/lib/gateway-client";
import { chain, registry, usdc } from "@/lib/wagmi";

export type PayStep = "check" | "approve" | "pay" | "confirm";

/** Runs the wallet steps for a quote and returns the payment's transaction hash. */
export async function payQuote(config: Config, quoted: QuoteResponse, onStep: (step: PayStep) => void): Promise<Hex> {
  const quote = quoteFromJson(quoted.quote);
  const account = quote.payer;
  const readAllowance = () =>
    readContract(config, { ...usdc, functionName: "allowance", args: [account, registry.address] });

  onStep("check");
  const [ether, balance, paused, allowance] = await Promise.all([
    getBalance(config, { address: account, chainId: chain.id }),
    readContract(config, { ...usdc, functionName: "balanceOf", args: [account] }),
    readContract(config, { ...registry, functionName: "paused" }),
    readAllowance(),
  ]);
  // Checked here so that nobody approves an amount for a payment that would then fail.
  if (paused) throw new FriendlyError("Payments are paused right now. Your money has not moved.");
  if (ether.value === 0n) throw new FriendlyError(NO_ETH_MESSAGE);
  if (balance < quote.price) {
    throw new FriendlyError("You don't have enough test USDC. Use “Get test USDC”, then try again.");
  }

  if (allowance < quote.price) {
    onStep("approve");
    // Approve exactly this price, never an unlimited amount.
    const hash = await writeContract(config, {
      ...usdc,
      functionName: "approve",
      args: [registry.address, quote.price],
    });
    await waitForTransactionReceipt(config, { hash });
    // Public nodes can lag behind each other, so wait until the approval is visible.
    for (let i = 0; i < 10 && (await readAllowance()) < quote.price; i++) {
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }

  onStep("pay");
  // Simulating first turns a contract rejection into a clear message, before the wallet opens.
  const { request } = await simulateContract(config, {
    ...registry,
    account,
    functionName: "payForQuery",
    args: [quote, quoted.signature, quoted.datasetIds.map(BigInt)],
  });
  return writeContract(config, request);
}

/** Waits for a payment and reads the split from the contract's own events. */
export async function readPayment(
  config: Config,
  txHash: Hex,
  quoted: QuoteResponse,
): Promise<{ payment: Payment; txHash: Hex; blockNumber: bigint }> {
  const client = getPublicClient(config, { chainId: chain.id });
  if (!client) throw new Error(`No client configured for chain ${chain.id}`);
  const receipt = await client.waitForTransactionReceipt({ hash: txHash, timeout: 90_000 });
  if (receipt.status === "reverted") {
    pendingAnswer.clear();
    throw new FriendlyError("The payment didn't go through, and no test USDC was taken. Get a new price to try again.");
  }
  const payment = findPayment(receipt.logs, registry.address, quoted.quote.queryHash);
  if (!payment) throw new FriendlyError("This transaction doesn't contain your payment.");
  // If the wallet sped the transaction up, the receipt has a different hash than the one we sent.
  return { payment, txHash: receipt.transactionHash, blockNumber: receipt.blockNumber };
}
