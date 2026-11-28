import assert from "node:assert/strict";
import test from "node:test";
import { buildModelInput } from "./transcript";

const self = { id: "a", name: "小策", systemPrompt: "负责结构", direct: false };

test("keeps own replies as assistant and labels other AIs", () => {
  const { messages } = buildModelInput({
    self,
    roster: [
      { id: "a", name: "小策" },
      { id: "b", name: "小审" },
    ],
    history: [
      { role: "user", content: "做个计划" },
      { role: "assistant", content: "先列三点", participantId: "a", participantName: "小策" },
      { role: "assistant", content: "预算不够具体", participantId: "b", participantName: "小审" },
    ],
  });
  assert.equal(messages[0].role, "user");
  assert.equal(messages[1].role, "assistant");
  assert.match(messages[1].content, /先列三点/);
  assert.equal(messages[2].role, "user");
  assert.match(messages[2].content, /【小审】/);
  assert.match(messages[2].content, /预算不够具体/);
});

test("merges consecutive user turns for providers that require alternation", () => {
  const { messages } = buildModelInput({
    self,
    roster: [{ id: "a", name: "小策" }],
    history: [
      { role: "user", content: "第一句" },
      { role: "user", content: "第二句" },
    ],
  });
  assert.equal(messages.length, 1);
  assert.match(messages[0].content, /第一句/);
  assert.match(messages[0].content, /第二句/);
});

test("system prompt names the speaker and the role", () => {
  const { system } = buildModelInput({
    self: { ...self, direct: true },
    roster: [
      { id: "a", name: "小策" },
      { id: "b", name: "小审" },
    ],
    history: [{ role: "user", content: "你好" }],
  });
  assert.match(system, /小策/);
  assert.match(system, /小审/);
  assert.match(system, /负责结构/);
  assert.match(system, /点名了你/);
});
