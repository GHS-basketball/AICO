export type ProviderId =
  | "openai"
  | "anthropic"
  | "gemini"
  | "xai"
  | "doubao"
  | "dsh"
  | "codex"
  | "workbuddy"
  | "custom"
  | "demo"
  | "guide"
  | "picker";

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
  /** 本地智能体正在做什么，例如连接或等待授权。 */
  activity?: string;
  permission?: {
    requestId: string;
    title: string;
    detail: string;
    allowLabel: string;
    denyLabel: string;
  };
  /** 自由群聊里的结构化立场。圆桌和辩论另有调度器校验。 */
  stance?: "support" | "refute" | "supplement" | "proposal" | "pass";
};

export type Conversation = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
};

export type AppState = {
  version: 1 | 2 | 3;
  participants: Participant[];
  conversations: Conversation[];
  activeId: string;
  replyMode: ReplyMode;
  scoring?: import("./scoring").ScoringSettings;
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
  advise?: {
    scoring: import("./scoring").ScoringSettings;
    roster: import("./scoring").ReadyEntry[];
  };
};

export type ChatEvent =
  | { type: "start"; messageId: string }
  | { type: "delta"; messageId: string; text: string }
  | { type: "status"; messageId: string; text: string }
  | {
      type: "permission";
      messageId: string;
      requestId: string;
      title: string;
      detail: string;
      allowLabel: string;
      denyLabel: string;
    }
  | { type: "done"; messageId: string }
  | { type: "error"; messageId: string; error: string }
  | { type: "end" };

export type BuiltinProviderId = "openai" | "anthropic" | "gemini" | "xai" | "doubao";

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

export type AgentInstallStatus = {
  id: "dsh" | "codex";
  label: string;
  installed: boolean;
  command: string | null;
  hint: string;
};

export type WorkbuddyPublic = {
  hasClient: boolean;
  authorized: boolean;
  clientId: string;
  maskedSecret: string | null;
  source: "env" | "file" | "none";
  redirectUriHint: string;
};

export type SettingsResponse = {
  providers: ProviderStatus[];
  custom: CustomEndpointPublic[];
  agents?: AgentInstallStatus[];
  workbuddy?: WorkbuddyPublic;
  github?: {
    configured: boolean;
    source: "env" | "file" | "none";
    masked: string | null;
  };
};

export type CustomEndpointSecret = {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  defaultModel: string;
};

export type WorkbuddySecrets = {
  clientId: string;
  clientSecret: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
  source: "env" | "file";
};

export type ResolvedSecrets = {
  openai?: string;
  anthropic?: string;
  gemini?: string;
  xai?: string;
  doubao?: string;
  sources: Record<BuiltinProviderId, "env" | "file" | "none">;
  custom: Array<CustomEndpointSecret & { source: "env" | "file" }>;
  workbuddy?: WorkbuddySecrets;
  github?: { token?: string; source: "env" | "file" | "none" };
};
