import assert from "node:assert/strict";
import test from "node:test";
import { consumeSseBuffer } from "./sse";

test("parses complete SSE events and keeps a partial tail", () => {
  const chunk = 'data: {"type":"delta","text":"你"}\n\ndata: {"type":"done"}\n\ndata: {"ty';
  const { events, rest } = consumeSseBuffer(chunk);
  assert.equal(events.length, 2);
  assert.deepEqual(events[0], { type: "delta", text: "你" });
  assert.equal(rest, 'data: {"ty');
});

test("accepts CRLF frames", () => {
  const { events, rest } = consumeSseBuffer('data: {"type":"end"}\r\n\r\n');
  assert.equal(events.length, 1);
  assert.equal(rest, "");
});
