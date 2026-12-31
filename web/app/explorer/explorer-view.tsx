"use client";

import { dollars } from "@dataroyalty/shared";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/button";
import { Card, Working } from "@/components/card";
import { Icon } from "@/components/icon";
import { Notice } from "@/components/notice";
import { SplitBar, splitRoles, type SplitPart } from "@/components/split";
import { TechnicalDetails } from "@/components/technical-details";
import { useDatasets, useProviders } from "@/lib/registry";
import { usePayments, type ListedPayment } from "./use-payments";

const PAGE_SIZE = 10;

export function ExplorerView() {
  const datasets = useDatasets().data;
  const providers = useProviders().data;
  return (
    <>
      <p className="max-w-prose text-lg text-muted">
        This page reads the blockchain directly. Contributors can check here whether a model declared their data.
      </p>
      <div className="grid items-start gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Feed
          datasetName={(id) => datasets?.[Number(id) - 1]?.name ?? `Dataset ${id}`}
          providerName={(id) => providers?.[Number(id) - 1]?.name ?? `Model ${id}`}
        />
        <div className="space-y-5">
          <Leaderboard
            title="Top datasets"
            rows={datasets?.map((d) => ({ id: d.id, name: d.name, earned: d.totalEarned, uses: d.timesUsed, unit: "use" }))}
          />
          <Leaderboard
            title="Top models"
            rows={providers?.map((p) => ({ id: p.id, name: p.name, earned: p.totalEarned, uses: p.queryCount, unit: "question" }))}
          />
        </div>
      </div>
    </>
  );
}

type Names = { datasetName: (id: bigint) => string; providerName: (id: bigint) => string };

function Feed(names: Names) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const { total, payments, loading, failed } = usePayments(limit);
  return (
    <Card title="Live payments">
      <p className="mb-4 flex items-center gap-2 text-sm text-muted">
        <Icon name="clock" />
        {total === undefined ? "Connecting…" : `${total} paid ${total === 1n ? "question" : "questions"} so far. Updates every few seconds.`}
      </p>
      {failed && (
        <div className="mb-4">
          <Notice kind="error">Some payments can’t be loaded right now. They are still saved on the blockchain.</Notice>
        </div>
      )}
      {total === 0n && (
        <p>
          Nobody has paid for a question yet.{" "}
          <Link href="/ask" className="underline">
            Ask the first one
          </Link>
          .
        </p>
      )}
      <ul className="divide-y divide-line" data-testid="feed">
        {payments.map((payment) => (
          <FeedItem key={`${payment.txHash}-${payment.logIndex}`} payment={payment} {...names} />
        ))}
      </ul>
      {loading && <Working>Loading payments…</Working>}
      {total !== undefined && total > BigInt(limit) && !loading && (
        <Button look="secondary" className="mt-4" onClick={() => setLimit(limit + PAGE_SIZE)}>
          Show older payments
        </Button>
      )}
    </Card>
  );
}

function FeedItem({ payment, datasetName, providerName }: Names & { payment: ListedPayment }) {
  const parts: SplitPart[] = [
    { key: "provider", name: providerName(payment.providerId), role: "provider", amount: payment.providerAmount },
    ...payment.datasets.map(
      ({ datasetId, amount }): SplitPart => ({ key: `dataset-${datasetId}`, name: datasetName(datasetId), role: "dataset", amount }),
    ),
    { key: "protocol", name: "Protocol fee", role: "protocol", amount: payment.protocolAmount },
  ];
  return (
    <li className="animate-rise py-4 first:pt-0">
      <div className="mb-2 flex items-baseline justify-between gap-4">
        <strong className="text-lg tabular-nums">{dollars(payment.price)}</strong>
        <TimeAgo seconds={payment.paidAt} />
      </div>
      <SplitBar parts={parts} className="h-3" />
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5">
        {parts.map(({ key, name, role, amount }) => (
          <li key={key} className="flex max-w-full items-center gap-1.5 text-sm">
            <Icon name={splitRoles[role].icon} className={`size-4 ${splitRoles[role].text}`} />
            <span className="sr-only">{splitRoles[role].label}: </span>
            <span className="truncate">{name}</span>
            <span className="font-semibold tabular-nums">{dollars(amount)}</span>
          </li>
        ))}
      </ul>
      {payment.txHash && (
        <TechnicalDetails
          txHash={payment.txHash}
          rows={[
            ["Block", payment.blockNumber.toString()],
            ["Paid by", payment.payer],
            ["Question hash", payment.queryHash],
            ...payment.datasets.map(({ datasetId, owner }): [string, string] => [`Owner of ${datasetName(datasetId)}`, owner]),
          ]}
        />
      )}
    </li>
  );
}

function TimeAgo({ seconds }: { seconds: number }) {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() / 1000), 15_000);
    return () => clearInterval(timer);
  }, []);
  const age = Math.max(0, now - seconds);
  const format = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const text =
    age < 60 ? "just now"
    : age < 3_600 ? format.format(-Math.floor(age / 60), "minute")
    : age < 86_400 ? format.format(-Math.floor(age / 3_600), "hour")
    : format.format(-Math.floor(age / 86_400), "day");
  const date = new Date(seconds * 1000);
  return (
    <time dateTime={date.toISOString()} title={date.toLocaleString("en")} className="shrink-0 text-sm text-muted">
      {text}
    </time>
  );
}

type Row = { id: bigint; name: string; earned: bigint; uses: bigint; unit: string };

function Leaderboard({ title, rows }: { title: string; rows?: Row[] }) {
  const top = rows
    ?.filter((row) => row.earned > 0n)
    .sort((a, b) => (a.earned === b.earned ? Number(a.id - b.id) : a.earned > b.earned ? -1 : 1))
    .slice(0, 5);
  return (
    <Card title={title}>
      {!top ? (
        <Working>Loading…</Working>
      ) : top.length === 0 ? (
        <p className="text-muted">No earnings yet.</p>
      ) : (
        <ol className="space-y-3">
          {top.map(({ id, name, earned, uses, unit }, index) => (
            <li key={id} className="flex items-baseline gap-3">
              <span className="w-5 shrink-0 text-muted tabular-nums">{index + 1}.</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{name}</span>
                <span className="block text-sm text-muted">
                  {Number(uses)} {uses === 1n ? unit : `${unit}s`}
                </span>
              </span>
              <span className="font-semibold tabular-nums">{dollars(earned)}</span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
