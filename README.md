# DataRoyalty

On-chain revenue split for AI queries that use licensed datasets. A developer pays once per query
in a stablecoin, and the contract splits that payment between the model provider, the owners of the
datasets that were used, and the protocol.

> **Status:** everything works locally; public deployment is in progress. Testnet only, not audited.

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

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["Web app"]
    W["MetaMask"]
  end
  subgraph Server["Provider's server (off-chain)"]
    G["Model gateway<br/>holds the signing key"]
    D[("gateway-data<br/>dataset text")]
    M["Mock model<br/>or Claude"]
  end
  subgraph Chain["Blockchain (Anvil or Base Sepolia)"]
    R["DataRoyaltyRegistry"]
    U["MockUSDC"]
  end
  UI -- "1. question" --> G
  G -- "2. signed quote" --> UI
  UI --> W
  W -- "3. payForQuery" --> R
  R -- "pulls the price" --> U
  UI -- "4. proof of payment" --> G
  G -- "checks QueryPaid" --> R
  G -- "reads" --> D
  G --> M
  G -- "5. answer and sources" --> UI
```

| On-chain | Off-chain |
|---|---|
| Dataset fingerprints, licences, owners | Dataset contents |
| Model prices and contributor shares | The model and its signing key |
| Every payment, its dataset list and its split | Questions and answers (only a salted hash of the question is on-chain) |
| Balances and withdrawals | Which datasets really influenced an answer |

### Why a blockchain

- **Contributors don't have to trust the provider's accounting.** The split happens in the same
  transaction as the payment, under rules nobody can change afterwards.
- **Everyone sees the same records.** A contributor can check every declared use of their data.
- **Payouts need no permission.** Anyone can withdraw their earnings, even if the project shuts down.
- **Anyone can join.** Registering data or a model needs no approval.

What it does not add is proof that a declaration is true. See [Honest limits](#honest-limits).

## How a paid query works

1. **Quote.** `POST /api/gateway/quote` with `{ question, payer }`. The gateway matches the question
   to datasets, then signs the price, the payer and the dataset list. It does not return an answer.
2. **Pay.** The payer sends the signed quote to `payForQuery`. Changing the price, payer or datasets
   makes the contract reject it. Quotes last five minutes and work once.
3. **Answer.** `POST /api/gateway/answer` with `{ queryHash, txHash, question, salt }`. The gateway
   answers only if it finds the `QueryPaid` event for that exact question on-chain.

Only a salted hash of the question goes on-chain, never the question itself.

## Setup

Requires [Foundry](https://getfoundry.sh), Node 20.11+ and pnpm.

```sh
pnpm install                              # also installs the Solidity libraries
cp web/.env.example web/.env.local

pnpm chain                                # terminal 1: local Anvil chain
pnpm seed                                 # terminal 2: deploy and add demo data
pnpm dev                                  # terminal 2: app on http://localhost:3000
pnpm demo:query "Give me a lentil recipe" # terminal 3 (optional): the same flow without a browser
```

### Try it with MetaMask

1. Import the private key of account (5) from the `anvil` output into MetaMask. It already holds
   test ETH and test USDC. These keys are public, so never send them real funds.
2. Open http://localhost:3000/ask, connect, and accept the switch to the local network.
3. Pick an example question, check the price, and pay. The first payment asks for two
   confirmations: one to allow $1.00, one to pay it.

To see earnings from the other side, import account (1), the Home Recipes owner, and open
`/contribute`, or account (4), the OpenModel owner, and open `/provider`. Account (0) is the admin
and treasury, for `/admin`. Each can withdraw to their wallet. `/explorer` needs no wallet.

If payments get stuck after you restart Anvil, MetaMask still remembers the old chain. Clear it in
MetaMask under Settings > Advanced > Clear activity tab data.

Run `pnpm seed` again whenever you restart Anvil, because Anvil forgets everything.

| Folder | Contents |
|---|---|
| `contracts/` | Solidity contracts and their tests |
| `packages/shared/` | ABIs, deployed addresses, quote signing format |
| `web/` | Next.js app, including the gateway in `lib/gateway` and `app/api/gateway` |
| `gateway-data/` | Dataset text that the gateway can use |
| `scripts/` | Seed, demo query and gateway tests |

### Settings (`web/.env.local`)

| Variable | Required | Purpose |
|---|---|---|
| `GATEWAY_PRIVATE_KEY` | Yes | Signs quotes. Must match the provider's registered gateway signer. Server-side only. |
| `NEXT_PUBLIC_CHAIN_ID` | No | `31337` (Anvil, default) or `84532` (Base Sepolia) |
| `RPC_URL` | No | RPC endpoint for the gateway |
| `NEXT_PUBLIC_RPC_URL` | No | RPC endpoint for the browser. Public, so never put a secret key in it. |
| `ANTHROPIC_API_KEY` | No | Uses Claude Opus 5.6 to write answers. Otherwise, and if a call fails, the built-in mock model answers. |

### Tests

```sh
pnpm test:contracts   # unit, fuzz and invariant tests
pnpm test:gateway     # needs the chain and the app running
pnpm test:e2e         # browser tests; needs Google Chrome, starts the chain and app if needed
pnpm typecheck
```

After changing a contract, run `pnpm generate` to refresh the shared ABIs.

## Two-minute demo script

Before you start: connect MetaMask, have test USDC ready, and open `/explorer` in a second tab.

| Time | Show | Say |
|---|---|---|
| 0:00 | `/` | "AI learns from people's recipes, notes and contracts, and those people are never paid. DataRoyalty pays them on every question." |
| 0:15 | `/ask`: pick the soup question, then **See the price** | "This question needs two datasets and costs one dollar. I can see where it goes before I pay: 57 cents to the model, 19 to each data owner, 5 to the protocol." |
| 0:35 | **Pay $1.00**, confirm in MetaMask | "The model's gateway signed this quote. I can't change the price or drop a dataset." |
| 0:55 | The split plays, then the answer | "One payment, split by the contract in one transaction. The answer is only released once the payment is on-chain." |
| 1:15 | `/explorer` | "It's already public. The legal dataset wasn't used, so it earned nothing." |
| 1:30 | `/contribute`, as the Home Recipes owner: **Withdraw** | "The recipe author sees what they earned and withdraws it. Nobody has to approve that." |
| 1:45 | `/#honest-limits` | "We can't prove which data shaped an answer. We enforce payment for declared use, and make every declaration public so cheating can be caught." |

