import { DEFAULT_TITLE, demoPair, guideParticipant, pickerParticipant } from "./catalog";
import { normalizeScoring } from "./scoring";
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
    version: 3,
    participants: [pickerParticipant(), guideParticipant(), ...demoPair()],
    scoring: { preset: "economy", weights: null },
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
    if (![1, 2, 3].includes(parsed.version) || !Array.isArray(parsed.conversations) || !Array.isArray(parsed.participants)) {
      return null;
    }
    if (!parsed.conversations.some((item) => item.id === parsed.activeId)) {
      parsed.activeId = parsed.conversations[0]?.id ?? createConversation().id;
    }
    if (parsed.replyMode !== "serial" && parsed.replyMode !== "parallel") parsed.replyMode = "parallel";
    parsed.scoring = normalizeScoring(parsed.scoring);
    return withPickerParticipant(withGuideParticipant(parsed));
  } catch {
    return null;
  }
}

/** 旧数据第一次打开时补上小导。用户之后删掉小导，就不会再自动加回来。 */
export function withGuideParticipant(state: AppState): AppState {
  if (state.participants.some((item) => item.provider === "guide")) {
    return state.version >= 2 ? state : { ...state, version: 2 };
  }
  if (state.version >= 2) return state;
  return { ...state, version: 2, participants: [guideParticipant(), ...state.participants] };
}

/** 升级到第 3 版时补上小选。用户之后删掉小选，就不会再自动加回来。 */
export function withPickerParticipant(state: AppState): AppState {
  if (state.participants.some((item) => item.provider === "picker")) {
    return state.version >= 3 ? state : { ...state, version: 3 };
  }
  if (state.version >= 3) return state;
  return { ...state, version: 3, participants: [pickerParticipant(), ...state.participants] };
}

export function saveState(state: AppState): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}
