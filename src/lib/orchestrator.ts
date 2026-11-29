export type Stance = "support" | "refute" | "supplement" | "proposal" | "pass";

export type StudioAgent = {
  id: string;
  name: string;
  color: string;
  systemPrompt: string;
  provider: string;
  model: string;
  temperature: number;
  maxTokens: number;
  tags: string[];
  budgetPerTopic: number;
  preset?: "modeling" | "programmer" | "reviewer" | "explainer";
};

export type StudioMessage = {
  id: string;
  topicId: string;
  agentId: string | null;
  authorName: string;
  stance: Stance;
  quoteTargetId?: string;
  content: string;
  tokens: number;
  createdAt: number;
  beliefDelta?: number;
  conversion?: { from: number; to: number; becauseMessageId: string };
  /** 该方案曾被否决时，调度器写回的提醒，下一轮会放进提示。 */
  reinjection?: string;
};

export type Dispute = {
  id: string;
  claim: string;
  supporterName: string;
  opponentName: string;
  supportPoint: string;
  opposePoint: string;
  evidenceGap: string;
  resolved: boolean;
  quoteMessageId: string;
};

export type TopicMode = "free" | "roundtable" | "review" | "debate";

export type TopicState = {
  id: string;
  title: string;
  mode: TopicMode;
  status: "open" | "converged";
  round: number;
  maxRounds: number;
  agentIds: string[];
  debaterIds: string[];
  judgeId?: string;
  consecutiveAllPass: number;
  offlineAgentIds: string[];
  consensus: string;
  disputes: Dispute[];
  openQuestions: string[];
};

export type Belief = { agentId: string; score: number };
export type BeliefPoint = { round: number; agentId: string; score: number };

export type BlackboardSection = "consensus" | "dispute" | "artifact";
export type BlackboardEntry = {
  id: string;
  topicId: string;
  section: BlackboardSection;
  title: string;
  body: string;
  sourceMessageIds: string[];
  version: number;
};

export type TaskStatus = "todo" | "doing" | "review" | "done";
export type TaskCard = {
  id: string;
  title: string;
  status: TaskStatus;
  ownerAgentId?: string;
  handoffSummary: string;
  topicId?: string;
};

export type Checkpoint = {
  id: string;
  topicId: string;
  taskId?: string;
  payload: string;
  decision: "pending" | "approved" | "revised" | "rejected";
  userNote?: string;
};

export type MemoryLog = {
  id: string;
  kind: "decision" | "rejection" | "glossary";
  content: string;
  topicId?: string;
  createdAt: number;
};

export type StudioState = {
  agents: StudioAgent[];
  topic: TopicState;
  messages: StudioMessage[];
  beliefs: Belief[];
  beliefHistory: BeliefPoint[];
  blackboard: BlackboardEntry[];
  tasks: TaskCard[];
  checkpoints: Checkpoint[];
  memory: MemoryLog[];
  /** 本轮已经声明「通过」的角色。非通过发言不会记在这里。 */
  passes: string[];
};

export type Utterance = {
  agentId: string;
  stance: Stance;
  content: string;
  quoteTargetId?: string;
};

const QUOTE_REQUIRED = new Set<Stance>(["refute", "supplement"]);

export function remainingBudget(state: StudioState, agentId: string): number {
  const agent = state.agents.find((item) => item.id === agentId);
  if (!agent) return 0;
  const used = state.messages.filter((message) => message.agentId === agentId && message.stance !== "pass").length;
  return Math.max(0, agent.budgetPerTopic - used);
}

export function agentsToPoll(state: StudioState): StudioAgent[] {
  return state.agents.filter(
    (agent) =>
      state.topic.agentIds.includes(agent.id) &&
      !state.topic.offlineAgentIds.includes(agent.id) &&
      remainingBudget(state, agent.id) > 0,
  );
}

export function validateUtterance(state: StudioState, utterance: Utterance): string | null {
  const human = utterance.agentId === "human";
  const agent = state.agents.find((item) => item.id === utterance.agentId);
  if (!agent && !human) return "没有这个角色。";
  if (agent && state.topic.offlineAgentIds.includes(agent.id)) return `${agent.name} 已离线，本轮跳过。`;
  if (agent && utterance.stance !== "pass" && remainingBudget(state, agent.id) <= 0) return `${agent.name} 的发言预算已用尽。`;
  if (QUOTE_REQUIRED.has(utterance.stance)) {
    if (!utterance.quoteTargetId) return "反驳和补充必须引用一条已有消息。";
    if (!state.messages.some((message) => message.id === utterance.quoteTargetId)) return "引用的消息不存在。";
  }
  if (utterance.stance !== "pass" && repeatsRecent(state, utterance.content)) {
    return "与最近发言重复。请强化、反驳或提出新案，不要复述。";
  }
  return null;
}

