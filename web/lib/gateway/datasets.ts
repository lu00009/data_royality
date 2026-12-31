import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { registryAbi } from "@dataroyalty/shared";
import { keccak256 } from "viem";
import { z } from "zod";
import type { Gateway } from "./config";

const fileSchema = z.object({
  name: z.string(),
  category: z.string(),
  keywords: z.array(z.string()),
  snippets: z.array(z.string()).min(1),
});

export type GatewayDataset = z.infer<typeof fileSchema> & { id: number };

const MAX_DATASETS = 10; // same limit as the contract
const STOP_WORDS = new Set(
  "a an and are as at be by can do does for from has have how i in is it my of on or should that the this to was what when which who why will with you your".split(" "),
);

/** Lower-case words without filler. A trailing "s" is dropped so "recipes" matches "recipe". */
export function toWords(text: string): Set<string> {
  const words = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return new Set(words.filter((word) => !STOP_WORDS.has(word)).map((word) => word.replace(/(?<=..)s$/, "")));
}

function countMatches(words: Set<string>, candidates: Iterable<string>): number {
  let count = 0;
  for (const candidate of candidates) if (words.has(candidate)) count++;
  return count;
}

async function loadFile(file: string, id: number) {
  const bytes = await readFile(path.join(process.cwd(), "..", "gateway-data", file));
  return { dataset: { id, ...fileSchema.parse(JSON.parse(bytes.toString("utf8"))) }, contentHash: keccak256(bytes) };
}

/** Loads the given datasets, in the given order. Ids without a local file are skipped. */
export async function loadDatasets(gateway: Gateway, ids: number[]): Promise<GatewayDataset[]> {
  const files = Object.entries(gateway.deployment.datasetFiles);
  const loaded = await Promise.all(
    ids.map(async (id) => {
      const entry = files.find(([, fileId]) => fileId === id);
      return entry ? [(await loadFile(entry[0], id)).dataset] : [];
    }),
  );
  return loaded.flat();
}

/**
 * Picks the datasets that a question needs, best match first. A dataset only qualifies if it is
 * active on-chain and its registered hash matches the local file, so payment always goes to the
 * owner of the exact content being used.
 */
export async function matchDatasets(gateway: Gateway, question: string): Promise<GatewayDataset[]> {
  const words = toWords(question);
  const candidates = await Promise.all(
    Object.entries(gateway.deployment.datasetFiles).map(async ([file, id]) => {
      const { dataset, contentHash } = await loadFile(file, id);
      const keywords = toWords([dataset.category, ...dataset.keywords].join(" "));
      const score = countMatches(words, keywords);
      if (score === 0) return [];

      const onChain = await gateway.client.readContract({
        address: gateway.deployment.registry,
        abi: registryAbi,
        functionName: "getDataset",
        args: [BigInt(id)],
      });
      if (onChain.contentHash !== contentHash) {
        console.warn(`Skipping ${file}: its content does not match dataset ${id} on-chain.`);
        return [];
      }
      return onChain.active ? [{ dataset, score }] : [];
    }),
  );
  return candidates
    .flat()
    .sort((a, b) => b.score - a.score || a.dataset.id - b.dataset.id)
    .slice(0, MAX_DATASETS)
    .map(({ dataset }) => dataset);
}

/** The snippet of a dataset that shares the most words with the question. */
export function bestSnippet(dataset: GatewayDataset, question: string): string {
  const words = toWords(question);
  const ranked = dataset.snippets
    .map((snippet) => ({ snippet, score: countMatches(words, toWords(snippet)) }))
    .sort((a, b) => b.score - a.score);
  return ranked[0]?.snippet ?? "";
}
