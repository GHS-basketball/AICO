import type { Participant, ProviderId } from "./types";

/** 相对费用指数，越小越省。对照公开标价的高低顺序，日期见 SCORE_AS_OF。不是账单。 */
export const SCORE_AS_OF = "2026-11-28";

export type ScorePreset = "economy" | "balanced" | "quality";
export type TaskKind = "qa" | "writing" | "coding" | "reasoning" | "agent";
export type ScoreWeights = { cost: number; fit: number; ready: number };
export type ScoringSettings = { preset: ScorePreset; weights: ScoreWeights | null };

export type ModelProfile = {
  provider: ProviderId;
  model: string;
  cost: number;
  fit: Record<TaskKind, number>;
  note: string;
};

export type ReadyEntry = {
  id: string;
  name: string;
  provider: ProviderId;
  model: string;
  ready: boolean;
};

const FIT = (qa: number, writing: number, coding: number, reasoning: number, agent: number): Record<TaskKind, number> => ({
  qa,
  writing,
  coding,
  reasoning,
  agent,
});

export const MODEL_PROFILES: ModelProfile[] = [
  { provider: "gemini", model: "gemini-2.0-flash", cost: 6, fit: FIT(4, 3, 3, 2, 0), note: "Gemini Flash 档，公开价通常低于 Pro。" },
  { provider: "doubao", model: "doubao-seed-2-1-lite-260915", cost: 7, fit: FIT(4, 4, 3, 2, 0), note: "豆包 Lite，方舟档位里更便宜的一侧。" },
  { provider: "openai", model: "gpt-4o-mini", cost: 8, fit: FIT(4, 3, 3, 2, 0), note: "OpenAI 小型号，公开价远低于旗舰。" },
  { provider: "dsh", model: "deepseek-v4-flash", cost: 9, fit: FIT(4, 4, 4, 3, 4), note: "DeepSeek Flash。Harness 里还要看账户余额。" },
  { provider: "anthropic", model: "claude-haiku-4-5", cost: 11, fit: FIT(4, 3, 3, 2, 0), note: "Claude Haiku，公开价低于 Sonnet / Opus。" },
  { provider: "gemini", model: "gemini-2.5-flash", cost: 12, fit: FIT(4, 4, 4, 3, 0), note: "Gemini 2.5 Flash。" },
  { provider: "openai", model: "gpt-4.1-mini", cost: 14, fit: FIT(4, 4, 4, 3, 0), note: "GPT-4.1 mini。" },
  { provider: "xai", model: "grok-3-mini", cost: 16, fit: FIT(4, 3, 3, 2, 0), note: "Grok 小型号。调用仍要 xAI 预充值，和 Grok Bot 套餐无关。" },
  { provider: "doubao", model: "doubao-seed-2-1-turbo-260628", cost: 20, fit: FIT(4, 4, 4, 3, 0), note: "豆包 Turbo。" },
  { provider: "dsh", model: "deepseek-v4-pro", cost: 24, fit: FIT(5, 4, 5, 4, 5), note: "DeepSeek Pro，适合代码和稍难的问题。" },
  { provider: "doubao", model: "doubao-seed-2-1-pro-260915", cost: 30, fit: FIT(5, 5, 4, 4, 0), note: "豆包 Pro，比 Lite 贵。" },
  { provider: "custom", model: "default", cost: 36, fit: FIT(3, 3, 3, 2, 1), note: "自定义接口的真实价格以该服务商公开标价为准，这里只作中性估计。" },
  { provider: "openai", model: "gpt-4o", cost: 38, fit: FIT(4, 4, 4, 3, 0), note: "GPT-4o，短问答通常不必用它。" },
  { provider: "xai", model: "grok-3", cost: 42, fit: FIT(4, 4, 4, 3, 0), note: "Grok 3。" },
  { provider: "openai", model: "gpt-4.1", cost: 48, fit: FIT(5, 5, 5, 4, 0), note: "GPT-4.1。" },
  { provider: "anthropic", model: "claude-sonnet-4-5", cost: 52, fit: FIT(5, 5, 5, 4, 0), note: "Claude Sonnet。" },
  { provider: "codex", model: "default", cost: 55, fit: FIT(2, 2, 5, 3, 5), note: "Codex 适合改代码和看仓库，不适合拿来做短问答。" },
  { provider: "gemini", model: "gemini-2.5-pro", cost: 58, fit: FIT(5, 5, 5, 5, 0), note: "Gemini Pro。" },
  { provider: "workbuddy", model: "default", cost: 62, fit: FIT(2, 2, 3, 2, 4), note: "WorkBuddy 云端任务。个人账号目前通常还不能正式开通。" },
  { provider: "xai", model: "grok-4", cost: 78, fit: FIT(5, 5, 5, 5, 0), note: "Grok 4，费用高，且需要 xAI 预充值。" },
  { provider: "anthropic", model: "claude-opus-4-1", cost: 92, fit: FIT(5, 5, 5, 5, 0), note: "Claude Opus，旗舰价格。" },
];