export function rejectionWarning(content: string, memory: MemoryLog[]): string | null {
  const rejected = memory.filter((item) => item.kind === "rejection");
  const hit = rejected.find((item) => {
    const phrase = item.content.slice(0, 24);
    return phrase.length >= 4 && content.includes(phrase);
  });
  if (!hit) return null;
  const when = new Date(hit.createdAt).toLocaleString("zh-CN", { hour12: false });
  return `该方案曾于 ${when} 被否决，理由：${hit.content}`;
}

function repeatsRecent(state: StudioState, content: string): boolean {
  const recent = state.messages.filter((message) => message.stance !== "pass").slice(-3);
  const next = normalize(content);
  return recent.some((message) => overlap(normalize(message.content), next) >= 0.72);
}

function normalize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length >= 2);
}

function overlap(left: string[], right: string[]): number {
  if (!left.length || !right.length) return 0;
  const rightSet = new Set(right);
  const shared = left.filter((token) => rightSet.has(token)).length;
  return shared / Math.max(left.length, right.length);
}

export function applyUtterance(state: StudioState, utterance: Utterance, now = Date.now()): { state: StudioState; error?: string } {
  const error = validateUtterance(state, utterance);
  if (error) return { state, error };
  if (utterance.stance === "pass") {
    return { state: notePass(state, utterance.agentId) };
  }
  const human = utterance.agentId === "human";
  const agent = state.agents.find((item) => item.id === utterance.agentId);
  if (!agent && !human) return { state, error: "没有这个角色。" };
  const speakerId = agent?.id ?? "human";
  const speakerName = agent?.name ?? "你";
  const belief = beliefOf(state, speakerId);
  const previousStance = lastStance(state, speakerId);
  let conversion: StudioMessage["conversion"];
  const quoted = utterance.quoteTargetId ? state.messages.find((message) => message.id === utterance.quoteTargetId) : undefined;
  const beliefs = state.beliefs.map((item) => ({ ...item }));
  if (utterance.stance === "refute" && quoted?.agentId) {
    const target = beliefs.find((item) => item.agentId === quoted.agentId);
    if (target) target.score = clamp(target.score - 15);
  }
  if (utterance.stance === "support" && quoted?.agentId) {
    const target = beliefs.find((item) => item.agentId === quoted.agentId);
    if (target) target.score = clamp(target.score + 8);
  }
  if (agent && previousStance && conflicts(previousStance, utterance.stance)) {
    const nextScore = clamp(belief - 10);
    conversion = { from: belief, to: nextScore, becauseMessageId: utterance.quoteTargetId || state.messages.at(-1)?.id || "" };
    const mine = beliefs.find((item) => item.agentId === agent.id);
    if (mine) mine.score = nextScore;
  }
  const reinjection = utterance.stance === "proposal" ? rejectionWarning(utterance.content, state.memory) || undefined : undefined;
  const message: StudioMessage = {
    id: `m-${state.messages.length + 1}-${speakerId}`,
    topicId: state.topic.id,
    agentId: human ? null : speakerId,
    authorName: speakerName,
    stance: utterance.stance,
    quoteTargetId: utterance.quoteTargetId,
    content: utterance.content,
    tokens: Math.ceil(utterance.content.length / 2),
    createdAt: now,
    beliefDelta: conversion ? conversion.to - conversion.from : undefined,
    conversion,
    reinjection,
  };
  let disputes = state.topic.disputes;
  if (utterance.stance === "refute" && quoted) {
    disputes = [
      ...disputes,
      {
        id: `d-${message.id}`,
        claim: quoted.content.slice(0, 80),
        supporterName: quoted.authorName,
        opponentName: speakerName,
        supportPoint: quoted.content.slice(0, 120),
        opposePoint: utterance.content.slice(0, 120),
        evidenceGap: "还需要用户决定采信哪一方。",
        resolved: false,
        quoteMessageId: quoted.id,
      },
    ];
  }
  return {
    state: {
      ...state,
      messages: [...state.messages, message],
      beliefs,
      beliefHistory: [...state.beliefHistory, ...beliefs.map((item) => ({ round: state.topic.round, agentId: item.agentId, score: item.score }))],
      topic: { ...state.topic, disputes },
    },
  };
}

