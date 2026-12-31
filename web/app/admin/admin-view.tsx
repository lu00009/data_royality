"use client";

import { useState, type FormEvent } from "react";
import { isAddressEqual, zeroHash, type Address } from "viem";
import { useReadContract } from "wagmi";
import { Button } from "@/components/button";
import { Card, Working } from "@/components/card";
import { Earnings } from "@/components/earnings";
import { TextField } from "@/components/field";
import { Icon } from "@/components/icon";
import { Notice } from "@/components/notice";
import { Saved } from "@/components/saved";
import { WalletGate } from "@/components/wallet-gate";
import { friendlyError } from "@/lib/errors";
import { LIVE, useRegistryWrite } from "@/lib/registry";
import { registry } from "@/lib/wagmi";

const MAX_FEE_BPS = 500;
const ADMIN_ROLE = zeroHash; // OpenZeppelin's DEFAULT_ADMIN_ROLE

export function AdminView() {
  const feeBps = useReadContract({ ...registry, functionName: "protocolFeeBps", query: LIVE }).data;
  const paused = useReadContract({ ...registry, functionName: "paused", query: LIVE }).data;
  return (
    <>
      <Card title="Current settings">
        {feeBps === undefined || paused === undefined ? (
          <Working>Loading settings…</Working>
        ) : (
          <ul className="space-y-2" data-testid="settings">
            <li className="flex items-center gap-2">
              <Icon name="protocol" className="text-protocol" />
              Protocol fee: {feeBps / 100}% of each payment
            </li>
            <li className="flex items-center gap-2">
              <Icon name={paused ? "alert" : "check"} className={paused ? "text-danger" : "text-dataset"} />
              {paused ? "Payments are paused" : "Payments are on"}
            </li>
          </ul>
        )}
        <p className="mt-4 text-sm text-muted">
          The admin can set the fee, up to 5%, and pause new payments. The admin can’t block withdrawals, move anyone’s
          money, or change past payments.
        </p>
      </Card>
      <WalletGate reason="Connect the admin account to change these settings.">
        {(address) => <Controls key={address} address={address} feeBps={feeBps} paused={paused} />}
      </WalletGate>
    </>
  );
}

function Controls({ address, feeBps, paused }: { address: Address; feeBps?: number; paused?: boolean }) {
  const isAdmin = useReadContract({ ...registry, functionName: "hasRole", args: [ADMIN_ROLE, address] }).data;
  const treasury = useReadContract({ ...registry, functionName: "treasury" }).data;
  return (
    <>
      {treasury && isAddressEqual(treasury, address) && <Earnings address={address} />}
      {isAdmin === false && <Notice kind="info">This wallet isn’t the admin, so it can’t change these settings.</Notice>}
      {isAdmin && feeBps !== undefined && <FeeForm feeBps={feeBps} />}
      {isAdmin && paused !== undefined && <PauseControl paused={paused} />}
    </>
  );
}

function FeeForm({ feeBps }: { feeBps: number }) {
  const write = useRegistryWrite("setProtocolFee");
  const [percent, setPercent] = useState(String(feeBps / 100));
  const newBps = /^\d(\.\d{1,2})?$/.test(percent.trim()) ? Math.round(Number(percent) * 100) : undefined;
  const valid = newBps !== undefined && newBps <= MAX_FEE_BPS;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (valid) write.mutate([newBps]);
  };
  return (
    <Card title="Change the fee">
      <form onSubmit={submit} className="space-y-4">
        <TextField
          id="fee"
          label="Protocol fee, in percent"
          inputMode="decimal"
          required
          value={percent}
          aria-invalid={!valid}
          hint={
            valid
              ? "Applies to every payment from now on, including prices already given. Nobody pays more: only the split changes."
              : "Enter a number from 0 to 5, with at most 2 decimals."
          }
          onChange={(event) => setPercent(event.target.value)}
        />
        <Button type="submit" disabled={!valid || newBps === feeBps || write.isPending}>
          {write.isPending ? "Saving… check MetaMask" : "Save fee"}
        </Button>
      </form>
      <div className="mt-4 empty:hidden">{write.error && <Notice kind="error">{friendlyError(write.error)}</Notice>}</div>
      {write.data && !write.isPending && <Saved txHash={write.data}>Saved permanently.</Saved>}
    </Card>
  );
}

function PauseControl({ paused }: { paused: boolean }) {
  const pause = useRegistryWrite("pause");
  const unpause = useRegistryWrite("unpause");
  const write = paused ? unpause : pause;
  return (
    <Card title={paused ? "Turn payments back on" : "Pause payments"}>
      <p className="mb-4 text-muted">
        {paused ? "Nobody can pay for questions right now. Withdrawals still work." : "Use this if something goes wrong. Withdrawals keep working."}
      </p>
      <Button disabled={write.isPending} onClick={() => write.mutate([])}>
        {write.isPending ? "Saving… check MetaMask" : paused ? "Turn payments on" : "Pause payments"}
      </Button>
      <div className="mt-4 empty:hidden">{write.error && <Notice kind="error">{friendlyError(write.error)}</Notice>}</div>
    </Card>
  );
}
