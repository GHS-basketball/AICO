import assert from "node:assert/strict";
import test from "node:test";
import { answerAsPicker, chooseEntry, DEFAULT_SCORING, resolveAudience } from "./scoring";
import { withPickerParticipant } from "./storage";
import type { AppState, Participant } from "./types";

const mini = person("mini", "openai", "gpt-4o-mini");
const opus = person("opus", "anthropic", "claude-opus-4-1");
const flash = person("flash", "gemini", "gemini-2.0-flash");

test("省钱预设在已就绪的模型里选更便宜的", () => {
  const chosen = chooseEntry(
    [entry(opus, true), entry(mini, true), entry(flash, true)],
    "qa",
    DEFAULT_SCORING,
  );
  assert.equal(chosen?.id, "flash");
});

test("质量预设在推理任务上选能力更高的旗舰", () => {
  const chosen = chooseEntry(
    [entry(mini, true), entry(opus, true)],
    "reasoning",
    { preset: "quality", weights: null },
  );
  assert.equal(chosen?.id, "opus");
});

test("发给所有人时省钱只带一位计费模型", () => {
  const targets = resolveAudience({
    participants: [mini, opus, helper("guide"), helper("picker")],
    text: "你好",
    audience: "all",
    explicitIds: [],
    scoring: DEFAULT_SCORING,
    ready: () => true,
  });
  const billable = targets.filter((item) => item.provider !== "guide" && item.provider !== "picker");
  assert.deepEqual(billable.map((item) => item.id), ["mini"]);
});

test("小选不调用外部模型，并在没有就绪模型时指向小导", () => {
  const reply = answerAsPicker({
    question: "帮我选一个便宜的模型回答你好",
    scoring: DEFAULT_SCORING,
    roster: [entry(opus, false), entry(mini, false)],
  });
  assert.match(reply, /不调用外部模型/);
  assert.match(reply, /小导/);
  assert.match(reply, /接入指南/);
  assert.doesNotMatch(reply, /抓取|桌面程序/);
});

test("小选在省钱预设下推荐已就绪的便宜模型", () => {
  const reply = answerAsPicker({
    question: "这道题怎么做比较好",
    scoring: DEFAULT_SCORING,
    roster: [entry(opus, true), entry(mini, true)],
  });
  assert.match(reply, /gpt-4o-mini/);
  assert.doesNotMatch(reply, /建议先用已经就绪的「opus」/);
});

test("旧版本会补上小选，删掉后不再自动加回", () => {
  const base = {
    version: 2,
    participants: [],
    conversations: [],
    activeId: "c1",
    replyMode: "parallel",
  } as AppState;
  const added = withPickerParticipant(base);
  assert.equal(added.participants[0]?.name, "小选");
  assert.equal(added.version, 3);
  const removed = withPickerParticipant({ ...added, participants: [] });
  assert.equal(removed.participants.some((item) => item.provider === "picker"), false);
});

function person(id: string, provider: Participant["provider"], model: string): Participant {
  return {
    id,
    name: id,
    color: "#000",
    provider,
    model,
    systemPrompt: "",
    enabled: true,
  };
}

function helper(provider: "guide" | "picker"): Participant {
  return person(provider, provider, provider);
}

function entry(participant: Participant, ready: boolean) {
  return {
    id: participant.id,
    name: participant.name,
    provider: participant.provider,
    model: participant.model,
    ready,
  };
}
