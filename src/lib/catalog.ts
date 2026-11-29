import type { BuiltinProviderId, Participant, ProviderId } from "./types";

export const PALETTE = [
  "#0b6b57",
  "#c2410c",
  "#1d4ed8",
  "#7c3aed",
  "#be185d",
  "#0f766e",
  "#b45309",
  "#0369a1",
];

export const BUILTIN_PROVIDERS: Array<{
  id: BuiltinProviderId;
  label: string;
  hint: string;
  env: string;
}> = [
  {
    id: "openai",
    label: "ChatGPT / OpenAI",
    hint: "ChatGPT 网页登录不能接进这个应用。这里使用 OpenAI 官方 API，密钥在 platform.openai.com 创建。",
    env: "OPENAI_API_KEY",
  },
  {
    id: "anthropic",
    label: "Claude",
    hint: "用于 Anthropic Claude。密钥在 console.anthropic.com 创建。",
    env: "ANTHROPIC_API_KEY",
  },
  {
    id: "gemini",
    label: "Gemini",
    hint: "用于 Google Gemini。密钥在 Google AI Studio 创建。",
    env: "GEMINI_API_KEY",
  },
  {
    id: "xai",
    label: "Grok",
    hint: "这是 xAI 官方 Grok API，不是 Grok Bot 的网页会话。密钥在 console.x.ai 创建。",
    env: "XAI_API_KEY",
  },
  {
    id: "doubao",
    label: "豆包",
    hint: "火山方舟 Ark。密钥用 ARK_API_KEY。模型必须填完整带日期的 Model ID，例如 doubao-seed-2-1-lite-260915。不要用 doubao-seed-2-0-pro。步骤见《接入指南》。",
    env: "ARK_API_KEY",
  },
];

export const LOCAL_PROVIDERS: Array<{
  id: "dsh" | "codex" | "workbuddy";
  label: string;
  hint: string;
}> = [
  {
    id: "dsh",
    label: "DeepSeek Harness",
    hint: "通过本机的 dsh --profile acp 接入。未安装时仍可添加，发送时会提示安装方法。",
  },
  {
    id: "codex",
    label: "Codex",
    hint: "通过本机的 Codex CLI（codex exec）接入。默认只读沙箱，不会自动放开全盘权限。",
  },
  {
    id: "workbuddy",
    label: "WorkBuddy",
    hint: "通过 WorkBuddy 开放平台的 OAuth 和云端任务 ACP 接入，不操控桌面窗口。",
  },
];

export const PRESET_MODELS: Record<Exclude<ProviderId, "custom">, string[]> = {
  openai: ["gpt-4.1", "gpt-4.1-mini", "gpt-4o", "gpt-4o-mini"],
  anthropic: ["claude-sonnet-4-5", "claude-opus-4-1", "claude-haiku-4-5"],
  gemini: ["gemini-2.5-pro", "gemini-2.5-flash", "gemini-2.0-flash"],
  xai: ["grok-4", "grok-3", "grok-3-mini"],
  doubao: ["doubao-seed-2-1-lite-260915", "doubao-seed-2-1-pro-260915", "doubao-seed-2-1-turbo-260628"],
  dsh: ["deepseek-v4-pro", "deepseek-v4-flash"],
  codex: ["default"],
  workbuddy: ["default"],
  demo: ["demo"],
  guide: ["guide"],
  picker: ["picker"],
};

export const PROVIDER_LABEL: Record<ProviderId, string> = {
  openai: "ChatGPT / OpenAI",
  anthropic: "Claude",
  gemini: "Gemini",
  xai: "Grok",
  doubao: "豆包",
  dsh: "DeepSeek Harness",
  codex: "Codex",
  workbuddy: "WorkBuddy",
  custom: "自定义",
  demo: "演示",
  guide: "接入助手",
  picker: "选型助手",
};

export const ARK_BASE_URL = "https://ark.cn-beijing.volces.com/api/v3";
export const WORKBUDDY_API = "https://www.workbuddy.cn/openapi/v2";

export const SAMPLE_PROMPT =
  "我们要做一份周末活动方案，预算 300 元，适合两个人。请一起分工：一位给出结构，一位专门挑问题和风险。";

export const DEFAULT_TITLE = "新的协作";

export function providerLabel(
  provider: ProviderId,
  customId: string | undefined,
  custom: Array<{ id: string; name: string }>,
): string {
  if (provider === "custom") {
    return custom.find((item) => item.id === customId)?.name || "自定义接口";
  }
  return PROVIDER_LABEL[provider];
}

export function pickerParticipant(): Participant {
  return {
    id: "seed-xiaoxuan",
    name: "小选",
    color: "#7c3aed",
    provider: "picker",
    model: "picker",
    systemPrompt: "根据省钱、均衡、质量预设和已经就绪的官方参与者，帮新手选更合适的模型。不调用外部模型。",
    enabled: true,
  };
}

export function guideParticipant(): Participant {
  return {
    id: "seed-xiaodao",
    name: "小导",
    color: "#1d4ed8",
    provider: "guide",
    model: "guide",
    systemPrompt: "只根据仓库里的《接入指南》回答如何接入官方 AI。不要编造非官方方法，不要建议操控厂商的桌面或网页。",
    enabled: true,
  };
}

export function demoPair(): Participant[] {
  return [
    {
      id: "seed-xiaoce",
      name: "小策",
      color: "#0b6b57",
      provider: "demo",
      model: "demo",
      systemPrompt: "你负责把事情拆成清晰的结构、步骤和分工，语气具体，少说空话。",
      enabled: true,
    },
    {
      id: "seed-xiaoshen",
      name: "小审",
      color: "#c2410c",
      provider: "demo",
      model: "demo",
      systemPrompt: "你负责挑问题、补风险和指出含糊的地方，语气直接但友善。",
      enabled: true,
    },
  ];
}

export function nextColor(participants: Participant[]): string {
  const used = new Set(participants.map((item) => item.color));
  return PALETTE.find((color) => !used.has(color)) ?? PALETTE[participants.length % PALETTE.length];
}
