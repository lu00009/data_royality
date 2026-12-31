// Gateway tests against a running Anvil chain and app. See README.md.
import assert from "node:assert/strict";
import { test } from "node:test";
import { computeSplit, quoteFromJson, registryAbi, type QuoteResponse } from "@dataroyalty/shared";
import { BaseError, ContractFunctionRevertedError, zeroHash } from "viem";
import { approve, deployment, pay, post, requestAnswer, requestQuote } from "./client";
import { accounts, confirm, publicClient, walletFor } from "./lib";

const QUESTION = "Which soup recipe suits a patient with high blood pressure?";
const registry = { address: deployment.registry, abi: registryAbi } as const;
const recipes = deployment.datasetFiles["home-recipes.json"]!;
const clinic = deployment.datasetFiles["clinic-notes.json"]!;

// Each test uses its own client address, so tests never share a rate limit.
let nextClient = 0;
const run = Date.now();
const newClient = () => ({ "x-forwarded-for": `test-${run}-${nextClient++}` });

async function quoteFor(question: string): Promise<QuoteResponse> {
  const { status, body } = await requestQuote(question, newClient());
  assert.equal(status, 200, JSON.stringify(body));
  return body;
}

test("a paid question is answered from exactly the datasets that were paid", async () => {
  const quoted = await quoteFor(QUESTION);
  assert.deepEqual([...quoted.datasetIds].sort(), [recipes, clinic].sort());
  assert.ok(!("answer" in quoted), "a quote must not contain the answer");

  await approve(BigInt(quoted.quote.price));
  const receipt = await pay(quoted);
  const { status, body } = await requestAnswer(QUESTION, quoted, receipt.transactionHash, newClient());
  assert.equal(status, 200);
  assert.match(body.answer, /soup/i);
  assert.deepEqual(body.sources.map((s) => s.datasetId), quoted.datasetIds);
  assert.deepEqual(body.sources.map((s) => s.amount), ["190000", "190000"]);
});

test("an unpaid question is never answered", async () => {
  const quoted = await quoteFor(QUESTION);
  const approvalHash = await approve(BigInt(quoted.quote.price));
  for (const txHash of [zeroHash, approvalHash]) {
    const { status, body } = await requestAnswer(QUESTION, quoted, txHash, newClient());
    assert.equal(status, 402);
    assert.ok(!("answer" in body));
  }
});

test("a payment cannot be used for another question or by someone who only sees the chain", async () => {
  const quoted = await quoteFor(QUESTION);
  const other = await quoteFor(QUESTION);
  await approve(BigInt(quoted.quote.price));
  const { transactionHash } = await pay(quoted);

  const changedQuestion = await requestAnswer("How do I terminate a contract?", quoted, transactionHash, newClient());
  assert.equal(changedQuestion.status, 403);
  const guessedSalt = await requestAnswer(QUESTION, { ...quoted, salt: zeroHash }, transactionHash, newClient());
  assert.equal(guessedSalt.status, 403);
  const unpaidQuote = await requestAnswer(QUESTION, other, transactionHash, newClient());
  assert.equal(unpaidQuote.status, 402);
});

test("the payer cannot change the price, the payer or the datasets", async () => {
  const quoted = await quoteFor(QUESTION);
  await approve(BigInt(quoted.quote.price));
  const quote = quoteFromJson(quoted.quote);
  const ids = quoted.datasetIds.map(BigInt);

  const attempt = async (error: string, changes: Partial<typeof quote>, datasetIds = ids) => {
    const call = walletFor("developer").simulateContract({
      ...registry,
      functionName: "payForQuery",
      args: [{ ...quote, ...changes }, quoted.signature, datasetIds],
    });
    await assert.rejects(call, (thrown: BaseError) => {
      const reverted = thrown.walk((e) => e instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError;
      assert.equal(reverted.data?.errorName, error);
      return true;
    });
  };
  await attempt("StalePrice", { price: 1n });
  await attempt("WrongPayer", { payer: accounts.chef.address });
  await attempt("WrongSigner", { expiry: quote.expiry + 1n });
  await attempt("DatasetIdsMismatch", {}, ids.slice(0, 1));
});

test("a quote lasts five minutes from now, even if the chain has been idle", async () => {
  await new Promise((resolve) => setTimeout(resolve, 3_000));
  const { quote } = await quoteFor(QUESTION);
  const secondsLeft = Number(quote.expiry) - Date.now() / 1000;
  assert.ok(secondsLeft > 298, `only ${secondsLeft} seconds left`);
});

test("the split preview in the browser matches the contract", async () => {
  const cases: [bigint, number, number, number][] = [
    [1_000_000n, 500, 4_000, 2],
    [1_000_001n, 500, 4_000, 3],
    [1n, 500, 9_000, 10],
    [123_456_789n, 333, 1_234, 7],
    [999_999n, 0, 1_000, 1],
  ];
  for (const [price, fee, share, count] of cases) {
    const onChain = await publicClient.readContract({
      ...registry,
      functionName: "computeSplit",
      args: [price, BigInt(fee), BigInt(share), BigInt(count)],
    });
    const local = computeSplit(price, fee, share, count);
    assert.deepEqual([local.providerAmount, local.perDataset, local.protocolAmount], [...onChain]);
  }
});

test("a question that no dataset covers gets no quote", async () => {
  const { status, body } = await requestQuote("Who won the football match?", newClient());
  assert.equal(status, 422);
  assert.equal(body.error.code, "no_matching_dataset");
});

test("a deactivated dataset is left out of new quotes", async () => {
  const setActive = async (active: boolean) =>
    confirm(await walletFor("chef").writeContract({ ...registry, functionName: "setDatasetActive", args: [BigInt(recipes), active] }));
  await setActive(false);
  try {
    assert.deepEqual((await quoteFor(QUESTION)).datasetIds, [clinic]);
  } finally {
    await setActive(true);
  }
});

test("bad input is rejected", async () => {
  const payer = accounts.developer.address;
  for (const body of [undefined, {}, { question: "hi", payer }, { question: QUESTION, payer: "0x123" }, { question: "x".repeat(501), payer }]) {
    assert.equal((await post("quote", body, newClient())).status, 400);
  }
  assert.equal((await post("answer", { queryHash: "0x12", txHash: zeroHash }, newClient())).status, 400);
});

test("both routes are rate limited", async () => {
  const client = newClient();
  const statusAfter = async (route: "quote" | "answer", requests: number) => {
    let status = 0;
    for (let i = 0; i < requests; i++) ({ status } = await post(route, {}, client));
    return status;
  };
  assert.equal(await statusAfter("quote", 20), 400);
  assert.equal(await statusAfter("quote", 1), 429);
  assert.equal(await statusAfter("answer", 60), 400);
  assert.equal(await statusAfter("answer", 1), 429);
});
