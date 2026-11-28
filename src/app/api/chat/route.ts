import { parseChatRequest } from "@/lib/validate";
import type { ChatEvent } from "@/lib/types";
import { rejectRemote } from "@/server/http";
import { runChat } from "@/server/run-chat";
import { resolveSecrets } from "@/server/secrets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const denied = rejectRemote(request);
  if (denied) return denied;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "请求格式不正确。" }, { status: 400 });
  }

  const parsed = parseChatRequest(body);
  if ("error" in parsed) {
    return Response.json({ error: parsed.error }, { status: 400 });
  }

  const secrets = await resolveSecrets();
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (event: ChatEvent) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          // 浏览器已经断开
        }
      };
      try {
        await runChat({ request: parsed, secrets, signal: request.signal, emit });
        emit({ type: "end" });
      } catch {
        const messageId = parsed.targets[0]?.messageId;
        if (messageId) emit({ type: "error", messageId, error: "生成过程中断了。" });
      } finally {
        try {
          controller.close();
        } catch {
          // 已经关闭
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
