import fs from "node:fs/promises";
import path from "node:path";
import { BUILTIN_PROVIDERS } from "../lib/catalog";
import { maskSecret } from "../lib/errors";
import type {
  BuiltinProviderId,
  CustomEndpointSecret,
  ResolvedSecrets,
  SettingsResponse,
  WorkbuddyPublic,
} from "../lib/types";

type StoredWorkbuddy = {
  clientId?: string;
  clientSecret?: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
};

type SecretsFile = {
  keys: Partial<Record<BuiltinProviderId, string>>;
  custom: CustomEndpointSecret[];
  workbuddy?: StoredWorkbuddy;
  githubToken?: string;
};

const EMPTY: SecretsFile = { keys: {}, custom: [] };

function dataDir(): string {
  return process.env.AICO_DATA_DIR || path.join(process.cwd(), "data");
}

function secretsPath(): string {
  return path.join(dataDir(), "secrets.json");
}

function nonempty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

async function readFileSecrets(): Promise<SecretsFile> {
  try {
    const raw = await fs.readFile(secretsPath(), "utf8");
    const parsed = JSON.parse(raw) as SecretsFile;
    return {
      keys: parsed.keys && typeof parsed.keys === "object" ? parsed.keys : {},
      custom: Array.isArray(parsed.custom) ? parsed.custom : [],
      workbuddy: parsed.workbuddy && typeof parsed.workbuddy === "object" ? parsed.workbuddy : undefined,
      githubToken: typeof parsed.githubToken === "string" ? parsed.githubToken : undefined,
    };
  } catch {
    return { keys: {}, custom: [] };
  }
}

export async function writeFileSecrets(data: SecretsFile): Promise<void> {
  const dir = dataDir();
  await fs.mkdir(dir, { recursive: true });
  const file = secretsPath();
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), { encoding: "utf8", mode: 0o600 });
  await fs.rename(tmp, file);
  if (process.platform !== "win32") {
    await fs.chmod(file, 0o600);
  }
}

export async function loadSecretsFile(): Promise<SecretsFile> {
  return readFileSecrets();
}

export async function resolveSecrets(): Promise<ResolvedSecrets> {
  const file = await readFileSecrets();
  const sources = {} as ResolvedSecrets["sources"];
  const resolved: ResolvedSecrets = { sources, custom: [] };

  const envKeys: Record<BuiltinProviderId, string | undefined> = {
    openai: nonempty(process.env.OPENAI_API_KEY),
    anthropic: nonempty(process.env.ANTHROPIC_API_KEY),
    gemini: nonempty(process.env.GEMINI_API_KEY) || nonempty(process.env.GOOGLE_API_KEY),
    xai: nonempty(process.env.XAI_API_KEY),
    doubao: nonempty(process.env.ARK_API_KEY) || nonempty(process.env.DOUBAO_API_KEY),
  };

  for (const provider of BUILTIN_PROVIDERS) {
    const fromEnv = envKeys[provider.id];
    const fromFile = nonempty(file.keys[provider.id]);
    if (fromEnv) {
      resolved[provider.id] = fromEnv;
      sources[provider.id] = "env";
    } else if (fromFile) {
      resolved[provider.id] = fromFile;
      sources[provider.id] = "file";
    } else {
      sources[provider.id] = "none";
    }
  }

  const baseUrl = nonempty(process.env.OPENAI_COMPATIBLE_BASE_URL);
  const apiKey = nonempty(process.env.OPENAI_COMPATIBLE_API_KEY);
  if (baseUrl && apiKey) {
    resolved.custom.push({
      id: "env-compatible",
      name: nonempty(process.env.OPENAI_COMPATIBLE_NAME) || "环境变量中的自定义接口",
      baseUrl,
      apiKey,
      defaultModel: nonempty(process.env.OPENAI_COMPATIBLE_MODEL) || "",
      source: "env",
    });
  }

  for (const item of file.custom) {
    if (!item?.id || !item.baseUrl || !item.apiKey) continue;
    resolved.custom.push({ ...item, source: "file" });
  }

  const clientId = nonempty(process.env.WORKBUDDY_CLIENT_ID) || nonempty(file.workbuddy?.clientId);
  const clientSecret = nonempty(process.env.WORKBUDDY_CLIENT_SECRET) || nonempty(file.workbuddy?.clientSecret);
  if (clientId && clientSecret) {
    resolved.workbuddy = {
      clientId,
      clientSecret,
      accessToken: nonempty(file.workbuddy?.accessToken),
      refreshToken: nonempty(file.workbuddy?.refreshToken),
      expiresAt: file.workbuddy?.expiresAt,
      source: nonempty(process.env.WORKBUDDY_CLIENT_ID) && nonempty(process.env.WORKBUDDY_CLIENT_SECRET) ? "env" : "file",
    };
  }

  const githubEnv = nonempty(process.env.GITHUB_TOKEN);
  const githubFile = nonempty(file.githubToken);
  resolved.github = githubEnv
    ? { token: githubEnv, source: "env" }
    : githubFile
      ? { token: githubFile, source: "file" }
      : { source: "none" };

  return resolved;
}

export function toPublicSettings(resolved: ResolvedSecrets): SettingsResponse {
  return {
    providers: BUILTIN_PROVIDERS.map((provider) => {
      const key = resolved[provider.id];
      return {
        id: provider.id,
        label: provider.label,
        hint: provider.hint,
        env: provider.env,
        configured: Boolean(key),
        source: resolved.sources[provider.id],
        masked: key ? maskSecret(key) : null,
      };
    }),
    custom: resolved.custom.map((item) => ({
      id: item.id,
      name: item.name,
      baseUrl: item.baseUrl,
      defaultModel: item.defaultModel,
      configured: Boolean(item.apiKey),
      masked: item.apiKey ? maskSecret(item.apiKey) : null,
      source: item.source,
    })),
  };
}

export function workbuddyPublic(resolved: ResolvedSecrets): WorkbuddyPublic {
  const workbuddy = resolved.workbuddy;
  return {
    hasClient: Boolean(workbuddy?.clientId && workbuddy.clientSecret),
    authorized: Boolean(workbuddy?.accessToken || workbuddy?.refreshToken),
    clientId: workbuddy?.clientId || "",
    maskedSecret: workbuddy?.clientSecret ? maskSecret(workbuddy.clientSecret) : null,
    source: workbuddy?.source || "none",
    redirectUriHint: "http://127.0.0.1:3000/api/workbuddy/callback",
  };
}

export function secretValues(resolved: ResolvedSecrets): string[] {
  return [
    resolved.openai,
    resolved.anthropic,
    resolved.gemini,
    resolved.xai,
    resolved.doubao,
    resolved.workbuddy?.clientSecret,
    resolved.workbuddy?.accessToken,
    resolved.workbuddy?.refreshToken,
    resolved.github?.token,
    ...resolved.custom.map((item) => item.apiKey),
  ].filter((item): item is string => Boolean(item));
}

export async function updateSecrets(mutate: (current: SecretsFile) => SecretsFile | Promise<SecretsFile>): Promise<void> {
  const current = await readFileSecrets();
  const next = await mutate({
    keys: { ...current.keys },
    custom: current.custom.map((item) => ({ ...item })),
    workbuddy: current.workbuddy ? { ...current.workbuddy } : undefined,
    githubToken: current.githubToken,
  });
  await writeFileSecrets(next ?? EMPTY);
}
