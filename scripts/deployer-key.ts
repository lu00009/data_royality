// Makes sure .env holds a deployer key for Base Sepolia, creating a throwaway one if needed.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const file = new URL("../.env", import.meta.url);
const current = existsSync(file) ? readFileSync(file, "utf8") : "";

if (!/^DEPLOYER_PRIVATE_KEY=\S+/m.test(current)) {
  const key = generatePrivateKey();
  // Keep everything else in the file. Drop an empty DEPLOYER_PRIVATE_KEY line if there is one.
  const rest = current.replace(/^DEPLOYER_PRIVATE_KEY=.*\n?/m, "");
  const separator = rest === "" || rest.endsWith("\n") ? "" : "\n";
  writeFileSync(file, `${rest}${separator}DEPLOYER_PRIVATE_KEY=${key}\n`, { mode: 0o600 });
  console.log(`Created a new test wallet for deploying: ${privateKeyToAccount(key).address}`);
  console.log("Its key is in .env, which git ignores. Use it on test networks only.\n");
}
