import { isAddressEqual, parseEventLogs, type Address, type Hex, type Log } from "viem";
import { registryAbi } from "./abi";

/** One paid query, exactly as the contract recorded it. */
export type Payment = {
  providerId: bigint;
  payer: Address;
  queryHash: Hex;
  price: bigint;
  providerAmount: bigint;
  contributorAmount: bigint;
  protocolAmount: bigint;
  datasets: { datasetId: bigint; owner: Address; amount: bigint }[];
};

/** Reads every payment in a set of logs, oldest first, ignoring events from other contracts. */
export function listPayments(logs: Log[], registry: Address): (Payment & { txHash: Hex | null; logIndex: number | null })[] {
  const payments: ReturnType<typeof listPayments> = [];
  for (const event of parseEventLogs({ abi: registryAbi, eventName: ["QueryPaid", "DatasetPaid"], logs })) {
    if (!isAddressEqual(event.address, registry)) continue;
    if (event.eventName === "QueryPaid") {
      const { providerId, payer, queryHash, price, providerAmount, contributorAmount, protocolAmount } = event.args;
      payments.push({
        providerId,
        payer,
        queryHash,
        price,
        providerAmount,
        contributorAmount,
        protocolAmount,
        datasets: [],
        txHash: event.transactionHash,
        logIndex: event.logIndex,
      });
    } else {
      // The contract emits a payment's DatasetPaid events directly after its QueryPaid event.
      const { datasetId, owner, amount } = event.args;
      payments.at(-1)?.datasets.push({ datasetId, owner, amount });
    }
  }
  return payments;
}

/** Finds the payment for one query in a transaction's logs. */
export function findPayment(logs: Log[], registry: Address, queryHash: Hex): Payment | undefined {
  return listPayments(logs, registry).find((payment) => payment.queryHash === queryHash);
}
