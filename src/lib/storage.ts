import { DEFAULT_TITLE, demoPair, guideParticipant } from "./catalog";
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
    version: 2,
    participants: [guideParticipant(), ...demoPair()],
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
    if ((parsed.version !== 1 && parsed.version !== 2) || !Array.isArray(parsed.conversations) || !Array.isArray(parsed.participants)) {
      return null;
    }
    if (!parsed.conversations.some((item) => item.id === parsed.activeId)) {
      parsed.activeId = parsed.conversations[0]?.id ?? createConversation().id;
    }
    if (parsed.replyMode !== "serial" && parsed.replyMode !== "parallel") parsed.replyMode = "parallel";
    return withGuideParticipant(parsed);
  } catch {
    return null;
  }
}

/** 旧数据第一次打开时补上小导。用户之后删掉小导，就不会再自动加回来。 */
export function withGuideParticipant(state: AppState): AppState {
  if (state.participants.some((item) => item.provider === "guide")) {
    return state.version === 2 ? state : { ...state, version: 2 };
  }
  if (state.version >= 2) return state;
  return { ...state, version: 2, participants: [guideParticipant(), ...state.participants] };
}

export function saveState(state: AppState): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}
