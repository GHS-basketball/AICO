export class ProviderError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "ProviderError";
    this.status = status;
  }
}

export function friendlyProviderError(status: number, raw: string, providerName: string): string {
  let detail = raw.trim();
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string }; message?: string };
    detail = parsed.error?.message || parsed.message || detail;
  } catch {
    // 保留原始文本
  }
  detail = detail.replace(/\s+/g, " ").slice(0, 280);
  if (status === 401 || status === 403) {
    return `${providerName} 拒绝了密钥（${status}）。请在「密钥与接口」里检查 API Key。`;
  }
  if (status === 429) {
    return `${providerName} 触发了速率限制，请稍后再试。`;
  }
  if (status === 404) {
    return `${providerName} 找不到模型或接口（404）。请检查模型名称和 Base URL。${detail ? ` ${detail}` : ""}`;
  }
  if (status === 400) {
    return `${providerName} 认为请求无效：${detail || "没有更多说明"}`;
  }
  if (status >= 500) {
    return `${providerName} 暂时不可用（${status}）。${detail}`;
  }
  return `${providerName} 调用失败（${status}）。${detail}`;
}

export function errorMessage(err: unknown): string {
  if (err instanceof DOMException && (err.name === "AbortError" || err.name === "TimeoutError")) {
    return err.name === "TimeoutError" ? "等待模型超时，请重试。" : "";
  }
  if (err instanceof ProviderError) return err.message;
  if (err instanceof Error) {
    if (err.name === "AbortError") return "";
    if (err.name === "TimeoutError") return "等待模型超时，请重试。";
    if (err.message === "fetch failed" || err.message.startsWith("fetch failed")) {
      return "无法连接到服务。请检查网络、Base URL，以及本机服务是否已启动。";
    }
    return err.message || "调用失败";
  }
  return "调用失败";
}

export function maskSecret(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 8) return "••••••••";
  return `${trimmed.slice(0, 3)}···${trimmed.slice(-4)}`;
}

export function redactSecrets(text: string, secrets: string[]): string {
  let output = text;
  for (const secret of secrets) {
    const trimmed = secret.trim();
    if (trimmed.length < 6) continue;
    output = output.split(trimmed).join("〔密钥已隐藏〕");
  }
  return output;
}
