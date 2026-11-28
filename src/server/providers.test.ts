import assert from "node:assert/strict";
import test from "node:test";
import type { ResolvedSecrets, Target } from "../lib/types";
import { streamModel } from "./providers";

test("OpenAI streaming concatenates deltas", async () => {
  const chunks: string[] = [];
  await streamModel({
    target: target("openai"),
    roster: [{ id: "p1", name: "文案" }],
    history: [{ role: "user", content: "你好" }],
    secrets: secrets({ openai: "sk-test" }),
    signal: new AbortController().signal,
    onDelta: (text) => chunks.push(text),
    fetchImpl: async () =>
      sseResponse([
        `data: ${JSON.stringify({ choices: [{ delta: { content: "你" } }] })}\n`,
        `data: ${JSON.stringify({ choices: [{ delta: { content: "好" } }] })}\n\n`,
        "data: [DONE]\n\n",
      ]),
  });
  assert.equal(chunks.join(""), "你好");
});

test("a missing key fails before any network call", async () => {
  let called = false;
  await assert.rejects(
    () =>
      streamModel({
        target: target("openai"),
        roster: [{ id: "p1", name: "文案" }],
        history: [{ role: "user", content: "你好" }],
        secrets: secrets(),
        signal: new AbortController().signal,
        onDelta: () => {},
        fetchImpl: async () => {
          called = true;
          return new Response("nope");
        },
      }),
    /密钥/,
  );
  assert.equal(called, false);
});

test("an unauthorized response becomes a Chinese hint", async () => {
  await assert.rejects(
    () =>
      streamModel({
        target: target("anthropic"),
        roster: [{ id: "p1", name: "文案" }],
        history: [{ role: "user", content: "你好" }],
        secrets: secrets({ anthropic: "sk-ant-test" }),
        signal: new AbortController().signal,
        onDelta: () => {},
        fetchImpl: async () => new Response(JSON.stringify({ error: { message: "invalid" } }), { status: 401 }),
      }),
    /密钥/,
  );
});

function target(provider: Target["provider"]): Target {
  return {
    messageId: "msg-1",
    id: "p1",
    name: "文案",
    provider,
    model: provider === "anthropic" ? "claude-sonnet-4-5" : "gpt-4.1-mini",
    systemPrompt: "",
    direct: true,
  };
}

function secrets(partial: Partial<ResolvedSecrets> = {}): ResolvedSecrets {
  return {
    sources: { openai: "none", anthropic: "none", gemini: "none", xai: "none", doubao: "none" },
    custom: [],
    ...partial,
  };
}

function sseResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}