export function notePass(state: StudioState, agentId: string): StudioState {
  if (state.passes.includes(agentId)) return state;
  return { ...state, passes: [...state.passes, agentId] };
}

export function finishRound(state: StudioState): StudioState {
  const polled = agentsToPoll(state).map((agent) => agent.id);
  const allPassed = polled.length > 0 && polled.every((id) => state.passes.includes(id));
  const noOneLeft = polled.length === 0;
  const consecutiveAllPass = allPassed ? state.topic.consecutiveAllPass + 1 : 0;
  const round = state.topic.round + 1;
  const status = shouldStop({ ...state, topic: { ...state.topic, consecutiveAllPass, round } }, noOneLeft) ? "converged" : "open";
  return {
    ...state,
    passes: [],
    topic: { ...state.topic, round, consecutiveAllPass, status },
  };
}

export function shouldStop(state: StudioState, noOneLeft = false): boolean {
  if (state.topic.status === "converged") return true;
  if (noOneLeft) return true;
  if (state.topic.consecutiveAllPass >= 2) return true;
  if (state.topic.round >= state.topic.maxRounds) return true;
  if (state.topic.disputes.length > 0 && state.topic.disputes.every((item) => item.resolved)) return true;
  return false;
}

export function markOffline(state: StudioState, agentId: string): StudioState {
  if (state.topic.offlineAgentIds.includes(agentId)) return state;
  return { ...state, topic: { ...state.topic, offlineAgentIds: [...state.topic.offlineAgentIds, agentId] } };
}

export function produceOutputs(state: StudioState): { consensus: string; disputes: Dispute[]; openQuestions: string[] } {
  const refuted = new Set(state.topic.disputes.map((item) => item.quoteMessageId));
  const agreed = state.messages.filter(
    (message) => (message.stance === "proposal" || message.stance === "support") && !refuted.has(message.id),
  );
  const consensus = agreed.length
    ? agreed.map((message) => `- ${message.authorName}：${message.content}`).join("\n")
    : "本轮没有未被反驳的提案。";
  const openQuestions = state.topic.disputes.filter((item) => !item.resolved).map((item) => `${item.opponentName} 反对「${item.claim}」`);
  return { consensus, disputes: state.topic.disputes, openQuestions };
}

export function closeTopic(state: StudioState, now = Date.now()): StudioState {
  const outputs = produceOutputs(state);
  const consensusEntry: BlackboardEntry = {
    id: `bb-c-${state.topic.id}`,
    topicId: state.topic.id,
    section: "consensus",
    title: "共识纪要",
    body: outputs.consensus,
    sourceMessageIds: state.messages.map((message) => message.id),
    version: 1,
  };
  const disputeEntry: BlackboardEntry = {
    id: `bb-d-${state.topic.id}`,
    topicId: state.topic.id,
    section: "dispute",
    title: "分歧清单",
    body: outputs.disputes.map((item) => `${item.opponentName} 反对 ${item.supporterName}：${item.opposePoint}`).join("\n") || "没有未解决的分歧。",
    sourceMessageIds: outputs.disputes.map((item) => item.quoteMessageId),
    version: 1,
  };
  return {
    ...state,
    topic: { ...state.topic, status: "converged", consensus: outputs.consensus, openQuestions: outputs.openQuestions },
    blackboard: [...state.blackboard.filter((item) => item.section === "artifact"), consensusEntry, disputeEntry],
    memory: outputs.consensus
      ? [...state.memory, { id: `mem-${now}`, kind: "decision", content: outputs.consensus, topicId: state.topic.id, createdAt: now }]
      : state.memory,
  };
}

export function canWriteArtifact(state: StudioState, topicId: string): boolean {
  return state.checkpoints.some((item) => item.topicId === topicId && item.decision === "approved");
}