const MIN_FIT: Record<TaskKind, number> = { qa: 3, writing: 3, coding: 3, reasoning: 4, agent: 3 };

export const PRESET_WEIGHTS: Record<ScorePreset, ScoreWeights> = {
  economy: { cost: 0.7, fit: 0.2, ready: 0.1 },
  balanced: { cost: 0.34, fit: 0.41, ready: 0.25 },
  quality: { cost: 0.12, fit: 0.63, ready: 0.25 },
};

export const PRESET_LABEL: Record<ScorePreset, string> = {
  economy: "省钱",
  balanced: "均衡",
  quality: "质量",
};

export const TASK_LABEL: Record<TaskKind, string> = {
  qa: "简短问答",
  writing: "写作",
  coding: "写代码",
  reasoning: "深度推理",
  agent: "本地或云端智能体",
};

export const DEFAULT_SCORING: ScoringSettings = { preset: "economy", weights: null };

const BUILTINS = new Set<ProviderId>(["demo", "guide", "picker"]);

export function isBillable(provider: ProviderId): boolean {
  return !BUILTINS.has(provider);
}

export function normalizeScoring(value: unknown): ScoringSettings {
  if (!value || typeof value !== "object") return DEFAULT_SCORING;
  const record = value as { preset?: unknown; weights?: unknown };
  const preset: ScorePreset =
    record.preset === "balanced" || record.preset === "quality" || record.preset === "economy" ? record.preset : "economy";
  return { preset, weights: normalizeWeights(record.weights) };
}

export function normalizeWeights(value: unknown): ScoreWeights | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Partial<ScoreWeights>;
  const cost = Number(record.cost);
  const fit = Number(record.fit);
  const ready = Number(record.ready);
  if (![cost, fit, ready].every((item) => Number.isFinite(item) && item >= 0)) return null;
  const sum = cost + fit + ready;
  if (sum <= 0) return null;
  return { cost: cost / sum, fit: fit / sum, ready: ready / sum };
}

export function effectiveWeights(settings: ScoringSettings): ScoreWeights {
  return settings.weights ?? PRESET_WEIGHTS[settings.preset];
}

export function detectTask(text: string): TaskKind {
  if (/仓库|本地文件|命令|执行|codex|harness|dsh|改代码|看项目/i.test(text)) return "agent";
  if (/代码|编程|bug|重构|函数|脚本|实现一个/i.test(text)) return "coding";
  if (/证明|推理|复杂|多步|规划系统|权衡/i.test(text)) return "reasoning";
  if (/写一|文章|文案|润色|改写|故事/i.test(text)) return "writing";
  return "qa";
}

export function looksSimple(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length === 0 || trimmed.length > 80) return false;
  if (trimmed.includes("```")) return false;
  return detectTask(trimmed) === "qa";
}

export function profileFor(provider: ProviderId, model: string): ModelProfile {
  const exact = MODEL_PROFILES.find((item) => item.provider === provider && item.model === model);
  if (exact) return exact;
  const lowered = model.toLowerCase();
  if (provider === "custom") {
    const cheap = /mini|lite|flash|haiku|small/.test(lowered);
    return { ...MODEL_PROFILES.find((item) => item.provider === "custom")!, cost: cheap ? 12 : 36, model };
  }
  const family = MODEL_PROFILES.filter((item) => item.provider === provider);
  if (/mini|lite|flash|haiku|turbo/.test(lowered)) return family.slice().sort((a, b) => a.cost - b.cost)[0] ?? fallback(provider, model);
  if (/opus|grok-4|pro/.test(lowered) && !lowered.includes("lite")) {
    return family.slice().sort((a, b) => b.cost - a.cost)[0] ?? fallback(provider, model);
  }
  return family[0] ? { ...family[0], model } : fallback(provider, model);
}

