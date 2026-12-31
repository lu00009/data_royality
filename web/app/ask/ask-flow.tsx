"use client";

import { dollars, type AnswerResponse, type Payment, type QuoteResponse } from "@dataroyalty/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Hex } from "viem";
import { useConfig, useReadContract } from "wagmi";
import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { Notice } from "@/components/notice";
import { Split, type SplitPart } from "@/components/split";
import { TechnicalDetails } from "@/components/technical-details";
import { ConnectButton, FaucetButton, SwitchNetworkButton, useWallet } from "@/components/wallet";
import { friendlyError } from "@/lib/errors";
import { pendingAnswer, requestAnswer, requestQuote, type PaidQuestion } from "@/lib/gateway-client";
import { providerId, registry, usdc } from "@/lib/wagmi";
import { payQuote, readPayment, type PayStep } from "./pay";

const EXAMPLES = [
  "Which soup recipe suits a patient with high blood pressure?",
  "What is a fair termination clause for a contract?",
  "Give me an easy lentil recipe",
];

type Settled = { payment: Payment; txHash: Hex; blockNumber: bigint };

export function AskFlow() {
  const config = useConfig();
  const queryClient = useQueryClient();
  const { address, wrongNetwork } = useWallet();

  const [question, setQuestion] = useState("");
  const [quoted, setQuoted] = useState<QuoteResponse>();
  const [settled, setSettled] = useState<Settled>();
  const [answer, setAnswer] = useState<AnswerResponse>();
  const [busy, setBusy] = useState<"quote" | "answer" | PayStep>();
  const [error, setError] = useState<string>();
  // A question paid for in an earlier visit whose answer was never shown.
  const [unfinished, setUnfinished] = useState<PaidQuestion | null>(null);
  useEffect(() => setUnfinished(pendingAnswer.load()), []);
  // On a phone the Pay button is well below the result, so bring the split into view as it plays.
  const result = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (settled) result.current?.scrollIntoView({ block: "start" });
  }, [settled]);

  async function run(action: () => Promise<void>) {
    setError(undefined);
    try {
      await action();
    } catch (caught) {
      setError(friendlyError(caught));
      setUnfinished(pendingAnswer.load());
    } finally {
      setBusy(undefined);
    }
  }

  const getQuote = () =>
    run(async () => {
      if (!address) return;
      setBusy("quote");
      setQuoted(undefined);
      setQuoted(await requestQuote(question, address));
    });

  /** Shows the recorded split, then collects the answer. Safe to repeat for the same payment. */
  async function finish(paid: PaidQuestion) {
    setBusy("confirm");
    const result = await readPayment(config, paid.txHash, paid.quoted);
    setSettled(result);
    setBusy("answer");
    void queryClient.invalidateQueries(); // refresh the balance in the header
    setAnswer(await requestAnswer({ ...paid, txHash: result.txHash }));
    pendingAnswer.clear();
    setUnfinished(null);
  }

  const pay = () =>
    run(async () => {
      if (!quoted) return;
      const paid = { question, quoted, txHash: await payQuote(config, quoted, setBusy) };
      pendingAnswer.save(paid);
      setUnfinished(paid);
      await finish(paid);
    });

  const resume = () =>
    run(async () => {
      if (!unfinished) return;
      setQuestion(unfinished.question);
      setQuoted(unfinished.quoted);
      await finish(unfinished);
    });

  function reset() {
    setQuoted(undefined);
    setSettled(undefined);
    setAnswer(undefined);
    setError(undefined);
  }

  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-bold tracking-tight">Ask, pay, see who gets paid</h1>

      {unfinished && !settled && !busy && (
        <Notice kind="info">
          <p>You paid for “{unfinished.question}” but haven’t received the answer yet.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={resume}>Get my answer</Button>
            <Button
              look="secondary"
              onClick={() => {
                pendingAnswer.clear();
                setUnfinished(null);
              }}
            >
              Dismiss
            </Button>
          </div>
        </Notice>
      )}

      {quoted ? (
        <Card title="Your question">
          <p className="text-lg break-words">{question}</p>
          {!busy && (
            <Button
              look="secondary"
              className="mt-4"
              onClick={() => {
                reset();
                if (settled) setQuestion("");
              }}
            >
              {settled ? "Ask another question" : "Change question"}
            </Button>
          )}
        </Card>
      ) : (
        <QuestionForm
          question={question}
          setQuestion={setQuestion}
          loading={busy === "quote"}
          connected={Boolean(address)}
          onSubmit={getQuote}
        />
      )}

      {quoted && !settled && (
        <QuoteCard quoted={quoted} account={address} wrongNetwork={wrongNetwork} busy={busy} onPay={pay} onRenew={getQuote} />
      )}

      {error && <Notice kind="error">{error}</Notice>}

      {quoted && settled && (
        <div ref={result} className="scroll-mt-4 space-y-5">
          <Card title={`${dollars(settled.payment.price)} paid and split`}>
            <p className="mb-4 flex items-start gap-2 text-dataset">
              <Icon name="check" />
              Saved permanently. These amounts come from the contract’s public record.
            </p>
            <PaidSplit payment={settled.payment} quoted={quoted} />
            <TechnicalDetails
              txHash={settled.txHash}
              rows={[
                ["Block", settled.blockNumber.toString()],
                ["Question hash", quoted.quote.queryHash],
              ]}
            />
          </Card>
          <Card title="Answer">
            {answer ? (
              <AnswerView answer={answer} />
            ) : busy === "answer" ? (
              <Working>Getting your answer…</Working>
            ) : (
              <Button onClick={resume}>Try getting the answer again</Button>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="animate-rise rounded-xl border border-line bg-white p-4 sm:p-6">
      <h2 className="mb-3 text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Working({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="flex items-center gap-2 text-muted">
      <Icon name="clock" className="motion-safe:animate-pulse" />
      {children}
    </p>
  );
}

function QuestionForm(props: {
  question: string;
  setQuestion: (question: string) => void;
  loading: boolean;
  connected: boolean;
  onSubmit: () => void;
}) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    props.onSubmit();
  };
  return (
    <Card title="What do you want to know?">
      <form onSubmit={submit}>
        <label htmlFor="question" className="text-muted">
          This model answers from licensed cooking, medical and legal data.
        </label>
        <textarea
          id="question"
          required
          minLength={3}
          maxLength={500}
          rows={3}
          value={props.question}
          onChange={(event) => props.setQuestion(event.target.value)}
          className="mt-2 block w-full rounded-lg border border-ink/40 p-3 text-lg"
        />
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">Try:</span>
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => props.setQuestion(example)}
              className="min-h-11 rounded-lg border border-line px-3 text-left hover:border-ink"
            >
              {example}
            </button>
          ))}
        </div>
        {props.connected && (
          <Button type="submit" className="mt-5" disabled={props.loading || props.question.trim().length < 3}>
            {props.loading ? "Getting the price…" : "See the price"}
          </Button>
        )}
      </form>
      {!props.connected && (
        <div className="mt-5">
          <ConnectButton />
          <p className="mt-2 text-sm text-muted">Prices are made for one wallet, so connect yours first.</p>
        </div>
      )}
    </Card>
  );
}

