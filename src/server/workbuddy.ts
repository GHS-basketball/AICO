import { WORKBUDDY_API } from "../lib/catalog";
import { ProviderError } from "../lib/errors";
import type { WorkbuddySecrets } from "../lib/types";
import { extractSessionUpdate, applyTextPiece } from "./acp";
import { pickPermissionOption, type PermissionChoice } from "./permissions";
import { updateSecrets } from "./secrets";

const states = new Map<string, { redirectUri: string; expiresAt: number }>();

export function workbuddyRedirectUri(host: string): string {
  return `http://${host}/api/workbuddy/callback`;
}

export function authorizationUrl(clientId: string, redirectUri: string, state: string): string {
  const url = new URL(`${WORKBUDDY_API}/authorize`);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("scope", "user.task.readable user.task.invokable");
  url.searchParams.set("state", state);
  return url.toString();
}

export function consumeAuthState(state: string): { redirectUri: string } | null {
  const saved = states.get(state);
  states.delete(state);
  if (!saved || saved.expiresAt < Date.now()) return null;
  return { redirectUri: saved.redirectUri };
}

export function rememberAuthState(state: string, redirectUri: string): void {
  states.set(state, { redirectUri, expiresAt: Date.now() + 10 * 60 * 1000 });
}

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
};

export async function exchangeWorkbuddyCode(options: {
  clientId: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
  fetchImpl?: typeof fetch;
}): Promise<{ accessToken: string; refreshToken?: string; expiresAt: number }> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: options.code,
    redirect_uri: options.redirectUri,
    client_id: options.clientId,
    client_secret: options.clientSecret,
  });
  return readToken(body, options.fetchImpl);
}

export async function refreshWorkbuddyToken(options: {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  fetchImpl?: typeof fetch;
}): Promise<{ accessToken: string; refreshToken?: string; expiresAt: number }> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: options.refreshToken,
    client_id: options.clientId,
    client_secret: options.clientSecret,
  });
  return readToken(body, options.fetchImpl);
}

