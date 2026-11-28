import { NextResponse } from "next/server";
import { isLocalHost } from "@/lib/validate";
import { rejectRemote } from "@/server/http";
import { resolveSecrets } from "@/server/secrets";
import { authorizationUrl, rememberAuthState, workbuddyRedirectUri } from "@/server/workbuddy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = rejectRemote(request);
  if (denied) return denied;
  const host = request.headers.get("host") || "";
  if (!isLocalHost(host)) return NextResponse.json({ error: "AICO 只接受本机访问。" }, { status: 403 });
  const resolved = await resolveSecrets();
  if (!resolved.workbuddy?.clientId) {
    return NextResponse.json({ error: "请先保存 WorkBuddy 的 Client ID 和 Client Secret。" }, { status: 400 });
  }
  const redirectUri = workbuddyRedirectUri(host);
  const state = crypto.randomUUID();
  rememberAuthState(state, redirectUri);
  return NextResponse.redirect(authorizationUrl(resolved.workbuddy.clientId, redirectUri, state));
}
