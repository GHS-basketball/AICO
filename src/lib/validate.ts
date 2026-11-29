import { normalizeScoring, type ReadyEntry } from "./scoring";
import type { ChatRequest, HistoryItem, ProviderId, ReplyMode, Target } from "./types";

const PROVIDERS = new Set<ProviderId>([
  "openai",
  "anthropic",
  "gemini",
  "xai",
  "doubao",
  "dsh",
  "codex",
  "workbuddy",
  "custom",
  "demo",
  "guide",
  "picker",
]);
const MODEL_OPTIONAL = new Set<ProviderId>(["demo", "guide", "picker", "dsh", "codex", "workbuddy"]);
const ID_PATTERN = /^[a-zA-Z0-9_-]{1,80}$/;
const MAX_TARGETS = 8;
const MAX_HISTORY = 80;
const MAX_CONTENT = 16000;
const MAX_PROMPT = 4000;

export function parseChatRequest(body: unknown): ChatRequest | { error: string } {
  if (!body || typeof body !== "object") return { error: "请求格式不正确。" };
  const record = body as Record<string, unknown>;
  const mode = record.mode === "serial" ? "serial" : record.mode === "parallel" ? "parallel" : null;
  if (!mode) return { error: "回复方式只能是同时或依次。" };

  if (!Array.isArray(record.targets) || record.targets.length === 0) {
    return { error: "没有需要回复的参与者。" };
  }
  if (record.targets.length > MAX_TARGETS) {
    return { error: `一次最多让 ${MAX_TARGETS} 位参与者回复。` };
  }
  if (!Array.isArray(record.history)) return { error: "缺少对话记录。" };
  if (!Array.isArray(record.roster)) return { error: "缺少参与者名单。" };

  const history: HistoryItem[] = [];
  const sourceHistory = record.history.slice(-MAX_HISTORY);
  for (const item of sourceHistory) {
    if (!item || typeof item !== "object") return { error: "对话记录里有无法识别的内容。" };
    const row = item as Record<string, unknown>;
    if (row.role !== "user" && row.role !== "assistant") return { error: "对话角色不正确。" };
    if (typeof row.content !== "string") return { error: "对话内容不正确。" };
    const content = row.content.slice(0, MAX_CONTENT);
    if (!content.trim()) continue;
    history.push({
      role: row.role,
      content,
      participantId: optionalId(row.participantId),
      participantName: optionalShort(row.participantName, 40),
    });
  }

  const roster = [];
  for (const item of record.roster.slice(0, 24)) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    if (typeof row.id !== "string" || !ID_PATTERN.test(row.id)) continue;
    if (typeof row.name !== "string" || !row.name.trim()) continue;
    roster.push({ id: row.id, name: row.name.trim().slice(0, 40) });
  }

  const targets: Target[] = [];
  for (const item of record.targets) {
    if (!item || typeof item !== "object") return { error: "参与者信息不完整。" };
    const row = item as Record<string, unknown>;
    if (typeof row.messageId !== "string" || !ID_PATTERN.test(row.messageId)) {
      return { error: "消息编号不正确。" };
    }
    if (typeof row.id !== "string" || !ID_PATTERN.test(row.id)) return { error: "参与者编号不正确。" };
    if (typeof row.name !== "string" || !row.name.trim()) return { error: "参与者需要一个名字。" };
    if (typeof row.provider !== "string" || !PROVIDERS.has(row.provider as ProviderId)) {
      return { error: "有不支持的模型提供商。" };
    }
    const provider = row.provider as ProviderId;
    const model = typeof row.model === "string" ? row.model.trim() : "";
    if (!MODEL_OPTIONAL.has(provider) && !model) return { error: `${row.name} 还没有填写模型。` };
    if (model.length > 200) return { error: "模型名称过长。" };
    if (provider === "custom" && (typeof row.customId !== "string" || !ID_PATTERN.test(row.customId))) {
      return { error: `${row.name} 的自定义接口无效。` };
    }
    const systemPrompt = typeof row.systemPrompt === "string" ? row.systemPrompt.slice(0, MAX_PROMPT) : "";
    targets.push({
      messageId: row.messageId,
      id: row.id,
      name: row.name.trim().slice(0, 40),
      provider,
      model: provider === "demo" || provider === "guide" || provider === "picker" ? provider : model || "default",
      systemPrompt,
      customId: provider === "custom" ? (row.customId as string) : undefined,
      direct: Boolean(row.direct),
    });
  }

  return { mode: mode as ReplyMode, history, roster, targets, advise: parseAdvise(record) };
}

function parseAdvise(record: Record<string, unknown>): ChatRequest["advise"] {
  const scoring = normalizeScoring(record.scoring);
  const roster: ReadyEntry[] = [];
  if (Array.isArray(record.readyRoster)) {
    for (const item of record.readyRoster.slice(0, 24)) {
      if (!item || typeof item !== "object") continue;
      const row = item as Record<string, unknown>;
      if (typeof row.id !== "string" || !ID_PATTERN.test(row.id)) continue;
      if (typeof row.name !== "string" || typeof row.provider !== "string" || !PROVIDERS.has(row.provider as ProviderId)) continue;
      roster.push({
        id: row.id,
        name: row.name.trim().slice(0, 40),
        provider: row.provider as ProviderId,
        model: typeof row.model === "string" && row.model.trim() ? row.model.trim().slice(0, 200) : "default",
        ready: Boolean(row.ready),
      });
    }
  }
  return { scoring, roster };
}

function optionalId(value: unknown): string | undefined {
  if (typeof value !== "string" || !ID_PATTERN.test(value)) return undefined;
  return value;
}

function optionalShort(value: unknown, max: number): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  return value.trim().slice(0, max);
}

export function isLocalHost(hostHeader: string | null): boolean {
  if (!hostHeader) return false;
  return /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(hostHeader);
}