export function writeBlackboard(
  state: StudioState,
  entry: Omit<BlackboardEntry, "id" | "version">,
): { state: StudioState; error?: string } {
  if (entry.section === "artifact" && !canWriteArtifact(state, entry.topicId)) {
    return { state, error: "产物区只能写入已经批准的内容。" };
  }
  const version = state.blackboard.filter((item) => item.section === entry.section && item.topicId === entry.topicId).length + 1;
  return {
    state: {
      ...state,
      blackboard: [...state.blackboard, { ...entry, id: `bb-${entry.section}-${version}`, version }],
    },
  };
}

export function moveTask(state: StudioState, taskId: string, status: TaskStatus): { state: StudioState; error?: string } {
  const task = state.tasks.find((item) => item.id === taskId);
  if (!task) return { state, error: "找不到任务。" };
  if (status === "done") {
    const approved = state.checkpoints.some((item) => item.taskId === taskId && item.decision === "approved");
    if (!approved) return { state, error: "未批准前不能把任务标成完成。" };
  }
  const handoff = state.messages.slice(-2).map((message) => `${message.authorName}：${message.content.slice(0, 40)}`).join("；");
  return {
    state: {
      ...state,
      tasks: state.tasks.map((item) => (item.id === taskId ? { ...item, status, handoffSummary: handoff || item.handoffSummary } : item)),
    },
  };
}

export function decideCheckpoint(
  state: StudioState,
  checkpointId: string,
  decision: Checkpoint["decision"],
  userNote: string,
  now = Date.now(),
): StudioState {
  const checkpoint = state.checkpoints.find((item) => item.id === checkpointId);
  const checkpoints = state.checkpoints.map((item) => (item.id === checkpointId ? { ...item, decision, userNote } : item));
  let memory = state.memory;
  let disputes = state.topic.disputes;
  if (decision === "rejected" && checkpoint) {
    memory = [...memory, { id: `rej-${now}`, kind: "rejection", content: checkpoint.payload, topicId: checkpoint.topicId, createdAt: now }];
  }
  if (decision === "approved" && checkpoint) {
    disputes = disputes.map((item) => ({ ...item, resolved: true }));
    memory = [...memory, { id: `dec-${now}`, kind: "decision", content: `批准：${checkpoint.payload}`, topicId: checkpoint.topicId, createdAt: now }];
  }
  return { ...state, checkpoints, memory, topic: { ...state.topic, disputes } };
}

export function createCheckpoint(state: StudioState, payload: string, taskId?: string): StudioState {
  const checkpoint: Checkpoint = {
    id: `cp-${state.checkpoints.length + 1}`,
    topicId: state.topic.id,
    taskId,
    payload,
    decision: "pending",
  };
  return { ...state, checkpoints: [...state.checkpoints, checkpoint] };
}

export function needsRejudgment(state: StudioState, agentId: string): boolean {
  return beliefOf(state, agentId) < 20;
}

export function judgeIsDistinct(judge: StudioAgent, debaters: StudioAgent[]): boolean {
  return debaters.every((agent) => agent.model !== judge.model || agent.provider !== judge.provider);
}

export function debateVerdict(input: {
  judge: StudioAgent;
  debaters: StudioAgent[];
  scores: Array<{ agentId: string; argument: number; accuracy: number; response: number }>;
}): { ok: true; winnerId: string | null; tie: boolean; summary: string } | { ok: false; error: string } {
  if (!judgeIsDistinct(input.judge, input.debaters)) {
    return { ok: false, error: "裁判必须使用与辩手不同的模型。" };
  }
  const totals = input.scores.map((score) => ({
    agentId: score.agentId,
    total: score.argument + score.accuracy + score.response,
  }));
  if (totals.length < 2) return { ok: false, error: "需要双方分数。" };
  if (totals[0].total === totals[1].total) {
    return { ok: true, winnerId: null, tie: true, summary: "平局。关键未知项仍需用户补充证据。" };
  }
  const winner = totals.slice().sort((a, b) => b.total - a.total)[0];
  return { ok: true, winnerId: winner.agentId, tie: false, summary: `裁决倾向 ${winner.agentId}，依据是论据、事实与回应三项合计。` };
}

export function emptyTopic(partial: Partial<TopicState> & Pick<TopicState, "id" | "title" | "mode" | "agentIds">): TopicState {
  return {
    status: "open",
    round: 0,
    maxRounds: 8,
    debaterIds: [],
    consecutiveAllPass: 0,
    offlineAgentIds: [],
    consensus: "",
    disputes: [],
    openQuestions: [],
    ...partial,
  };
}

