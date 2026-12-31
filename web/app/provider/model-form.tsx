"use client";

import { computeSplit } from "@dataroyalty/shared";
import { useState, type FormEvent } from "react";
import { isAddress, parseUnits } from "viem";
import { useReadContract } from "wagmi";
import { Button } from "@/components/button";
import { TextField } from "@/components/field";
import { Split } from "@/components/split";
import { registry } from "@/lib/wagmi";

/** `name` is only set for new models: the contract does not allow renaming. */
export type ModelValues = { name?: string; price: string; sharePercent: number; signer: string };

/** Converts a dollar amount like "1.25" to token units. Returns undefined if it isn't valid. */
export function toUnits(price: string): bigint | undefined {
  if (!/^\d{1,9}(\.\d{1,6})?$/.test(price.trim())) return undefined;
  const units = parseUnits(price.trim(), 6);
  return units > 0n ? units : undefined;
}

export function ModelForm(props: {
  idPrefix: string;
  initial: ModelValues;
  submitLabel: string;
  /** Shown in the preview when the name can't be edited. */
  modelName?: string;
  pending: boolean;
  onSubmit: (values: ModelValues) => void;
}) {
  const { idPrefix } = props;
  const [values, setValues] = useState(props.initial);
  const set = (change: Partial<ModelValues>) => setValues((current) => ({ ...current, ...change }));

  const isNew = values.name !== undefined;
  const priceOk = toUnits(values.price) !== undefined;
  const signerOk = isAddress(values.signer);
  const ready = priceOk && signerOk && (!isNew || Boolean(values.name?.trim()));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready) props.onSubmit(values);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {isNew && (
        <TextField
          id={`${idPrefix}-name`}
          label="Model name"
          required
          maxLength={60}
          value={values.name}
          onChange={(e) => set({ name: e.target.value })}
        />
      )}
      <TextField
        id={`${idPrefix}-price`}
        label="Price per question, in dollars"
        inputMode="decimal"
        required
        value={values.price}
        aria-invalid={!priceOk}
        hint={priceOk ? undefined : "Enter an amount above zero, such as 1.00, with at most 6 decimals."}
        onChange={(e) => set({ price: e.target.value })}
      />
      <div>
        <label htmlFor={`${idPrefix}-share`} className="font-medium">
          Share for data contributors: {values.sharePercent}%
        </label>
        <input
          id={`${idPrefix}-share`}
          type="range"
          min={10}
          max={90}
          step={1}
          value={values.sharePercent}
          aria-valuetext={`${values.sharePercent}%`}
          onChange={(e) => set({ sharePercent: Number(e.target.value) })}
          className="mt-1 block h-11 w-full accent-dataset"
        />
        <SharePreview sharePercent={values.sharePercent} modelName={props.modelName ?? (values.name?.trim() || "Your model")} />
      </div>
      <TextField
        id={`${idPrefix}-signer`}
        label="Signing address"
        required
        spellCheck={false}
        autoComplete="off"
        placeholder="0x…"
        value={values.signer}
        aria-invalid={values.signer !== "" && !signerOk}
        hint={
          values.signer && !signerOk
            ? "This isn’t a valid address. It should start with 0x and have 42 characters."
            : "The address of the key your server signs prices with. Use a separate key, not your main wallet."
        }
        onChange={(e) => set({ signer: e.target.value.trim() })}
      />
      <Button type="submit" disabled={props.pending || !ready}>
        {props.pending ? "Saving… check MetaMask" : props.submitLabel}
      </Button>
    </form>
  );
}

/** Live preview of how a $1.00 question would divide at the chosen share. */
function SharePreview({ sharePercent, modelName }: { sharePercent: number; modelName: string }) {
  const feeBps = useReadContract({ ...registry, functionName: "protocolFeeBps" }).data;
  if (feeBps === undefined) return null;
  const split = computeSplit(1_000_000n, feeBps, Math.round(sharePercent * 100), 1);
  return (
    <div className="mt-2 rounded-lg bg-page p-3" data-testid="share-preview">
      <p className="mb-2 text-sm text-muted">How a $1.00 question would divide</p>
      <Split
        parts={[
          { key: "provider", name: modelName, role: "provider", amount: split.providerAmount },
          { key: "datasets", name: "Datasets used", role: "dataset", amount: split.perDataset },
          { key: "protocol", name: "DataRoyalty", role: "protocol", amount: split.protocolAmount },
        ]}
      />
    </div>
  );
}
