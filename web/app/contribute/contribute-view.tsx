"use client";

import { dollars } from "@dataroyalty/shared";
import { isAddressEqual, type Address } from "viem";
import { ActiveToggle } from "@/components/active-toggle";
import { Card, Working } from "@/components/card";
import { Earnings } from "@/components/earnings";
import { Notice } from "@/components/notice";
import { WalletGate } from "@/components/wallet-gate";
import { useDatasets } from "@/lib/registry";
import { RegisterDataset } from "./register-dataset";

export function ContributeView() {
  return (
    <WalletGate reason="Your wallet owns your datasets and receives what they earn.">
      {(address) => <Dashboard key={address} address={address} />}
    </WalletGate>
  );
}

function Dashboard({ address }: { address: Address }) {
  const { data: all, error } = useDatasets();
  const mine = all?.filter((dataset) => isAddressEqual(dataset.owner, address)).reverse();
  return (
    <>
      <Earnings
        address={address}
        total={mine?.reduce((sum, dataset) => sum + dataset.totalEarned, 0n)}
        totalLabel="Earned by your datasets"
      />
      <Card title="My datasets">
        {error ? (
          <Notice kind="error">Your datasets can’t be loaded right now. Check your connection.</Notice>
        ) : !mine ? (
          <Working>Loading your datasets…</Working>
        ) : mine.length === 0 ? (
          <p className="text-muted">You haven’t registered a dataset with this wallet yet. Add your first one below.</p>
        ) : (
          <ul className="divide-y divide-line">
            {mine.map((dataset) => (
              <li key={dataset.id} className="py-4 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h3 className="font-semibold break-words">{dataset.name}</h3>
                    <p className="text-sm break-words text-muted">
                      {dataset.category}, used {Number(dataset.timesUsed)} {dataset.timesUsed === 1n ? "time" : "times"}
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums">{dollars(dataset.totalEarned)}</span>
                </div>
                <ActiveToggle
                  id={dataset.id}
                  name={dataset.name}
                  active={dataset.active}
                  functionName="setDatasetActive"
                  offText="Off for new questions"
                />
              </li>
            ))}
          </ul>
        )}
      </Card>
      <RegisterDataset existing={all} />
    </>
  );
}