export function initialBeliefs(agentIds: string[]): Belief[] {
  return agentIds.map((agentId) => ({ agentId, score: 50 }));
}

function beliefOf(state: StudioState, agentId: string): number {
  return state.beliefs.find((item) => item.agentId === agentId)?.score ?? 50;
}

function lastStance(state: StudioState, agentId: string): Stance | null {
  const mine = state.messages.filter((message) => message.agentId === agentId && message.stance !== "pass");
  return mine.at(-1)?.stance ?? null;
}

function conflicts(previous: Stance, next: Stance): boolean {
  const affirmative = new Set<Stance>(["support", "proposal", "supplement"]);
  return (affirmative.has(previous) && next === "refute") || (previous === "refute" && affirmative.has(next));
}

function clamp(score: number): number {
  return Math.max(0, Math.min(100, score));
}

export function planDemoUtterances(state: StudioState): Utterance[] {
  const latest = state.messages.filter((message) => message.stance !== "pass").at(-1);
  return agentsToPoll(state).map((agent) => {
    const mine = state.messages.filter((message) => message.agentId === agent.id && message.stance !== "pass");
    if (agent.preset === "reviewer") {
      const target = [...state.messages]
        .reverse()
        .find(
          (message) =>
            message.agentId !== agent.id &&
            message.stance !== "pass" &&
            !state.messages.some((item) => item.agentId === agent.id && item.quoteTargetId === message.id),
        );
      if (target && mine.filter((message) => message.stance === "refute").length === 0) {
        return {
          agentId: agent.id,
          stance: "refute" as const,
          quoteTargetId: target.id,
          content: `第${state.topic.round + 1}轮缺陷：适用条件没有对照数据，不能直接当结论。`,
        };
      }
      return { agentId: agent.id, stance: "pass" as const, content: "本轮通过" };
    }
    if (agent.preset === "modeling") {
      if (mine.length === 0) {
        return {
          agentId: agent.id,
          stance: "proposal" as const,
          content: `第${state.topic.round + 1}轮提案：用线性回归。适用条件是样本独立。局限是非线性关系会失效。`,
        };
      }
      if (mine.length === 1 && latest && latest.agentId !== agent.id) {
        return {
          agentId: agent.id,
          stance: "supplement" as const,
          quoteTargetId: latest.id,
          content: `第${state.topic.round + 1}轮补充：增加残差图作为检验，不重复原提案。`,
        };
      }
      return { agentId: agent.id, stance: "pass" as const, content: "本轮通过" };
    }
    if (agent.preset === "explainer") {
      if (latest && latest.agentId !== agent.id && !mine.some((message) => message.quoteTargetId === latest.id)) {
        return {
          agentId: agent.id,
          stance: "supplement" as const,
          quoteTargetId: latest.id,
          content: `第${state.topic.round + 1}轮通俗解释：他们在争这个方法能不能用，以及缺什么证据。`,
        };
      }
      return { agentId: agent.id, stance: "pass" as const, content: "本轮通过" };
    }
    return { agentId: agent.id, stance: "pass" as const, content: "本轮通过" };
  });
}

export function runReviewRound(state: StudioState): StudioState {
  let current = state;
  const reviewers = agentsToPoll(current).filter((agent) => agent.preset === "reviewer" || agent.tags.includes("挑错"));
  const speakers = reviewers.length ? reviewers : agentsToPoll(current).slice(0, 1);
  for (const agent of speakers) {
    const applied = applyUtterance(current, {
      agentId: agent.id,
      stance: "proposal",
      content: `${agent.name}的评审。\n优点：目标写清楚了。\n缺陷：样本来源没有交代。\n风险：结论外推过远。\n建议：补一组对照后再决定是否写入产物。`,
    });
    if (!applied.error) current = applied.state;
  }
  for (const agent of agentsToPoll(state)) {
    if (!speakers.some((item) => item.id === agent.id)) current = notePass(current, agent.id);
  }
  return closeTopic(current);
}

export function runDemoRound(state: StudioState): { state: StudioState; errors: string[] } {
  let current = state;
  const errors: string[] = [];
  for (const utterance of planDemoUtterances(current)) {
    if (utterance.stance === "pass") {
      current = notePass(current, utterance.agentId);
      continue;
    }
    const applied = applyUtterance(current, utterance);
    if (applied.error) errors.push(applied.error);
    else current = applied.state;
  }
  return { state: finishRound(current), errors };
}

