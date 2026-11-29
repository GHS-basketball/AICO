"use client";

import { useMemo, useState } from "react";
import { LOCAL_PROVIDERS, PALETTE, PRESET_MODELS, nextColor, pickerParticipant, providerLabel } from "@/lib/catalog";
import { uid } from "@/lib/id";
import { participantBadge } from "@/lib/ready";
import type { Participant, ProviderId, SettingsResponse } from "@/lib/types";

type Draft = {
  id?: string;
  name: string;
  color: string;
  provider: ProviderId;
  model: string;
  systemPrompt: string;
  customId: string;
  enabled: boolean;
};

export function ParticipantsPanel(props: {
  participants: Participant[];
  settings: SettingsResponse | null;
  onChange: (next: Participant[]) => void;
  toast: (text: string) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => blank(props.participants));
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const custom = props.settings?.custom;

  const modelOptions = useMemo(() => {
    const endpoints = custom ?? [];
    if (draft.provider === "custom") {
      const endpoint = endpoints.find((item) => item.id === draft.customId);
      return endpoint?.defaultModel ? [endpoint.defaultModel] : [];
    }
    if (draft.provider === "demo") return ["demo"];
    return PRESET_MODELS[draft.provider];
  }, [custom, draft.customId, draft.provider]);

  function updateProvider(provider: ProviderId) {
    if (provider === "demo" || provider === "guide" || provider === "picker") {
      setDraft((current) => ({ ...current, provider, model: provider, customId: "" }));
      return;
    }
    if (provider === "custom") {
      const endpoints = custom ?? [];
      const endpoint = endpoints.find((item) => item.configured) ?? endpoints[0];
      setDraft((current) => ({
        ...current,
        provider,
        customId: endpoint?.id ?? "",
        model: endpoint?.defaultModel || current.model,
      }));
      return;
    }
    setDraft((current) => ({
      ...current,
      provider,
      customId: "",
      model: PRESET_MODELS[provider][0] || current.model,
    }));
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const name = draft.name.trim();
    if (!name) {
      props.toast("请填写显示名称。");
      return;
    }
    if (props.participants.some((item) => item.name === name && item.id !== draft.id)) {
      props.toast("已经有同名参与者，换一个名字才能 @ 点名。");
      return;
    }
    if (draft.provider === "custom" && !draft.customId) {
      props.toast("请选择一个自定义接口。");
      return;
    }
    if (draft.provider !== "demo" && !draft.model.trim()) {
      props.toast("请填写模型 ID。");
      return;
    }
    const next: Participant = {
      id: draft.id ?? uid(),
      name,
      color: draft.color,
      provider: draft.provider,
      model: draft.provider === "demo" || draft.provider === "guide" || draft.provider === "picker" ? draft.provider : draft.model.trim(),
      systemPrompt: draft.systemPrompt.trim(),
      customId: draft.provider === "custom" ? draft.customId : undefined,
      enabled: draft.enabled,
    };
    props.onChange(
      draft.id ? props.participants.map((item) => (item.id === draft.id ? next : item)) : [...props.participants, next],
    );
    props.toast(draft.id ? "已更新参与者。" : "已添加参与者。");
    setDraft(blank([...props.participants.filter((item) => item.id !== next.id), next]));
  }

  function addPicker() {
    if (props.participants.some((item) => item.provider === "picker")) {
      props.toast("小选已经在列表里。在对话里 @小选 即可问该用哪个模型。");
      return;
    }
    const seeded = pickerParticipant();
    props.onChange([...props.participants, { ...seeded, id: uid() }]);
    props.toast("已加入小选。不需要密钥。设置里的默认预设是「省钱」。");
  }

  function addGuide() {
    if (props.participants.some((item) => item.provider === "guide")) {
      props.toast("小导已经在列表里。在对话里 @小导 即可问怎么接入。");
      return;
    }
    props.onChange([
      ...props.participants,
      {
        id: uid(),
        name: "小导",
        color: "#1d4ed8",
        provider: "guide",
        model: "guide",
        systemPrompt: "只根据仓库里的《接入指南》回答如何接入官方 AI。不要编造非官方方法。",
        enabled: true,
      },
    ]);
    props.toast("已加入小导。不需要密钥，问「怎么加入豆包」这类问题即可。");
  }

  function addDemoPair() {
    const existing = new Set(props.participants.map((item) => item.name));
    const additions = [
      {
        name: "小策",
        color: "#0b6b57",
        systemPrompt: "你负责把事情拆成清晰的结构、步骤和分工，语气具体，少说空话。",
      },
      {
        name: "小审",
        color: "#c2410c",
        systemPrompt: "你负责挑问题、补风险和指出含糊的地方，语气直接但友善。",
      },
    ].filter((item) => !existing.has(item.name));
    if (!additions.length) {
      props.toast("演示参与者已经在列表里。");
      return;
    }
    props.onChange([
      ...props.participants,
      ...additions.map((item) => ({
        id: uid(),
        name: item.name,
        color: item.color,
        provider: "demo" as const,
        model: "demo",
        systemPrompt: item.systemPrompt,
        enabled: true,
      })),
    ]);
    props.toast("已加入演示参与者。他们的回复会标明【演示模式】。");
  }

  return (
    <aside className="people">
      <div className="panel-head">
        <h2>参与者</h2>
        <span className="person-actions">
          <button className="text" type="button" onClick={addPicker}>
            添加小选
          </button>
          <button className="text" type="button" onClick={addGuide}>
            添加小导
          </button>
          <button className="text" type="button" onClick={addDemoPair}>
            添加演示搭档
          </button>
        </span>
      </div>
      <p className="panel-lead">每个人有自己的名字、模型和角色。同一条对话里，他们都能看到你和其他 AI 已经说过的话。</p>
      <div className="people-list">
        {props.participants.length === 0 ? (
          <p className="empty-inline">还没有参与者。可以先添加演示搭档，或在下面创建一个。</p>
        ) : (
          props.participants.map((participant) => {
            const badge = participantBadge(participant, props.settings);
            const label = providerLabel(participant.provider, participant.customId, custom ?? []);
            return (
              <article key={participant.id} className="person">
                <span className="avatar" style={{ background: participant.color }}>
                  {participant.name.slice(0, 1)}
                </span>
                <div className="person-body">
                  <div className="person-title">
                    <strong>{participant.name}</strong>
                    <span className={badge.ok ? "pill ok" : "pill warn"}>{badge.text}</span>
                  </div>
                  <p>
                    {label} · {participant.model}
                    {participant.enabled ? " · 响应全体" : " · 仅 @ 点名"}
                  </p>
                  {participant.systemPrompt ? <p className="role">{participant.systemPrompt}</p> : null}
                  <div className="person-actions">
                    <button
                      type="button"
                      className="text"
                      onClick={() =>
                        props.onChange(
                          props.participants.map((item) =>
                            item.id === participant.id ? { ...item, enabled: !item.enabled } : item,
                          ),
                        )
                      }
                    >
                      {participant.enabled ? "改为仅点名" : "改为响应全体"}
                    </button>
                    <button
                      type="button"
                      className="text"
                      onClick={() =>
                        setDraft({
                          id: participant.id,
                          name: participant.name,
                          color: participant.color,
                          provider: participant.provider,
                          model: participant.model,
                          systemPrompt: participant.systemPrompt,
                          customId: participant.customId ?? "",
                          enabled: participant.enabled,
                        })
                      }
                    >
                      编辑
                    </button>
                    {pendingDelete === participant.id ? (
                      <>
                        <button
                          type="button"
                          className="text danger"
                          onClick={() => {
                            props.onChange(props.participants.filter((item) => item.id !== participant.id));
                            if (draft.id === participant.id) setDraft(blank(props.participants.filter((item) => item.id !== participant.id)));
                            setPendingDelete(null);
                          }}
                        >
                          确认移除
                        </button>
                        <button type="button" className="text" onClick={() => setPendingDelete(null)}>
                          取消
                        </button>
                      </>
                    ) : (
                      <button type="button" className="text" onClick={() => setPendingDelete(participant.id)}>
                        移除
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>
      <form className="person-form" onSubmit={submit}>
        <h3>{draft.id ? "编辑参与者" : "添加参与者"}</h3>
        <label>
          显示名称
          <input
            value={draft.name}
            maxLength={40}
            placeholder="例如：策划、审稿、代码"
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          />
        </label>
        <label>
          提供商
          <select
            value={optionValue(draft)}
            onChange={(event) => {
              const value = event.target.value;
              if (value.startsWith("custom:")) {
                const customId = value.slice("custom:".length);
                const endpoint = (custom ?? []).find((item) => item.id === customId);
                setDraft((current) => ({
                  ...current,
                  provider: "custom",
                  customId,
                  model: endpoint?.defaultModel || (current.provider === "demo" ? "" : current.model),
                }));
                return;
              }
              updateProvider(value as ProviderId);
            }}
          >
            <option value="demo">演示（无需密钥）</option>
            <option value="guide">小导（接入助手，无需密钥）</option>
            <option value="picker">小选（选型助手，无需密钥）</option>
            {(props.settings?.providers ?? []).map((provider) => (
              <option key={provider.id} value={provider.id} disabled={!provider.configured}>
                {provider.label}
                {provider.configured ? "" : "（未配置，去密钥与接口）"}
              </option>
            ))}
            {LOCAL_PROVIDERS.map((provider) => (
              <option key={provider.id} value={provider.id}>
                {provider.label}
                {provider.id === "dsh" || provider.id === "codex"
                  ? props.settings?.agents?.find((item) => item.id === provider.id)?.installed
                    ? "（本机可用）"
                    : "（未安装，仍可添加）"
                  : props.settings?.workbuddy?.authorized
                    ? "（已授权）"
                    : "（需开放平台凭据）"}
              </option>
            ))}
            {(custom ?? []).map((endpoint) => (
              <option key={endpoint.id} value={`custom:${endpoint.id}`} disabled={!endpoint.configured}>
                {endpoint.name}
                {endpoint.configured ? "（自定义）" : "（未配置）"}
              </option>
            ))}
            {!props.settings ? <option disabled>正在读取可用接口…</option> : null}
          </select>
        </label>
        {LOCAL_PROVIDERS.some((item) => item.id === draft.provider) ? (
          <p className="empty-inline">{LOCAL_PROVIDERS.find((item) => item.id === draft.provider)?.hint}</p>
        ) : null}
        <label>
          模型
          <input
            value={draft.model}
            disabled={draft.provider === "demo" || draft.provider === "guide" || draft.provider === "picker"}
            list="model-presets"
            placeholder="可选择或输入模型 ID"
            onChange={(event) => setDraft({ ...draft, model: event.target.value })}
          />
          <datalist id="model-presets">
            {modelOptions.map((model) => (
              <option key={model} value={model} />
            ))}
          </datalist>
        </label>
        <label>
          角色 / 系统提示（可选）
          <textarea
            value={draft.systemPrompt}
            maxLength={4000}
            rows={3}
            placeholder="例如：你负责拆任务，不负责写最终文案。"
            onChange={(event) => setDraft({ ...draft, systemPrompt: event.target.value })}
          />
        </label>
        <div className="swatches" role="radiogroup" aria-label="颜色">
          {PALETTE.map((color) => (
            <button
              key={color}
              type="button"
              className={draft.color === color ? "swatch on" : "swatch"}
              style={{ background: color }}
              aria-label={color}
              aria-checked={draft.color === color}
              role="radio"
              onClick={() => setDraft({ ...draft, color })}
            />
          ))}
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })}
          />
          响应发给「所有人」的消息
        </label>
        <div className="form-actions">
          <button className="btn" type="submit">
            {draft.id ? "保存修改" : "添加"}
          </button>
          {draft.id ? (
            <button className="btn ghost" type="button" onClick={() => setDraft(blank(props.participants))}>
              取消编辑
            </button>
          ) : null}
        </div>
      </form>
    </aside>
  );
}

function blank(participants: Participant[]): Draft {
  return {
    name: "",
    color: nextColor(participants),
    provider: "demo",
    model: "demo",
    systemPrompt: "",
    customId: "",
    enabled: true,
  };
}

function optionValue(draft: Draft): string {
  return draft.provider === "custom" ? `custom:${draft.customId}` : draft.provider;
}
