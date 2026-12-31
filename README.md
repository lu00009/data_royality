# DataRoyalty

On-chain revenue split for AI queries that use licensed datasets. A developer pays once per query
in a stablecoin, and the contract splits that payment between the model provider, the owners of the
datasets that were used, and the protocol.

> **Status:** milestone 2 of 7 (contracts complete and hardened). Testnet only, not audited.

## Honest limits

**The contract cannot prove which data influenced a model's answer.** It enforces payment for
*declared usage*: the provider's gateway signs the list of datasets a query used, and the contract
pays exactly those. A dishonest gateway could leave a dataset off the list. Every payment and its
dataset list are public, so contributors can audit them. Cheating is detectable, but not impossible.

## How a payment is split

1. The protocol takes its fee (at most 5%).
2. The contributor share (10% to 90%, set by the provider) applies to what is left, and is divided
   equally among the datasets used.
3. The provider gets the rest.

For a $1.00 query with a 5% fee, a 40% contributor share and two datasets:

| Party | Amount |
|---|---|
| Provider | $0.57 |
| Each of the 2 datasets | $0.19 |
| Protocol | $0.05 |

Each share is rounded down and the protocol receives `price - everything else`, so the parts always
add up to the payment exactly.

## Setup

Requires [Foundry](https://getfoundry.sh), Node 20+ and pnpm.

```sh
pnpm install          # also installs the Solidity libraries
pnpm test:contracts
```

## Deploy the contracts

Works on Anvil and Base Sepolia only; the script refuses any other chain because anyone can mint
MockUSDC. Optional settings are listed in `.env.example`.

```sh
anvil   # in another terminal
cd contracts
# Use one of the private keys that Anvil prints. For a testnet, use `cast wallet import` and `--account`.
forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8545 --private-key <key> --broadcast
```

## What the admin can and cannot do

The admin can set the protocol fee (never above 5%) and pause new payments. The admin cannot block
withdrawals, move anyone's balance, or change past records.

## Decisions

| Decision | Reason |
|---|---|
| `payForQuery` takes `(quote, sig, datasetIds)` | The spec lists it with and without `datasetIds`. The contract needs the ids to check them against the signed hash. |
| All rounding dust goes to the protocol, including the provider's | The spec asks for this. It is a few millionths of a dollar per query. |
| Added `setProviderActive` | The spec requires the provider to be active but lists no way to change that. |
| A fee or contributor-share change applies to quotes that are already signed | The signed quote covers the total price, not the split. The payer's cost never changes. |
| The treasury address is fixed at deployment | The spec defines no function to change it. The treasury withdraws like everyone else. |
| Dataset content hashes do not have to be unique | Uniqueness would let someone block the real owner by registering their hash first. The contract does not verify who owns the data. |
| The admin uses OpenZeppelin's `DEFAULT_ADMIN_ROLE` | There is only one role, so a second role name would add nothing. |
| Tokens sent straight to the registry, outside `payForQuery`, stay there | Recovering them would need an admin function that can move funds. They never affect what anyone is owed. |
| Ids start at 1 | Id 0 always means "not found". |
| Solidity libraries are installed with pnpm | One install command and no git submodules. |