async function readToken(body: URLSearchParams, fetchImpl: typeof fetch = fetch) {
  const response = await fetchImpl(`${WORKBUDDY_API}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = (await response.json().catch(() => ({}))) as TokenResponse;
  if (!response.ok || !data.access_token) {
    throw new ProviderError(data.error_description || data.error || "WorkBuddy 授权失败。");
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
  };
}

export async function ensureWorkbuddyAccess(secrets: WorkbuddySecrets, fetchImpl?: typeof fetch): Promise<string> {
  if (!secrets.clientId || !secrets.clientSecret) {
    throw new ProviderError("还没有配置 WorkBuddy 的 Client ID 和 Client Secret。请先在开放平台注册应用，再打开「密钥与接口」。");
  }
  if (secrets.accessToken && (secrets.expiresAt || 0) > Date.now() + 60_000) return secrets.accessToken;
  if (!secrets.refreshToken) {
    throw new ProviderError("WorkBuddy 还没有完成用户授权。请在「密钥与接口」里点击「去授权」。");
  }
  const refreshed = await refreshWorkbuddyToken({
    clientId: secrets.clientId,
    clientSecret: secrets.clientSecret,
    refreshToken: secrets.refreshToken,
    fetchImpl,
  });
  await updateSecrets((current) => {
    current.workbuddy = {
      ...(current.workbuddy || { clientId: secrets.clientId, clientSecret: secrets.clientSecret }),
      clientId: secrets.clientId,
      clientSecret: current.workbuddy?.clientSecret || (secrets.source === "file" ? secrets.clientSecret : ""),
      accessToken: refreshed.accessToken,
      refreshToken: refreshed.refreshToken || secrets.refreshToken,
      expiresAt: refreshed.expiresAt,
    };
    return current;
  });
  return refreshed.accessToken;
}

type TaskRecord = {
  task_id?: string;
  link?: string;
  token?: string;
  status?: string;
  error?: { message?: string };
  message?: string;
};

export async function runWorkbuddyTurn(options: {
  secrets: WorkbuddySecrets;
  prompt: string;
  signal: AbortSignal;
  onDelta: (text: string) => void;
  onStatus: (text: string) => void;
  onPermission: (input: { title: string; detail: string; options: PermissionChoice[] }) => Promise<"allow" | "deny">;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const accessToken = await ensureWorkbuddyAccess(options.secrets, fetchImpl);
  options.onStatus("正在创建 WorkBuddy 云端任务…");
  const created = await taskRequest(fetchImpl, accessToken, "POST", `${WORKBUDDY_API}/tasks`, {
    name: "AICO",
    prompt: "这是 AICO 建立的协作会话。请等待下一条正式问题。",
  }, options.signal);
  const taskId = created.task_id;
  if (!taskId) throw new ProviderError("WorkBuddy 没有返回任务编号。");
  let link = created.link;
  let acpToken = created.token;
  for (let attempt = 0; attempt < 8 && (!link || !acpToken); attempt += 1) {
    options.onStatus("正在等待 ACP 连接信息…");
    await delay(1000, options.signal);
    const fresh = await taskRequest(fetchImpl, accessToken, "GET", `${WORKBUDDY_API}/tasks/${encodeURIComponent(taskId)}`, undefined, options.signal);
    link = fresh.link || link;
    acpToken = fresh.token || acpToken;
  }
  if (!link || !acpToken) throw new ProviderError("WorkBuddy 还没有给出 ACP 地址。请稍后重试。");
  await speakAcp({
    fetchImpl,
    link,
    token: acpToken,
    taskId,
    prompt: options.prompt,
    signal: options.signal,
    onDelta: options.onDelta,
    onStatus: options.onStatus,
    onPermission: options.onPermission,
  });
}

async function taskRequest(
  fetchImpl: typeof fetch,
  accessToken: string,
  method: "GET" | "POST",
  url: string,
  body: unknown,
  signal: AbortSignal,
): Promise<TaskRecord> {
  const response = await fetchImpl(url, {
    method,
    signal,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await response.json().catch(() => ({}))) as TaskRecord;
  if (!response.ok) {
    throw new ProviderError(data.message || data.error?.message || `WorkBuddy 任务接口失败（${response.status}）。`);
  }
  return data;
}

async function speakAcp(options: {
  fetchImpl: typeof fetch;
  link: string;
  token: string;
  taskId: string;
  prompt: string;
  signal: AbortSignal;
  onDelta: (text: string) => void;
  onStatus: (text: string) => void;
  onPermission: (input: { title: string; detail: string; options: PermissionChoice[] }) => Promise<"allow" | "deny">;
}): Promise<void> {
  const response = await options.fetchImpl(options.link, {
    headers: { Authorization: `Bearer ${options.token}`, Accept: "text/event-stream" },
    signal: options.signal,
  });
  if (!response.ok || !response.body) {
    throw new ProviderError(`无法连接 WorkBuddy ACP（${response.status}）。`);
  }
  const connectionId = response.headers.get("acp-connection-id") || response.headers.get("Acp-Connection-Id");
  if (!connectionId) throw new ProviderError("WorkBuddy 没有返回 Acp-Connection-Id。");
  const waiting = new Map<number | string, (message: Record<string, unknown>) => void>();
  const seen = new Map<string, string>();
  let nextId = 1;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const pump = (async () => {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const chunks = buffer.split(/\n\n/);
      buffer = chunks.pop() || "";
      for (const chunk of chunks) handleSse(chunk);
    }
  })();

  function handleSse(chunk: string) {
    const data = chunk
      .split(/\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .join("\n");
    if (!data) return;
    let message: Record<string, unknown>;
    try {
      message = JSON.parse(data) as Record<string, unknown>;
    } catch {
      return;
    }
    const id = message.id as number | string | undefined;
    const method = typeof message.method === "string" ? message.method : "";
    if (id != null && method) {
      void answer(id, method, message.params);
      return;
    }
    if (id != null && ("result" in message || "error" in message)) {
      waiting.get(id)?.(message);
      waiting.delete(id);
      return;
    }
    if (method === "session/update") {
      const piece = extractSessionUpdate(message.params);
      if (!piece) return;
      if (piece.status) options.onStatus(piece.status);
      const delta = applyTextPiece(seen, piece);
      if (delta) options.onDelta(delta);
    }
  }

  async function answer(id: number | string, method: string, params: unknown) {
    if (method === "session/request_permission") {
      const record = (params || {}) as { title?: string; description?: string; options?: PermissionChoice[] };
      const choices = Array.isArray(record.options) ? record.options : [];
      const decision = await options.onPermission({
        title: record.title || "WorkBuddy 需要确认",
        detail: record.description || "云端任务请求授权。AICO 不会自动同意。",
        options: choices,
      });
      const picked = pickPermissionOption(choices, decision);
      await post({
        jsonrpc: "2.0",
        id,
        result: picked
          ? { outcome: { outcome: "selected", optionId: picked.optionId } }
          : { outcome: { outcome: "cancelled" } },
      });
      return;
    }
    await post({ jsonrpc: "2.0", id, error: { code: -32601, message: "unsupported" } });
  }

  async function post(body: unknown) {
    await options.fetchImpl(options.link, {
      method: "POST",
      signal: options.signal,
      headers: {
        Authorization: `Bearer ${options.token}`,
        "Content-Type": "application/json",
        "Acp-Connection-Id": connectionId!,
      },
      body: JSON.stringify(body),
    });
  }

  async function rpc(method: string, params: unknown): Promise<unknown> {
    const id = nextId++;
    const responsePromise = new Promise<Record<string, unknown>>((resolve, reject) => {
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
    await post({ jsonrpc: "2.0", id, method, params });
    const message = await responsePromise;
    if (message.error) {
      const error = message.error as { message?: string };
      throw new ProviderError(error.message || `${method} 失败。`);
    }
    return message.result;
  }

  try {
    await rpc("initialize", {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false } },
      clientInfo: { name: "aico", version: "1.0.0" },
    });
    await rpc("session/load", { sessionId: options.taskId, cwd: "/workspace", mcpServers: [] });
    seen.clear();
    await rpc("session/prompt", { sessionId: options.taskId, prompt: [{ type: "text", text: options.prompt }] });
  } finally {
    await reader.cancel().catch(() => undefined);
    await pump.catch(() => undefined);
  }
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(), ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new DOMException("aborted", "AbortError"));
      },
      { once: true },
    );
  });
}
