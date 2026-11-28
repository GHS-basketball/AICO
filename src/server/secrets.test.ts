import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { resolveSecrets, toPublicSettings, updateSecrets } from "./secrets";

test("file keys stay on disk, lose to env vars, and are masked in public settings", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "aico-"));
  const previous = snapshotEnv();
  process.env.AICO_DATA_DIR = dir;
  clearProviderEnv();

  try {
    await updateSecrets((current) => {
      current.keys.openai = "sk-test-secret-value";
      return current;
    });
    let resolved = await resolveSecrets();
    assert.equal(resolved.openai, "sk-test-secret-value");
    assert.equal(resolved.sources.openai, "file");

    const pub = toPublicSettings(resolved);
    const openai = pub.providers.find((item) => item.id === "openai");
    assert.equal(openai?.configured, true);
    assert.equal(openai?.masked?.includes("secret-value"), false);
    assert.match(openai?.masked || "", /^sk-/);

    process.env.OPENAI_API_KEY = "sk-env-secret-value";
    resolved = await resolveSecrets();
    assert.equal(resolved.openai, "sk-env-secret-value");
    assert.equal(resolved.sources.openai, "env");

    const stat = await fs.stat(path.join(dir, "secrets.json"));
    assert.equal(stat.mode & 0o777, 0o600);
    const raw = await fs.readFile(path.join(dir, "secrets.json"), "utf8");
    assert.match(raw, /sk-test-secret-value/);
  } finally {
    restoreEnv(previous);
  }
});

function snapshotEnv(): Record<string, string | undefined> {
  const keys = [
    "AICO_DATA_DIR",
    "OPENAI_API_KEY",
    "ANTHROPIC_API_KEY",
    "GEMINI_API_KEY",
    "GOOGLE_API_KEY",
    "XAI_API_KEY",
    "OPENAI_COMPATIBLE_BASE_URL",
    "OPENAI_COMPATIBLE_API_KEY",
    "OPENAI_COMPATIBLE_NAME",
    "OPENAI_COMPATIBLE_MODEL",
  ];
  return Object.fromEntries(keys.map((key) => [key, process.env[key]]));
}

function clearProviderEnv(): void {
  for (const key of [
    "OPENAI_API_KEY",
    "ANTHROPIC_API_KEY",
    "GEMINI_API_KEY",
    "GOOGLE_API_KEY",
    "XAI_API_KEY",
    "OPENAI_COMPATIBLE_BASE_URL",
    "OPENAI_COMPATIBLE_API_KEY",
  ]) {
    delete process.env[key];
  }
}

function restoreEnv(previous: Record<string, string | undefined>): void {
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}
