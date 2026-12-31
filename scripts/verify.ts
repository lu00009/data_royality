// Publishes the source code of the deployed contracts, so anyone can read it on a block explorer.
import { spawnSync } from "node:child_process";
import { getDeployment } from "@dataroyalty/shared";
import { encodeAbiParameters, type Address, type Hex } from "viem";
import { accounts, chain } from "./lib";

const deployment = getDeployment(chain.id);
const PROTOCOL_FEE_BPS = 500; // the value seed-demo.ts deploys with

// Sourcify needs no account. With an API key, publish to Etherscan (which runs BaseScan) instead.
const apiKey = process.env.ETHERSCAN_API_KEY;
const verifier = apiKey ? ["--verifier", "etherscan", "--etherscan-api-key", apiKey] : ["--verifier", "sourcify"];

function verify(name: string, address: Address, constructorArgs: Hex) {
  console.log(`Verifying ${name} at ${address}...`);
  const args = ["verify-contract", address, `src/${name}.sol:${name}`, "--chain", String(chain.id), "--watch", ...verifier];
  if (constructorArgs !== "0x") args.push("--constructor-args", constructorArgs);
  const { status } = spawnSync("forge", args, { cwd: new URL("../contracts", import.meta.url), stdio: "inherit" });
  if (status !== 0) process.exitCode = 1;
}

verify("MockUSDC", deployment.mockUsdc, "0x");
verify(
  "DataRoyaltyRegistry",
  deployment.registry,
  encodeAbiParameters(
    [{ type: "address" }, { type: "address" }, { type: "address" }, { type: "uint16" }],
    [deployment.mockUsdc, accounts.admin.address, accounts.admin.address, PROTOCOL_FEE_BPS],
  ),
);
