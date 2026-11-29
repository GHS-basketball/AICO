"use client";

import { useEffect, useState } from "react";
import { effectiveWeights, PRESET_LABEL, type ScorePreset, type ScoringSettings } from "@/lib/scoring";
import type { BuiltinProviderId, SettingsResponse } from "@/lib/types";
import { SkillsSection } from "./SkillsSection";

function WeightSliders(props: { scoring: ScoringSettings; onScoring: (next: ScoringSettings) => void }) {
  const weights = effectiveWeights(props.scoring);
  function update(key: "cost" | "fit" | "ready", value: number) {
    const next = { ...weights, [key]: value / 100 };
    const sum = next.cost + next.fit + next.ready || 1;
    props.onScoring({
      preset: props.scoring.preset,
      weights: { cost: next.cost / sum, fit: next.fit / sum, ready: next.ready / sum },
    });
  }
  return (
    <div className="weights">
      <label>
        更在意省钱 {Math.round(weights.cost * 100)}
        <input type="range" min={0} max={100} value={Math.round(weights.cost * 100)} onChange={(event) => update("cost", Number(event.target.value))} />
      </label>
      <label>
        更在意能力 {Math.round(weights.fit * 100)}
        <input type="range" min={0} max={100} value={Math.round(weights.fit * 100)} onChange={(event) => update("fit", Number(event.target.value))} />
      </label>
      <label>
        更在意已就绪 {Math.round(weights.ready * 100)}
        <input type="range" min={0} max={100} value={Math.round(weights.ready * 100)} onChange={(event) => update("ready", Number(event.target.value))} />
      </label>
    </div>
  );
}

export function SettingsDialog(props: {
  settings: SettingsResponse;
  scoring: ScoringSettings;
  onScoring: (next: ScoringSettings) => void;
  onClose: () => void;
  onChange: (next: SettingsResponse) => void;
  onRefresh: () => void;
  toast: (text: string) => void;
}) {
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [custom, setCustom] = useState({ id: "", name: "", baseUrl: "", apiKey: "", defaultModel: "" });
  const [workbuddy, setWorkbuddy] = useState({
    clientId: props.settings.workbuddy?.clientId || "",
    clientSecret: "",
  });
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
        <section className="custom-block">
          <h3>省 token</h3>
          <p>
            给新手的默认是「省钱」。费用是 2026-11-28 的相对高低，不是账单。选「所有人」时，一条消息只会带上内置助手和一位计费模型，不会自动叫上多个贵模型。
          </p>
          <div className="segmented" role="group" aria-label="评分预设">
            {(Object.keys(PRESET_LABEL) as ScorePreset[]).map((preset) => (
              <button
                key={preset}
                type="button"
                aria-pressed={props.scoring.preset === preset && props.scoring.weights == null}
                onClick={() => props.onScoring({ preset, weights: null })}
              >
                {PRESET_LABEL[preset]}
              </button>
            ))}
          </div>
          <WeightSliders scoring={props.scoring} onScoring={props.onScoring} />
        </section>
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
        <section className="custom-block">
          <h3>本机智能体</h3>
          <p>DeepSeek Harness 和 Codex 不需要写进密钥文件。AICO 会在 PATH 里查找官方命令；没安装也可以添加参与者，发送时会看到安装说明。</p>
          <div className="custom-list">
            {(props.settings.agents ?? []).map((agent) => (
              <article key={agent.id} className="provider-card">
                <div className="person-title">
                  <h3>{agent.label}</h3>
                  <span className={agent.installed ? "pill ok" : "pill warn"}>{agent.installed ? "已安装" : "未安装"}</span>
                </div>
                <p>{agent.hint}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="custom-block">
          <h3>WorkBuddy</h3>
          <p>
            使用官方开放平台，不操控桌面窗口。请先在 WorkBuddy 开放平台注册应用，勾选 user.task.readable 和 user.task.invokable，并把回调地址设为
            {" "}
            {props.settings.workbuddy?.redirectUriHint || "http://127.0.0.1:3000/api/workbuddy/callback"}
            。授权完成后，云端任务会通过返回的 ACP 通道流式回复。
          </p>
          <p>
            状态：
            {props.settings.workbuddy?.authorized ? "已授权" : props.settings.workbuddy?.hasClient ? "已保存凭据，尚未授权" : "未配置"}
            {props.settings.workbuddy?.maskedSecret ? ` · ${props.settings.workbuddy.maskedSecret}` : ""}
          </p>
          {props.settings.workbuddy?.source === "env" ? (
            <p>应用凭据来自 .env.local。修改后请重启。</p>
          ) : (
            <form
              className="person-form flat"
              onSubmit={(event) => {
                event.preventDefault();
                void post({ type: "save-workbuddy", clientId: workbuddy.clientId, clientSecret: workbuddy.clientSecret }).then((ok) => {
                  if (ok) setWorkbuddy((current) => ({ ...current, clientSecret: "" }));
                });
              }}
            >
              <label>
                Client ID
                <input value={workbuddy.clientId} onChange={(event) => setWorkbuddy({ ...workbuddy, clientId: event.target.value })} />
              </label>
              <label>
                Client Secret
                <input
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={props.settings.workbuddy?.hasClient ? "留空则不修改" : "粘贴 Client Secret"}
                  value={workbuddy.clientSecret}
                  onChange={(event) => setWorkbuddy({ ...workbuddy, clientSecret: event.target.value })}
                />
              </label>
              <div className="form-actions">
                <button className="btn" type="submit" disabled={busy}>保存凭据</button>
                {props.settings.workbuddy?.hasClient ? (
                  <button className="btn ghost" type="button" disabled={busy} onClick={() => void post({ type: "clear-workbuddy" })}>
                    移除
                  </button>
                ) : null}
              </div>
            </form>
          )}
          {props.settings.workbuddy?.hasClient ? (
            <a className="btn" href="/api/workbuddy/connect">去授权</a>
          ) : null}
        </section>
        <SkillsSection settings={props.settings} toast={props.toast} onChanged={props.onRefresh} />
      </div>
    </div>
  );
}
