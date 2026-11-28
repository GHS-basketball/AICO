import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { AgentInstallStatus } from "../lib/types";

export function findExecutable(names: string[]): string | null {
  const locator = process.platform === "win32" ? "where" : "which";
  for (const name of names) {
    const result = spawnSync(locator, [name], { encoding: "utf8" });
    if (result.status !== 0) continue;
    const line = result.stdout
      .split(/\r?\n/)
      .map((item) => item.trim())
      .find(Boolean);
    if (line) return line;
  }
  return null;
}

export function findCodex(options?: {
  env?: Record<string, string | undefined>;
  platform?: NodeJS.Platform;
  pathLookup?: (names: string[]) => string | null;
  exists?: (file: string) => boolean;
  listDir?: (dir: string) => string[];
}): string | null {
  const env = options?.env ?? process.env;
  const platform = options?.platform ?? process.platform;
  const exists = options?.exists ?? fs.existsSync;
  const listDir = options?.listDir ?? ((dir: string) => fs.readdirSync(dir));
  const pathLookup = options?.pathLookup ?? ((names: string[]) => findExecutable(names));
  const override = env.AICO_CODEX_BIN?.trim();
  if (override && exists(override)) return override;
  const onPath = pathLookup(platform === "win32" ? ["codex.cmd", "codex"] : ["codex"]);
  if (onPath) return onPath;
  if (platform !== "win32") return null;
  const local = env.LOCALAPPDATA;
  if (!local) return null;
  const binRoot = path.join(local, "OpenAI", "Codex", "bin");
  if (exists(binRoot)) {
    for (const entry of listDir(binRoot)) {
      const nested = path.join(binRoot, entry, "codex.exe");
      if (exists(nested)) return nested;
      if (entry.toLowerCase() === "codex.exe") return path.join(binRoot, entry);
    }
  }
  const windowsApps = path.join(local, "Microsoft", "WindowsApps", "codex.exe");
  if (exists(windowsApps)) return windowsApps;
  return null;
}

export function detectAgents(): AgentInstallStatus[] {
  const dsh = findExecutable(["dsh"]);
  const codex = findCodex();
  return [
    {
      id: "dsh",
      label: "DeepSeek Harness",
      installed: Boolean(dsh),
      command: dsh,
      hint: dsh
        ? `已找到 ${dsh}。发送时运行 dsh --profile acp。DeepSeek 密钥要在 Harness 的 Settings → Models → DeepSeek Official 里保存。`
        : "未在 PATH 中找到 dsh。这是 DeepSeek Harness，不是 Harness CI/CD。可安装桌面版，或运行 npx @deepseek-ai/dsh。接入命令是 dsh --profile acp。",
    },
    {
      id: "codex",
      label: "Codex",
      installed: Boolean(codex),
      command: codex,
      hint: codex
        ? `已找到 ${codex}。使用 codex exec，沙箱为 read-only。请先 codex login。这不是 AICO 里的 OpenAI 密钥。`
        : "未找到 codex。也会查找 %LOCALAPPDATA%\\OpenAI\\Codex\\bin 和 AICO_CODEX_BIN。安装后在终端运行 codex login。",
    },
  ];
}
