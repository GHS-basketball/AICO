"use client";

import { useEffect, useRef, useState } from "react";
import { DEFAULT_TITLE, PROVIDER_LABEL, providerLabel } from "@/lib/catalog";
import { previewText } from "@/lib/format";
import { uid } from "@/lib/id";
import { isConfigured, participantReady } from "@/lib/ready";
import { DEFAULT_SCORING } from "@/lib/scoring";
import { consumeSseBuffer } from "@/lib/sse";
import { createConversation, createSeed, loadState, saveState } from "@/lib/storage";
import type {
  AppState,
  ChatEvent,
  ChatMessage,
  Conversation,
  HistoryItem,
  Participant,
  ProviderId,
  ReplyMode,
  SettingsResponse,
} from "@/lib/types";
import { ChatPane } from "./ChatPane";
import { ParticipantsPanel } from "./ParticipantsPanel";
import { SettingsDialog } from "./SettingsDialog";
import { Sidebar } from "./Sidebar";

type Run = { conversationId: string; controller: AbortController };
type Pending = { conversationId: string; text: string };

export function AicoApp() {
  const [state, setState] = useState<AppState | null>(null);
  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [toasts, setToasts] = useState<Array<{ id: string; text: string }>>([]);
  const [run, setRun] = useState<Run | null>(null);
  const stateRef = useRef<AppState | null>(null);
  const settingsRef = useRef(settings);
  const runRef = useRef<Run | null>(null);
  const lockRef = useRef(false);
  const stoppedRef = useRef(false);
  const pendingRef = useRef(new Map<string, Pending>());
  const frameRef = useRef(0);
  stateRef.current = state;
  settingsRef.current = settings;
  runRef.current = run;

  useEffect(() => {
    const existing = loadState();
    if (existing) {
      setState(existing);
      return;
    }
    const created = createSeed();
    try {
      saveState(created);
    } catch {
      // 第一次如果写不进本地存储，这次打开仍然可用。
    }
    setState(created);
  }, []);

  useEffect(() => {
    if (!state) return;
    const handle = window.setTimeout(() => {
      try {
        saveState(state);
      } catch {
        pushToast("浏览器存储空间不足，这次改动可能无法保留。");
      }
    }, 180);
    return () => window.clearTimeout(handle);
  }, [state]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/settings");
        if (!response.ok) throw new Error("bad");
        const data = (await response.json()) as SettingsResponse;
        if (!cancelled) setSettings(data);
      } catch {
        if (!cancelled) {
          const id = uid();
          setToasts((current) => [...current.slice(-3), { id, text: "暂时读不到密钥状态。演示模式仍可使用。" }]);
          window.setTimeout(() => setToasts((current) => current.filter((item) => item.id !== id)), 4200);
        }
      }
      const flag = new URLSearchParams(window.location.search).get("workbuddy");
      if (flag && !cancelled) {
        const text = flag === "ok" ? "WorkBuddy 已授权。" : "WorkBuddy 授权没有完成。请核对回调地址和凭据。";
        const id = uid();
        setToasts((current) => [...current.slice(-3), { id, text }]);
        window.setTimeout(() => setToasts((current) => current.filter((item) => item.id !== id)), 4200);
        const params = new URLSearchParams(window.location.search);
        params.delete("workbuddy");
        const query = params.toString();
        window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
      }
    })();
    return () => {
      cancelled = true;
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
    };
  }, []);

  useEffect(() => {
    const title = state?.conversations.find((item) => item.id === state.activeId)?.title;
    document.title = title ? `${title} · AICO` : "AICO · 多 AI 协作";
  }, [state]);

  function pushToast(text: string) {
    const id = uid();
    setToasts((current) => [...current.slice(-3), { id, text }]);
    window.setTimeout(() => setToasts((current) => current.filter((item) => item.id !== id)), 4200);
  }

  async function refreshSettings() {
    try {
      const response = await fetch("/api/settings");
      if (!response.ok) throw new Error("bad");
      setSettings((await response.json()) as SettingsResponse);
    } catch {
      pushToast("暂时读不到密钥状态。演示模式仍可使用。");
    }
  }

  function patchMessage(conversationId: string, messageId: string, updater: (message: ChatMessage) => ChatMessage) {
    setState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        conversations: prev.conversations.map((conversation) => {
          if (conversation.id !== conversationId) return conversation;
          return {
            ...conversation,
            updatedAt: Date.now(),
            messages: conversation.messages.map((message) => (message.id === messageId ? updater(message) : message)),
          };
        }),
      };
    });
  }

  function applyPending(prev: AppState | null, batch: Map<string, Pending>): AppState | null {
    if (!prev || batch.size === 0) return prev;
    return {
      ...prev,
      conversations: prev.conversations.map((conversation) => {
        let changed = false;
        const messages = conversation.messages.map((message) => {
          const extra = batch.get(message.id);
          if (!extra || extra.conversationId !== conversation.id) return message;
          changed = true;
          return { ...message, content: message.content + extra.text };
        });
        return changed ? { ...conversation, messages, updatedAt: Date.now() } : conversation;
      }),
    };
  }

  function flushPending() {
    if (frameRef.current) cancelAnimationFrame(frameRef.current);
    frameRef.current = 0;
    const batch = pendingRef.current;
    if (batch.size === 0) return;
    pendingRef.current = new Map();
    setState((prev) => applyPending(prev, batch));
  }

  function queueDelta(conversationId: string, messageId: string, text: string) {
    const previous = pendingRef.current.get(messageId);
    pendingRef.current.set(messageId, { conversationId, text: `${previous?.text ?? ""}${text}` });
    if (!frameRef.current) {
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = 0;
        const batch = pendingRef.current;
        pendingRef.current = new Map();
        setState((prev) => applyPending(prev, batch));
      });
    }
  }

  function patchStreamingError(conversationId: string, reason: string) {
    setState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        conversations: prev.conversations.map((conversation) => {
          if (conversation.id !== conversationId) return conversation;
          return {
            ...conversation,
            messages: conversation.messages.map((message) =>
              message.status === "streaming" ? { ...message, status: "error", error: reason } : message,
            ),
          };
        }),
      };
    });
  }

  function reconcile(conversationId: string, finished: Set<string>, stopped: boolean) {
    setState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        conversations: prev.conversations.map((conversation) => {
          if (conversation.id !== conversationId) return conversation;
          return {
            ...conversation,
            messages: conversation.messages.map((message) => {
              if (message.status !== "streaming") return message;
              if (stopped) return { ...message, status: "done", content: message.content || "（已停止）", error: undefined };
              if (finished.has(message.id)) return { ...message, status: "done", error: undefined };
              return { ...message, status: "error", error: message.error || "连接中断了，请重试。" };
            }),
          };
        }),
      };
    });
  }

  async function generate(conversationId: string, messages: ChatMessage[], targets: Participant[], direct: boolean) {
    const current = stateRef.current;
    if (!current || lockRef.current) return;
    lockRef.current = true;
    stoppedRef.current = false;
    const controller = new AbortController();
    const finished = new Set<string>();
    const nextRun = { conversationId, controller };
    runRef.current = nextRun;
    setRun(nextRun);
    const note = (event: ChatEvent) => {
      if (event.type === "done" || event.type === "error") finished.add(event.messageId);
      handleEvent(conversationId, event);
    };
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: current.replyMode,
          history: toHistory(messages),
          roster: current.participants.map((item) => ({ id: item.id, name: item.name })),
          scoring: current.scoring ?? DEFAULT_SCORING,
          readyRoster: current.participants.map((item) => ({
            id: item.id,
            name: item.name,
            provider: item.provider,
            model: item.model,
            ready: participantReady(item, settingsRef.current),
          })),
          targets: targets.flatMap((participant) => {
            const message = [...messages].reverse().find((item) => item.participantId === participant.id && item.status === "streaming");
            if (!message) return [];
            return [
              {
                messageId: message.id,
                id: participant.id,
                name: participant.name,
                provider: participant.provider,
                model: participant.model,
                systemPrompt: participant.systemPrompt,
                customId: participant.customId,
                direct,
              },
            ];
          }),
        }),
      });
      if (!response.ok || !response.body) {
        const data = (await response.json().catch(() => ({ error: "请求失败。" }))) as { error?: string };
        const reason = data.error || "请求失败。";
        patchStreamingError(conversationId, reason);
        throw new Error(reason);
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parsed = consumeSseBuffer(buffer);
        buffer = parsed.rest;
        for (const item of parsed.events) note(item as ChatEvent);
      }
      flushPending();
      reconcile(conversationId, finished, stoppedRef.current);
    } catch (error) {
      flushPending();
      const aborted = stoppedRef.current || (error instanceof DOMException && error.name === "AbortError") || (error instanceof Error && error.name === "AbortError");
      if (aborted) reconcile(conversationId, finished, true);
      else {
        const message = error instanceof Error ? error.message : "发送失败。";
        patchStreamingError(conversationId, message);
        pushToast(message);
      }
    } finally {
      lockRef.current = false;
      runRef.current = null;
      setRun(null);
    }
  }

  function handleEvent(conversationId: string, event: ChatEvent) {
    if (event.type === "delta") queueDelta(conversationId, event.messageId, event.text);
    if (event.type === "status") {
      patchMessage(conversationId, event.messageId, (message) => ({ ...message, activity: event.text }));
    }
    if (event.type === "permission") {
      patchMessage(conversationId, event.messageId, (message) => ({
        ...message,
        activity: "等待你确认权限",
        permission: {
          requestId: event.requestId,
          title: event.title,
          detail: event.detail,
          allowLabel: event.allowLabel,
          denyLabel: event.denyLabel,
        },
      }));
    }
    if (event.type === "error") {
      flushPending();
      patchMessage(conversationId, event.messageId, (message) => ({ ...message, status: "error", error: event.error }));
    }
    if (event.type === "done") {
      flushPending();
      patchMessage(conversationId, event.messageId, (message) => ({
        ...message,
        status: "done",
        error: undefined,
        activity: undefined,
        permission: undefined,
      }));
    }
  }

  function send(text: string, targetIds: string[], direct: boolean) {
    const current = stateRef.current;
    if (!current || lockRef.current) return;
    const conversation = current.conversations.find((item) => item.id === current.activeId);
    if (!conversation) return;
    const chosen = current.participants.filter((item) => targetIds.includes(item.id));
    if (!chosen.length) {
      pushToast("没有可回复的参与者。");
      return;
    }
    const userMessage: ChatMessage = {
      id: uid(),
      role: "user",
      content: text.trim(),
      createdAt: Date.now(),
      addressedTo: chosen.map((item) => item.id),
      addressedNames: chosen.map((item) => item.name),
      status: "done",
    };
    const placeholders: ChatMessage[] = chosen.map((participant) => {
      const ready = participant.provider === "demo" || !settings || isConfigured(participant, settings);
      return {
        id: uid(),
        role: "assistant",
        content: "",
        createdAt: Date.now(),
        participantId: participant.id,
        participantName: participant.name,
        participantColor: participant.color,
        model: participant.model,
        provider: participant.provider,
        providerName: providerLabel(participant.provider, participant.customId, settings?.custom ?? []),
        status: ready ? "streaming" : "error",
        error: ready ? undefined : missingKeyText(participant),
        stance: "supplement",
      };
    });
    const title =
      conversation.title === DEFAULT_TITLE && conversation.messages.length === 0
        ? previewText(userMessage.content, 18)
        : conversation.title;
    const messages = [...conversation.messages, userMessage, ...placeholders];
    setState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        conversations: prev.conversations.map((item) =>
          item.id === conversation.id ? { ...item, title, updatedAt: Date.now(), messages } : item,
        ),
      };
    });
    const readyParticipants = chosen.filter((participant) => placeholders.find((item) => item.participantId === participant.id)?.status === "streaming");
    if (!readyParticipants.length) return;
    void generate(conversation.id, messages, readyParticipants, direct);
  }

  function retry(messageId: string) {
    const current = stateRef.current;
    if (!current || lockRef.current) return;
    const conversation = current.conversations.find((item) => item.id === current.activeId);
    const message = conversation?.messages.find((item) => item.id === messageId);
    if (!conversation || !message || message.role !== "assistant" || !message.participantId) return;
    const participant = current.participants.find((item) => item.id === message.participantId);
    if (!participant) {
      pushToast("这位参与者已经不在列表里。");
      return;
    }
    if (settings && !isConfigured(participant, settings)) {
      patchMessage(conversation.id, message.id, (item) => ({ ...item, status: "error", error: missingKeyText(participant) }));
      return;
    }
    const historyMessages = conversation.messages.filter((item) => item.id !== message.id);
    const reset: ChatMessage = { ...message, content: "", status: "streaming", error: undefined };
    const messages = conversation.messages.map((item) => (item.id === message.id ? reset : item));
    setState((prev) =>
      prev
        ? {
            ...prev,
            conversations: prev.conversations.map((item) =>
              item.id === conversation.id ? { ...item, messages, updatedAt: Date.now() } : item,
            ),
          }
        : prev,
    );
    void generate(conversation.id, [...historyMessages, reset], [participant], true);
  }

  function updateConversation(id: string, updater: (conversation: Conversation) => Conversation) {
    setState((prev) =>
      prev
        ? { ...prev, conversations: prev.conversations.map((item) => (item.id === id ? updater(item) : item)) }
        : prev,
    );
  }

  const active = state?.conversations.find((item) => item.id === state.activeId) ?? null;
  const configuredCount = settings
    ? settings.providers.filter((item) => item.configured).length + settings.custom.filter((item) => item.configured).length
    : null;

  if (!state || !active) {
    return (
      <main className="splash">
        <p>正在打开 AICO…</p>
      </main>
    );
  }

  return (
    <div className="app">
      {(sidebarOpen || peopleOpen) && (
        <button className="backdrop" type="button" aria-label="关闭面板" onClick={() => { setSidebarOpen(false); setPeopleOpen(false); }} />
      )}
      <div className={sidebarOpen ? "drawer open" : "drawer"}>
        <Sidebar
          conversations={[...state.conversations].sort((a, b) => b.updatedAt - a.updatedAt)}
          activeId={state.activeId}
          configuredCount={configuredCount}
          onSelect={(id) => {
            setState({ ...state, activeId: id });
            setSidebarOpen(false);
          }}
          onCreate={() => {
            const conversation = createConversation();
            setState({ ...state, activeId: conversation.id, conversations: [conversation, ...state.conversations] });
            setSidebarOpen(false);
          }}
          onRename={(id, title) => updateConversation(id, (conversation) => ({ ...conversation, title, updatedAt: Date.now() }))}
          onDelete={(id) => {
            if (runRef.current?.conversationId === id) {
              stoppedRef.current = true;
              runRef.current.controller.abort();
            }
            setState((prev) => {
              if (!prev) return prev;
              let conversations = prev.conversations.filter((item) => item.id !== id);
              if (!conversations.length) conversations = [createConversation()];
              return { ...prev, conversations, activeId: prev.activeId === id ? conversations[0].id : prev.activeId };
            });
          }}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      </div>
      <ChatPane
        conversation={active}
        participants={state.participants}
        settings={settings}
        scoring={state.scoring ?? DEFAULT_SCORING}
        replyMode={state.replyMode}
        busy={Boolean(run)}
        busyHere={run?.conversationId === active.id}
        onReplyMode={(replyMode: ReplyMode) => setState({ ...state, replyMode })}
        onRename={(title) => updateConversation(active.id, (conversation) => ({ ...conversation, title, updatedAt: Date.now() }))}
        onSend={send}
        onRetry={retry}
        onPermission={(requestId, decision) => {
          void fetch("/api/chat/permission", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ requestId, decision }),
          }).then((response) => {
            if (!response.ok) pushToast("这个确认已经失效。");
            setState((prev) =>
              prev
                ? {
                    ...prev,
                    conversations: prev.conversations.map((conversation) => ({
                      ...conversation,
                      messages: conversation.messages.map((message) =>
                        message.permission?.requestId === requestId ? { ...message, permission: undefined, activity: undefined } : message,
                      ),
                    })),
                  }
                : prev,
            );
          });
        }}
        onStop={() => {
          stoppedRef.current = true;
          runRef.current?.controller.abort();
        }}
        onOpenSidebar={() => { setPeopleOpen(false); setSidebarOpen(true); }}
        onOpenPeople={() => { setSidebarOpen(false); setPeopleOpen(true); }}
        toast={pushToast}
      />
      <div className={peopleOpen ? "drawer people-drawer open" : "drawer people-drawer"}>
        <ParticipantsPanel
          participants={state.participants}
          settings={settings}
          toast={pushToast}
          onChange={(participants) => setState({ ...state, participants })}
        />
      </div>
      {settingsOpen && settings ? (
        <SettingsDialog
          settings={settings}
          scoring={state.scoring ?? DEFAULT_SCORING}
          onScoring={(scoring) => setState({ ...state, scoring })}
          toast={pushToast}
          onClose={() => setSettingsOpen(false)}
          onChange={setSettings}
          onRefresh={() => void refreshSettings()}
        />
      ) : null}
      {settingsOpen && !settings ? (
        <div className="modal-back" onMouseDown={() => setSettingsOpen(false)}>
          <div className="modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
            <h2>密钥与接口</h2>
            <p>还没有读到本机配置。</p>
            <button className="btn" type="button" onClick={() => void refreshSettings()}>
              重试
            </button>
          </div>
        </div>
      ) : null}
      <div className="toasts" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className="toast">
            {toast.text}
          </div>
        ))}
      </div>
    </div>
  );
}

function toHistory(messages: ChatMessage[]): HistoryItem[] {
  return messages
    .filter((message) => message.status !== "streaming" && message.content.trim())
    .filter((message) => !(message.status === "error" && !message.content.trim()))
    .map((message) => ({
      role: message.role,
      content: message.content,
      participantId: message.participantId,
      participantName: message.participantName,
    }));
}

function missingKeyText(participant: Participant): string {
  if (participant.provider === "custom") {
    return `「${participant.name}」的自定义接口还没有密钥。打开「密钥与接口」添加后再试。`;
  }
  if (participant.provider === "workbuddy") {
    return `「${participant.name}」还没有 WorkBuddy 应用凭据。请在开放平台注册应用，再到「密钥与接口」填写 Client ID 并授权。`;
  }
  const label = PROVIDER_LABEL[participant.provider as ProviderId] || "这个提供商";
  return `「${participant.name}」的 ${label} 还没有配置密钥。打开左下角「密钥与接口」即可添加。`;
}
