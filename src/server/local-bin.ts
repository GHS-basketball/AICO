import { spawnSync } from "node:child_process";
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

export function detectAgents(): AgentInstallStatus[] {
  const dsh = findExecutable(["dsh"]);
  const codex = findExecutable(process.platform === "win32" ? ["codex.cmd", "codex"] : ["codex"]);
  return [
    {
      id: "dsh",
      label: "DeepSeek Harness",
      installed: Boolean(dsh),
      command: dsh,
      hint: dsh
        ? `已找到 ${dsh}。发送消息时会运行 dsh --profile acp。`
        : "未在 PATH 中找到 dsh。可安装桌面版，或运行 npx @deepseek-ai/dsh 完成安装后再打开本应用。接入使用官方 ACP：dsh --profile acp。",
    },
    {
      id: "codex",
      label: "Codex",
      installed: Boolean(codex),
      command: codex,
      hint: codex
        ? `已找到 ${codex}。调用时使用 codex exec，沙箱为 read-only。`
        : "未在 PATH 中找到 codex。请安装 OpenAI Codex CLI，并用 ChatGPT 登录或配置 API 密钥。Windows 上安装后应能在终端运行 codex。",
    },
  ];
}
