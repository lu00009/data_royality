// The same quote -> pay -> answer steps that the browser performs, for scripts and tests.
import {
  getDeployment,
  mockUsdcAbi,
  quoteFromJson,
  registryAbi,
  type AnswerResponse,
  type QuoteResponse,
} from "@dataroyalty/shared";
import type { Hex } from "viem";
import { APP_URL, chain, confirm, walletFor } from "./lib";

export const deployment = getDeployment(chain.id);
const usdc = { address: deployment.mockUsdc, abi: mockUsdcAbi } as const;
const developer = walletFor("developer");

export type GatewayFailure = { error: { code: string; message: string } };

export async function post<T>(route: "quote" | "answer", body: unknown, headers: Record<string, string> = {}) {
  const response = await fetch(`${APP_URL}/api/gateway/${route}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new Error(`The app is not running at ${APP_URL}. Start it with \`pnpm dev\`.`);
  });
  return { status: response.status, body: (await response.json()) as T & GatewayFailure };
}

export const requestQuote = (question: string, headers?: Record<string, string>) =>
  post<QuoteResponse>("quote", { question, payer: developer.account.address }, headers);

export const requestAnswer = (
  question: string,
  quoted: QuoteResponse,
  txHash: Hex,
  headers?: Record<string, string>,
) => post<AnswerResponse>("answer", { queryHash: quoted.quote.queryHash, txHash, question, salt: quoted.salt }, headers);

/** Makes sure the developer can pay `price`, and returns the approval's transaction hash. */
export async function approve(price: bigint): Promise<Hex> {
  const balance = await developer.readContract({ ...usdc, functionName: "balanceOf", args: [developer.account.address] });
  if (balance < price) await confirm(await developer.writeContract({ ...usdc, functionName: "faucet" }));
  const hash = await developer.writeContract({ ...usdc, functionName: "approve", args: [deployment.registry, price] });
  await confirm(hash);
  return hash;
}

export async function pay({ quote, signature, datasetIds }: QuoteResponse) {
  const hash = await developer.writeContract({
    address: deployment.registry,
    abi: registryAbi,
    functionName: "payForQuery",
    args: [quoteFromJson(quote), signature, datasetIds.map(BigInt)],
  });
  return confirm(hash);
}
