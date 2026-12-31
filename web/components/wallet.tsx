"use client";

import { dollars } from "@dataroyalty/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import {
  ProviderNotFoundError,
  useConfig,
  useConnect,
  useConnection,
  useConnectors,
  useDisconnect,
  useReadContract,
  useSwitchChain,
} from "wagmi";
import { waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { friendlyError } from "@/lib/errors";
import { chain, chainName, usdc } from "@/lib/wagmi";
import { Button } from "./button";
import { Icon } from "./icon";
import { Notice } from "./notice";

/** The connected account, and whether it is ready to pay on the right network. */
export function useWallet() {
  const { address, chainId, isConnected } = useConnection();
  // The server never knows the wallet, so the first browser render must also show "not connected".
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const connected = mounted && isConnected;
  return { address: connected ? address : undefined, wrongNetwork: connected && chainId !== chain.id };
}

export function ConnectButton() {
  const connectors = useConnectors();
  const { mutate: connect, isPending, error } = useConnect();
  // Wallets announce themselves by id. Prefer MetaMask, else use whatever the browser injected.
  const connector = connectors.find((c) => c.id === "io.metamask") ?? connectors[0];

  return (
    <div className="space-y-3">
      <Button disabled={isPending || !connector} onClick={() => connector && connect({ connector })}>
        {isPending ? "Check MetaMask…" : "Connect MetaMask"}
      </Button>
      {error && (
        <Notice kind="error">
          {error instanceof ProviderNotFoundError ? <NoWallet /> : friendlyError(error)}
        </Notice>
      )}
    </div>
  );
}

function NoWallet() {
  return (
    <>
      MetaMask isn’t installed in this browser.{" "}
      <a className="underline" href="https://metamask.io/download" target="_blank" rel="noreferrer">
        Install MetaMask
      </a>{" "}
      and reload, or on a phone{" "}
      <a className="underline" href={`https://metamask.app.link/dapp/${location.host}${location.pathname}`}>
        open this page in the MetaMask app
      </a>
      .
    </>
  );
}

export function SwitchNetworkButton() {
  const { mutate: switchChain, isPending, error } = useSwitchChain();
  return (
    <div className="space-y-3">
      <Button disabled={isPending} onClick={() => switchChain({ chainId: chain.id })}>
        <Icon name="alert" />
        {isPending ? "Check MetaMask…" : `Wrong network, switch to ${chainName}`}
      </Button>
      {error && <Notice kind="error">{friendlyError(error)}</Notice>}
    </div>
  );
}

export function FaucetButton() {
  const config = useConfig();
  const queryClient = useQueryClient();
  const faucet = useMutation({
    mutationFn: async () => {
      const hash = await writeContract(config, { ...usdc, functionName: "faucet" });
      await waitForTransactionReceipt(config, { hash });
      await queryClient.invalidateQueries();
    },
  });
  return (
    <div className="space-y-3">
      <Button look="secondary" disabled={faucet.isPending} onClick={() => faucet.mutate()}>
        {faucet.isPending ? "Getting test USDC…" : "Get test USDC"}
      </Button>
      {faucet.error && <Notice kind="error">{friendlyError(faucet.error)}</Notice>}
    </div>
  );
}

/** Header row: account, network, balance and faucet. */
export function WalletBar() {
  const { address, wrongNetwork } = useWallet();
  const { mutate: disconnect } = useDisconnect();
  const balance = useReadContract({
    ...usdc,
    functionName: "balanceOf",
    args: address && [address],
    query: { enabled: Boolean(address) },
  });

  if (!address) return <ConnectButton />;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      {wrongNetwork ? (
        <SwitchNetworkButton />
      ) : (
        <>
          <span className="flex items-center gap-1.5">
            <Icon name="check" className="text-dataset" />
            {chainName}
          </span>
          <span className="tabular-nums">
            <span className="text-muted">Balance </span>
            <strong data-testid="balance">{balance.data === undefined ? "…" : dollars(balance.data)}</strong>
            <span className="text-muted"> test USDC</span>
          </span>
          <FaucetButton />
        </>
      )}
      <span className="flex items-center gap-2">
        <span className="font-mono" title={address}>
          {address.slice(0, 6)}…{address.slice(-4)}
        </span>
        <button type="button" className="min-h-11 underline" onClick={() => disconnect({})}>
          Disconnect
        </button>
      </span>
    </div>
  );
}