## Deploy to Base Sepolia

1. **Create and fund the deployer.** `pnpm seed:base` creates a throwaway wallet in `.env` and prints
   its address. Send it a little Base Sepolia ETH from a faucet. 0.001 is plenty.
2. **Deploy.** Run `pnpm seed:base` again. It deploys both contracts, adds the demo data, pays for a
   sample query, and writes the addresses to `packages/shared/src/deployments.json`.
3. **Publish the source code** with `pnpm verify:base`. It uses Sourcify, or BaseScan if `.env` has an
   `ETHERSCAN_API_KEY`.
4. **Commit and push** `deployments.json` and `demo-links.base-sepolia.md`. The app is built from them.
5. **Host the app on Vercel.** Import the repository, set **Root Directory** to `web`, and add:

   | Variable | Value |
   |---|---|
   | `NEXT_PUBLIC_CHAIN_ID` | `84532` |
   | `GATEWAY_PRIVATE_KEY` | The one in `.env.base-sepolia.accounts`. Mark it as sensitive. |

6. **Check it** with `APP_URL=https://your-app.vercel.app pnpm demo:query:base`, then on a phone in the
   MetaMask app's browser.

The public RPC endpoint is rate limited. If the live app feels slow, set `RPC_URL` and
`NEXT_PUBLIC_RPC_URL` to an endpoint of your own.

`.env` and `.env.base-sepolia.accounts` hold private keys. Git ignores both. Never use these wallets
for real funds.

## Deploy only the contracts

Works on Anvil and Base Sepolia only; the script refuses any other chain because anyone can mint
MockUSDC. Optional settings are listed in `contracts/.env.example`.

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
| `/api/gateway/answer` also takes `question` and `salt` | The gateway has no database, so the caller sends the question back and the gateway checks it against the paid hash. `queryHash` and `txHash` are public; the salt stops others from collecting an answer they did not pay for. |
| The gateway only uses datasets that have a file in `gateway-data/` | It needs the text to answer. It also checks that the file's hash matches the on-chain record and that the dataset is active. A dataset registered by someone else earns nothing until a provider adds its content. |
| A question that matches no dataset gets no quote | The contract requires at least one dataset per payment. |
| The rate limit is kept in memory | It needs no extra service, but on serverless hosting each instance counts separately. |
| The page approves exactly one payment at a time | An unlimited approval would save a click but put the whole balance at risk. |
| Browser tests use a stand-in wallet | MetaMask itself cannot be automated reliably. The stand-in speaks the same protocol, and Anvil signs for its own test accounts. |
| Withdrawing pays out everything a wallet earned, in any role | The contract keeps one balance per address, so a wallet that owns both a dataset and a model withdraws once. |
| The dashboards read every record and filter by owner in the browser | No indexer is needed. It suits hundreds of records, not many thousands. |
| Dataset files are at most 20 MB in the browser | Hashing a larger file would freeze a phone. The contract itself has no such limit. |
| The contract records which block each payment is in (`queryBlocks`) | Public nodes limit event searches (200 blocks on Base Sepolia's), so scanning history would fail there. The explorer asks for the exact blocks instead, and needs no indexer. Costs one extra storage write per payment. |
| Leaderboards rank by the totals stored in the contract | They stay correct however many payments there are, without reading old events. |
| `/admin` is public to read | The settings are public on-chain anyway. Only the admin wallet sees the controls. |
| Ids start at 1 | Id 0 always means "not found". |
| Solidity libraries are installed with pnpm | One install command and no git submodules. |
