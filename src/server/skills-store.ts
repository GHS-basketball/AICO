import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { isInstructionFile, relevantSkillContext, type InstalledSkillView } from "../lib/skill";
import { ProviderError } from "../lib/errors";
import { downloadInstructionFiles, type SkillPreview } from "./github";

export type StoredSkill = InstalledSkillView & {
  owner: string;
  repo: string;
  ref: string;
  sourcePath: string;
  installedAt: number;
};

function skillsRoot(): string {
  const data = process.env.AICO_DATA_DIR || path.join(process.cwd(), "data");
  return path.join(data, "skills");
}

function indexPath(): string {
  return path.join(skillsRoot(), "index.json");
}

function skillId(preview: Pick<SkillPreview, "owner" | "repo" | "ref" | "path">): string {
  return createHash("sha256").update(`${preview.owner}/${preview.repo}@${preview.ref}:${preview.path}`).digest("hex").slice(0, 20);
}

async function readIndex(): Promise<StoredSkill[]> {
  try {
    const raw = await fs.readFile(indexPath(), "utf8");
    const parsed = JSON.parse(raw) as StoredSkill[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeIndex(skills: StoredSkill[]): Promise<void> {
  const root = skillsRoot();
  await fs.mkdir(root, { recursive: true });
  const file = indexPath();
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(skills, null, 2), { encoding: "utf8", mode: 0o600 });
  await fs.rename(tmp, file);
}

function inside(root: string, target: string): boolean {
  const base = path.resolve(root);
  const resolved = path.resolve(target);
  return resolved === base || resolved.startsWith(base + path.sep);
}

export async function listSkills(): Promise<StoredSkill[]> {
  return readIndex();
}

export async function installSkill(preview: SkillPreview, token?: string, fetchImpl?: typeof fetch): Promise<StoredSkill> {
  const files = await downloadInstructionFiles({ ...preview, token, fetchImpl });
  const docs = files.filter((file) => isInstructionFile(file.path));
  if (!docs.some((file) => file.path === "SKILL.md")) throw new ProviderError("安装内容里没有可保存的 SKILL.md。");
  const id = skillId(preview);
  const dir = path.join(skillsRoot(), id);
  await fs.mkdir(dir, { recursive: true });
  for (const file of docs) {
    const destination = path.join(dir, file.path);
    if (!inside(dir, destination)) throw new ProviderError("技能路径不安全，已取消安装。");
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.writeFile(destination, file.text, "utf8");
  }
  const stored: StoredSkill = {
    id,
    name: preview.name,
    description: preview.description,
    owner: preview.owner,
    repo: preview.repo,
    ref: preview.ref,
    sourcePath: preview.path,
    enabled: true,
    files: docs.map((file) => file.path),
    installedAt: Date.now(),
  };
  const index = await readIndex();
  const next = index.filter((item) => item.id !== id);
  next.unshift(stored);
  await writeIndex(next);
  return stored;
}

export async function setSkillEnabled(id: string, enabled: boolean): Promise<void> {
  const index = await readIndex();
  const skill = index.find((item) => item.id === id);
  if (!skill) throw new ProviderError("找不到这个技能。");
  skill.enabled = enabled;
  await writeIndex(index);
}

export async function deleteSkill(id: string): Promise<void> {
  if (!/^[a-f0-9]{20}$/.test(id)) throw new ProviderError("技能编号不正确。");
  const dir = path.join(skillsRoot(), id);
  await fs.rm(dir, { recursive: true, force: true });
  const index = await readIndex();
  await writeIndex(index.filter((item) => item.id !== id));
}

export async function skillContextForQuestion(question: string): Promise<string> {
  const skills = await readIndex();
  const bodies: Record<string, string> = {};
  for (const skill of skills.filter((item) => item.enabled)) {
    for (const file of skill.files.filter(isInstructionFile)) {
      const full = path.join(skillsRoot(), skill.id, file);
      if (!inside(path.join(skillsRoot(), skill.id), full)) continue;
      try {
        bodies[`${skill.id}:${file}`] = await fs.readFile(full, "utf8");
      } catch {
        // 缺文件就跳过
      }
    }
  }
  return relevantSkillContext(skills, bodies, question);
}
