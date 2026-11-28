import assert from "node:assert/strict";
import test from "node:test";
import { findMentions, insertMentionText } from "./mention";

const people = [
  { id: "a", name: "小策" },
  { id: "b", name: "小审" },
  { id: "c", name: "小策划" },
  { id: "d", name: "Review" },
];

test("matches Chinese mentions without a trailing space", () => {
  assert.deepEqual(findMentions("@小策帮我看看", people), ["a"]);
});

test("matches several mentions and prefers the longer name", () => {
  assert.deepEqual(findMentions("@小策划 和 @小审", people), ["c", "b"]);
});

test("does not match an ASCII name that is only a prefix", () => {
  assert.deepEqual(findMentions("@Reviewer 你好", people), []);
  assert.deepEqual(findMentions("@Review 请看一下", people), ["d"]);
});

test("returns nothing when nobody is mentioned", () => {
  assert.deepEqual(findMentions("大家好", people), []);
});

test("inserts a mention into an empty composer and completes a partial one", () => {
  assert.equal(insertMentionText("", "小策"), "@小策 ");
  assert.equal(insertMentionText("请看", "小策"), "请看 @小策 ");
  assert.equal(insertMentionText("@小", "小策"), "@小策 ");
});
