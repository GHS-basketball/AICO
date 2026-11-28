import { spawn } from "node:child_process";
import { ProviderError } from "../lib/errors";

const SAFE_MODEL = /^[\w./:-]{1,120}$/;

export function codexExecArgs(model: string | undefined): string[] {
  const args = ["exec", "--json", "--sandbox", "read-only", "--ephemeral", "--skip-git-repo-check", "--color", "never"];
  if (model && model !== "default" && SAFE_MODEL.test(model)) args.push("--model", model);
  args.push("-");
  return args;
}

export type CodexPiece =
  | { kind: "delta"; text: string }
  | { kind: "status"; text: string }
  | { kind: "ignore" };

export function consumeCodexEvent(event: unknown, seen: Map<string, string>): CodexPiece {
  if (!event || typeof event !== "object") return { kind: "ignore" };
  const record = event as { type?: string; item?: { id?: string; type?: string; text?: string; command?: string } };
  if (record.type === "error") {
    const message = "message" in record && typeof record.message === "string" ? record.message : "Codex 返回了错误。";
    throw new ProviderError(message);
  }
  const item = record.item;
  if (!item) return { kind: "ignore" };
  if (item.type === "command_execution" || item.type === "todo_list" || item.type === "web_search") {
    return { kind: "status", text: item.command ? `正在执行只读命令` : "Codex 正在处理" };
  }
  if (item.type !== "agent_message" || typeof item.text !== "string") return { kind: "ignore" };
  const id = item.id || "message";
  const prior = seen.get(id) || "";
  if (record.type === "item.completed" || record.type === "item.updated" || record.type === "item.started") {
    if (item.text.startsWith(prior)) {
      const delta = item.text.slice(prior.length);
      seen.set(id, item.text);
      return delta ? { kind: "delta", text: delta } : { kind: "ignore" };
    }
    seen.set(id, item.text);
    return { kind: "delta", text: prior ? `\n${item.text}` : item.text };
  }
  return { kind: "ignore" };
}

export async function runCodexExec(options: {
  command: string;
  model?: string;
  prompt: string;
  cwd: string;
  signal: AbortSignal;
  onDelta: (text: string) => void;
  onStatus: (text: string) => void;
}): Promise<void> {
  const args = codexExecArgs(options.model);
  if (args.includes("--yolo") || args.includes("danger-full-access")) {
    throw new ProviderError("Codex 启动参数不安全，已取消。");
  }
  const child = spawn(options.command, args, {
    cwd: options.cwd,
    shell: process.platform === "win32",
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  const seen = new Map<string, string>();
  let buffer = "";
  let failure: Error | null = null;
  const stderr: string[] = [];
  child.stdin.write(options.prompt);
  child.stdin.end();
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  const kill = () => {
    if (!child.killed) child.kill();
  };
  options.signal.addEventListener("abort", kill, { once: true });
  child.stdout.on("data", (chunk: string) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || "";
    for (const line of lines) {
      if (failure) return;
      const trimmed = line.trim();
      if (!trimmed.startsWith("{")) continue;
      try {
        const piece = consumeCodexEvent(JSON.parse(trimmed), seen);
        if (piece.kind === "delta") options.onDelta(piece.text);
        if (piece.kind === "status") options.onStatus(piece.text);
      } catch (error) {
        failure = error instanceof Error ? error : new ProviderError("Codex 输出无法解析。");
        kill();
      }
    }
  });
  child.stderr.on("data", (chunk: string) => {
    stderr.push(chunk);
  });
  const code = await new Promise<number>((resolve, reject) => {
    child.on("error", (error) => reject(error));
    child.on("close", (exitCode) => resolve(exitCode ?? 1));
  });
  options.signal.removeEventListener("abort", kill);
  if (failure) throw failure;
  if (options.signal.aborted) throw new DOMException("aborted", "AbortError");
  if (buffer.trim().startsWith("{")) {
    const piece = consumeCodexEvent(JSON.parse(buffer), seen);
    if (piece.kind === "delta") options.onDelta(piece.text);
  }
  if (code !== 0 && seen.size === 0) {
    throw new ProviderError(
      stderr.join("").trim().slice(0, 500) || `Codex 退出了（${code}）。请确认已经登录，并且当前目录允许只读运行。`,
    );
  }
}
