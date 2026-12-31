// Deploys the contracts and fills them with demo data, on Anvil or Base Sepolia. See README.md.
import { readFileSync, writeFileSync } from "node:fs";
import {
  hashDatasetIds,
  hashQuery,
  mockUsdcAbi,
  quoteDomain,
  quoteTypes,
  registryAbi,
  type Deployment,
  type Quote,
} from "@dataroyalty/shared";
import { formatEther, keccak256, parseEther, parseEventLogs, toHex, type Abi, type Address, type Hex } from "viem";
import { accounts, APP_URL, chain, confirm, isLocal, keys, printSplit, publicClient, walletFor } from "./lib";

const PRICE = 1_000_000n; // $1.00
const CONTRIBUTOR_SHARE_BPS = 4_000; // 40%
const PROTOCOL_FEE_BPS = 500; // 5%

const root = new URL("../", import.meta.url);
const deploymentsFile = new URL("packages/shared/src/deployments.json", root);

const chainId = await publicClient.getChainId().catch(() => {
  throw new Error(
    isLocal ? "No chain is running. Start one with `pnpm chain` in another terminal." : `${chain.name} can't be reached. Check RPC_URL.`,
  );
});
if (chainId !== chain.id) throw new Error(`Expected chain ${chain.id}, but the RPC endpoint is on chain ${chainId}.`);

// On a public testnet, the deployer pays the network fees of the other demo accounts.
if (!isLocal) {
  const { maxFeePerGas } = await publicClient.estimateFeesPerGas();
  const minimum = parseEther("0.00005");
  const perAccount = maxFeePerGas * 3_000_000n > minimum ? maxFeePerGas * 3_000_000n : minimum;
  const recipients = ["chef", "doctor", "lawyer", "provider", "developer"] as const;
  const needed = perAccount * BigInt(recipients.length) + maxFeePerGas * 6_000_000n;
  const balance = await publicClient.getBalance({ address: accounts.admin.address });
  if (balance < needed) {
    console.error(
      `The deployer needs at least ${formatEther(needed)} ${chain.name} ETH and has ${formatEther(balance)}.\n` +
        `Send some from a faucet to ${accounts.admin.address}, then run this again.`,
    );
    process.exit(1);
  }
  console.log("Sending test ETH to the demo accounts...");
  for (const role of recipients) {
    if ((await publicClient.getBalance({ address: accounts[role].address })) >= perAccount) continue;
    await confirm(await walletFor("admin").sendTransaction({ to: accounts[role].address, value: perAccount }));
  }
}

async function deploy(name: string, args: unknown[] = []): Promise<{ address: Address; block: number }> {
  const artifact = JSON.parse(readFileSync(new URL(`contracts/out/${name}.sol/${name}.json`, root), "utf8"));
  const hash = await walletFor("admin").deployContract({
    abi: artifact.abi as Abi,
    bytecode: artifact.bytecode.object as Hex,
    args,
  });
  const receipt = await confirm(hash);
  if (!receipt.contractAddress) throw new Error(`${name} was not deployed`);
  return { address: receipt.contractAddress, block: Number(receipt.blockNumber) };
}

console.log("Deploying contracts...");
const usdc = await deploy("MockUSDC");
const registry = await deploy("DataRoyaltyRegistry", [
  usdc.address,
  accounts.admin.address,
  accounts.admin.address, // treasury
  PROTOCOL_FEE_BPS,
]);
const registryCall = { address: registry.address, abi: registryAbi } as const;
const usdcCall = { address: usdc.address, abi: mockUsdcAbi } as const;

console.log("Registering datasets and the provider...");
const datasets = [
  { file: "home-recipes.json", owner: "chef" },
  { file: "clinic-notes.json", owner: "doctor" },
  { file: "contract-clauses.json", owner: "lawyer" },
] as const;
const datasetFiles: Record<string, number> = {};
const names: Record<number, string> = {};
for (const { file, owner } of datasets) {
  const bytes = readFileSync(new URL(`gateway-data/${file}`, root));
  const { name, category, license } = JSON.parse(bytes.toString("utf8"));
  const receipt = await confirm(
    await walletFor(owner).writeContract({
      ...registryCall,
      functionName: "registerDataset",
      args: [name, category, keccak256(bytes), keccak256(toHex(license))],
    }),
  );
  const [event] = parseEventLogs({ abi: registryAbi, eventName: "DatasetRegistered", logs: receipt.logs });
  const id = Number(event!.args.datasetId);
  datasetFiles[file] = id;
  names[id] = name;
}
const providerReceipt = await confirm(
  await walletFor("provider").writeContract({
    ...registryCall,
    functionName: "registerProvider",
    args: ["OpenModel", accounts.gateway.address, PRICE, CONTRIBUTOR_SHARE_BPS],
  }),
);
const [providerEvent] = parseEventLogs({ abi: registryAbi, eventName: "ProviderRegistered", logs: providerReceipt.logs });
const providerId = providerEvent!.args.providerId;

