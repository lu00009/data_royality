import "server-only";
import type { z } from "zod";

/** An expected failure with a message that is safe to show to users. */
export class GatewayError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const WINDOW_MS = 60_000;
const windows = new Map<string, { count: number; resetAt: number }>();

/**
 * Fixed-window limit per route and IP. It lives in memory, so each server instance counts
 * separately: enough to stop casual abuse of a demo, not a determined attacker.
 */
function checkRateLimit(request: Request, limit: number) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const key = `${new URL(request.url).pathname}:${ip}`;
  const now = Date.now();
  if (windows.size > 10_000) {
    for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
  }
  const current = windows.get(key);
  if (!current || current.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + WINDOW_MS });
  } else if (++current.count > limit) {
    throw new GatewayError(429, "rate_limited", "Too many requests. Please wait a minute and try again.");
  }
}

/** Builds a POST handler with rate limiting, input validation and consistent error responses. */
export function postRoute<Input>(
  schema: z.ZodType<Input>,
  limitPerMinute: number,
  handle: (input: Input) => Promise<unknown>,
) {
  return async function POST(request: Request): Promise<Response> {
    try {
      checkRateLimit(request, limitPerMinute);
      const parsed = schema.safeParse(await request.json().catch(() => undefined));
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const field = issue?.path.join(".");
        throw new GatewayError(400, "invalid_request", field ? `${field}: ${issue?.message}` : "Invalid request body.");
      }
      return Response.json(await handle(parsed.data));
    } catch (error) {
      if (error instanceof GatewayError) {
        return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status });
      }
      // Details stay in the server log: they can include RPC URLs and configuration.
      console.error("Gateway error:", error);
      return Response.json(
        { error: { code: "internal", message: "The gateway had a problem. Please try again." } },
        { status: 500 },
      );
    }
  };
}
