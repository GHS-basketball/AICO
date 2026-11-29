import { NextResponse } from "next/server";
import { ProviderError } from "@/lib/errors";
import { rejectRemote } from "@/server/http";
import { discoverSkills, type SkillPreview } from "@/server/github";
import { deleteSkill, installSkill, listSkills, setSkillEnabled } from "@/server/skills-store";
import { resolveSecrets } from "@/server/secrets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = rejectRemote(request);
  if (denied) return denied;
  const skills = await listSkills();
  return NextResponse.json({
    skills: skills.map((skill) => ({
      id: skill.id,
      name: skill.name,
      description: skill.description,
      owner: skill.owner,
      repo: skill.repo,
      ref: skill.ref,
      sourcePath: skill.sourcePath,
      enabled: skill.enabled,
      files: skill.files,
    })),
  });
}

export async function POST(request: Request) {
  const denied = rejectRemote(request);
  if (denied) return denied;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "请求格式不正确。" }, { status: 400 });
  }
  try {
    const secrets = await resolveSecrets();
    const token = secrets.github?.token;
    if (body.type === "discover") {
      if (typeof body.source !== "string") return NextResponse.json({ error: "请填写仓库地址。" }, { status: 400 });
      const skills = await discoverSkills(body.source, token);
      return NextResponse.json({ skills });
    }
    if (body.type === "install") {
      const selected = Array.isArray(body.skills) ? body.skills.slice(0, 10) : [];
      if (!selected.length) return NextResponse.json({ error: "请先选择要安装的技能。" }, { status: 400 });
      const installed = [];
      for (const item of selected) {
        const preview = asPreview(item);
        installed.push(await installSkill(preview, token));
      }
      return NextResponse.json({ ok: true, installed: installed.map((skill) => skill.name) });
    }
    if (body.type === "set-enabled") {
      if (typeof body.id !== "string" || typeof body.enabled !== "boolean") {
        return NextResponse.json({ error: "参数不正确。" }, { status: 400 });
      }
      await setSkillEnabled(body.id, body.enabled);
      return NextResponse.json({ ok: true });
    }
    if (body.type === "delete") {
      if (typeof body.id !== "string") return NextResponse.json({ error: "参数不正确。" }, { status: 400 });
      await deleteSkill(body.id);
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "不支持的操作。" }, { status: 400 });
  } catch (error) {
    const message = error instanceof ProviderError || error instanceof Error ? error.message : "操作失败。";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

function asPreview(value: unknown): SkillPreview {
  if (!value || typeof value !== "object") throw new ProviderError("技能信息不完整。");
  const row = value as Record<string, unknown>;
  const owner = stringField(row.owner, "仓库所有者");
  const repo = stringField(row.repo, "仓库名");
  const ref = stringField(row.ref, "分支");
  const skillPath = typeof row.path === "string" ? row.path : "";
  const name = stringField(row.name, "技能名称");
  const description = stringField(row.description, "技能简介");
  if ([owner, repo, ref, skillPath].some((item) => item.includes("..") || item.includes("\\"))) {
    throw new ProviderError("技能路径不安全。");
  }
  const files = Array.isArray(row.files)
    ? row.files.slice(0, 80).flatMap((file) => {
        if (!file || typeof file !== "object") return [];
        const item = file as { path?: unknown; instruction?: unknown };
        if (typeof item.path !== "string" || item.path.includes("..")) return [];
        return [{ path: item.path, instruction: Boolean(item.instruction) }];
      })
    : [];
  return { owner, repo, ref, path: skillPath, name, description, files };
}

function stringField(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim() || value.length > 300) throw new ProviderError(`${label}不正确。`);
  return value.trim();
}