function fallback(provider: ProviderId, model: string): ModelProfile {
  return { provider, model, cost: 40, fit: FIT(3, 3, 3, 2, 0), note: "没有这份模型的公开档位，按中等费用估计。" };
}

export function missingStep(provider: ProviderId): string {
  switch (provider) {
    case "openai":
      return "还没有可用的 OpenAI API 密钥。问小导「怎么加入 ChatGPT」，或看《接入指南.md》。chatgpt.com 的登录不能导入。";
    case "anthropic":
      return "还没有 Claude 的 API 密钥。问小导「怎么加入 Claude」。";
    case "gemini":
      return "还没有 Gemini 的 API 密钥。问小导「怎么加入 Gemini」。";
    case "xai":
      return "Grok 要用 console.x.ai 的官方密钥，并在平台预充值。这不是 Grok Bot 套餐。问小导「怎么加入 Grok」。";
    case "doubao":
      return "豆包要在火山方舟开通语言模型，并配置 ARK_API_KEY。模型填完整带日期的 ID。问小导「怎么加入豆包」。";
    case "dsh":
      return "DeepSeek Harness 需要本机 dsh，并在 Harness 的 Settings → Models → DeepSeek Official 保存平台密钥。问小导。";
    case "codex":
      return "Codex 需要本机 CLI，并执行 codex login。这不是 AICO 里的 OpenAI 密钥。问小导「怎么加入 Codex」。";
    case "workbuddy":
      return "个人账号目前过不了 WorkBuddy「硬件接入」的企业资料要求。不要编造公司资料。问小导「怎么加入 WorkBuddy」。";
    case "custom":
      return "自定义接口还没配好。只填写该服务商文档里的真实 Base URL，不要填本机随便一个地址。";
    default:
      return "这一项还没就绪。接入步骤问小导，或看《接入指南.md》。";
  }
}

export type Ranked = ReadyEntry & { cost: number; fit: number; note: string; score: number };

export function rankEntries(entries: ReadyEntry[], task: TaskKind, settings: ScoringSettings): Ranked[] {
  const weights = effectiveWeights(settings);
  return entries
    .filter((entry) => isBillable(entry.provider))
    .map((entry) => {
      const profile = profileFor(entry.provider, entry.model || "default");
      const fit = profile.fit[task];
      const score =
        weights.cost * (1 - profile.cost / 100) + weights.fit * (fit / 5) + weights.ready * (entry.ready ? 1 : 0);
      return { ...entry, cost: profile.cost, fit, note: profile.note, score };
    });
}

export function chooseEntry(entries: ReadyEntry[], task: TaskKind, settings: ScoringSettings): Ranked | null {
  const ranked = rankEntries(entries, task, settings);
  const ready = ranked.filter((item) => item.ready);
  const adequate = ready.filter((item) => item.fit >= MIN_FIT[task]);
  const pool = adequate.length ? adequate : ready;
  if (!pool.length) return null;
  const custom = settings.weights != null;
  if (!custom && settings.preset === "economy") {
    return pool.slice().sort((a, b) => a.cost - b.cost || b.fit - a.fit)[0] ?? null;
  }
  if (!custom && settings.preset === "quality") {
    return pool.slice().sort((a, b) => b.fit - a.fit || a.cost - b.cost)[0] ?? null;
  }
  return pool.slice().sort((a, b) => b.score - a.score || a.cost - b.cost)[0] ?? null;
}

export function resolveAudience(input: {
  participants: Participant[];
  text: string;
  audience: string;
  explicitIds: string[];
  scoring: ScoringSettings;
  ready: (participant: Participant) => boolean;
}): Participant[] {
  if (input.explicitIds.length) {
    return input.participants.filter((item) => input.explicitIds.includes(item.id));
  }
  if (input.audience !== "all") {
    return input.participants.filter((item) => item.id === input.audience);
  }
  const enabled = input.participants.filter((item) => item.enabled);
  const builtins = enabled.filter((item) => !isBillable(item.provider));
  const billable = enabled.filter((item) => isBillable(item.provider));
  const chosen = chooseEntry(toEntries(billable, input.ready), detectTask(input.text), input.scoring);
  const match = chosen ? billable.find((item) => item.id === chosen.id) : undefined;
  return match ? [...builtins, match] : builtins;
}

