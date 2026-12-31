import type { Page } from "@playwright/test";
import { mnemonicToAccount } from "viem/accounts";

export const anvilAccount = (addressIndex: number) =>
  mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex });

/**
 * Adds a stand-in for MetaMask to the page. Anvil holds the keys of its own test accounts, so it
 * signs whatever this wallet forwards. Set `window.rejectNext = true` to decline the next transaction.
 */
export async function installWallet(page: Page, accountIndex: number, startChainId = 31337) {
  const { address } = anvilAccount(accountIndex);
  await page.addInitScript(
    ({ address, startChainId }) => {
      const listeners: Record<string, ((value: unknown) => void)[]> = {};
      let chainId = `0x${startChainId.toString(16)}`;
      let connected = false;
      const provider = {
        isMetaMask: true,
        on: (event: string, listener: (value: unknown) => void) => (listeners[event] ??= []).push(listener),
        removeListener: (event: string, listener: (value: unknown) => void) => {
          listeners[event] = (listeners[event] ?? []).filter((l) => l !== listener);
        },
        async request({ method, params }: { method: string; params?: unknown[] }) {
          switch (method) {
            case "eth_requestAccounts":
              connected = true;
              return [address];
            case "eth_accounts":
              return connected ? [address] : [];
            case "wallet_requestPermissions":
              connected = true;
              return [{ parentCapability: "eth_accounts", caveats: [{ type: "restrictReturnedAccounts", value: [address] }] }];
            case "eth_chainId":
              return chainId;
            case "wallet_switchEthereumChain":
              chainId = (params as [{ chainId: string }])[0].chainId;
              listeners.chainChanged?.forEach((listener) => listener(chainId));
              return null;
            case "eth_sendTransaction":
              if ((window as unknown as { rejectNext?: boolean }).rejectNext) {
                (window as unknown as { rejectNext?: boolean }).rejectNext = false;
                throw Object.assign(new Error("User rejected the request."), { code: 4001 });
              }
          }
          const response = await fetch("http://127.0.0.1:8545", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: params ?? [] }),
          });
          const { result, error } = await response.json();
          if (error) throw Object.assign(new Error(error.message), error);
          return result;
        },
      };
      Object.assign(window, { ethereum: provider });
      // Announce it the way MetaMask does (EIP-6963).
      const announce = () =>
        window.dispatchEvent(
          new CustomEvent("eip6963:announceProvider", {
            detail: Object.freeze({
              info: { uuid: crypto.randomUUID(), name: "MetaMask", icon: "data:image/svg+xml,<svg/>", rdns: "io.metamask" },
              provider,
            }),
          }),
        );
      window.addEventListener("eip6963:requestProvider", announce);
      announce();
    },
    { address, startChainId },
  );
}
