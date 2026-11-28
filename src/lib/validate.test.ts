import assert from "node:assert/strict";
import test from "node:test";
import { isLocalHost, parseChatRequest } from "./validate";

test("accepts a minimal chat request and drops blank history rows", () => {
  const parsed = parseChatRequest({
    mode: "parallel",
    roster: [{ id: "seed-xiaoce", name: "小策" }],
    history: [
      { role: "user", content: "   " },
      { role: "user", content: "你好" },
    ],
    targets: [
      {
        messageId: "msg-1",
        id: "seed-xiaoce",
        name: "小策",
        provider: "demo",
        model: "demo",
        systemPrompt: "",
        direct: false,
      },
    ],
  });
  assert.ok(!("error" in parsed));
  if ("error" in parsed) return;
  assert.equal(parsed.history.length, 1);
  assert.equal(parsed.targets[0].provider, "demo");
});

test("rejects a custom participant without an endpoint id", () => {
  const parsed = parseChatRequest({
    mode: "serial",
    roster: [],
    history: [],
    targets: [
      {
        messageId: "msg-1",
        id: "p1",
        name: "深潜",
        provider: "custom",
        model: "deepseek-chat",
        systemPrompt: "",
      },
    ],
  });
  assert.ok("error" in parsed);
});

test("only treats loopback hosts as local", () => {
  assert.equal(isLocalHost("127.0.0.1:3000"), true);
  assert.equal(isLocalHost("localhost"), true);
  assert.equal(isLocalHost("example.com"), false);
  assert.equal(isLocalHost(null), false);
});