export function savingsHint(input: {
  text: string;
  targets: Participant[];
  participants: Participant[];
  scoring: ScoringSettings;
  ready: (participant: Participant) => boolean;
}): string | null {
  if (!looksSimple(input.text)) return null;
  if (input.scoring.preset === "quality" && input.scoring.weights == null) return null;
  const task = detectTask(input.text);
  const ranked = rankEntries(toEntries(input.participants, input.ready), task, input.scoring);
  const cheaper = ranked
    .filter((item) => item.ready && item.fit >= MIN_FIT[task])
    .sort((a, b) => a.cost - b.cost)[0];
  if (!cheaper) return null;
  const expensive = input.targets.filter((item) => {
    if (!isBillable(item.provider)) return false;
    const profile = profileFor(item.provider, item.model || "default");
    return profile.cost >= cheaper.cost + 20;
  });
  if (!expensive.length) return null;
  return `这条比较短。按「${PRESET_LABEL[input.scoring.preset]}」，更省的已就绪选择是「${cheaper.name}」。不会自动改成发给别人。`;
}

export function answerAsPicker(input: {
  question: string;
  scoring: ScoringSettings;
  roster: ReadyEntry[];
}): string {
  const task = detectTask(input.question);
  const settings = normalizeScoring(input.scoring);
  const chosen = chooseEntry(input.roster, task, settings);
  const lines = [
    "【小选 · 不调用外部模型】",
    "",
    `当前预设是「${PRESET_LABEL[settings.preset]}」。费用数字是相对指数（${SCORE_AS_OF} 的公开标价高低），不是账单，也不会一次把一条消息发给多个计费模型。`,
    "",
    `我把这个问题看成「${TASK_LABEL[task]}」。`,
  ];
  if (chosen) {
    lines.push(
      `建议先用已经就绪的「${chosen.name}」（${providerName(chosen.provider)} · ${chosen.model}）。相对费用 ${chosen.cost}，这项能力 ${chosen.fit}/5。${chosen.note}`,
    );
    const alts = rankEntries(input.roster, task, settings)
      .filter((item) => item.ready && item.id !== chosen.id && item.fit >= MIN_FIT[task])
      .sort((a, b) => a.cost - b.cost)
      .slice(0, 2);
    if (alts.length) {
      lines.push(`更省或接近的备选：${alts.map((item) => `${item.name}（费用 ${item.cost}）`).join("、")}。`);
    }
  } else {
    const catalog = chooseEntry(
      MODEL_PROFILES.map((item) => ({
        id: `${item.provider}:${item.model}`,
        name: item.model,
        provider: item.provider,
        model: item.model,
        ready: true,
      })),
      task,
      settings.preset === "quality" ? settings : { preset: "economy", weights: null },
    );
    lines.push("你现在还没有已就绪的计费模型可以承担这件事。");
    if (catalog) {
      lines.push(`目录里更贴近「${PRESET_LABEL[settings.preset]}」的是 ${providerName(catalog.provider)} 的 ${catalog.model}（相对费用 ${catalog.cost}）。`);
      lines.push(missingStep(catalog.provider));
    }
    lines.push("具体怎么接，问小导，或看《接入指南.md》。不要用非官方办法。");
  }
  if (/省|便宜|token|费用/.test(input.question)) {
    lines.push("想少花 token：设置里用「省钱」。短问答优先小模型或 Flash / Lite，不要默认旗舰。");
  }
  return lines.join("\n");
}

function toEntries(participants: Participant[], ready: (participant: Participant) => boolean): ReadyEntry[] {
  return participants.map((item) => ({
    id: item.id,
    name: item.name,
    provider: item.provider,
    model: item.model || "default",
    ready: ready(item),
  }));
}

function providerName(provider: ProviderId): string {
  const names: Partial<Record<ProviderId, string>> = {
    openai: "ChatGPT / OpenAI",
    anthropic: "Claude",
    gemini: "Gemini",
    xai: "Grok",
    doubao: "豆包",
    dsh: "DeepSeek Harness",
    codex: "Codex",
    workbuddy: "WorkBuddy",
    custom: "自定义接口",
  };
  return names[provider] || provider;
}