export function blankState(agents: StudioAgent[], topic: TopicState): StudioState {
  return {
    agents,
    topic,
    messages: [],
    beliefs: initialBeliefs(topic.agentIds),
    beliefHistory: [],
    blackboard: [],
    tasks: [],
    checkpoints: [],
    memory: [],
    passes: [],
  };
}

export function reviewIsComplete(text: string): boolean {
  if (text.includes("未发现重大问题")) return true;
  const defects = text.split(/\n+/).filter((line) => /缺陷|问题|风险/.test(line));
  return defects.length >= 2;
}

export function recordDecision(state: StudioState, content: string, now = Date.now()): StudioState {
  return {
    ...state,
    memory: [...state.memory, { id: `dec-${now}`, kind: "decision", content, topicId: state.topic.id, createdAt: now }],
  };
}

export async function runRoundWithDeciders(
  state: StudioState,
  deciders: Record<string, () => Promise<Utterance>>,
  timeoutMs: number,
): Promise<{ state: StudioState; errors: string[] }> {
  let current = state;
  const errors: string[] = [];
  for (const agent of agentsToPoll(state)) {
    const decide = deciders[agent.id];
    if (!decide) {
      current = notePass(current, agent.id);
      continue;
    }
    try {
      const utterance = await decideWithTimeout(decide, timeoutMs);
      if (utterance.stance === "pass") current = notePass(current, utterance.agentId);
      else {
        const applied = applyUtterance(current, utterance);
        if (applied.error) errors.push(applied.error);
        else current = applied.state;
      }
    } catch {
      current = markOffline(current, agent.id);
      errors.push(`${agent.name} 超时或离线，本轮已跳过。`);
    }
  }
  return { state: finishRound(current), errors };
}

export function topicMarkdown(state: StudioState): string {
  const lines = [`# ${state.topic.title}`, "", `模式：${state.topic.mode}`, ""];
  lines.push("## 发言", "");
  for (const message of state.messages) {
    lines.push(`- ${message.authorName} [${STANCE_LABEL[message.stance]}] ${message.content}`);
  }
  lines.push("", "## 黑板", "");
  for (const entry of state.blackboard) {
    lines.push(`### ${entry.title}`, "", entry.body, "");
  }
  return lines.join("\n");
}

export function runDemoUntilStop(agents: StudioAgent[], title: string): StudioState {
  let state: StudioState = {
    agents,
    topic: emptyTopic({ id: "topic-demo", title, mode: "roundtable", agentIds: agents.map((agent) => agent.id) }),
    messages: [],
    beliefs: initialBeliefs(agents.map((agent) => agent.id)),
    beliefHistory: [],
    blackboard: [],
    tasks: [],
    checkpoints: [],
    memory: [],
    passes: [],
  };
  for (let guard = 0; guard < 12 && state.topic.status !== "converged"; guard += 1) {
    state = runDemoRound(state).state;
  }
  if (state.topic.status === "converged") return closeTopic(state);
  return closeTopic(state);
}

export async function decideWithTimeout<T>(work: () => Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), timeoutMs);
  });
  try {
    return await Promise.race([work(), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export const STANCE_LABEL: Record<Stance, string> = {
  support: "支持",
  refute: "反驳",
  supplement: "补充",
  proposal: "新案",
  pass: "通过",
};

export const PRESET_PROMPTS: Record<NonNullable<StudioAgent["preset"]>, { name: string; tags: string[]; prompt: string }> = {
  modeling: {
    name: "建模师",
    tags: ["方法", "数模"],
    prompt: "你负责方法选型。每次发言必须给出适用条件和局限。禁止在审稿人确认前把模型写进黑板产物区。",
  },
  programmer: {
    name: "程序员",
    tags: ["代码"],
    prompt: "你只实现已被批准的模型。产物只写代码文本和自测说明，不执行命令。",
  },
  reviewer: {
    name: "审稿人",
    tags: ["挑错", "书记"],
    prompt: "你专职挑错。评审时至少给出两条实质缺陷，或明确写未发现重大问题。你也负责整理共识纪要和分歧清单。",
  },
  explainer: {
    name: "解说员",
    tags: ["通俗"],
    prompt: "你面向初学者，解释其他人到底在争什么、为什么重要。你不参与裁决，也不写黑板产物区。",
  },
};
