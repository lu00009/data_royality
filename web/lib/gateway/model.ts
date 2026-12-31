import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { bestSnippet, type GatewayDataset } from "./datasets";

/** Built-in model: quotes the best snippet of each paid dataset. Needs no API key. */
function mockAnswer(question: string, datasets: GatewayDataset[]): string {
  return datasets.map((dataset) => `From ${dataset.name}: ${bestSnippet(dataset, question)}`).join("\n\n");
}

async function claudeAnswer(question: string, datasets: GatewayDataset[]): Promise<string> {
  const client = new Anthropic({ timeout: 25_000, maxRetries: 1 });
  const sources = datasets.map((d) => `<source name="${d.name}">\n${d.snippets.join("\n")}\n</source>`).join("\n");
  const response = await client.beta.messages.create({
    model: "claude-opus-5-6",
    max_tokens: 16_000,
    output_config: { effort: "low" },
    // If a safety classifier declines, the API retries on a suitable fallback model.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system:
      "Answer the question using only the sources provided, and name the source of each fact. " +
      "If the sources do not cover part of the question, say so. Write at most 120 words of plain text, without Markdown.",
    messages: [{ role: "user", content: `${sources}\n\n<question>\n${question}\n</question>` }],
  });
  if (response.stop_reason !== "end_turn") throw new Error(`Model stopped early: ${response.stop_reason}`);
  const text = response.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
  if (!text.trim()) throw new Error("Model returned no text");
  return text;
}

/** Answers from the paid datasets only. Falls back to the mock so a paid query always gets an answer. */
export async function generateAnswer(question: string, datasets: GatewayDataset[]): Promise<string> {
  if (process.env.ANTHROPIC_API_KEY) {
    try {
      return await claudeAnswer(question, datasets);
    } catch (error) {
      const reason = error instanceof Anthropic.APIError ? `${error.status} ${error.name}` : String(error);
      console.error("Claude request failed, using the mock model:", reason);
    }
  }
  return mockAnswer(question, datasets);
}
