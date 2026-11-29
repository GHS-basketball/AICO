"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  STANCE_LABEL,
  remainingBudget,
  type BlackboardEntry,
  type Stance,
  type StudioAgent,
  type StudioState,
  type TopicMode,
} from "@/lib/orchestrator";

type StudioDb = { agents: StudioAgent[]; topics: StudioState[] };

const PROVIDERS: Array<[string, string]> = [
  ["demo", "演示（不调用外部模型）"],
  ["openai", "ChatGPT / OpenAI"],
  ["anthropic", "Claude"],
  ["gemini", "Gemini"],
  ["xai", "Grok"],
  ["doubao", "豆包"],
  ["dsh", "DeepSeek Harness"],
  ["codex", "Codex"],
  ["workbuddy", "WorkBuddy"],
  ["custom", "自定义兼容接口"],
];

const MODES: Array<[TopicMode, string]> = [
  ["free", "自由群聊"],
  ["roundtable", "圆桌讨论"],
  ["review", "评审"],
  ["debate", "辩论"],
];

const STANCES: Stance[] = ["support", "refute", "supplement", "proposal", "pass"];

export function StudioApp(props: { view: "workbench" | "agents" | "topic"; topicId?: string }) {
  const [db, setDb] = useState<StudioDb | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [activeId, setActiveId] = useState(props.topicId || "");
  const [theme, setTheme] = useState("light");

  useEffect(() => {
    const saved = window.localStorage.getItem("aico.theme") || "light";
    setTheme(saved);
    document.documentElement.dataset.theme = saved;
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/studio")
      .then((response) => response.json())
      .then((data: StudioDb & { error?: string }) => {
        if (cancelled) return;
        if (data.error) setError(data.error);
        else {
          setDb({ agents: data.agents, topics: data.topics });
          if (!props.topicId && data.topics[0]) setActiveId(data.topics[0].topic.id);
        }
      })
      .catch(() => setError("读不到众议台数据。"));
    return () => {
      cancelled = true;
    };
  }, [props.topicId]);

  async function send(body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/studio", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as StudioDb & { error?: string };
      if (!response.ok || data.error) {
        setError(data.error || "没有完成。");
        if (data.agents && data.topics) setDb({ agents: data.agents, topics: data.topics });
        return;
      }
      setDb({ agents: data.agents, topics: data.topics });
      if (body.action === "create-topic") {
        const created = data.topics?.at(-1);
        if (created) setActiveId(created.topic.id);
      }
    } catch {
      setError("众议台暂时没有连上。");
    } finally {
      setBusy(false);
    }
  }

  const topic = db?.topics.find((item) => item.topic.id === (props.topicId || activeId)) || null;

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    window.localStorage.setItem("aico.theme", next);
  }

  return (
    <div className="studio-page">
      <header className="studio-bar">
        <div>
          <strong>AICO 众议台</strong>
          <span>自由群聊仍在首页。这里管圆桌、评审和辩论。</span>
        </div>
        <nav className="studio-nav">
          <Link href="/">群聊</Link>
          <Link href="/studio">工作台</Link>
          <Link href="/agents">角色</Link>
          <button type="button" className="btn ghost" onClick={toggleTheme}>
            {theme === "dark" ? "浅色" : "深色"}
          </button>
        </nav>
      </header>
      {error ? <p className="studio-error">{error}</p> : null}
      {!db ? <p className="hint">正在读取本机协作数据…</p> : null}
      {db && props.view === "agents" ? <AgentEditor agents={db.agents} busy={busy} onSave={(agent) => send({ action: "save-agent", agent })} /> : null}
      {db && props.view !== "agents" ? (
        <Workbench
          db={db}
          topic={topic}
          busy={busy}
          lockedTopic={props.view === "topic"}
          onSelect={setActiveId}
          onSend={send}
        />
      ) : null}
    </div>
  );
}

