import { rejectRemote } from "@/server/http";
import { decidePermission } from "@/server/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const denied = rejectRemote(request);
  if (denied) return denied;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "请求格式不正确。" }, { status: 400 });
  }
  const requestId = typeof body.requestId === "string" ? body.requestId : "";
  const decision = body.decision === "allow" || body.decision === "deny" ? body.decision : null;
  if (!requestId || !decision) return Response.json({ error: "缺少确认编号。" }, { status: 400 });
  if (!decidePermission(requestId, decision)) {
    return Response.json({ error: "这个确认已经过期。" }, { status: 404 });
  }
  return Response.json({ ok: true });
}
