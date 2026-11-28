import { DEFAULT_TITLE, demoPair } from "./catalog";
import { uid } from "./id";
import type { AppState, Conversation } from "./types";

export const STORAGE_KEY = "aico.v1";

export function createConversation(title = DEFAULT_TITLE): Conversation {
  const now = Date.now();
  return { id: uid(), title, createdAt: now, updatedAt: now, messages: [] };
}

export function createSeed(): AppState {
  const conversation = createConversation();
  return {
    version: 1,
    participants: demoPair(),
    conversations: [conversation],
    activeId: conversation.id,
    replyMode: "parallel",
  };
}

export function loadState(): AppState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AppState;
    if (parsed.version !== 1 || !Array.isArray(parsed.conversations) || !Array.isArray(parsed.participants)) {
      return null;
    }
    if (!parsed.conversations.some((item) => item.id === parsed.activeId)) {
      parsed.activeId = parsed.conversations[0]?.id ?? createConversation().id;
    }
    if (parsed.replyMode !== "serial" && parsed.replyMode !== "parallel") parsed.replyMode = "parallel";
    return parsed;
  } catch {
    return null;
  }
}

export function saveState(state: AppState): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}
