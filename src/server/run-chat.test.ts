import assert from "node:assert/strict";
import test from "node:test";
import type { ChatEvent, ChatRequest, ResolvedSecrets } from "../lib/types";
import { runChat } from "./run-chat";

test("demo participants both reply in one thread", async () => {
  process.env.AICO_FAST_DEMO = "1";
  const events: ChatEvent[] = [];
  await runChat({
    request: {
      mode: "parallel",
      roster: [
        { id: "seed-xiaoce", name: "小策" },
        { id: "seed-xiaoshen", name: "小审" },
      ],
      history: [{ role: "user", content: "帮我们分工" }],
      targets: [
        demoTarget("m1", "seed-xiaoce", "小策", "负责结构"),
        demoTarget("m2", "seed-xiaoshen", "小审", "负责挑风险"),
      ],
    },
    secrets: blankSecrets(),
    signal: new AbortController().signal,
    emit: (event) => events.push(event),
  });
  for (const id of ["m1", "m2"]) {
    assert.ok(events.some((event) => event.type === "done" && event.messageId === id));
  }
  const text = events
    .filter((event) => event.type === "delta")
    .map((event) => (event.type === "delta" ? event.text : ""))
    .join("");
  assert.match(text, /演示模式/);
  assert.match(text, /小策/);
  assert.match(text, /小审/);
});

test("serial mode shows the previous reply to the next model", async () => {
  const bodies: string[] = [];
  let count = 0;
  await runChat({
    request: requestFor(["a1", "a2"]),
    secrets: customSecrets(),
    signal: new AbortController().signal,
    emit: () => {},
    fetchImpl: async (_url, init) => {
      bodies.push(String(init?.body ?? ""));
      count += 1;
      const text = count === 1 ? "方案A" : "审阅完成";
      return sse(text);
    },
  });
  assert.equal(bodies.length, 2);
  assert.match(bodies[1], /方案A/);
});

test("provider errors are written onto that reply and secrets are removed", async () => {
  const secret = "sk-live-secret-value";
  const events: ChatEvent[] = [];
  await runChat({
    request: requestFor(["a1"]),
    secrets: customSecrets(secret),
    signal: new AbortController().signal,
    emit: (event) => events.push(event),
    fetchImpl: async () =>
      new Response(JSON.stringify({ error: { message: `rejected ${secret}` } }), { status: 400 }),
  });
  const error = events.find((event) => event.type === "error");
  assert.ok(error && error.type === "error");
  if (error?.type !== "error") return;
  assert.match(error.error, /请求无效/);
  assert.equal(error.error.includes(secret), false);
});

function demoTarget(messageId: string, id: string, name: string, systemPrompt: string): ChatRequest["targets"][number] {
  return { messageId, id, name, provider: "demo", model: "demo", systemPrompt, direct: false };
}

function requestFor(ids: string[]): ChatRequest {
  return {
    mode: "serial",
    roster: [
      { id: "p1", name: "甲" },
      { id: "p2", name: "乙" },
    ],
    history: [{ role: "user", content: "一起看看" }],
    targets: ids.map((messageId, index) => ({
      messageId,
      id: index === 0 ? "p1" : "p2",
      name: index === 0 ? "甲" : "乙",
      provider: "custom" as const,
      model: "demo-model",
      systemPrompt: "",
      customId: "custom-1",
      direct: false,
    })),
  };
}

function blankSecrets(): ResolvedSecrets {
  return { sources: { openai: "none", anthropic: "none", gemini: "none", xai: "none", doubao: "none" }, custom: [] };
}

function customSecrets(apiKey = "sk-custom-test"): ResolvedSecrets {
  return {
    ...blankSecrets(),
    custom: [
      {
        id: "custom-1",
        name: "本地兼容",
        baseUrl: "https://example.com/v1",
        apiKey,
        defaultModel: "demo-model",
        source: "file",
      },
    ],
  };
}

function sse(text: string): Response {
  const payload = `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\ndata: [DONE]\n\n`;
  return new Response(payload, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}
