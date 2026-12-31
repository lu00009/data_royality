import {
  BaseError,
  ContractFunctionRevertedError,
  InsufficientFundsError,
  ResourceUnavailableRpcError,
  UserRejectedRequestError,
} from "viem";
import { chain } from "./wagmi";

/** An error whose message was written for users. */
export class FriendlyError extends Error {}

export const NO_ETH_MESSAGE =
  chain.id === 31337
    ? "This account has no test ETH for network fees. Import one of the accounts that Anvil printed, then try again."
    : `This account has no test ETH for network fees. Get some free ${chain.name} ETH from a faucet, then try again.`;

const contractMessages: Record<string, string> = {
  QuoteExpired: "This price has expired. Get a new one to continue.",
  StalePrice: "The provider changed the price. Get a new one to continue.",
  WrongSigner: "The provider changed its settings. Get a new price to continue.",
  WrongPayer: "This price was made for another account. Get a new one to continue.",
  NonceAlreadyUsed: "This question has already been paid for.",
  DatasetInactive: "One of the datasets was just withdrawn by its owner. Get a new price to continue.",
  ProviderInactive: "This model is not taking questions right now.",
  EnforcedPause: "Payments are paused right now. Your money has not moved.",
  AccessControlUnauthorizedAccount: "Only the admin account can do this. Switch accounts in MetaMask.",
  NothingToWithdraw: "There is nothing to withdraw yet.",
  NotOwner: "This belongs to another account. Switch accounts in MetaMask to change it.",
  ERC20InsufficientBalance: "You don't have enough test USDC. Use “Get test USDC”, then try again.",
  ERC20InsufficientAllowance: "The amount allowed in your wallet was too low. Try again and keep the suggested amount.",
};

/** Turns wallet, network and contract errors into plain language. */
export function friendlyError(error: unknown): string {
  if (error instanceof FriendlyError) return error.message;
  if (error instanceof BaseError) {
    const find = <T,>(type: new (...args: never[]) => T) => error.walk((e) => e instanceof type) as T | null;
    if (find(UserRejectedRequestError)) return "You cancelled this in your wallet. Nothing was changed.";
    if (find(ResourceUnavailableRpcError)) return "Your wallet already has a request open. Open MetaMask to finish it.";
    if (find(InsufficientFundsError)) return NO_ETH_MESSAGE;
    const errorName = find(ContractFunctionRevertedError)?.data?.errorName;
    if (errorName && contractMessages[errorName]) return contractMessages[errorName];
  }
  console.error(error);
  return "Something went wrong. Check your connection and try again.";
}