function useSecondsLeft(expiry: string): number {
  const read = () => Math.max(0, Number(expiry) - Math.floor(Date.now() / 1000));
  const [seconds, setSeconds] = useState(read);
  useEffect(() => {
    setSeconds(read());
    const timer = setInterval(() => setSeconds(read()), 1_000);
    return () => clearInterval(timer);
  }, [expiry]);
  return seconds;
}

function QuoteCard(props: {
  quoted: QuoteResponse;
  account?: string;
  wrongNetwork: boolean;
  busy?: "quote" | "answer" | PayStep;
  onPay: () => void;
  onRenew: () => void;
}) {
  const { quoted, account, wrongNetwork, busy } = props;
  const price = BigInt(quoted.quote.price);
  const count = quoted.datasetIds.length;
  const secondsLeft = useSecondsLeft(quoted.quote.expiry);
  const otherAccount = account !== undefined && account !== quoted.quote.payer;
  const balance = useReadContract({ ...usdc, functionName: "balanceOf", args: [quoted.quote.payer] });

  return (
    <Card title="Price">
      <p className="text-lg">
        This query will use {count} {count === 1 ? "dataset" : "datasets"} and cost <strong>{dollars(price)}</strong>.
      </p>
      <h3 className="mt-5 mb-2 font-medium">Where your {dollars(price)} will go</h3>
      <SplitPreview quoted={quoted} />

      <div className="mt-5 space-y-4">
        {busy ? (
          <PayProgress step={busy} price={price} />
        ) : !account ? (
          <ConnectButton />
        ) : wrongNetwork ? (
          <SwitchNetworkButton />
        ) : secondsLeft === 0 || otherAccount ? (
          <>
            <Notice kind="info">
              {otherAccount ? "You switched accounts, and this price was made for the other one." : "This price has expired."}
            </Notice>
            <Button onClick={props.onRenew}>Get a new price</Button>
          </>
        ) : (
          <>
            {balance.data !== undefined && balance.data < price && (
              <Notice kind="info">
                <p className="mb-3">You need {dollars(price)} in test USDC to pay. It’s free play money.</p>
                <FaucetButton />
              </Notice>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button onClick={props.onPay} disabled={balance.data !== undefined && balance.data < price}>
                Pay {dollars(price)}
              </Button>
              <span className="flex items-center gap-1.5 text-sm text-muted tabular-nums">
                <Icon name="clock" />
                Price held for {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}
              </span>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

function PayProgress({ step, price }: { step: "quote" | "answer" | PayStep; price: bigint }) {
  if (step === "quote" || step === "check") return <Working>One moment…</Working>;
  const steps = [
    { id: "approve", active: `Allow DataRoyalty to use ${dollars(price)}. Confirm in MetaMask.`, done: "Amount allowed" },
    { id: "pay", active: `Pay ${dollars(price)}. Confirm in MetaMask.`, done: "Payment sent" },
    { id: "confirm", active: "Saving your payment permanently…", done: "Saved" },
  ];
  const current = steps.findIndex(({ id }) => id === step);
  return (
    <ol role="status" className="space-y-2">
      {steps.map(({ id, active, done }, index) => (
        <li key={id} className={`flex items-start gap-2 ${index > current ? "text-muted" : ""}`}>
          <Icon
            name={index < current ? "check" : index === current ? "clock" : "circle"}
            className={index < current ? "text-dataset" : index === current ? "motion-safe:animate-pulse" : ""}
          />
          <span className={index === current ? "font-medium" : ""}>{index < current ? done : active}</span>
        </li>
      ))}
    </ol>
  );
}

function useProvider() {
  return useReadContract({ ...registry, functionName: "getProvider", args: [providerId] }).data;
}

/** Asks the contract itself how it would split this payment under the current settings. */
function SplitPreview({ quoted }: { quoted: QuoteResponse }) {
  const provider = useProvider();
  const feeBps = useReadContract({ ...registry, functionName: "protocolFeeBps" }).data;
  const ready = provider !== undefined && feeBps !== undefined;
  const { data: split, error } = useReadContract({
    ...registry,
    functionName: "computeSplit",
    args: ready
      ? [BigInt(quoted.quote.price), BigInt(feeBps), BigInt(provider.contributorShareBps), BigInt(quoted.datasetIds.length)]
      : undefined,
    query: { enabled: ready },
  });
  if (error) return <p className="text-muted">The preview isn’t available right now. The price above is still correct.</p>;
  if (!split || !provider) return <Working>Working out the split…</Working>;
  const [providerAmount, perDataset, protocolAmount] = split;
  return (
    <Split
      parts={[
        { key: "provider", name: provider.name, role: "provider", amount: providerAmount },
        ...quoted.datasetIds.map((id, index): SplitPart => {
          return { key: `dataset-${id}`, name: quoted.datasetNames[index] ?? `Dataset ${id}`, role: "dataset", amount: perDataset };
        }),
        { key: "protocol", name: "DataRoyalty", role: "protocol", amount: protocolAmount },
      ]}
    />
  );
}

/** The split as the contract recorded it. */
function PaidSplit({ payment, quoted }: { payment: Payment; quoted: QuoteResponse }) {
  const provider = useProvider();
  return (
    <Split
      animate
      parts={[
        { key: "provider", name: provider?.name ?? "Model provider", role: "provider", amount: payment.providerAmount },
        ...payment.datasets.map(({ datasetId, amount }): SplitPart => {
          const name = quoted.datasetNames[quoted.datasetIds.indexOf(Number(datasetId))];
          return { key: `dataset-${datasetId}`, name: name ?? `Dataset ${datasetId}`, role: "dataset", amount };
        }),
        { key: "protocol", name: "DataRoyalty", role: "protocol", amount: payment.protocolAmount },
      ]}
    />
  );
}

function AnswerView({ answer }: { answer: AnswerResponse }) {
  return (
    <>
      <p className="text-lg whitespace-pre-line" data-testid="answer">
        {answer.answer}
      </p>
      <h3 className="mt-6 font-medium">Sources used</h3>
      <ul className="mt-2 space-y-1" data-testid="sources">
        {answer.sources.map((source) => (
          <li key={source.datasetId} className="flex items-center gap-2">
            <Icon name="data" className="text-dataset" />
            <span>
              {source.name} ({source.category}) earned {dollars(BigInt(source.amount))}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-muted">
        The model provider declares which datasets it used. The blockchain records that claim for anyone to check, but
        can’t prove it.
      </p>
    </>
  );
}
