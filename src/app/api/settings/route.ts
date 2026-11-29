import { NextResponse } from "next/server";
import { BUILTIN_PROVIDERS } from "@/lib/catalog";
import { maskSecret, ProviderError } from "@/lib/errors";
import type { BuiltinProviderId, ResolvedSecrets } from "@/lib/types";
import { assertHttpUrl } from "@/lib/urls";
import { rejectRemote } from "@/server/http";
import { detectAgents } from "@/server/local-bin";
import { modelsUrlForCustom, testConnection } from "@/server/providers";
import { testGithub } from "@/server/github";
import { resolveSecrets, toPublicSettings, updateSecrets, workbuddyPublic } from "@/server/secrets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BUILTIN = new Set<BuiltinProviderId>(BUILTIN_PROVIDERS.map((item) => item.id));

export async function GET(request: Request) {
  const denied = rejectRemote(request);
  if (denied) return denied;
  const resolved = await resolveSecrets();
  return NextResponse.json(publicSettings(resolved));
}

export async function POST(request: Request) {
  const denied = rejectRemote(request);
  if (denied) return denied;

  let body: Record<string, unknown>;
  try {
    const parsed = (await request.json()) as unknown;
    if (!parsed || typeof parsed !== "object") throw new Error("bad");
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "请求格式不正确。" }, { status: 400 });
  }

  try {
    const type = body.type;
    if (type === "set-key") {
      const provider = asProvider(body.provider);
      const resolved = await resolveSecrets();
      if (resolved.sources[provider] === "env") {
        return NextResponse.json(
          { error: "这个提供商正在使用 .env.local 里的密钥。请直接改那个文件并重启应用。" },
          { status: 400 },
        );
      }
      const apiKey = cleanKey(body.apiKey);
      await updateSecrets((current) => {
        current.keys[provider] = apiKey;
        return current;
      });
      return jsonSettings(await resolveSecrets(), "密钥已保存在本机，不会写入仓库。");
    }

    if (type === "clear-key") {
      const provider = asProvider(body.provider);
      await updateSecrets((current) => {
        delete current.keys[provider];
        return current;
      });
      const resolved = await resolveSecrets();
      const message =
        resolved.sources[provider] === "env"
          ? "已清除界面里保存的副本。当前仍在使用环境变量中的密钥。"
          : "已从本机移除这把密钥。";
      return jsonSettings(resolved, message);
    }

    if (type === "save-custom") {
      const saved = await saveCustom(body);
      return jsonSettings(await resolveSecrets(), saved);
    }

    if (type === "delete-custom") {
      const id = asId(body.id);
      if (id === "env-compatible") {
        return NextResponse.json({ error: "这个接口来自环境变量，请修改 .env.local。" }, { status: 400 });
      }
      await updateSecrets((current) => {
        current.custom = current.custom.filter((item) => item.id !== id);
        return current;
      });
      return jsonSettings(await resolveSecrets(), "已删除这个接口。");
    }

    if (type === "save-workbuddy") {
      await saveWorkbuddy(body);
      return jsonSettings(await resolveSecrets(), "WorkBuddy 应用凭据已保存在本机。接下来请点击「去授权」。");
    }

    if (type === "clear-workbuddy") {
      await updateSecrets((current) => {
        delete current.workbuddy;
        return current;
      });
      return jsonSettings(await resolveSecrets(), "已移除本机保存的 WorkBuddy 凭据。");
    }

    if (type === "save-github") {
      const resolved = await resolveSecrets();
      if (resolved.github?.source === "env") {
        return NextResponse.json({ error: "GitHub 令牌来自 .env.local 的 GITHUB_TOKEN。请改那个文件并重启。" }, { status: 400 });
      }
      const token = cleanKey(body.token);
      await updateSecrets((current) => {
        current.githubToken = token;
        return current;
      });
      return jsonSettings(await resolveSecrets(), "GitHub 令牌已保存在本机。公开仓库不填也能用。");
    }

    if (type === "clear-github") {
      await updateSecrets((current) => {
        delete current.githubToken;
        return current;
      });
      const resolved = await resolveSecrets();
      const message = resolved.github?.source === "env" ? "已清除界面里的副本。当前仍使用环境变量中的令牌。" : "已移除本机保存的 GitHub 令牌。";
      return jsonSettings(resolved, message);
    }

    if (type === "test-github") {
      const resolved = await resolveSecrets();
      const message = await testGithub(resolved.github?.token);
      return jsonSettings(resolved, message);
    }

    if (type === "test") {
      const resolved = await resolveSecrets();
      const message = await testProvider(resolved, body);
      return jsonSettings(resolved, message);
    }

    return NextResponse.json({ error: "不支持的操作。" }, { status: 400 });
  } catch (error) {
    const message = error instanceof ProviderError || error instanceof Error ? error.message : "保存失败。";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

function publicSettings(resolved: ResolvedSecrets) {
  const token = resolved.github?.token;
  return {
    ...toPublicSettings(resolved),
    agents: detectAgents(),
    workbuddy: workbuddyPublic(resolved),
    github: {
      configured: Boolean(token),
      source: resolved.github?.source || "none",
      masked: token ? maskSecret(token) : null,
    },
  };
}

function jsonSettings(resolved: ResolvedSecrets, message: string) {
  return NextResponse.json({ ...publicSettings(resolved), message });
}

async function saveWorkbuddy(body: Record<string, unknown>): Promise<void> {
  const clientId = typeof body.clientId === "string" ? body.clientId.trim() : "";
  const typedSecret = typeof body.clientSecret === "string" ? body.clientSecret.trim() : "";
  if (!clientId || clientId.length > 200) throw new Error("请填写 WorkBuddy Client ID。");
  if (typedSecret && (typedSecret.length > 500 || /[\r\n]/.test(typedSecret))) throw new Error("Client Secret 格式不正确。");
  const resolved = await resolveSecrets();
  if (resolved.workbuddy?.source === "env") {
    throw new Error("WorkBuddy 应用凭据来自 .env.local。请改那个文件并重启。");
  }
  await updateSecrets((current) => {
    const existing = current.workbuddy?.clientSecret || "";
    const clientSecret = typedSecret || existing;
    if (!clientSecret) throw new Error("请填写 Client Secret。");
    current.workbuddy = {
      ...current.workbuddy,
      clientId,
      clientSecret,
    };
    return current;
  });
}

function asProvider(value: unknown): BuiltinProviderId {
  if (typeof value !== "string" || !BUILTIN.has(value as BuiltinProviderId)) {
    throw new Error("请选择一个提供商。");
  }
  return value as BuiltinProviderId;
}

function asId(value: unknown): string {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(value)) {
    throw new Error("接口编号不正确。");
  }
  return value;
}

