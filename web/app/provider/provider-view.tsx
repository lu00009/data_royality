"use client";

import { dollars } from "@dataroyalty/shared";
import { useState } from "react";
import { isAddressEqual, type Address } from "viem";
import { ActiveToggle } from "@/components/active-toggle";
import { Button } from "@/components/button";
import { Card, Working } from "@/components/card";
import { Earnings } from "@/components/earnings";
import { Notice } from "@/components/notice";
import { Saved } from "@/components/saved";
import { WalletGate } from "@/components/wallet-gate";
import { friendlyError } from "@/lib/errors";
import { useProviders, useRegistryWrite } from "@/lib/registry";
import { ModelForm, toUnits } from "./model-form";

export function ProviderView() {
  return (
    <WalletGate reason="Your wallet owns your model’s settings and receives what it earns.">
      {(address) => <Dashboard key={address} address={address} />}
    </WalletGate>
  );
}

type Provider = NonNullable<ReturnType<typeof useProviders>["data"]>[number];

function Dashboard({ address }: { address: Address }) {
  const { data: all, error } = useProviders();
  const mine = all?.filter((provider) => isAddressEqual(provider.owner, address)).reverse();
  return (
    <>
      <Earnings
        address={address}
        total={mine?.reduce((sum, provider) => sum + provider.totalEarned, 0n)}
        totalLabel="Earned by your models"
      />
      <Card title="My models">
        {error ? (
          <Notice kind="error">Your models can’t be loaded right now. Check your connection.</Notice>
        ) : !mine ? (
          <Working>Loading your models…</Working>
        ) : mine.length === 0 ? (
          <p className="text-muted">You haven’t registered a model with this wallet yet. Add your first one below.</p>
        ) : (
          <ul className="divide-y divide-line">
            {mine.map((provider) => (
              <ModelItem key={provider.id} provider={provider} />
            ))}
          </ul>
        )}
      </Card>
      <RegisterModel />
    </>
  );
}

function ModelItem({ provider }: { provider: Provider }) {
  const [editing, setEditing] = useState(false);
  const write = useRegistryWrite("updateProvider");
  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="font-semibold break-words">{provider.name}</h3>
          <p className="text-sm text-muted">
            {dollars(provider.pricePerQuery)} per question, {provider.contributorShareBps / 100}% to data contributors
          </p>
          <p className="text-sm text-muted">
            {Number(provider.queryCount)} paid {provider.queryCount === 1n ? "question" : "questions"}
          </p>
        </div>
        <span className="font-semibold tabular-nums">{dollars(provider.totalEarned)}</span>
      </div>
      <ActiveToggle
        id={provider.id}
        name={provider.name}
        active={provider.active}
        functionName="setProviderActive"
        offText="Off, not taking questions"
      />
      <Button look="secondary" className="mt-3" aria-expanded={editing} onClick={() => setEditing(!editing)}>
        {editing ? "Close settings" : `Edit ${provider.name}`}
      </Button>
      {editing && (
        <div className="mt-4">
          <ModelForm
            idPrefix={`model-${provider.id}`}
            initial={{
              price: dollars(provider.pricePerQuery).replace(/[$,]/g, ""),
              sharePercent: provider.contributorShareBps / 100,
              signer: provider.gatewaySigner,
            }}
            modelName={provider.name}
            submitLabel="Save changes"
            pending={write.isPending}
            onSubmit={(values) =>
              write.mutate([provider.id, toUnits(values.price)!, Math.round(values.sharePercent * 100), values.signer as Address])
            }
          />
          <p className="mt-3 text-sm text-muted">
            If you change the price or signing address, anyone holding an unpaid price will need a new one.
          </p>
          <div className="mt-4 empty:hidden">
            {write.error && <Notice kind="error">{friendlyError(write.error)}</Notice>}
          </div>
          {write.data && !write.isPending && <Saved txHash={write.data}>Saved permanently.</Saved>}
        </div>
      )}
    </li>
  );
}

function RegisterModel() {
  const write = useRegistryWrite("registerProvider");
  const [formKey, setFormKey] = useState(0);
  return (
    <Card title="Register a model">
      <ModelForm
        key={formKey}
        idPrefix="new-model"
        initial={{ name: "", price: "1.00", sharePercent: 40, signer: "" }}
        submitLabel="Register model"
        pending={write.isPending}
        onSubmit={(values) =>
          write.mutate(
            [values.name!.trim(), values.signer as Address, toUnits(values.price)!, Math.round(values.sharePercent * 100)],
            { onSuccess: () => setFormKey((key) => key + 1) },
          )
        }
      />
      <div className="mt-4 empty:hidden">{write.error && <Notice kind="error">{friendlyError(write.error)}</Notice>}</div>
      {write.data && !write.isPending && <Saved txHash={write.data}>Saved permanently. Your model is registered.</Saved>}
      <p className="mt-4 text-sm text-muted">
        To take questions, your own server signs prices with the signing key. In this demo, the Ask page only uses
        OpenModel.
      </p>
    </Card>
  );
}