function AgentEditor(props: { agents: StudioAgent[]; busy: boolean; onSave: (agent: StudioAgent) => void }) {
  return (
    <div className="agent-grid">
      {props.agents.map((agent) => (
        <AgentCard key={agent.id} agent={agent} busy={props.busy} onSave={props.onSave} />
      ))}
      <AgentCard
        agent={{
          id: "",
          name: "",
          color: "#0b6b57",
          systemPrompt: "你是新的角色。发言要短，并标明立场。",
          provider: "demo",
          model: "demo",
          temperature: 0.4,
          maxTokens: 800,
          tags: [],
          budgetPerTopic: 4,
        }}
        busy={props.busy}
        onSave={props.onSave}
      />
    </div>
  );
}

function AgentCard(props: { agent: StudioAgent; busy: boolean; onSave: (agent: StudioAgent) => void }) {
  const [agent, setAgent] = useState(props.agent);
  useEffect(() => setAgent(props.agent), [props.agent]);
  return (
    <form
      className="agent-card"
      onSubmit={(event) => {
        event.preventDefault();
        props.onSave({ ...agent, tags: agent.tags });
      }}
    >
      <div className="row-line">
        <input aria-label="角色名" value={agent.name} placeholder="角色名" onChange={(event) => setAgent({ ...agent, name: event.target.value })} />
        <input aria-label="颜色" type="color" value={agent.color} onChange={(event) => setAgent({ ...agent, color: event.target.value })} />
      </div>
      <textarea aria-label="系统提示" value={agent.systemPrompt} onChange={(event) => setAgent({ ...agent, systemPrompt: event.target.value })} />
      <div className="row-line">
        <select aria-label="提供商" value={agent.provider} onChange={(event) => setAgent({ ...agent, provider: event.target.value })}>
          {PROVIDERS.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <input aria-label="模型" value={agent.model} onChange={(event) => setAgent({ ...agent, model: event.target.value })} />
      </div>
      <div className="row-line">
        <label>
          温度
          <input
            aria-label="温度"
            type="number"
            min={0}
            max={2}
            step={0.1}
            value={agent.temperature}
            onChange={(event) => setAgent({ ...agent, temperature: Number(event.target.value) })}
          />
        </label>
        <label>
          上限
          <input
            aria-label="输出上限"
            type="number"
            min={100}
            max={4000}
            value={agent.maxTokens}
            onChange={(event) => setAgent({ ...agent, maxTokens: Number(event.target.value) })}
          />
        </label>
        <label>
          预算
          <input
            aria-label="发言预算"
            type="number"
            min={1}
            max={12}
            value={agent.budgetPerTopic}
            onChange={(event) => setAgent({ ...agent, budgetPerTopic: Number(event.target.value) })}
          />
        </label>
      </div>
      <input
        aria-label="专长标签"
        value={agent.tags.join("、")}
        placeholder="专长，用顿号分开"
        onChange={(event) => setAgent({ ...agent, tags: event.target.value.split(/[、,]/).map((item) => item.trim()).filter(Boolean) })}
      />
      <p className="hint">密钥不写在角色卡上，仍由首页的「密钥与接口」保管。</p>
      <button className="btn" type="submit" disabled={props.busy || !agent.name.trim()}>
        {props.agent.id ? "保存角色" : "添加角色"}
      </button>
    </form>
  );
}

function Workbench(props: {
  db: StudioDb;
  topic: StudioState | null;
  busy: boolean;
  lockedTopic: boolean;
  onSelect: (id: string) => void;
  onSend: (body: Record<string, unknown>) => Promise<void>;
}) {
  const [title, setTitle] = useState("方法怎么选");
  const [mode, setMode] = useState<TopicMode>("roundtable");
  const [picked, setPicked] = useState<string[]>(props.db.agents.map((agent) => agent.id));
  const [debaters, setDebaters] = useState<string[]>([]);
  const [judgeId, setJudgeId] = useState("");
  const [draft, setDraft] = useState("");
  const [stance, setStance] = useState<Stance>("proposal");
  const [quoteId, setQuoteId] = useState("");
  const [note, setNote] = useState("");

  const topic = props.topic;
  const beliefs = useMemo(() => topic?.beliefs || [], [topic]);

  return (
    <div className="studio-layout">
      {!props.lockedTopic ? (
        <form
          className="topic-create"
          onSubmit={(event) => {
            event.preventDefault();
            void props.onSend({ action: "create-topic", title, mode, agentIds: picked, debaterIds: debaters, judgeId });
          }}
        >
          <input aria-label="议题" value={title} onChange={(event) => setTitle(event.target.value)} />
          <select aria-label="模式" value={mode} onChange={(event) => setMode(event.target.value as TopicMode)}>
            {MODES.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <div className="topic-switch">
            {props.db.agents.map((agent) => (
              <label key={agent.id} className="chip">
                <input
                  type="checkbox"
                  checked={picked.includes(agent.id)}
                  onChange={(event) =>
                    setPicked(event.target.checked ? [...picked, agent.id] : picked.filter((id) => id !== agent.id))
                  }
                />
                {agent.name}
              </label>
            ))}
          </div>
          <button className="btn" type="submit" disabled={props.busy || (mode !== "debate" && picked.length === 0)}>
            新建议题
          </button>
          {mode === "debate" ? (
            <div className="row-line">
              <select aria-label="正方" value={debaters[0] || ""} onChange={(event) => setDebaters([event.target.value, debaters[1] || ""])}>
                <option value="">正方</option>
                {props.db.agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name} · {agent.model}
                  </option>
                ))}
              </select>
              <select aria-label="反方" value={debaters[1] || ""} onChange={(event) => setDebaters([debaters[0] || "", event.target.value])}>
                <option value="">反方</option>
                {props.db.agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name} · {agent.model}
                  </option>
                ))}
              </select>
              <select aria-label="裁判" value={judgeId} onChange={(event) => setJudgeId(event.target.value)}>
                <option value="">裁判（模型要和辩手不同）</option>
                {props.db.agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name} · {agent.provider}/{agent.model}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </form>
      ) : null}
      <div className="topic-switch">
        {props.db.topics.map((item) => (
          <button
            key={item.topic.id}
            type="button"
            className={item.topic.id === topic?.topic.id ? "chip on" : "chip"}
            onClick={() => props.onSelect(item.topic.id)}
          >
            {item.topic.title}
          </button>
        ))}
      </div>
      {!topic ? <p className="hint">还没有议题。新建一场圆桌后，角色会按预算轮流发言。</p> : null}
      {topic ? (
        <>
          <div className="studio-actions">
            <span>
              {MODES.find((item) => item[0] === topic.topic.mode)?.[1]} · 第 {topic.topic.round} 轮 · {topic.topic.status === "converged" ? "已收敛" : "进行中"}
            </span>
            <button type="button" className="btn" disabled={props.busy || topic.topic.status === "converged"} onClick={() => props.onSend({ action: "advance", topicId: topic.topic.id })}>
              继续一轮
            </button>
            {topic.topic.mode === "roundtable" ? (
              <button type="button" className="btn ghost" disabled={props.busy} onClick={() => props.onSend({ action: "advance-all", topicId: topic.topic.id })}>
                讨论到停止
              </button>
            ) : null}
            {topic.topic.mode === "debate" ? (
              <button type="button" className="btn" disabled={props.busy} onClick={() => props.onSend({ action: "judge", topicId: topic.topic.id })}>
                请裁判裁决
              </button>
            ) : null}
            <a className="btn ghost" href={`/api/studio?export=${topic.topic.id}`}>
              导出 Markdown
            </a>
            {props.lockedTopic ? null : <Link href={`/topics/${topic.topic.id}`}>议题详情</Link>}
          </div>
          <div className="belief-row">
            {topic.agents.map((agent) => {
              const score = beliefs.find((item) => item.agentId === agent.id)?.score ?? 50;
              const left = remainingBudget(topic, agent.id);
              const offline = topic.topic.offlineAgentIds.includes(agent.id);
              return (
                <div key={agent.id} className="belief">
                  <span style={{ color: agent.color }}>{agent.name}</span>
                  <div className="bar" aria-label={`${agent.name} 信念 ${score}`}>
                    <i style={{ width: `${score}%` }} />
                  </div>
                  <span>{score}</span>
                  {left <= 0 ? <em className="budget-out">预算用尽</em> : <em>余 {left}</em>}
                  {offline ? <em className="budget-out">离线</em> : null}
                </div>
              );
            })}
          </div>
          <div className="studio-grid">
            <section className="studio-col">
              <h2>发言</h2>
              <div className="studio-stream">
                {topic.messages.map((message) => (
                  <article key={message.id} className={message.conversion ? "studio-msg conversion" : "studio-msg"}>
                    <header>
                      <strong>{message.authorName}</strong>
                      <span className={`stance stance-${message.stance}`}>{STANCE_LABEL[message.stance]}</span>
                      {message.conversion ? <span className="stance stance-conversion">改判 {message.conversion.from}→{message.conversion.to}</span> : null}
                    </header>
                    {message.quoteTargetId ? <p className="hint">引用 {message.quoteTargetId}</p> : null}
                    <p>{message.content}</p>
                    {message.reinjection ? <p className="studio-error">{message.reinjection}</p> : null}
                  </article>
                ))}
              </div>
              <form
                className="composer"
                onSubmit={(event) => {
                  event.preventDefault();
                  void props.onSend({
                    action: "utterance",
                    topicId: topic.topic.id,
                    utterance: { agentId: "human", stance, content: draft, quoteTargetId: quoteId || undefined },
                  });
                  setDraft("");
                }}
              >
                <select aria-label="我的立场" value={stance} onChange={(event) => setStance(event.target.value as Stance)}>
                  {STANCES.filter((item) => item !== "pass").map((item) => (
                    <option key={item} value={item}>
                      {STANCE_LABEL[item]}
                    </option>
                  ))}
                </select>
                <select aria-label="引用" value={quoteId} onChange={(event) => setQuoteId(event.target.value)}>
                  <option value="">不引用</option>
                  {topic.messages.map((message) => (
                    <option key={message.id} value={message.id}>
                      {message.authorName}：{message.content.slice(0, 24)}
                    </option>
                  ))}
                </select>
                <textarea aria-label="发言" value={draft} onChange={(event) => setDraft(event.target.value)} />
                <button className="btn" type="submit" disabled={props.busy || !draft.trim()}>
                  发言
                </button>
              </form>
            </section>
            <section className="studio-col">
              <h2>任务</h2>
              <button type="button" className="btn ghost" disabled={props.busy} onClick={() => props.onSend({ action: "task-add", topicId: topic.topic.id, title: "整理本轮结论" })}>
                加一张卡
              </button>
              {topic.tasks.map((task) => (
                <article key={task.id} className="studio-msg">
                  <strong>{task.title}</strong>
                  <p className="hint">{task.status} {task.handoffSummary ? `· ${task.handoffSummary}` : ""}</p>
                  <div className="row-line">
                    {(["todo", "doing", "review", "done"] as const).map((status) => (
                      <button key={status} type="button" className="chip" disabled={props.busy} onClick={() => props.onSend({ action: "task-move", topicId: topic.topic.id, taskId: task.id, status })}>
                        {status === "todo" ? "待办" : status === "doing" ? "进行" : status === "review" ? "待审" : "完成"}
                      </button>
                    ))}
                  </div>
                </article>
              ))}
              <h2>检查点</h2>
              {topic.topic.openQuestions.map((question) => (
                <button
                  key={question}
                  type="button"
                  className="chip"
                  disabled={props.busy}
                  onClick={() => props.onSend({ action: "checkpoint", topicId: topic.topic.id, payload: question, taskId: topic.tasks[0]?.id })}
                >
                  设为检查点：{question.slice(0, 42)}
                </button>
              ))}
              {topic.checkpoints.map((item) => (
                <article key={item.id} className="studio-msg">
                  <p>{item.payload}</p>
                  <p className="hint">{item.decision} {item.userNote || ""}</p>
                  {item.decision === "pending" ? (
                    <div className="row-line">
                      <input aria-label="批注" value={note} onChange={(event) => setNote(event.target.value)} placeholder="批注" />
                      <button type="button" className="btn" disabled={props.busy} onClick={() => props.onSend({ action: "decide", topicId: topic.topic.id, checkpointId: item.id, decision: "approved", userNote: note })}>
                        批准
                      </button>
                      <button type="button" className="btn ghost" disabled={props.busy} onClick={() => props.onSend({ action: "decide", topicId: topic.topic.id, checkpointId: item.id, decision: "revised", userNote: note })}>
                        修改
                      </button>
                      <button type="button" className="btn ghost" disabled={props.busy} onClick={() => props.onSend({ action: "decide", topicId: topic.topic.id, checkpointId: item.id, decision: "rejected", userNote: note })}>
                        否决
                      </button>
                    </div>
                  ) : null}
                </article>
              ))}
            </section>
            <section className="studio-col">
              <h2>黑板</h2>
              <button
                type="button"
                className="btn ghost"
                disabled={props.busy}
                onClick={() => {
                  const approved = topic.checkpoints.find((item) => item.decision === "approved");
                  void props.onSend({
                    action: "blackboard",
                    topicId: topic.topic.id,
                    section: "artifact",
                    title: "已批准产物",
                    body: approved?.payload || topic.messages.at(-1)?.content || "",
                    sourceMessageIds: topic.messages.slice(-1).map((message) => message.id),
                  });
                }}
              >
                写入已批准产物
              </button>
              {(["consensus", "dispute", "artifact"] as const).map((section) => (
                <div key={section}>
                  <h3>{section === "consensus" ? "共识" : section === "dispute" ? "分歧" : "产物"}</h3>
                  {topic.blackboard.filter((entry) => entry.section === section).map((entry) => (
                    <BlackboardCard key={entry.id} entry={entry} />
                  ))}
                </div>
              ))}
              <h3>决策与词表</h3>
              {topic.memory.map((item) => (
                <p key={item.id} className="hint">
                  {item.kind === "decision" ? "决策" : item.kind === "rejection" ? "否决" : "词表"}：{item.content.slice(0, 180)}
                </p>
              ))}
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const input = form.elements.namedItem("glossary") as HTMLInputElement;
                  void props.onSend({ action: "glossary", topicId: topic.topic.id, content: input.value });
                  input.value = "";
                }}
              >
                <input name="glossary" aria-label="术语" placeholder="添加术语" />
              </form>
            </section>
          </div>
          {props.lockedTopic ? (
            <section className="studio-detail">
              <h2>分歧清单</h2>
              {topic.topic.disputes.map((item) => (
                <article key={item.id} className="studio-msg">
                  <p>
                    {item.opponentName} 反对 {item.supporterName}：{item.opposePoint}
                  </p>
                  <p className="hint">{item.resolved ? "已裁决" : item.evidenceGap}</p>
                  {!item.resolved ? (
                    <button type="button" className="chip" disabled={props.busy} onClick={() => props.onSend({ action: "checkpoint", topicId: topic.topic.id, payload: item.claim })}>
                      请人裁决
                    </button>
                  ) : null}
                </article>
              ))}
              <h2>共识纪要</h2>
              <p>{topic.topic.consensus || "还没有收敛。"}</p>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function BlackboardCard(props: { entry: BlackboardEntry }) {
  return (
    <article className="studio-msg">
      <strong>
        {props.entry.title} · v{props.entry.version}
      </strong>
      <p>{props.entry.body}</p>
    </article>
  );
}
