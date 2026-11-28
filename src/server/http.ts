import { NextResponse } from "next/server";
import { isLocalHost } from "@/lib/validate";

export function rejectRemote(request: Request): NextResponse | null {
  if (isLocalHost(request.headers.get("host"))) return null;
  return NextResponse.json({ error: "AICO 只接受本机访问。" }, { status: 403 });
}
