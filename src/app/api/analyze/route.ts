import { analyzePublicRepository } from "@/lib/analyzer/analyze-repository";
import { unauthorizedResponse } from "@/lib/auth/http";
import { getSession } from "@/lib/auth/session";
import { toPublicError } from "@/lib/errors";
import { parseRepositoryUrl } from "@/lib/github/parse-repository-url";
import type { AnalyzeStreamEvent } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

function line(event: AnalyzeStreamEvent): Uint8Array {
  return new TextEncoder().encode(`${JSON.stringify(event)}\n`);
}

export async function POST(request: Request): Promise<Response> {
  const session = await getSession();
  if (!session) return unauthorizedResponse();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      {
        error: {
          code: "invalid_request",
          message: "Send a JSON body with a repositoryUrl field.",
        },
      },
      { status: 400 },
    );
  }

  const repositoryUrl =
    body && typeof body === "object" && "repositoryUrl" in body
      ? String((body as { repositoryUrl: unknown }).repositoryUrl ?? "")
      : "";

  const parsed = parseRepositoryUrl(repositoryUrl);

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;

      const close = (): void => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // The consumer disconnected before the stream finished.
        }
      };

      const send = (event: AnalyzeStreamEvent): void => {
        if (closed || request.signal.aborted) return;
        try {
          controller.enqueue(line(event));
        } catch {
          closed = true;
        }
      };

      const run = async (): Promise<void> => {
        if (!parsed.ok) {
          send({
            type: "error",
            code: "invalid_url",
            message: parsed.message,
          });
          close();
          return;
        }

        try {
          const result = await analyzePublicRepository(
            parsed.repository,
            (progress) => {
              send({ type: "progress", progress });
            },
          );
          send({ type: "result", result });
        } catch (error) {
          const publicError = toPublicError(error);
          send({
            type: "error",
            code: publicError.code,
            message: publicError.message,
          });
        } finally {
          close();
        }
      };

      void run();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