function cleanKey(value: unknown): string {
  if (typeof value !== "string") throw new Error("请粘贴密钥。");
  const key = value.trim();
  if (!key) throw new Error("密钥不能为空。");
  if (key.length > 500 || /[\r\n]/.test(key)) throw new Error("密钥格式不正确。");
  return key;
}

async function saveCustom(body: Record<string, unknown>): Promise<string> {
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 40) : "";
  const defaultModel = typeof body.defaultModel === "string" ? body.defaultModel.trim().slice(0, 200) : "";
  if (!name) throw new Error("请填写接口名称。");
  if (typeof body.baseUrl !== "string") throw new Error("请填写 Base URL。");
  const baseUrl = assertHttpUrl(body.baseUrl);
  const id = typeof body.id === "string" && body.id ? asId(body.id) : "";
  if (id === "env-compatible") throw new Error("这个接口来自环境变量，请修改 .env.local。");

  let created = false;
  await updateSecrets((current) => {
    if (!id && current.custom.length >= 12) throw new Error("最多保存 12 个自定义接口。");
    const existing = id ? current.custom.find((item) => item.id === id) : undefined;
    if (id && !existing) throw new Error("找不到这个接口。");
    const typedKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
    const apiKey = typedKey || existing?.apiKey || "";
    if (!apiKey) throw new Error("请填写密钥。");
    if (typedKey && (typedKey.length > 500 || /[\r\n]/.test(typedKey))) throw new Error("密钥格式不正确。");
    const next = {
      id: existing?.id ?? crypto.randomUUID(),
      name,
      baseUrl,
      apiKey,
      defaultModel,
    };
    created = !existing;
    current.custom = existing
      ? current.custom.map((item) => (item.id === existing.id ? next : item))
      : [...current.custom, next];
    return current;
  });
  return created ? "自定义接口已保存在本机。" : "自定义接口已更新。";
}

async function testProvider(resolved: ResolvedSecrets, body: Record<string, unknown>): Promise<string> {
  if (typeof body.customId === "string" && body.customId) {
    const endpoint = resolved.custom.find((item) => item.id === body.customId);
    if (!endpoint?.apiKey) throw new ProviderError("这个接口还没有密钥。");
    return testConnection({
      url: modelsUrlForCustom(endpoint.baseUrl),
      headers: { Authorization: `Bearer ${endpoint.apiKey}` },
      providerName: endpoint.name,
    });
  }

  const provider = asProvider(body.provider);
  if (provider === "openai") {
    return testConnection({
      url: "https://api.openai.com/v1/models",
      headers: { Authorization: `Bearer ${need(resolved.openai, "OpenAI")}` },
      providerName: "OpenAI",
    });
  }
  if (provider === "xai") {
    return testConnection({
      url: "https://api.x.ai/v1/models",
      headers: { Authorization: `Bearer ${need(resolved.xai, "Grok")}` },
      providerName: "Grok",
    });
  }
  if (provider === "doubao") {
    return testConnection({
      url: "https://ark.cn-beijing.volces.com/api/v3/models",
      headers: { Authorization: `Bearer ${need(resolved.doubao, "豆包")}` },
      providerName: "豆包",
    });
  }
  if (provider === "anthropic") {
    return testConnection({
      url: "https://api.anthropic.com/v1/models",
      headers: {
        "x-api-key": need(resolved.anthropic, "Claude"),
        "anthropic-version": "2023-06-01",
      },
      providerName: "Claude",
    });
  }
  if (provider === "gemini") {
    return testConnection({
      url: "https://generativelanguage.googleapis.com/v1beta/models",
      headers: { "x-goog-api-key": need(resolved.gemini, "Gemini") },
      providerName: "Gemini",
    });
  }
  throw new ProviderError("这个提供商不用密钥测试。");
}

function need(key: string | undefined, name: string): string {
  if (!key) throw new ProviderError(`还没有配置 ${name} 的密钥。`);
  return key;
}
