import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { ProviderError } from "../lib/errors";
import { pickPermissionOption, type PermissionChoice } from "./permissions";

export type JsonRpc = {
  jsonrpc?: string;
  id?: number | string | null;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { message?: string };
};

export type StdioPeer = {
  send(line: string): void;
  onLine(callback: (line: string) => void): void;
  close(): void;
  closed?: Promise<number>;
};

type TextPiece = { id: string; mode: "append" | "replace"; text: string; status?: string };

export function extractSessionUpdate(params: unknown): TextPiece | null {
  if (!params || typeof params !== "object") return null;
  const update = (params as { update?: unknown }).update ?? params;
  if (!update || typeof update !== "object") return null;
  const record = update as Record<string, unknown>;
  const kind = String(record.sessionUpdate || "");
  const id = typeof record.messageId === "string" ? record.messageId : "default";
  if (kind === "agent_message_chunk" || kind === "agent_thought_chunk") {
    return { id, mode: "append", text: textOf(record.content) };
  }
  if (kind === "agent_message" || kind === "agent_thought") {
    return { id, mode: "replace", text: textOf(record.content) };
  }
  if (kind.includes("tool") || kind.includes("plan")) {
    const title = typeof record.title === "string" ? record.title : "";
    return title ? { id, mode: "append", text: "", status: title } : null;
  }
  return null;
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!content || typeof content !== "object") return "";
  if ("text" in content && typeof content.text === "string") return content.text;
  if (Array.isArray(content)) return content.map((item) => textOf(item)).join("");
  return "";
}

export function applyTextPiece(previous: Map<string, string>, piece: TextPiece): string {
  if (!piece.text) return "";
  if (piece.mode === "append") {
    previous.set(piece.id, `${previous.get(piece.id) || ""}${piece.text}`);
    return piece.text;
  }
  const prior = previous.get(piece.id) || "";
  previous.set(piece.id, piece.text);
  if (piece.text.startsWith(prior)) return piece.text.slice(prior.length);
  return prior ? `\n${piece.text}` : piece.text;
}

export async function runAcpTurn(options: {
  peer: StdioPeer;
  cwd: string;
  prompt: string;
  model?: string;
  signal: AbortSignal;
  onDelta: (text: string) => void;
  onStatus: (text: string) => void;
  onPermission: (input: { title: string; detail: string; options: PermissionChoice[] }) => Promise<"allow" | "deny">;
}): Promise<void> {
  let nextId = 1;
  const waiting = new Map<number | string, (message: JsonRpc) => void>();
  const seen = new Map<string, string>();

  options.peer.onLine((line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let message: JsonRpc;
    try {
      message = JSON.parse(trimmed) as JsonRpc;
    } catch {
      return;
    }
    if (message.id != null && message.method) {
      void answerServerRequest(message);
      return;
    }
    if (message.id != null && (message.result !== undefined || message.error)) {
      waiting.get(message.id)?.(message);
      waiting.delete(message.id);
      return;
    }
    if (message.method === "session/update") {
      const piece = extractSessionUpdate(message.params);
      if (!piece) return;
      if (piece.status) options.onStatus(piece.status);
      const delta = applyTextPiece(seen, piece);
      if (delta) options.onDelta(delta);
    }
  });

  async function answerServerRequest(message: JsonRpc) {
    if (message.method === "session/request_permission") {
      const params = (message.params || {}) as {
        title?: string;
        description?: string;
        toolCall?: { title?: string };
        options?: PermissionChoice[];
      };
      const choices = Array.isArray(params.options) ? params.options : [];
      const decision = await options.onPermission({
        title: params.title || params.toolCall?.title || "需要你的确认",
        detail: params.description || "智能体想执行一个需要授权的操作。默认不会自动同意写入或全盘访问。",
        options: choices,
      });
      const picked = pickPermissionOption(choices, decision);
      const result = picked
        ? { outcome: { outcome: "selected", optionId: picked.optionId } }
        : { outcome: { outcome: "cancelled" } };
      options.peer.send(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }));
      return;
    }
    options.peer.send(
      JSON.stringify({
        jsonrpc: "2.0",
        id: message.id,
        error: { code: -32601, message: "AICO 不处理这个请求。" },
      }),
    );
  }

  async function rpc(method: string, params: unknown): Promise<unknown> {
    const id = nextId++;
    const response = new Promise<JsonRpc>((resolve, reject) => {
      const onAbort = () => {
        waiting.delete(id);
        reject(new DOMException("aborted", "AbortError"));
      };
      if (options.signal.aborted) {
        onAbort();
        return;
      }
      options.signal.addEventListener("abort", onAbort, { once: true });
      waiting.set(id, (message) => {
        options.signal.removeEventListener("abort", onAbort);
        resolve(message);
      });
    });
    options.peer.send(JSON.stringify({ jsonrpc: "2.0", id, method, params }));
    const message = await (options.peer.closed
      ? Promise.race([
          response,
          options.peer.closed.then((code) => {
            throw new ProviderError(code === 0 ? "ACP 进程在回复前结束了。" : `ACP 进程退出（${code}）。`);
          }),
        ])
      : response);
    if (message.error) throw new ProviderError(message.error.message || `${method} 失败。`);
    return message.result;
  }

  await rpc("initialize", {
    protocolVersion: 1,
    clientCapabilities: { fs: { readTextFile: false, writeTextFile: false } },
    clientInfo: { name: "aico", version: "1.0.0" },
  });
  const created = (await rpc("session/new", { cwd: options.cwd, mcpServers: [] })) as { sessionId?: string };
  const sessionId = created?.sessionId;
  if (!sessionId) throw new ProviderError("ACP 没有返回会话编号。");
  if (options.model && options.model !== "default") {
    try {
      await rpc("session/set_config_option", { sessionId, configId: "model", value: options.model });
    } catch {
      options.onStatus("当前 Harness 配置没有接受模型切换，将使用它自己的默认模型。");
    }
  }
  await rpc("session/prompt", { sessionId, prompt: [{ type: "text", text: options.prompt }] });
  try {
    await rpc("session/close", { sessionId });
  } catch {
    // 关闭失败不影响已经拿到的回复。
  }
}

export function spawnStdio(command: string, args: string[], cwd: string, signal: AbortSignal): StdioPeer {
  const child: ChildProcessWithoutNullStreams = spawn(command, args, {
    cwd,
    shell: process.platform === "win32",
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  let buffer = "";
  let onLine: ((line: string) => void) | null = null;
  const stderr: string[] = [];
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || "";
    for (const line of lines) onLine?.(line);
  });
  child.stderr.on("data", (chunk: string) => {
    stderr.push(chunk);
    if (stderr.join("").length > 4000) stderr.shift();
  });
  const done = new Promise<number>((resolve) => {
    child.on("error", () => resolve(1));
    child.on("close", (code) => resolve(code ?? 1));
  });
  const kill = () => {
    if (!child.killed) child.kill();
  };
  signal.addEventListener("abort", kill, { once: true });
  return {
    send(line: string) {
      child.stdin.write(`${line}\n`);
    },
    onLine(callback) {
      onLine = callback;
    },
    close() {
      signal.removeEventListener("abort", kill);
      child.stdin.end();
      kill();
    },
    closed: done.then((code) => {
      if (buffer.trim()) onLine?.(buffer);
      if (code !== 0 && stderr.length) {
        return Promise.reject(new ProviderError(stderr.join("").trim().slice(0, 500)));
      }
      return code;
    }),
  };
}
