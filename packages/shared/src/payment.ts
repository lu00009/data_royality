import { isAddressEqual, parseEventLogs, type Address, type Hex, type Log } from "viem";
import { registryAbi } from "./abi";

export type Payment = {
  providerId: bigint;
  payer: Address;
  price: bigint;
  providerAmount: bigint;
  contributorAmount: bigint;
  protocolAmount: bigint;
  datasets: { datasetId: bigint; owner: Address; amount: bigint }[];
};

/** Finds the payment for one query in a transaction's logs, ignoring events from other contracts. */
export function findPayment(logs: Log[], registry: Address, queryHash: Hex): Payment | undefined {
  const events = parseEventLogs({ abi: registryAbi, eventName: ["QueryPaid", "DatasetPaid"], logs }).filter(
    (event) => isAddressEqual(event.address, registry) && event.args.queryHash === queryHash,
  );
  const paid = events.find((event) => event.eventName === "QueryPaid");
  if (!paid) return undefined;

  const { providerId, payer, price, providerAmount, contributorAmount, protocolAmount } = paid.args;
  const datasets = events.flatMap((event) =>
    event.eventName === "DatasetPaid"
      ? [{ datasetId: event.args.datasetId, owner: event.args.owner, amount: event.args.amount }]
      : [],
  );
  return { providerId, payer, price, providerAmount, contributorAmount, protocolAmount, datasets };
}
