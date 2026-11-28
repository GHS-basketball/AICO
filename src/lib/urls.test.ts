import assert from "node:assert/strict";
import test from "node:test";
import { assertHttpUrl, joinChatCompletions, joinModels } from "./urls";

test("joins OpenAI-compatible endpoints once", () => {
  assert.equal(joinChatCompletions("https://api.deepseek.com/v1/"), "https://api.deepseek.com/v1/chat/completions");
  assert.equal(
    joinChatCompletions("https://api.deepseek.com/v1/chat/completions"),
    "https://api.deepseek.com/v1/chat/completions",
  );
  assert.equal(joinModels("http://127.0.0.1:11434/v1"), "http://127.0.0.1:11434/v1/models");
});

test("rejects non-http base URLs", () => {
  assert.throws(() => assertHttpUrl("file:///tmp/x"), /http/);
  assert.equal(assertHttpUrl("https://example.com/v1/"), "https://example.com/v1");
});
