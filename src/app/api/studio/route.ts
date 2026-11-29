import { NextResponse } from "next/server";
import { rejectRemote } from "@/server/http";
import { loadStudio, saveStudio, type StudioDb } from "@/server/studio-store";
import { advanceTopic, advanceUntilStop, judgeDebate } from "@/server/studio-run";
import {
  applyUtterance,
  blankState,
  closeTopic,
  createCheckpoint,
  decideCheckpoint,
  emptyTopic,
  judgeIsDistinct,
  moveTask,
  topicMarkdown,
  writeBlackboard,
  type Stance,
  type StudioAgent,
  type StudioState,
  type TaskStatus,
  type TopicMode,
} from "@/lib/orchestrator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STANCES = new Set<Stance>(["support", "refute", "supplement", "proposal", "pass"]);
const MODES = new Set<TopicMode>(["free", "roundtable", "review", "debate"]);

function withAgents(db: StudioDb, state: StudioState): StudioState {
  return {
    ...state,
    agents: state.topic.agentIds
      .map((id) => db.agents.find((agent) => agent.id === id))
      .filter((agent): agent is StudioAgent => Boolean(agent)),
  };
}

function put(db: StudioDb, state: StudioState): StudioDb {
  const next = withAgents(db, state);
  const exists = db.topics.some((item) => item.topic.id === next.topic.id);
  return {
    ...db,
    topics: exists ? db.topics.map((item) => (item.topic.id === next.topic.id ? next : item)) : [...db.topics, next],
  };
}

