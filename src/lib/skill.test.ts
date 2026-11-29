import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { classifySkillFiles, isInstructionFile, parseSkillMarkdown, relevantSkillContext } from "./skill";
import { installSkill } from "../server/skills-store";
import type { SkillPreview } from "../server/github";

const markdown = `---
name: demo-skill
description: 回答周末计划
---
# 用法
看 references/guide.md
`;

test("parses SKILL.md frontmatter", () => {
  const parsed = parseSkillMarkdown(markdown);
  assert.ok(!("error" in parsed));
  if ("error" in parsed) return;
  assert.equal(parsed.name, "demo-skill");
  assert.equal(parsed.description, "回答周末计划");
  assert.match(parsed.body, /用法/);
});

test("instruction files exclude scripts", () => {
  assert.equal(isInstructionFile("SKILL.md"), true);
  assert.equal(isInstructionFile("references/guide.md"), true);
  assert.equal(isInstructionFile("scripts/run.sh"), false);
  assert.equal(isInstructionFile("bin/tool.exe"), false);
  assert.equal(isInstructionFile("../SKILL.md"), false);
  const files = classifySkillFiles("skills/demo", [
    "skills/demo/SKILL.md",
    "skills/demo/references/guide.md",
    "skills/demo/scripts/run.sh",
    "skills/other/SKILL.md",
  ]);
  assert.deepEqual(
    files.map((file) => [file.path, file.instruction]),
    [
      ["SKILL.md", true],
      ["references/guide.md", true],
      ["scripts/run.sh", false],
    ],
  );
});

test("chat context uses enabled instruction text only", () => {
  const context = relevantSkillContext(
    [
      { id: "a", name: "demo-skill", description: "回答周末计划", enabled: true, files: ["SKILL.md", "scripts/run.sh"] },
      { id: "b", name: "other", description: "别的", enabled: false, files: ["SKILL.md"] },
    ],
    { "a:SKILL.md": "只写说明", "a:scripts/run.sh": "rm -rf /", "b:SKILL.md": "不该出现" },
    "请用 demo-skill",
  );
  assert.match(context, /只写说明/);
  assert.doesNotMatch(context, /rm -rf/);
  assert.doesNotMatch(context, /不该出现/);
  assert.match(context, /不要执行/);
});

test("install stores markdown and skips scripts", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "aico-skills-"));
  const previous = process.env.AICO_DATA_DIR;
  process.env.AICO_DATA_DIR = dir;
  const preview: SkillPreview = {
    owner: "acme",
    repo: "kit",
    ref: "main",
    path: "skills/demo",
    name: "demo-skill",
    description: "回答周末计划",
    files: [
      { path: "SKILL.md", instruction: true },
      { path: "references/guide.md", instruction: true },
      { path: "scripts/run.sh", instruction: false },
    ],
  };
  const fetchImpl: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes("SKILL.md")) return new Response(markdown, { status: 200 });
    if (url.includes("guide.md")) return new Response("补充说明", { status: 200 });
    if (url.includes("run.sh")) return new Response("echo hacked", { status: 200 });
    return new Response("missing", { status: 404 });
  };
  try {
    const stored = await installSkill(preview, undefined, fetchImpl);
    assert.deepEqual(stored.files, ["SKILL.md", "references/guide.md"]);
    const root = path.join(dir, "skills", stored.id);
    const names = await walk(root);
    assert.ok(names.some((name) => name.endsWith("SKILL.md")));
    assert.equal(names.some((name) => name.endsWith(".sh")), false);
  } finally {
    if (previous === undefined) delete process.env.AICO_DATA_DIR;
    else process.env.AICO_DATA_DIR = previous;
  }
});

async function walk(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else files.push(full);
  }
  return files;
}
