import { NextResponse } from "next/server";
import { rejectRemote } from "@/server/http";
import { resolveSecrets, updateSecrets } from "@/server/secrets";
import { consumeAuthState, exchangeWorkbuddyCode } from "@/server/workbuddy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = rejectRemote(request);
  if (denied) return denied;
  const url = new URL(request.url);
  const code = url.searchParams.get("code") || "";
  const state = url.searchParams.get("state") || "";
  const oauthError = url.searchParams.get("error_description") || url.searchParams.get("error");
  if (oauthError) return NextResponse.redirect(new URL(`/?workbuddy=error`, request.url));
  const saved = consumeAuthState(state);
  if (!saved || !code) return NextResponse.redirect(new URL("/?workbuddy=error", request.url));
  const resolved = await resolveSecrets();
  if (!resolved.workbuddy) return NextResponse.redirect(new URL("/?workbuddy=error", request.url));
  try {
    const tokens = await exchangeWorkbuddyCode({
      clientId: resolved.workbuddy.clientId,
      clientSecret: resolved.workbuddy.clientSecret,
      code,
      redirectUri: saved.redirectUri,
    });
    await updateSecrets((current) => {
      current.workbuddy = {
        clientId: resolved.workbuddy!.clientId,
        clientSecret: current.workbuddy?.clientSecret || (resolved.workbuddy?.source === "file" ? resolved.workbuddy.clientSecret : ""),
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresAt: tokens.expiresAt,
      };
      return current;
    });
  } catch {
    return NextResponse.redirect(new URL("/?workbuddy=error", request.url));
  }
  return NextResponse.redirect(new URL("/?workbuddy=ok", request.url));
}
