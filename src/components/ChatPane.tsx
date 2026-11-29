"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SAMPLE_PROMPT, providerLabel } from "@/lib/catalog";
import { formatClock } from "@/lib/format";
import { findMentions, insertMentionText } from "@/lib/mention";
import { isConfigured, participantReady } from "@/lib/ready";
import { resolveAudience, savingsHint, type ScoringSettings } from "@/lib/scoring";
import type { Conversation, Participant, ReplyMode, SettingsResponse } from "@/lib/types";
import { MarkdownView } from "./MarkdownView";
import { Mark } from "./Mark";

export function ChatPane(props: {
  conversation: Conversation;
  participants: Participant[];
  settings: SettingsResponse | null;
  scoring: ScoringSettings;
  replyMode: ReplyMode;
  busy: boolean;
  busyHere: boolean;
  onReplyMode: (mode: ReplyMode) => void;
  onRename: (title: string) => void;
  onSend: (text: string, targetIds: string[], direct: boolean) => void;
  onRetry: (messageId: string) => void;
  onPermission: (requestId: string, decision: "allow" | "deny") => void;
  onStop: () => void;
  onOpenSidebar: () => void;
  onOpenPeople: () => void;
  toast: (text: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [audience, setAudience] = useState("all");
  const [editingTitle, setEditingTitle] = useState(false);
  const [title, setTitle] = useState(props.conversation.title);
  const [menuIndex, setMenuIndex] = useState(0);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const boxRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setTitle(props.conversation.title);
    setEditingTitle(false);
    stickRef.current = true;
  }, [props.conversation.id, props.conversation.title]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || !stickRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [props.conversation.messages]);

  const query = mentionQuery(draft);
  const menu = useMemo(() => {
    if (query === null) return [];
    const needle = query.toLowerCase();
    return props.participants.filter((item) => item.name.toLowerCase().includes(needle));
  }, [props.participants, query]);

  useEffect(() => {
    setMenuIndex(0);
  }, [query, menu.length]);

  const mentioned = findMentions(draft, props.participants);
  const explicit = mentioned.length > 0;
  const ready = (participant: Participant) => participantReady(participant, props.settings);
  const targets = resolveAudience({
    participants: props.participants,
    text: draft,
    audience,
    explicitIds: explicit ? mentioned : [],
    scoring: props.scoring,
    ready,
  });
  const direct = explicit || audience !== "all";
  const names = targets.map((item) => item.name);
  const modeWord = props.replyMode === "serial" ? "依次" : "同时";

  function hint(): string {
    if (!props.participants.length) return "先在右侧添加至少一位参与者。";
    if (!names.length) return "现在没有人会回复。打开某位的「响应全体」，或用 @名字 点名。";
    const demoOnly = targets.every((item) => item.provider === "demo");
    const guideOnly = targets.some((item) => item.provider === "guide");
    const pickerOnly = targets.some((item) => item.provider === "picker");
    const who = explicit ? `已识别 @，将由 ${names.join("、")} 回复` : direct ? `只发给 ${names.join("、")}` : `将由 ${names.join("、")} ${modeWord}回复`;
    const save = savingsHint({
      text: draft,
      targets,
      participants: props.participants,
      scoring: props.scoring,
      ready,
    });
    if (demoOnly) return `${who}。演示回复会标明【演示模式】。${save ? ` ${save}` : ""}`;
    if (guideOnly && !pickerOnly) return `${who}。小导按《接入指南》回答，不调用外部模型。`;
    if (pickerOnly) return `${who}。小选按本机评分选模型，不调用外部模型。${save ? ` ${save}` : ""}`;
    return save ? `${who}。${save}` : who;
  }

  function insertMention(name: string) {
    setDraft((current) => insertMentionText(current, name));
    boxRef.current?.focus();
  }

  function submit() {
    const text = draft.trim();
    if (!text || props.busy) return;
    if (!targets.length) {
      props.toast("没有可回复的参与者。");
      return;
    }
    props.onSend(text, targets.map((item) => item.id), direct);
    setDraft("");
    if (boxRef.current) boxRef.current.style.height = "auto";
  }

  return (
    <section className="chat">
      <header className="chat-head">
        <button className="btn ghost mobile-only" type="button" onClick={props.onOpenSidebar}>
          对话
        </button>
        <div className="title-block">
          {editingTitle ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const next = title.trim();
                if (next) props.onRename(next);
                setEditingTitle(false);
              }}
            >
              <input
                aria-label="对话标题"
                value={title}
                autoFocus
                onChange={(event) => setTitle(event.target.value)}
                onBlur={() => {
                  const next = title.trim();
                  if (next) props.onRename(next);
                  else setTitle(props.conversation.title);
                  setEditingTitle(false);
                }}
              />
            </form>
          ) : (
            <button className="chat-title" type="button" onClick={() => setEditingTitle(true)}>
              {props.conversation.title}
            </button>
          )}
          <div className="chips">
            {props.participants.map((participant) => (
              <button
                key={participant.id}
                type="button"
                className="chip"
                onClick={() => insertMention(participant.name)}
                title={`插入 @${participant.name}`}
              >
                <i style={{ background: participant.color }} />
                {participant.name}
                <span>{participant.model}</span>
              </button>
            ))}
          </div>
        </div>
        <button className="btn ghost mobile-only" type="button" onClick={props.onOpenPeople}>
          参与者
        </button>
      </header>
      <div
        className="transcript"
        ref={scrollerRef}
        onScroll={() => {
          const el = scrollerRef.current;
          if (!el) return;
          stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        {props.conversation.messages.length === 0 ? (
          <div className="empty-chat">
            <Mark size={52} />
            <h2>同一个聊天室，多位 AI</h2>
            <p>发送后，被点到的参与者都会读到完整记录，包括你的话和其他 AI 的回复。不写 @ 就按当前发送对象发给所有打开「响应全体」的人。</p>
            <ol>
              <li>右侧确认参与者。小策和小审是演示；小导讲怎么接入；小选帮你按「省钱」挑模型。后两位都不用密钥。</li>
              <li>要接真实模型，先在「密钥与接口」里保存 Key，再添加参与者。</li>
              <li>用 @名字 点名一位，或让大家同时、依次回复。</li>
            </ol>
            <button
              className="btn"
              type="button"
              disabled={!props.participants.some((item) => item.enabled) || props.busy}
              onClick={() =>
                props.onSend(
                  SAMPLE_PROMPT,
                  resolveAudience({
                    participants: props.participants,
                    text: SAMPLE_PROMPT,
                    audience: "all",
                    explicitIds: [],
                    scoring: props.scoring,
                    ready,
                  }).map((item) => item.id),
                  false,
                )
              }
            >
              用示例问题试一次
            </button>
          </div>
        ) : (
          props.conversation.messages.map((message) => {
            if (message.role === "user") {
              const to = message.addressedNames?.length ? message.addressedNames.join("、") : "所有人";
              return (
                <article key={message.id} className="msg-row user">
                  <div>
                    <div className="msg-meta user-meta">
                      <span>发给 {to}</span>
                      <time>{formatClock(message.createdAt)}</time>
                    </div>
                    <div className="bubble">
                      <MarkdownView text={message.content} />
                    </div>
                  </div>
                </article>
              );
            }
            const color = message.participantColor || "#0b6b57";
            const name = message.participantName || "助手";
            const label = message.providerName || providerLabel(message.provider || "demo", undefined, props.settings?.custom ?? []);
            return (
              <article key={message.id} className="msg-row">
                <span className="avatar" style={{ background: color }}>
                  {name.slice(0, 1)}
                </span>
                <div className="msg-main">
                  <div className="msg-meta">
                    <strong>{name}</strong>
                    <span className={`stance stance-${message.stance || "supplement"}`}>
                      {message.stance === "support" ? "支持" : message.stance === "refute" ? "反驳" : message.stance === "proposal" ? "新案" : message.stance === "pass" ? "通过" : "补充"}
                    </span>
                    <span>
                      {label}
                      {message.model ? ` · ${message.model}` : ""}
                    </span>
                    <time>{formatClock(message.createdAt)}</time>
                  </div>
                  <div className="bubble" style={{ borderTop: `3px solid ${color}` }}>
                    {message.status === "streaming" && !message.content ? (
                      <p className="plain waiting">正在写<span className="dots">…</span></p>
                    ) : message.status === "streaming" ? (
                      <p className="plain">
                        {message.content}
                        <i className="caret" />
                      </p>
                    ) : message.content ? (
                      <MarkdownView text={message.content} />
                    ) : null}
                    {message.activity ? <p className="activity">{message.activity}</p> : null}
                    {message.permission ? (
                      <div className="permission">
                        <strong>{message.permission.title}</strong>
                        <p>{message.permission.detail}</p>
                        <div className="form-actions">
                          <button type="button" className="btn" onClick={() => props.onPermission(message.permission!.requestId, "allow")}>
                            {message.permission.allowLabel}
                          </button>
                          <button type="button" className="btn ghost" onClick={() => props.onPermission(message.permission!.requestId, "deny")}>
                            {message.permission.denyLabel}
                          </button>
                        </div>
                      </div>
                    ) : null}
                    {message.error ? <p className="msg-error">{message.error}</p> : null}
                  </div>
                  {message.status !== "streaming" ? (
                    <div className="msg-actions">
                      <button
                        type="button"
                        className="text"
                        onClick={() => {
                          void navigator.clipboard.writeText(message.content).then(
                            () => props.toast("已复制"),
                            () => props.toast("复制失败"),
                          );
                        }}
                      >
                        复制
                      </button>
                      <button type="button" className="text" disabled={props.busy} onClick={() => props.onRetry(message.id)}>
                        {message.status === "error" ? "重试" : "重新生成"}
                      </button>
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })
        )}
      </div>
      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <div className="composer-tools">
          <label>
            发给
            <select value={audience} onChange={(event) => setAudience(event.target.value)}>
              <option value="all">所有人</option>
              {props.participants.map((participant) => (
                <option key={participant.id} value={participant.id}>
                  {participant.name}
                  {isConfigured(participant, props.settings) ? "" : "（未配置）"}
                </option>
              ))}
            </select>
          </label>
          <div className="segmented" role="group" aria-label="回复方式">
            <button type="button" aria-pressed={props.replyMode === "parallel"} onClick={() => props.onReplyMode("parallel")}>
              同时回复
            </button>
            <button type="button" aria-pressed={props.replyMode === "serial"} onClick={() => props.onReplyMode("serial")}>
              依次回复
            </button>
          </div>
        </div>
        <div className="composer-box">
          {menu.length > 0 ? (
            <ul className="mention-menu" role="listbox">
              {menu.map((participant, index) => (
                <li key={participant.id}>
                  <button
                    type="button"
                    className={index === menuIndex ? "on" : ""}
                    onMouseDown={(event) => {
                      event.preventDefault();
                      insertMention(participant.name);
                    }}
                  >
                    <i style={{ background: participant.color }} />
                    {participant.name}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <textarea
            ref={boxRef}
            value={draft}
            rows={2}
            placeholder="输入消息。用 @名字 点名，Enter 发送，Shift+Enter 换行。"
            onChange={(event) => {
              setDraft(event.target.value);
              const el = event.target;
              el.style.height = "auto";
              el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
            }}
            onKeyDown={(event) => {
              if (menu.length > 0 && event.key === "ArrowDown") {
                event.preventDefault();
                setMenuIndex((current) => (current + 1) % menu.length);
                return;
              }
              if (menu.length > 0 && event.key === "ArrowUp") {
                event.preventDefault();
                setMenuIndex((current) => (current - 1 + menu.length) % menu.length);
                return;
              }
              if (menu.length > 0 && (event.key === "Enter" || event.key === "Tab") && !event.shiftKey) {
                event.preventDefault();
                const picked = menu[menuIndex];
                if (picked) insertMention(picked.name);
                return;
              }
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submit();
              }
            }}
          />
          {props.busy ? (
            <button className="btn danger" type="button" onClick={props.onStop}>
              停止
            </button>
          ) : (
            <button className="btn" type="submit" disabled={!draft.trim() || !targets.length}>
              发送
            </button>
          )}
        </div>
        <p className="hint">
          {hint()}
          {props.busy && !props.busyHere ? " 另一段对话正在生成。" : ""}
          {props.replyMode === "parallel" ? " 同时回复时，这一轮他们互相看不到对方还没写完的内容。" : " 依次回复时，下一位能看到上一位本轮已经写完的内容。"}
        </p>
      </form>
    </section>
  );
}

function mentionQuery(text: string): string | null {
  const match = /(?:^|\s)@([^\s@]*)$/.exec(text);
  return match ? match[1] : null;
}
