export type ProviderId = "openai" | "anthropic" | "gemini" | "xai" | "custom" | "demo";

export type ReplyMode = "parallel" | "serial";

export type Participant = {
  id: string;
  name: string;
  color: string;
  provider: ProviderId;
  model: string;
  systemPrompt: string;
  customId?: string;
  /** 为 true 时，发送给「所有人」会包含这位参与者。@点名不受此开关影响。 */
  enabled: boolean;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: number;
  participantId?: string;
  participantName?: string;
  participantColor?: string;
  model?: string;
  provider?: ProviderId;
  providerName?: string;
  addressedTo?: string[];
  addressedNames?: string[];
  status?: "streaming" | "done" | "error";
  error?: string;
};

export type Conversation = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
};

export type AppState = {
  version: 1;
  participants: Participant[];
  conversations: Conversation[];
  activeId: string;
  replyMode: ReplyMode;
};

export type HistoryItem = {
  role: "user" | "assistant";
  content: string;
  participantId?: string;
  participantName?: string;
};

export type RosterEntry = {
  id: string;
  name: string;
};

export type Target = {
  messageId: string;
  id: string;
  name: string;
  provider: ProviderId;
  model: string;
  systemPrompt: string;
  customId?: string;
  /** 用户是否点名了这位参与者（而不是群发）。 */
  direct: boolean;
};

export type ChatRequest = {
  mode: ReplyMode;
  history: HistoryItem[];
  roster: RosterEntry[];
  targets: Target[];
};

export type ChatEvent =
  | { type: "start"; messageId: string }
  | { type: "delta"; messageId: string; text: string }
  | { type: "done"; messageId: string }
  | { type: "error"; messageId: string; error: string }
  | { type: "end" };

export type BuiltinProviderId = "openai" | "anthropic" | "gemini" | "xai";

export type ProviderStatus = {
  id: BuiltinProviderId;
  label: string;
  hint: string;
  env: string;
  configured: boolean;
  source: "env" | "file" | "none";
  masked: string | null;
};

export type CustomEndpointPublic = {
  id: string;
  name: string;
  baseUrl: string;
  defaultModel: string;
  configured: boolean;
  masked: string | null;
  source: "env" | "file";
};

export type SettingsResponse = {
  providers: ProviderStatus[];
  custom: CustomEndpointPublic[];
};

export type CustomEndpointSecret = {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  defaultModel: string;
};

export type ResolvedSecrets = {
  openai?: string;
  anthropic?: string;
  gemini?: string;
  xai?: string;
  sources: Record<BuiltinProviderId, "env" | "file" | "none">;
  custom: Array<CustomEndpointSecret & { source: "env" | "file" }>;
};
