import type { Participant, ProviderId, SettingsResponse } from "./types";

export function participantBadge(participant: Participant, settings: SettingsResponse | null): { text: string; ok: boolean } {
  if (participant.provider === "guide" || participant.provider === "picker") return { text: "内置", ok: true };
  if (participant.provider === "dsh" || participant.provider === "codex") {
    const agent = settings?.agents?.find((item) => item.id === participant.provider);
    if (!agent) return { text: "本机", ok: true };
    return agent.installed ? { text: "本机可用", ok: true } : { text: "未安装", ok: false };
  }
  if (participant.provider === "workbuddy") {
    if (!settings?.workbuddy?.hasClient) return { text: "未配置", ok: false };
    if (!settings.workbuddy.authorized) return { text: "待授权", ok: false };
    return { text: "已授权", ok: true };
  }
  const ok = isConfigured(participant, settings);
  return { text: ok ? "可调用" : "未配置", ok };
}

/** 小选和省钱发送用的就绪判断：本机 CLI 要已经找到，WorkBuddy 要已授权，云端模型要已配置密钥。 */
export function participantReady(participant: Participant, settings: SettingsResponse | null): boolean {
  if (participant.provider === "demo" || participant.provider === "guide" || participant.provider === "picker") return true;
  if (participant.provider === "dsh" || participant.provider === "codex") {
    return Boolean(settings?.agents?.find((item) => item.id === participant.provider)?.installed);
  }
  if (participant.provider === "workbuddy") return Boolean(settings?.workbuddy?.authorized);
  return isConfigured(participant, settings);
}

export function isBuiltinHelper(provider: ProviderId): boolean {
  return provider === "demo" || provider === "guide" || provider === "picker";
}

export function isConfigured(participant: Participant, settings: SettingsResponse | null): boolean {
  if (
    participant.provider === "demo" ||
    participant.provider === "guide" ||
    participant.provider === "picker" ||
    participant.provider === "dsh" ||
    participant.provider === "codex"
  ) {
    return true;
  }
  if (!settings) return false;
  if (participant.provider === "workbuddy") return Boolean(settings.workbuddy?.hasClient);
  if (participant.provider === "custom") {
    return settings.custom.some((item) => item.id === participant.customId && item.configured);
  }
  return Boolean(settings.providers.find((item) => item.id === participant.provider)?.configured);
}
