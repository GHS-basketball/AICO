import type { Participant, SettingsResponse } from "./types";

export function isConfigured(participant: Participant, settings: SettingsResponse | null): boolean {
  if (participant.provider === "demo") return true;
  if (!settings) return false;
  if (participant.provider === "custom") {
    return settings.custom.some((item) => item.id === participant.customId && item.configured);
  }
  return Boolean(settings.providers.find((item) => item.id === participant.provider)?.configured);
}
