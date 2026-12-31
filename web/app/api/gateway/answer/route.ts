import { findPayment, hashQuery, type AnswerResponse } from "@dataroyalty/shared";
import { TransactionReceiptNotFoundError, type Hex } from "viem";
import { z } from "zod";
import { getGateway } from "@/lib/gateway/config";
import { loadDatasets } from "@/lib/gateway/datasets";
import { GatewayError, postRoute } from "@/lib/gateway/http";
import { generateAnswer } from "@/lib/gateway/model";

export const maxDuration = 60; // seconds; leaves room for the optional LLM and one retry

const hash = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/, "must be a 32-byte hex value")
  .transform((value) => value.toLowerCase() as Hex);

const inputSchema = z.object({
  queryHash: hash,
  txHash: hash,
  question: z.string().trim().min(3).max(500),
  salt: hash,
});

/** Returns the answer only if the chain shows that this exact question was paid for. */
export const POST = postRoute(inputSchema, 60, async ({ queryHash, txHash, question, salt }): Promise<AnswerResponse> => {
  const gateway = getGateway();
  const { client, deployment } = gateway;

  const receipt = await client.getTransactionReceipt({ hash: txHash }).catch((error: unknown) => {
    if (error instanceof TransactionReceiptNotFoundError) return undefined;
    throw error;
  });
  // A reverted transaction has no logs, so it can never contain a payment.
  const payment = receipt && findPayment(receipt.logs, deployment.registry, queryHash);
  if (!payment || payment.providerId !== BigInt(deployment.providerId)) {
    throw new GatewayError(402, "payment_not_found", "No payment for this question was found on the blockchain yet.");
  }

  // The paid hash commits to the question, the payer and the salt. This stops someone paying for
  // one question and asking another, or collecting an answer that somebody else paid for.
  if (hashQuery(question, payment.payer, salt) !== queryHash) {
    throw new GatewayError(403, "question_mismatch", "This payment was made for a different question.");
  }

  // Use the datasets that were actually paid, as recorded by the contract.
  const datasets = await loadDatasets(gateway, payment.datasets.map((paid) => Number(paid.datasetId)));
  if (datasets.length === 0) throw new Error(`No local data for the datasets paid in ${txHash}`);
  return {
    answer: await generateAnswer(question, datasets),
    sources: datasets.map(({ id, name, category }) => ({
      datasetId: id,
      name,
      category,
      amount: (payment.datasets.find((paid) => paid.datasetId === BigInt(id))?.amount ?? 0n).toString(),
    })),
  };
});