export async function GET(request: Request) {
  const denied = rejectRemote(request);
  if (denied) return denied;
  try {
    const db = await loadStudio();
    const url = new URL(request.url);
    const topicId = url.searchParams.get("export");
    if (topicId) {
      const topic = db.topics.find((item) => item.topic.id === topicId);
      if (!topic) return NextResponse.json({ error: "找不到这个议题。" }, { status: 404 });
      return new NextResponse(topicMarkdown(topic), {
        headers: { "content-type": "text/markdown; charset=utf-8" },
      });
    }
    return NextResponse.json(db);
  } catch (error) {
    const message = error instanceof Error ? error.message : "读不到协作数据。";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const denied = rejectRemote(request);
  if (denied) return denied;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "请求格式不正确。" }, { status: 400 });
  }
  try {
    const db = await loadStudio();
    const result = await handle(db, body);
    if (result.error) return NextResponse.json({ error: result.error }, { status: 400 });
    await saveStudio(result.db);
    return NextResponse.json(result.db);
  } catch (error) {
    const message = error instanceof Error ? error.message : "协作数据没有写成。";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

async function handle(db: StudioDb, body: Record<string, unknown>): Promise<{ db: StudioDb; error?: string }> {
  const action = String(body.action || "");
  if (action === "save-agent") return { db: saveAgent(db, body.agent) };
  if (action === "delete-agent") {
    const id = String(body.id || "");
    return { db: { ...db, agents: db.agents.filter((agent) => agent.id !== id) } };
  }
  if (action === "create-topic") return createTopic(db, body);
  const topicId = String(body.topicId || "");
  const found = db.topics.find((item) => item.topic.id === topicId);
  if (!found) return { db, error: "找不到这个议题。" };
  let state = withAgents(db, found);
  if (action === "advance") {
    const step = await advanceTopic(state);
    state = step.state;
  } else if (action === "advance-all") {
    state = await advanceUntilStop(state);
  } else if (action === "utterance") {
    const utterance = body.utterance as { agentId?: string; stance?: string; content?: string; quoteTargetId?: string };
    if (!utterance || !STANCES.has(utterance.stance as Stance)) return { db, error: "立场不正确。" };
    const applied = applyUtterance(state, {
      agentId: String(utterance.agentId || ""),
      stance: utterance.stance as Stance,
      content: String(utterance.content || ""),
      quoteTargetId: utterance.quoteTargetId ? String(utterance.quoteTargetId) : undefined,
    });
    if (applied.error) return { db, error: applied.error };
    state = applied.state;
  } else if (action === "checkpoint") {
    state = createCheckpoint(state, String(body.payload || ""), body.taskId ? String(body.taskId) : undefined);
  } else if (action === "decide") {
    const decision = String(body.decision || "");
    if (decision !== "approved" && decision !== "revised" && decision !== "rejected") return { db, error: "决定不正确。" };
    state = decideCheckpoint(state, String(body.checkpointId || ""), decision, String(body.userNote || ""));
  } else if (action === "task-add") {
    state = {
      ...state,
      tasks: [
        ...state.tasks,
        {
          id: `task-${state.tasks.length + 1}-${Date.now()}`,
          title: String(body.title || "未命名任务"),
          status: "todo",
          ownerAgentId: body.ownerAgentId ? String(body.ownerAgentId) : undefined,
          handoffSummary: "",
          topicId: state.topic.id,
        },
      ],
    };
  } else if (action === "task-move") {
    const status = String(body.status || "") as TaskStatus;
    if (status !== "todo" && status !== "doing" && status !== "review" && status !== "done") return { db, error: "任务状态不正确。" };
    const moved = moveTask(state, String(body.taskId || ""), status);
    if (moved.error) return { db, error: moved.error };
    state = moved.state;
  } else if (action === "blackboard") {
    const section = String(body.section || "");
    if (section !== "consensus" && section !== "dispute" && section !== "artifact") return { db, error: "黑板栏目不正确。" };
    const written = writeBlackboard(state, {
      topicId: state.topic.id,
      section,
      title: String(body.title || "未命名"),
      body: String(body.body || ""),
      sourceMessageIds: Array.isArray(body.sourceMessageIds) ? body.sourceMessageIds.map(String) : [],
    });
    if (written.error) return { db, error: written.error };
    state = written.state;
  } else if (action === "resolve-dispute") {
    state = {
      ...state,
      topic: {
        ...state.topic,
        disputes: state.topic.disputes.map((item) => (item.id === String(body.disputeId || "") ? { ...item, resolved: true } : item)),
      },
    };
  } else if (action === "glossary") {
    state = {
      ...state,
      memory: [...state.memory, { id: `gl-${Date.now()}`, kind: "glossary", content: String(body.content || ""), topicId: state.topic.id, createdAt: Date.now() }],
    };
  } else if (action === "judge") {
    const judged = await judgeDebate(state);
    if (judged.error) return { db: put(db, judged.state), error: judged.error };
    state = closeTopic(judged.state);
  } else if (action === "close") {
    state = closeTopic(state);
  } else {
    return { db, error: "不认识这个操作。" };
  }
  return { db: put(db, state) };
}

function saveAgent(db: StudioDb, input: unknown): StudioDb {
  const raw = input as Partial<StudioAgent> | undefined;
  if (!raw?.name || !raw.systemPrompt) return db;
  const agent: StudioAgent = {
    id: raw.id || `agent-${Date.now()}`,
    name: String(raw.name).slice(0, 40),
    color: String(raw.color || "#0b6b57"),
    systemPrompt: String(raw.systemPrompt).slice(0, 4000),
    provider: String(raw.provider || "demo"),
    model: String(raw.model || "demo"),
    temperature: Number(raw.temperature ?? 0.4),
    maxTokens: Number(raw.maxTokens ?? 800),
    tags: Array.isArray(raw.tags) ? raw.tags.map(String).slice(0, 8) : [],
    budgetPerTopic: Math.max(1, Math.min(12, Number(raw.budgetPerTopic ?? 4))),
    preset: raw.preset,
  };
  const exists = db.agents.some((item) => item.id === agent.id);
  return { ...db, agents: exists ? db.agents.map((item) => (item.id === agent.id ? agent : item)) : [...db.agents, agent] };
}

function createTopic(db: StudioDb, body: Record<string, unknown>): { db: StudioDb; error?: string } {
  const mode = String(body.mode || "roundtable") as TopicMode;
  if (!MODES.has(mode)) return { db, error: "模式不正确。" };
  const requestedIds = Array.isArray(body.agentIds) ? body.agentIds.map(String) : db.agents.map((agent) => agent.id);
  const debaterIds = Array.isArray(body.debaterIds) ? body.debaterIds.map(String) : [];
  const judgeId = body.judgeId ? String(body.judgeId) : undefined;
  const agentIds = mode === "debate" ? [...new Set([...debaterIds, ...(judgeId ? [judgeId] : [])])] : requestedIds;
  if (mode === "debate") {
    const judge = db.agents.find((agent) => agent.id === judgeId);
    const debaters = debaterIds.map((id) => db.agents.find((agent) => agent.id === id)).filter((agent): agent is StudioAgent => Boolean(agent));
    if (!judge || debaters.length < 2) return { db, error: "辩论需要两名辩手和一名裁判。" };
    if (!judgeIsDistinct(judge, debaters)) return { db, error: "裁判必须使用与辩手不同的模型。" };
  }
  const topic = emptyTopic({
    id: `topic-${Date.now()}`,
    title: String(body.title || "未命名议题").slice(0, 80),
    mode,
    agentIds,
    debaterIds,
    judgeId,
    maxRounds: Math.max(2, Math.min(20, Number(body.maxRounds ?? 8))),
  });
  return { db: put(db, blankState(db.agents, topic)) };
}