console.log("Paying for one sample query...");
const developer = walletFor("developer");
await confirm(await developer.writeContract({ ...usdcCall, functionName: "faucet" }));
await confirm(await developer.writeContract({ ...usdcCall, functionName: "approve", args: [registry.address, PRICE] }));

const datasetIds = [BigInt(datasetFiles["home-recipes.json"]!), BigInt(datasetFiles["clinic-notes.json"]!)];
const quote: Quote = {
  providerId,
  payer: accounts.developer.address,
  price: PRICE,
  datasetIdsHash: hashDatasetIds(datasetIds),
  queryHash: hashQuery("Which soup suits a patient with high blood pressure?", accounts.developer.address, keccak256("0x00")),
  nonce: 1n,
  expiry: (await publicClient.getBlock()).timestamp + 300n,
};
const signature = await accounts.gateway.signTypedData({
  domain: quoteDomain(chainId, registry.address),
  types: quoteTypes,
  primaryType: "Quote",
  message: quote,
});
const payment = await confirm(
  await developer.writeContract({ ...registryCall, functionName: "payForQuery", args: [quote, signature, datasetIds] }),
);
printSplit(payment.logs, registry.address, quote.queryHash, names);

// Written last, so a failed run never leaves the app pointing at a half-seeded deployment.
const deployment: Deployment = {
  mockUsdc: usdc.address,
  registry: registry.address,
  deployBlock: usdc.block,
  providerId: Number(providerId),
  datasetFiles,
};
const all = JSON.parse(readFileSync(deploymentsFile, "utf8"));
writeFileSync(deploymentsFile, `${JSON.stringify({ ...all, [chainId]: deployment }, null, 2)}\n`);

const explorer = chain.blockExplorers?.default.url;
const link = (kind: "address" | "tx", value: string) =>
  explorer ? `[\`${value}\`](${explorer}/${kind}/${value})` : `\`${value}\``;
const appUrl = isLocal || process.env.APP_URL ? APP_URL : "not hosted yet"; // fill in after hosting
const linksFile = isLocal ? "demo-links.md" : "demo-links.base-sepolia.md";

writeFileSync(
  new URL(linksFile, root),
  `# Demo links

Generated by \`pnpm ${isLocal ? "seed" : "seed:base"}\`.

- App: ${appUrl}
- Network: ${isLocal ? "Anvil (local)" : chain.name}, chain id ${chainId}
- MockUSDC: ${link("address", usdc.address)}
- DataRoyaltyRegistry: ${link("address", registry.address)}
${isLocal ? "" : `- Sample payment: ${link("tx", payment.transactionHash)}\n`}
| Role | Address |
|---|---|
| Admin and treasury | ${link("address", accounts.admin.address)} |
| Home Recipes owner | ${link("address", accounts.chef.address)} |
| Clinic Notes owner | ${link("address", accounts.doctor.address)} |
| Contract Clauses owner | ${link("address", accounts.lawyer.address)} |
| OpenModel provider | ${link("address", accounts.provider.address)} |
| Developer (holds test USDC) | ${link("address", accounts.developer.address)} |

${
  isLocal
    ? "These are Anvil's public test accounts 0 to 5. Import their keys from the `anvil` output into\nMetaMask, and never send them real funds."
    : "The keys of these demo accounts are in `.env.base-sepolia.accounts` on the machine that ran the seed."
}
`,
);

if (isLocal) {
  console.log(`\nReady. Start the app with \`pnpm dev\` and open ${APP_URL}`);
} else {
  // Git ignores this file. It is written instead of printed, so keys don't end up in terminal logs.
  writeFileSync(
    new URL(".env.base-sepolia.accounts", root),
    `# Demo accounts on ${chain.name}. Test network only: never send them real funds.\n` +
      `# Set this one as GATEWAY_PRIVATE_KEY where the app is hosted.\nGATEWAY_PRIVATE_KEY=${keys.gateway}\n\n` +
      "# Import these into MetaMask to show the other side of the demo.\n" +
      `HOME_RECIPES_OWNER_KEY=${keys.chef}\nCLINIC_NOTES_OWNER_KEY=${keys.doctor}\nCONTRACT_CLAUSES_OWNER_KEY=${keys.lawyer}\n` +
      `OPENMODEL_PROVIDER_KEY=${keys.provider}\nDEVELOPER_KEY=${keys.developer}\n`,
    { mode: 0o600 },
  );
  console.log(`\nReady on ${chain.name}. Next steps:`);
  console.log("  1. pnpm verify:base");
  console.log(`  2. Commit packages/shared/src/deployments.json and ${linksFile}`);
  console.log("  3. Host the app with the GATEWAY_PRIVATE_KEY from .env.base-sepolia.accounts (see README.md)");
}
