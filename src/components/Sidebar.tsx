"use client";

import { useEffect, useState } from "react";
import { formatListTime, previewText } from "@/lib/format";
import type { Conversation } from "@/lib/types";
import { Mark } from "./Mark";

export function Sidebar(props: {
  conversations: Conversation[];
  activeId: string;
  configuredCount: number | null;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onOpenSettings: () => void;
}) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  useEffect(() => {
    if (!props.conversations.some((item) => item.id === renamingId)) setRenamingId(null);
  }, [props.conversations, renamingId]);

  return (
    <aside className="sidebar">
      <div className="brand">
        <Mark />
        <div>
          <strong>AICO</strong>
          <span>多 AI 协作</span>
        </div>
      </div>
      <div className="studio-nav">
        <a href="/studio">众议台</a>
        <a href="/agents">角色</a>
      </div>
      <button className="btn wide" type="button" onClick={props.onCreate}>
        新建对话
      </button>
      <div className="conv-list" role="list">
        {props.conversations.map((conversation) => {
          const last = [...conversation.messages].reverse().find((item) => item.content.trim());
          const preview = last
            ? `${last.role === "user" ? "你" : last.participantName || "助手"}：${previewText(last.content)}`
            : "还没有消息";
          const active = conversation.id === props.activeId;
          return (
            <div key={conversation.id} className={active ? "conv active" : "conv"} role="listitem">
              {renamingId === conversation.id ? (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    const title = draft.trim();
                    if (title) props.onRename(conversation.id, title);
                    setRenamingId(null);
                  }}
                >
                  <input
                    aria-label="对话标题"
                    value={draft}
                    autoFocus
                    onChange={(event) => setDraft(event.target.value)}
                    onBlur={() => {
                      const title = draft.trim();
                      if (title) props.onRename(conversation.id, title);
                      setRenamingId(null);
                    }}
                  />
                </form>
              ) : (
                <button
                  className="conv-main"
                  type="button"
                  onClick={() => props.onSelect(conversation.id)}
                  onDoubleClick={() => {
                    setRenamingId(conversation.id);
                    setDraft(conversation.title);
                  }}
                >
                  <span className="conv-title">{conversation.title}</span>
                  <span className="conv-preview">{preview}</span>
                </button>
              )}
              <div className="conv-meta">
                <time>{formatListTime(conversation.updatedAt)}</time>
                {pendingDelete === conversation.id ? (
                  <span className="confirm-row">
                    <button type="button" className="text danger" onClick={() => props.onDelete(conversation.id)}>
                      确认删除
                    </button>
                    <button type="button" className="text" onClick={() => setPendingDelete(null)}>
                      取消
                    </button>
                  </span>
                ) : (
                  <span className="conv-actions">
                    <button
                      type="button"
                      className="text"
                      onClick={() => {
                        setRenamingId(conversation.id);
                        setDraft(conversation.title);
                      }}
                    >
                      重命名
                    </button>
                    <button type="button" className="text" onClick={() => setPendingDelete(conversation.id)}>
                      删除
                    </button>
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="sidebar-foot">
        <p className="foot-note">
          {props.configuredCount === null
            ? "正在读取密钥状态"
            : props.configuredCount === 0
              ? "还没有配置真实模型，可以先用演示参与者。"
              : `已配置 ${props.configuredCount} 个接口。密钥只留在这台电脑上。`}
        </p>
        <button className="btn ghost wide" type="button" onClick={props.onOpenSettings}>
          密钥与接口
        </button>
      </div>
    </aside>
  );
}
