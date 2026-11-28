"use client";

import { useEffect, useState } from "react";
import type { BuiltinProviderId, SettingsResponse } from "@/lib/types";

export function SettingsDialog(props: {
  settings: SettingsResponse;
  onClose: () => void;
  onChange: (next: SettingsResponse) => void;
  toast: (text: string) => void;
}) {
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [custom, setCustom] = useState({ id: "", name: "", baseUrl: "", apiKey: "", defaultModel: "" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") props.onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props]);

  async function post(body: Record<string, unknown>): Promise<boolean> {
    setBusy(true);
    try {
      const response = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as SettingsResponse & { error?: string; message?: string };
      if (!response.ok) {
        props.toast(data.error || "操作失败。");
        return false;
      }
      props.onChange(data);
      if (data.message) props.toast(data.message);
      return true;
    } catch {
      props.toast("无法连接本机服务。");
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-back" onMouseDown={props.onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <h2 id="settings-title">密钥与接口</h2>
            <p>密钥保存在这台电脑的 data/secrets.json，或你自己的 .env.local。界面只会显示掩码，仓库里也不会有密钥。</p>
          </div>
          <button className="btn ghost" type="button" onClick={props.onClose}>
            关闭
          </button>
        </div>
        <div className="provider-grid">
          {props.settings.providers.map((provider) => (
            <section key={provider.id} className="provider-card">
              <div className="person-title">
                <h3>{provider.label}</h3>
                <span className={provider.configured ? "pill ok" : "pill warn"}>
                  {provider.configured ? (provider.source === "env" ? "环境变量" : "已保存") : "未配置"}
                </span>
              </div>
              <p>{provider.hint}</p>
              <p className="mono">环境变量：{provider.env}</p>
              {provider.masked ? <p className="mono">当前：{provider.masked}</p> : null}
              {provider.source === "env" ? (
                <p>要更换这把密钥，请编辑 .env.local 后重启应用。</p>
              ) : (
                <div className="key-row">
                  <input
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="粘贴 API Key"
                    value={keys[provider.id] ?? ""}
                    onChange={(event) => setKeys({ ...keys, [provider.id]: event.target.value })}
                  />
                  <button
                    className="btn" type="button" disabled={busy}
                    onClick={() => {
                      void post({ type: "set-key", provider: provider.id, apiKey: keys[provider.id] ?? "" }).then((ok) => {
                        if (ok) setKeys((current) => ({ ...current, [provider.id]: "" }));
                      });
                    }}
                  >
                    保存
                  </button>
                </div>
              )}
              <div className="person-actions">
                <button
                  className="text" type="button" disabled={busy || !provider.configured}
                  onClick={() => void post({ type: "test", provider: provider.id })}
                >
                  测试连接
                </button>
                {provider.source === "file" ? (
                  <button
                    className="text danger" type="button" disabled={busy}
                    onClick={() => void post({ type: "clear-key", provider: provider.id as BuiltinProviderId })}
                  >
                    移除密钥
                  </button>
                ) : null}
              </div>
            </section>
          ))}
        </div>
        <section className="custom-block">
          <h3>OpenAI 兼容接口</h3>
          <p>
            用来接入 DeepSeek、Moonshot、Ollama、OpenRouter 或其他兼容 /chat/completions 的地址。Base URL 请写到版本前缀，例如
            https://api.deepseek.com/v1 或 http://127.0.0.1:11434/v1。
          </p>
          {props.settings.custom.length === 0 ? <p className="empty-inline">还没有自定义接口。</p> : null}
          <div className="custom-list">
            {props.settings.custom.map((endpoint) => (
              <article key={endpoint.id} className="provider-card">
                <div className="person-title">
                  <h3>{endpoint.name}</h3>
                  <span className="pill ok">{endpoint.source === "env" ? "环境变量" : "已保存"}</span>
                </div>
                <p className="mono">{endpoint.baseUrl}</p>
                <p className="mono">{endpoint.masked}</p>
                {endpoint.defaultModel ? <p>默认模型：{endpoint.defaultModel}</p> : null}
                <div className="person-actions">
                  <button
                    className="text" type="button" disabled={busy}
                    onClick={() => void post({ type: "test", customId: endpoint.id })}
                  >
                    测试连接
                  </button>
                  {endpoint.source === "file" ? (
                    <>
                      <button
                        className="text" type="button"
                        onClick={() =>
                          setCustom({
                            id: endpoint.id,
                            name: endpoint.name,
                            baseUrl: endpoint.baseUrl,
                            apiKey: "",
                            defaultModel: endpoint.defaultModel,
                          })
                        }
                      >
                        编辑
                      </button>
                      <button
                        className="text danger" type="button" disabled={busy}
                        onClick={() => void post({ type: "delete-custom", id: endpoint.id })}
                      >
                        删除
                      </button>
                    </>
                  ) : (
                    <p>来自 .env.local，请在文件里修改。</p>
                  )}
                </div>
              </article>
            ))}
          </div>
          <form
            className="person-form flat"
            onSubmit={(event) => {
              event.preventDefault();
              void post({
                type: "save-custom",
                id: custom.id || undefined,
                name: custom.name,
                baseUrl: custom.baseUrl,
                apiKey: custom.apiKey,
                defaultModel: custom.defaultModel,
              }).then((ok) => {
                if (ok) setCustom({ id: "", name: "", baseUrl: "", apiKey: "", defaultModel: "" });
              });
            }}
          >
            <h3>{custom.id ? "编辑自定义接口" : "添加自定义接口"}</h3>
            <div className="split">
              <label>
                名称
                <input value={custom.name} placeholder="DeepSeek" onChange={(event) => setCustom({ ...custom, name: event.target.value })} />
              </label>
              <label>
                默认模型
                <input
                  value={custom.defaultModel}
                  placeholder="deepseek-chat"
                  onChange={(event) => setCustom({ ...custom, defaultModel: event.target.value })}
                />
              </label>
            </div>
            <label>
              Base URL
              <input
                value={custom.baseUrl}
                placeholder="https://api.deepseek.com/v1"
                onChange={(event) => setCustom({ ...custom, baseUrl: event.target.value })}
              />
            </label>
            <label>
              API Key
              <input
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder={custom.id ? "留空则不修改已保存的密钥" : "粘贴密钥"}
                value={custom.apiKey}
                onChange={(event) => setCustom({ ...custom, apiKey: event.target.value })}
              />
            </label>
            <div className="form-actions">
              <button className="btn" type="submit" disabled={busy}>
                {custom.id ? "更新接口" : "保存接口"}
              </button>
              {custom.id ? (
                <button className="btn ghost" type="button" onClick={() => setCustom({ id: "", name: "", baseUrl: "", apiKey: "", defaultModel: "" })}>
                  取消
                </button>
              ) : null}
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
