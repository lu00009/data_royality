import type { AnswerResponse, QuoteResponse } from "@dataroyalty/shared";
import type { Hex } from "viem";
import { FriendlyError } from "./errors";

/** A question whose payment was sent. Enough to collect the answer, even after a page reload. */
export type PaidQuestion = { question: string; quoted: QuoteResponse; txHash: Hex };

async function post<T>(route: string, body: unknown): Promise<{ status: number; data: T }> {
  const response = await fetch(`/api/gateway/${route}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new FriendlyError("The gateway can't be reached. Check your connection and try again.");
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok && response.status !== 402) {
    throw new FriendlyError(data.error?.message ?? "The gateway had a problem. Please try again.");
  }
  return { status: response.status, data };
}

export async function requestQuote(question: string, payer: string): Promise<QuoteResponse> {
  return (await post<QuoteResponse>("quote", { question, payer })).data;
}

/** Collects a paid answer. The gateway's own node can be a few seconds behind, so this retries. */
export async function requestAnswer({ question, quoted, txHash }: PaidQuestion): Promise<AnswerResponse> {
  const body = { queryHash: quoted.quote.queryHash, txHash, question, salt: quoted.salt };
  for (let attempt = 0; attempt < 10; attempt++) {
    const { status, data } = await post<AnswerResponse>("answer", body);
    if (status !== 402) return data;
    await new Promise((resolve) => setTimeout(resolve, 1_500));
  }
  throw new FriendlyError("Your payment is saved, but the gateway hasn't seen it yet. Try again in a moment.");
}

const PENDING_KEY = "dataroyalty:paid-question";

/** Remembers a paid question, so closing the page never costs the user their answer. */
export const pendingAnswer = {
  save: (paid: PaidQuestion) => localStorage.setItem(PENDING_KEY, JSON.stringify(paid)),
  clear: () => localStorage.removeItem(PENDING_KEY),
  load(): PaidQuestion | null {
    try {
      return JSON.parse(localStorage.getItem(PENDING_KEY) ?? "null");
    } catch {
      return null;
    }
  },
};
