import assert from "node:assert/strict";
import test from "node:test";
import {
  PRESET_PROMPTS,
  applyUtterance,
  blankState,
  closeTopic,
  createCheckpoint,
  debateVerdict,
  decideCheckpoint,
  emptyTopic,
  finishRound,
  moveTask,
  notePass,
  produceOutputs,
  rejectionWarning,
  remainingBudget,
  reviewIsComplete,
  runDemoRound,
  runDemoUntilStop,
  runReviewRound,
  runRoundWithDeciders,
  shouldStop,
  writeBlackboard,
  type StudioAgent,
  type StudioState,
} from "./orchestrator";

function agent(partial: Partial<StudioAgent> & Pick<StudioAgent, "id" | "name">): StudioAgent {
  return {
    color: "#0b6b57",
    systemPrompt: "测试",
    provider: "demo",
    model: "demo",
    temperature: 0.2,
    maxTokens: 400,
    tags: [],
    budgetPerTopic: 4,
    ...partial,
  };
}

function room(agents: StudioAgent[], mode: StudioState["topic"]["mode"] = "roundtable"): StudioState {
  return blankState(
    agents,
    emptyTopic({ id: "t1", title: "是否用线性回归", mode, agentIds: agents.map((item) => item.id) }),
  );
}

const presets: StudioAgent[] = (["modeling", "programmer", "reviewer", "explainer"] as const).map((preset, index) =>
  agent({
    id: preset,
    name: PRESET_PROMPTS[preset].name,
    preset,
    systemPrompt: PRESET_PROMPTS[preset].prompt,
    tags: PRESET_PROMPTS[preset].tags,
    color: ["#0b6b57", "#1d4ed8", "#9f2330", "#7c3aed"][index],
  }),
);

test("圆桌会自动反驳并引用，停下来后给出纪要和分歧", () => {
  const errors: string[] = [];
  let state = blankState(
    presets,
    emptyTopic({ id: "topic-demo", title: "方法选型", mode: "roundtable", agentIds: presets.map((item) => item.id) }),
  );
  for (let guard = 0; guard < 12 && state.topic.status !== "converged"; guard += 1) {
    const round = runDemoRound(state);
    errors.push(...round.errors);
    state = round.state;
  }
  state = closeTopic(state);
  assert.equal(errors.length, 0);
  assert.equal(state.topic.status, "converged");
  const refute = state.messages.find((message) => message.stance === "refute");
  assert.ok(refute?.quoteTargetId);
  assert.ok(state.messages.some((message) => message.id === refute?.quoteTargetId));
  assert.ok(state.blackboard.some((entry) => entry.section === "consensus" && entry.title === "共识纪要"));
  assert.ok(state.blackboard.some((entry) => entry.section === "dispute"));
  assert.ok(state.topic.openQuestions.length > 0);
  const stopped = runDemoUntilStop(presets, "方法选型");
  assert.equal(stopped.topic.status, "converged");
});

test("反驳和补充没有引用时会被退回", () => {
  const agents = [agent({ id: "a", name: "甲" }), agent({ id: "b", name: "乙" })];
  let state = room(agents);
  const proposal = applyUtterance(state, { agentId: "a", stance: "proposal", content: "先用线性回归，样本需要独立。" });
  state = proposal.state;
  const refute = applyUtterance(state, { agentId: "b", stance: "refute", content: "这里没有对照。" });
  assert.match(refute.error || "", /必须引用/);
  assert.equal(refute.state.messages.length, 1);
  const supplement = applyUtterance(state, { agentId: "b", stance: "supplement", content: "再补一条边界。" });
  assert.match(supplement.error || "", /必须引用/);
});

test("预算用尽后不再接受发言", () => {
  const agents = [agent({ id: "a", name: "甲", budgetPerTopic: 1 })];
  let state = room(agents);
  state = applyUtterance(state, { agentId: "a", stance: "proposal", content: "第一次提案，只谈适用条件。" }).state;
  assert.equal(remainingBudget(state, "a"), 0);
  const again = applyUtterance(state, { agentId: "a", stance: "proposal", content: "第二次想再换一个完全不同的方法。" });
  assert.match(again.error || "", /预算/);
});

