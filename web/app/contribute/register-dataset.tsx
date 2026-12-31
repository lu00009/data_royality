"use client";

import { useState, type FormEvent } from "react";
import { keccak256, stringToHex, type Hex } from "viem";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { SelectField, TextField } from "@/components/field";
import { Notice } from "@/components/notice";
import { Saved } from "@/components/saved";
import { friendlyError } from "@/lib/errors";
import { useRegistryWrite } from "@/lib/registry";

const LICENSES = [
  { id: "CC-BY-4.0", label: "Credit me (CC BY 4.0)" },
  { id: "CC-BY-SA-4.0", label: "Credit me, share alike (CC BY-SA 4.0)" },
  { id: "CC-BY-NC-4.0", label: "Credit me, non-commercial (CC BY-NC 4.0)" },
];
const MAX_FILE_BYTES = 20 * 1024 * 1024; // hashing larger files would freeze a phone

type FileState = { name: string; hash: Hex } | { problem: string };

/** The hash is computed here, in the browser. The file itself is never uploaded. */
async function readFile(file: File): Promise<FileState> {
  if (file.size === 0) return { problem: "This file is empty. Choose another one." };
  if (file.size > MAX_FILE_BYTES) return { problem: "This file is over 20 MB. Choose a smaller one." };
  try {
    return { name: file.name, hash: keccak256(new Uint8Array(await file.arrayBuffer())) };
  } catch {
    return { problem: "This file can’t be read. Choose it again." };
  }
}

export function RegisterDataset({ existing }: { existing?: readonly { contentHash: Hex; name: string }[] }) {
  const write = useRegistryWrite("registerDataset");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [license, setLicense] = useState(LICENSES[0]!.id);
  const [file, setFile] = useState<FileState>();
  const [formKey, setFormKey] = useState(0); // a new key clears the file input

  const hash = file && "hash" in file ? file.hash : undefined;
  const duplicate = !write.isPending && existing?.find((dataset) => dataset.contentHash === hash);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!hash) return;
    write.mutate([name.trim(), category.trim().toLowerCase(), hash, keccak256(stringToHex(license))], {
      onSuccess: () => {
        setName("");
        setCategory("");
        setFile(undefined);
        setFormKey((key) => key + 1);
      },
    });
  };

  return (
    <Card title="Register a dataset">
      <form key={formKey} onSubmit={submit} className="space-y-4">
        <TextField id="dataset-name" label="Name" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <TextField
          id="dataset-category"
          label="Category"
          required
          maxLength={30}
          list="categories"
          placeholder="For example, cooking"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        />
        <datalist id="categories">
          <option value="cooking" />
          <option value="medical" />
          <option value="legal" />
        </datalist>
        <SelectField id="dataset-license" label="Licence" value={license} onChange={(e) => setLicense(e.target.value)}>
          {LICENSES.map(({ id, label }) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </SelectField>
        <TextField
          id="dataset-file"
          label="File"
          type="file"
          required
          hint="Your file stays on this device. Only its fingerprint, name, category and licence become public."
          onChange={async (e) => setFile(e.target.files?.[0] && (await readFile(e.target.files[0])))}
        />
        {file && "problem" in file && <Notice kind="error">{file.problem}</Notice>}
        {hash && (
          <p className="text-sm break-all text-muted">
            Fingerprint: <span className="font-mono">{hash}</span>
          </p>
        )}
        {duplicate && (
          <Notice kind="info">This exact file is already registered as “{duplicate.name}”. You can still register it again.</Notice>
        )}
        <Button type="submit" disabled={write.isPending || !hash || !name.trim() || !category.trim()}>
          {write.isPending ? "Saving… check MetaMask" : "Register dataset"}
        </Button>
      </form>
      <div className="mt-4 empty:hidden">{write.error && <Notice kind="error">{friendlyError(write.error)}</Notice>}</div>
      {write.data && !write.isPending && <Saved txHash={write.data}>Saved permanently. Your dataset is registered.</Saved>}
      <p className="mt-4 text-sm text-muted">
        Registering doesn’t earn anything by itself. You earn when a model provider adds your data and declares that it
        used it. In this demo, OpenModel only uses its three built-in datasets.
      </p>
    </Card>
  );
}
