import { resolveSecrets } from "./secrets";
import { streamModel } from "./providers";
import type { ProviderId } from "../lib/types";
import {
  agentsToPoll,
  applyUtterance,
  closeTopic,
  debateVerdict,
  planDemoUtterances,
  recordDecision,
  runDemoRound,
  runReviewRound,
  runRoundWithDeciders,
  validateUtterance,
  type StudioAgent,
  type StudioState,
  type Utterance,
} from "../lib/orchestrator";

const PROVIDERS = new Set<ProviderId>([
  "openai",
  "anthropic",
  "gemini",
  "xai",
  "doubao",
  "dsh",
  "codex",
  "workbuddy",
  "custom",
  "demo",
  "guide",
  "picker",
]);

function scripted(agent: StudioAgent): boolean {
  return agent.provider === "demo" || agent.provider === "guide" || agent.provider === "picker";
}

function promptFor(state: StudioState, agent: StudioAgent, extra = ""): string {
  const recent = state.messages
    .slice(-8)
    .map((message) => `${message.id} ${message.authorName} [${message.stance}] ${message.content.slice(0, 180)}`)
    .join("\n");
  const board = state.blackboard.map((entry) => `${entry.section}《${entry.title}》`).join("、") || "还没有黑板条目";
  const rejected = state.memory
    .filter((item) => item.kind === "rejection")
    .map((item) => item.content)
    .join("\n");
  const belief = state.beliefs.find((item) => item.agentId === agent.id)?.score ?? 50;
  const low = belief < 20 ? "你的信念分低于 20。请改判，或给出更强的论据。" : "";
  return [
    `议题：${state.topic.title}`,
    `模式：${state.topic.mode}`,
    `你的温度设定是 ${agent.temperature}，输出上限约 ${agent.maxTokens} 字。`,
    "只回复一个 JSON 对象，字段 stance、content、quoteTargetId。stance 只能是 support、refute、supplement、proposal、pass。",
    "反驳和补充必须引用已有消息的 id。不要执行命令，不要把整份文档贴进聊天。",
    low,
    rejected ? `已被否决的方案：\n${rejected}` : "",
    `黑板栏目：${board}`,
    recent ? `最近发言：\n${recent}` : "还没有发言。",
    extra,
  ]
    .filter(Boolean)
    .join("\n");
}

function parseUtterance(agentId: string, text: string): Utterance {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("模型没有返回可用的立场。");
  const parsed = JSON.parse(text.slice(start, end + 1)) as { stance?: string; content?: string; quoteTargetId?: string };
  const stance = parsed.stance;
  if (stance !== "support" && stance !== "refute" && stance !== "supplement" && stance !== "proposal" && stance !== "pass") {
    throw new Error("模型没有返回可用的立场。");
  }
  return {
    agentId,
    stance,
    content: String(parsed.content || "").slice(0, 2000),
    quoteTargetId: parsed.quoteTargetId || undefined,
  };
}

async function askModel(agent: StudioAgent, state: StudioState, extra = ""): Promise<Utterance> {
  if (!PROVIDERS.has(agent.provider as ProviderId)) throw new Error("这个提供商不在官方连接器里。");
  const secrets = await resolveSecrets();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  let text = "";
  try {
    await streamModel({
      target: {
        messageId: `studio-${agent.id}`,
        id: agent.id,
        name: agent.name,
        provider: agent.provider as ProviderId,
        model: agent.model,
        systemPrompt: `${agent.systemPrompt}\n你在众议台里发言。程序员只输出代码文本，不执行命令。`,
        direct: true,
      },
      roster: state.agents.map((item) => ({ id: item.id, name: item.name })),
      history: [{ role: "user", content: promptFor(state, agent, extra) }],
      secrets,
      signal: controller.signal,
      onDelta: (delta) => {
        text += delta;
      },
    });
  } finally {
    clearTimeout(timer);
  }
  return parseUtterance(agent.id, text);
}

async function speak(agent: StudioAgent, snapshot: StudioState): Promise<Utterance> {
  if (scripted(agent)) {
    return planDemoUtterances(snapshot).find((item) => item.agentId === agent.id) || { agentId: agent.id, stance: "pass", content: "本轮通过" };
  }
  let utterance = await askModel(agent, snapshot);
  const error = validateUtterance(snapshot, utterance);
  if (error?.includes("引用")) utterance = await askModel(agent, snapshot, `上一稿被退回：${error}。请改写并带上 quoteTargetId。`);
  return utterance;
}

export async function advanceTopic(state: StudioState): Promise<{ state: StudioState; errors: string[] }> {
  const polled = agentsToPoll(state);
  if (state.topic.mode === "review" && polled.every(scripted)) return { state: runReviewRound(state), errors: [] };
  if (polled.every(scripted)) return runDemoRound(state);
  const deciders = Object.fromEntries(polled.map((agent) => [agent.id, () => speak(agent, state)]));
  return runRoundWithDeciders(state, deciders, 28_000);
}

export async function advanceUntilStop(state: StudioState): Promise<StudioState> {
  let current = state;
  for (let guard = 0; guard < 12 && current.topic.status !== "converged"; guard += 1) {
    current = (await advanceTopic(current)).state;
  }
  return closeTopic(current);
}

export async function judgeDebate(state: StudioState): Promise<{ state: StudioState; error?: string }> {
  const judge = state.agents.find((agent) => agent.id === state.topic.judgeId);
  const debaters = state.topic.debaterIds.map((id) => state.agents.find((agent) => agent.id === id)).filter((agent): agent is StudioAgent => Boolean(agent));
  if (!judge || debaters.length < 2) return { state, error: "辩论需要两名辩手和一名裁判。" };
  if (judge.provider === debaters[0]?.provider && judge.model === debaters[0]?.model) {
    return { state, error: "裁判必须使用与辩手不同的模型。" };
  }
  if (judge.provider === debaters[1]?.provider && judge.model === debaters[1]?.model) {
    return { state, error: "裁判必须使用与辩手不同的模型。" };
  }
  let scores = debaters.map(() => ({ argument: 3, accuracy: 3, response: 3 }));
  if (!scripted(judge)) {
    try {
      const utterance = await askModel(judge, state, "请只以 JSON 给双方打分，content 里写 {\"scores\":[{\"argument\":0,\"accuracy\":0,\"response\":0},{\"argument\":0,\"accuracy\":0,\"response\":0}]}，允许平局。");
      const start = utterance.content.indexOf("{");
      const end = utterance.content.lastIndexOf("}");
      if (start >= 0 && end > start) {
        const parsed = JSON.parse(utterance.content.slice(start, end + 1)) as { scores?: Array<{ argument: number; accuracy: number; response: number }> };
        if (parsed.scores && parsed.scores.length >= 2) scores = parsed.scores;
      }
    } catch {
      return { state: { ...state, topic: { ...state.topic, offlineAgentIds: [...state.topic.offlineAgentIds, judge.id] } }, error: "裁判超时或离线，辩论没有被卡住，可以换一名裁判再裁决。" };
    }
  }
  const verdict = debateVerdict({
    judge,
    debaters,
    scores: debaters.map((agent, index) => ({ agentId: agent.id, ...scores[index]! })),
  });
  if (!verdict.ok) return { state, error: verdict.error };
  return { state: recordDecision(state, verdict.summary) };
}

export function applyOrError(state: StudioState, utterance: Utterance): { state: StudioState; error?: string } {
  return applyUtterance(state, utterance);
}