test("连续两轮全部通过会收敛", () => {
  const agents = [agent({ id: "a", name: "甲" }), agent({ id: "b", name: "乙" })];
  let state = room(agents);
  state = finishRound(notePass(notePass(state, "a"), "b"));
  assert.equal(state.topic.consecutiveAllPass, 1);
  assert.equal(state.topic.status, "open");
  state = finishRound(notePass(notePass(state, "a"), "b"));
  assert.equal(state.topic.consecutiveAllPass, 2);
  assert.equal(shouldStop(state), true);
  state = closeTopic(state);
  const outputs = produceOutputs(state);
  assert.match(outputs.consensus, /没有未被反驳的提案|甲|乙/);
  assert.ok(state.blackboard.some((entry) => entry.section === "consensus"));
  assert.ok(state.blackboard.some((entry) => entry.section === "dispute"));
});

test("裁判必须换模型，平局可以成立并写入决策", () => {
  const left = agent({ id: "left", name: "正方", provider: "openai", model: "gpt-4o-mini" });
  const right = agent({ id: "right", name: "反方", provider: "openai", model: "gpt-4o-mini" });
  const same = agent({ id: "judge", name: "裁判", provider: "openai", model: "gpt-4o-mini" });
  const other = agent({ id: "judge", name: "裁判", provider: "anthropic", model: "claude-3-5-haiku" });
  const blocked = debateVerdict({
    judge: same,
    debaters: [left, right],
    scores: [
      { agentId: "left", argument: 3, accuracy: 3, response: 3 },
      { agentId: "right", argument: 3, accuracy: 3, response: 3 },
    ],
  });
  assert.equal(blocked.ok, false);
  const tie = debateVerdict({
    judge: other,
    debaters: [left, right],
    scores: [
      { agentId: "left", argument: 4, accuracy: 3, response: 2 },
      { agentId: "right", argument: 3, accuracy: 4, response: 2 },
    ],
  });
  assert.equal(tie.ok, true);
  if (tie.ok) {
    assert.equal(tie.tie, true);
    assert.equal(tie.winnerId, null);
    let state = room([left, right, other], "debate");
    state = { ...state, memory: [...state.memory, { id: "d1", kind: "decision", content: tie.summary, topicId: "t1", createdAt: 1 }] };
    assert.equal(state.memory[0]?.kind, "decision");
    assert.match(state.memory[0]?.content || "", /平局/);
  }
});

test("有效反驳和有效支持会改信念，改判会留下事件", () => {
  const agents = [agent({ id: "a", name: "甲" }), agent({ id: "b", name: "乙" })];
  let state = room(agents);
  state = applyUtterance(state, { agentId: "a", stance: "proposal", content: "主张用线性回归。" }).state;
  const quoted = state.messages[0]?.id || "";
  state = applyUtterance(state, {
    agentId: "b",
    stance: "refute",
    quoteTargetId: quoted,
    content: "反驳：没有检验残差，结论站不住。",
  }).state;
  assert.equal(state.beliefs.find((item) => item.agentId === "a")?.score, 35);
  state = applyUtterance(state, {
    agentId: "b",
    stance: "support",
    quoteTargetId: quoted,
    content: "补充证据之后，我改判支持这个方法。",
  }).state;
  const conversion = state.messages.at(-1);
  assert.ok(conversion?.conversion);
  assert.equal(conversion?.conversion?.from, 50);
  assert.equal(state.beliefs.find((item) => item.agentId === "a")?.score, 43);
});

