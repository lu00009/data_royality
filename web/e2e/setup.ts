import { execSync } from "node:child_process";
import { getDeployment } from "@dataroyalty/shared";
import { createPublicClient, http } from "viem";
import { foundry } from "viem/chains";

export default async function setup() {
  const client = createPublicClient({ chain: foundry, transport: http() });
  const code = await client.getCode({ address: getDeployment(foundry.id).registry });
  if (!code) execSync("pnpm seed", { cwd: "..", stdio: "inherit" });
}
