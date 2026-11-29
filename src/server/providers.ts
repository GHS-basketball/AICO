import fs from "node:fs";
import path from "node:path";
import { renderSharedPrompt } from "../lib/agent-prompt";
import { answerFromGuide } from "../lib/guide";
import { answerAsPicker, DEFAULT_SCORING } from "../lib/scoring";
import { ARK_BASE_URL } from "../lib/catalog";
import { craftDemoReply } from "../lib/demo";
import { errorMessage, friendlyProviderError, ProviderError } from "../lib/errors";
import { buildModelInput } from "../lib/transcript";
import type { HistoryItem, ResolvedSecrets, RosterEntry, Target } from "../lib/types";
import type { ReadyEntry, ScoringSettings } from "../lib/scoring";
import { joinChatCompletions, joinModels } from "../lib/urls";
import { runAcpTurn, spawnStdio } from "./acp";
import { runCodexExec } from "./codex";
import { findCodex, findExecutable } from "./local-bin";
import { askPermission } from "./permissions";
import { runWorkbuddyTurn } from "./workbuddy";

type FetchImpl = typeof fetch;

const TIMEOUT_MS = 120_000;

export async function streamModel(options: {
  target: Target;
  roster: RosterEntry[];
  history: HistoryItem[];
  secrets: ResolvedSecrets;
  signal: AbortSignal;
  onDelta: (text: string) => void;
  onStatus?: (text: string) => void;
  onPermission?: (input: { title: string; detail: string; options: { optionId: string; kind?: string; name?: string }[] }) => Promise<"allow" | "deny">;
  fetchImpl?: FetchImpl;
  scoring?: ScoringSettings;
  readyRoster?: ReadyEntry[];
  skillContext?: string;
}): Promise<void> {
  const built = buildModelInput({
    self: options.target,
    roster: options.roster,
    history: options.history,
    skillContext: options.skillContext,
  });
  const system = built.system;
  const messages = built.messages;
  const fetchImpl = options.fetchImpl ?? fetch;
  const slow = options.target.provider === "dsh" || options.target.provider === "codex" || options.target.provider === "workbuddy";
  const signal = AbortSignal.any([options.signal, timeoutSignal(slow ? 10 * 60 * 1000 : TIMEOUT_MS)]);
  const onStatus = options.onStatus ?? (() => undefined);
  const onPermission =
    options.onPermission ??
    (async () => {
      return "deny" as const;
    });

  switch (options.target.provider) {
    case "demo": {
      const text = craftDemoReply({
        name: options.target.name,
        systemPrompt: options.target.systemPrompt,
        history: options.history,
        roster: options.roster.map((item) => item.name),
        direct: options.target.direct,
      });
      await streamText(text, options.onDelta, signal);
      return;
    }
    case "guide": {
      const guidePath = path.join(process.cwd(), "接入指南.md");
      const markdown = fs.readFileSync(guidePath, "utf8");
      const lastUser = [...options.history].reverse().find((item) => item.role === "user");
      await streamText(answerFromGuide(lastUser?.content || "", markdown), options.onDelta, signal);
      return;
    }
    case "picker": {
      const lastUser = [...options.history].reverse().find((item) => item.role === "user");
      await streamText(
        answerAsPicker({
          question: lastUser?.content || "",
          scoring: options.scoring ?? DEFAULT_SCORING,
          roster: options.readyRoster ?? [],
        }),
        options.onDelta,
        signal,
      );
      return;
    }
    case "openai":
      await streamOpenAICompatible({
        url: "https://api.openai.com/v1/chat/completions",
        apiKey: requiredKey(options.secrets.openai, "OpenAI"),
        model: options.target.model,
        system,
        messages,
        providerName: "OpenAI",
        signal,
        onDelta: options.onDelta,
        fetchImpl,
      });
      return;
    case "xai":
      await streamOpenAICompatible({
        url: "https://api.x.ai/v1/chat/completions",
        apiKey: requiredKey(options.secrets.xai, "Grok"),
        model: options.target.model,
        system,
        messages,
        providerName: "Grok",
        signal,
        onDelta: options.onDelta,
        fetchImpl,
      });
      return;
    case "doubao":
      await streamOpenAICompatible({
        url: joinChatCompletions(ARK_BASE_URL),
        apiKey: requiredKey(options.secrets.doubao, "豆包"),
        model: options.target.model,
        system,
        messages,
        providerName: "豆包",
        signal,
        onDelta: options.onDelta,
        fetchImpl,
      });
      return;
    case "dsh":
      await runHarness({
        target: options.target,
        system,
        messages,
        signal,
        onDelta: options.onDelta,
        onStatus,
        onPermission,
      });
      return;
    case "codex":
      await runCodex({
        target: options.target,
        system,
        messages,
        signal,
        onDelta: options.onDelta,
        onStatus,
      });
      return;
    case "workbuddy":
      if (!options.secrets.workbuddy) {
        throw new ProviderError("还没有配置 WorkBuddy。请在「密钥与接口」填写开放平台的 Client ID 和 Client Secret，并完成授权。");
      }
      onStatus("WorkBuddy 云端任务可能需要一会儿。");
      await runWorkbuddyTurn({
        secrets: options.secrets.workbuddy,
        prompt: renderSharedPrompt(system, messages),
        signal,
        onDelta: options.onDelta,
        onStatus,
        onPermission,
        fetchImpl,
      });
      return;
    case "custom": {
      const endpoint = options.secrets.custom.find((item) => item.id === options.target.customId);
      if (!endpoint) {
        throw new ProviderError("找不到这个自定义接口。请在「密钥与接口」里重新添加。");
      }
      await streamOpenAICompatible({
        url: joinChatCompletions(endpoint.baseUrl),
        apiKey: requiredKey(endpoint.apiKey, endpoint.name),
        model: options.target.model,
        system,
        messages,
        providerName: endpoint.name,
        signal,
        onDelta: options.onDelta,
        fetchImpl,
      });
      return;
    }
    case "anthropic":
      await streamAnthropic({
        apiKey: requiredKey(options.secrets.anthropic, "Claude"),
        model: options.target.model,
        system,
        messages,
        signal,
        onDelta: options.onDelta,
        fetchImpl,
      });
      return;
    case "gemini":
      await streamGemini({
        apiKey: requiredKey(options.secrets.gemini, "Gemini"),
        model: options.target.model,
        system,
        messages,
        signal,
        onDelta: options.onDelta,
        fetchImpl,
      });
      return;
    default:
      throw new ProviderError("不支持的提供商。");
  }
}

