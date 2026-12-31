"use client";

import type { ReactNode } from "react";
import type { Address } from "viem";
import { Card } from "./card";
import { ConnectButton, SwitchNetworkButton, useWallet } from "./wallet";

/** Shows its children once a wallet is connected to the right network. */
export function WalletGate({ reason, children }: { reason: string; children: (address: Address) => ReactNode }) {
  const { address, wrongNetwork } = useWallet();
  if (address && !wrongNetwork) return children(address);
  return (
    <Card title={address ? "Switch network" : "Connect your wallet"}>
      <p className="mb-4 text-muted">{reason}</p>
      {address ? <SwitchNetworkButton /> : <ConnectButton />}
    </Card>
  );
}
