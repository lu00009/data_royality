import path from "node:path";
import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@dataroyalty/shared"],
  // The gateway reads /gateway-data, which is outside this folder, so a deployment must include it.
  outputFileTracingRoot: path.join(import.meta.dirname, ".."),
  outputFileTracingIncludes: { "/api/gateway/*": ["../gateway-data/*.json"] },
};

export default config;