function requiredKey(key: string | undefined, name: string): string {
  if (!key) {
    throw new ProviderError(`还没有配置 ${name} 的 API 密钥。请打开「密钥与接口」填写，或写入 .env.local。`);
  }
  return key;
}

async function runHarness(options: {
  target: Target;
  system: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  signal: AbortSignal;
  onDelta: (text: string) => void;
  onStatus: (text: string) => void;
  onPermission: (input: { title: string; detail: string; options: { optionId: string; kind?: string; name?: string }[] }) => Promise<"allow" | "deny">;
}): Promise<void> {
  const command = findExecutable(["dsh"]);
  if (!command) {
    throw new ProviderError(
      "没有在 PATH 里找到 DeepSeek Harness（dsh）。这不是 Harness CI/CD，也不是 Cursor 插件。可以安装桌面版，或运行 npx @deepseek-ai/dsh。接入命令是 dsh --profile acp。密钥填在 Harness 的 Settings → Models → DeepSeek Official。",
    );
  }
  options.onStatus("正在连接 DeepSeek Harness…");
  const peer = spawnStdio(command, ["--profile", "acp"], process.cwd(), options.signal);
  void peer.closed?.catch(() => undefined);
  try {
    await runAcpTurn({
      peer,
      cwd: process.cwd(),
      prompt: renderSharedPrompt(options.system, options.messages),
      model: options.target.model,
      signal: options.signal,
      onDelta: options.onDelta,
      onStatus: options.onStatus,
      onPermission: options.onPermission,
    });
  } finally {
    peer.close();
  }
}

async function runCodex(options: {
  target: Target;
  system: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  signal: AbortSignal;
  onDelta: (text: string) => void;
  onStatus: (text: string) => void;
}): Promise<void> {
  const command = findCodex();
  if (!command) {
    throw new ProviderError(
      "没有找到 Codex CLI。请安装官方 Codex CLI，然后运行 codex login（ChatGPT 账号）或 codex login --with-api-key。这不是 AICO 设置里的 OpenAI 密钥。Windows 也会查找 %LOCALAPPDATA%\\OpenAI\\Codex\\bin，或用 AICO_CODEX_BIN 指向 codex.exe。未安装时应用的其他功能不受影响。",
    );
  }
  options.onStatus("正在通过 Codex 工作（只读沙箱，不会自动同意全盘访问）…");
  await runCodexExec({
    command,
    model: options.target.model,
    prompt: renderSharedPrompt(options.system, options.messages),
    cwd: process.cwd(),
    signal: options.signal,
    onDelta: options.onDelta,
    onStatus: options.onStatus,
  });
}

export async function streamText(text: string, onDelta: (chunk: string) => void, signal: AbortSignal): Promise<void> {
  const chars = Array.from(text);
  const size = 8;
  for (let index = 0; index < chars.length; index += size) {
    if (signal.aborted) throw abortReason(signal);
    onDelta(chars.slice(index, index + size).join(""));
    await delay(demoDelay(), signal);
  }
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (ms === 0) {
      if (signal.aborted) reject(abortReason(signal));
      else resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortReason(signal));
    };
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  });
}

function abortReason(signal: AbortSignal): Error {
  return signal.reason instanceof Error ? signal.reason : new DOMException("aborted", "AbortError");
}

function timeoutSignal(ms: number): AbortSignal {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException("timeout", "TimeoutError")), ms);
  timer.unref?.();
  return controller.signal;
}

function demoDelay(): number {
  return process.env.AICO_FAST_DEMO === "1" ? 0 : 28;
}