test("开放问题可以变成检查点，未批准不能完成任务", () => {
  const stopped = runDemoUntilStop(presets, "开放问题");
  const question = stopped.topic.openQuestions[0];
  assert.ok(question);
  let state = createCheckpoint(stopped, question || "", "task-1");
  state = {
    ...state,
    tasks: [{ id: "task-1", title: "整理纪要", status: "review", ownerAgentId: "reviewer", handoffSummary: "等批准" }],
  };
  const blocked = moveTask(state, "task-1", "done");
  assert.match(blocked.error || "", /未批准/);
  state = decideCheckpoint(state, state.checkpoints[0]!.id, "approved", "同意");
  const done = moveTask(state, "task-1", "done");
  assert.equal(done.error, undefined);
  assert.equal(done.state.tasks[0]?.status, "done");
});

test("产物区拒绝未批准的写入", () => {
  const agents = [agent({ id: "a", name: "程序员", preset: "programmer" })];
  let state = room(agents);
  const denied = writeBlackboard(state, {
    topicId: "t1",
    section: "artifact",
    title: "代码",
    body: "print(1)",
    sourceMessageIds: [],
  });
  assert.match(denied.error || "", /产物区/);
  state = createCheckpoint(state, "批准实现");
  state = decideCheckpoint(state, state.checkpoints[0]!.id, "approved", "");
  const allowed = writeBlackboard(state, {
    topicId: "t1",
    section: "artifact",
    title: "代码",
    body: "print(1)",
    sourceMessageIds: [],
  });
  assert.equal(allowed.error, undefined);
  assert.equal(allowed.state.blackboard[0]?.section, "artifact");
});

test("被否决的方案再次提出时会注入否决记录", () => {
  const agents = [agent({ id: "a", name: "甲" })];
  let state = room(agents);
  state = createCheckpoint(state, "用线性回归拟合所有数据");
  state = decideCheckpoint(state, state.checkpoints[0]!.id, "rejected", "没有对照", 1_700_000_000_000);
  const warning = rejectionWarning("用线性回归拟合所有数据，再试一次", state.memory);
  assert.match(warning || "", /被否决/);
  assert.match(warning || "", /用线性回归拟合所有数据/);
  const again = applyUtterance(state, { agentId: "a", stance: "proposal", content: "用线性回归拟合所有数据，再试一次" });
  assert.equal(again.error, undefined);
  assert.match(again.state.messages.at(-1)?.reinjection || "", /该方案曾于/);
  assert.match(again.state.messages.at(-1)?.reinjection || "", /被否决/);
});

test("超时的角色标成离线，其他人继续", async () => {
  const agents = [agent({ id: "slow", name: "慢" }), agent({ id: "fast", name: "快" })];
  const state = room(agents);
  const result = await runRoundWithDeciders(
    state,
    {
      slow: () => new Promise(() => undefined),
      fast: async () => ({ agentId: "fast", stance: "proposal", content: "快的角色先给出一个独立方案，讨论不用等。" }),
    },
    30,
  );
  assert.ok(result.state.topic.offlineAgentIds.includes("slow"));
  assert.ok(result.state.messages.some((message) => message.agentId === "fast"));
  assert.equal(result.state.topic.status, "open");
});

test("评审模式汇总缺陷，而不是直接写产物", () => {
  const state = runReviewRound(
    blankState(presets, emptyTopic({ id: "rev", title: "评审这篇", mode: "review", agentIds: presets.map((item) => item.id) })),
  );
  assert.equal(state.topic.status, "converged");
  assert.match(state.topic.consensus, /缺陷/);
  assert.equal(state.blackboard.some((entry) => entry.section === "artifact"), false);
});

test("重复最近三句会被退回，评审需要两条缺陷或明确放行", () => {
  const agents = [agent({ id: "a", name: "甲" })];
  let state = room(agents);
  state = applyUtterance(state, { agentId: "a", stance: "proposal", content: "独立样本线性回归适用条件已经写明局限" }).state;
  const repeat = applyUtterance(state, { agentId: "a", stance: "proposal", content: "独立样本线性回归适用条件已经写明局限" });
  assert.match(repeat.error || "", /重复/);
  assert.equal(reviewIsComplete("未发现重大问题"), true);
  assert.equal(reviewIsComplete("缺陷：没有样本\n风险：外推过远"), true);
  assert.equal(reviewIsComplete("看起来还行"), false);
});