async function streamOpenAICompatible(options: {
  url: string;
  apiKey: string;
  model: string;
  system: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  providerName: string;
  signal: AbortSignal;
  onDelta: (text: string) => void;
  fetchImpl: FetchImpl;
}): Promise<void> {
  const response = await options.fetchImpl(options.url, {
    method: "POST",
    signal: options.signal,
    headers: {
      Authorization: `Bearer ${options.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: options.model,
      stream: true,
      messages: [{ role: "system", content: options.system }, ...options.messages],
    }),
  });
  if (!response.ok) {
    throw new ProviderError(
      friendlyProviderError(response.status, await response.text(), options.providerName),
      response.status,
    );
  }
  await readSse(response, (json) => {
    const record = json as { error?: { message?: string } };
    if (record.error?.message) throw new ProviderError(record.error.message);
    const text = openAIDelta(json);
    if (text) options.onDelta(text);
  });
}

async function streamAnthropic(options: {
  apiKey: string;
  model: string;
  system: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  signal: AbortSignal;
  onDelta: (text: string) => void;
  fetchImpl: FetchImpl;
}): Promise<void> {
  const response = await options.fetchImpl("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal: options.signal,
    headers: {
      "x-api-key": options.apiKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: options.model,
      max_tokens: 4096,
      stream: true,
      system: options.system,
      messages: options.messages,
    }),
  });
  if (!response.ok) {
    throw new ProviderError(friendlyProviderError(response.status, await response.text(), "Claude"), response.status);
  }
  await readSse(response, (json) => {
    const record = json as {
      type?: string;
      delta?: { type?: string; text?: string };
      error?: { message?: string };
    };
    if (record.type === "error") {
      throw new ProviderError(record.error?.message || "Claude 返回了错误。");
    }
    if (record.type === "content_block_delta" && record.delta?.type === "text_delta" && record.delta.text) {
      options.onDelta(record.delta.text);
    }
  });
}

async function streamGemini(options: {
  apiKey: string;
  model: string;
  system: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  signal: AbortSignal;
  onDelta: (text: string) => void;
  fetchImpl: FetchImpl;
}): Promise<void> {
  const model = options.model.replace(/^models\//, "");
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
  const response = await options.fetchImpl(url, {
    method: "POST",
    signal: options.signal,
    headers: {
      "x-goog-api-key": options.apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: options.system }] },
      contents: options.messages.map((message) => ({
        role: message.role === "assistant" ? "model" : "user",
        parts: [{ text: message.content }],
      })),
      generationConfig: { maxOutputTokens: 4096 },
    }),
  });
  if (!response.ok) {
    throw new ProviderError(friendlyProviderError(response.status, await response.text(), "Gemini"), response.status);
  }
  await readSse(response, (json) => {
    const record = json as {
      error?: { message?: string };
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    if (record.error?.message) throw new ProviderError(record.error.message);
    const parts = record.candidates?.[0]?.content?.parts ?? [];
    const text = parts.map((part) => part.text || "").join("");
    if (text) options.onDelta(text);
  });
}

function openAIDelta(json: unknown): string {
  const record = json as {
    choices?: Array<{ delta?: { content?: unknown } }>;
  };
  const content = record.choices?.[0]?.delta?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && "text" in part && typeof part.text === "string") return part.text;
        return "";
      })
      .join("");
  }
  return "";
}

async function readSse(response: Response, onJson: (json: unknown) => void): Promise<void> {
  if (!response.body) throw new ProviderError("模型响应里没有内容。");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        consumeSseLine(line, onJson);
      }
    }
    const tail = buffer.trim();
    if (tail.startsWith("data:")) consumeSseLine(tail, onJson);
    else if (tail.startsWith("{") || tail.startsWith("[")) {
      const parsed = JSON.parse(tail) as unknown;
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) onJson(item);
    }
  } finally {
    reader.releaseLock();
  }
}

function consumeSseLine(line: string, onJson: (json: unknown) => void): void {
  const trimmed = line.trim();
  if (!trimmed.startsWith("data:")) return;
  const payload = trimmed.slice(5).trim();
  if (!payload || payload === "[DONE]") return;
  try {
    onJson(JSON.parse(payload));
  } catch (error) {
    if (error instanceof SyntaxError) return;
    throw error;
  }
}

export async function testConnection(options: {
  url: string;
  headers: Record<string, string>;
  providerName: string;
  fetchImpl?: FetchImpl;
}): Promise<string> {
  const fetchImpl = options.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await fetchImpl(options.url, {
      method: "GET",
      headers: options.headers,
      signal: timeoutSignal(20_000),
    });
  } catch (error) {
    const message = errorMessage(error);
    throw new ProviderError(message || `无法连接到 ${options.providerName}。`);
  }
  if (!response.ok) {
    throw new ProviderError(friendlyProviderError(response.status, await response.text(), options.providerName), response.status);
  }
  return `${options.providerName} 连接成功。`;
}

export function modelsUrlForCustom(baseUrl: string): string {
  return joinModels(baseUrl);
}
