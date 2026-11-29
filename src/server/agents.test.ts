import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { findCodex } from "./local-bin";
import type { StdioPeer } from "./acp";
import { extractSessionUpdate, runAcpTurn } from "./acp";
import { codexExecArgs, consumeCodexEvent } from "./codex";
import { pickPermissionOption } from "./permissions";
import { streamModel } from "./providers";
import type { ResolvedSecrets, Target } from "../lib/types";

test("codex is found from AICO_CODEX_BIN or the Windows install tree", () => {
  assert.equal(
    findCodex({
      env: { AICO_CODEX_BIN: "C:\\Tools\\codex.exe" },
      platform: "win32",
      exists: (file) => file === "C:\\Tools\\codex.exe",
      pathLookup: () => null,
    }),
    "C:\\Tools\\codex.exe",
  );
  const root = path.join("C:\\Users\\me\\AppData\\Local", "OpenAI", "Codex", "bin");
  const nested = path.join(root, "0.98.0", "codex.exe");
  assert.equal(
    findCodex({
      env: { LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local" },
      platform: "win32",
      exists: (file) => file === root || file === nested,
      listDir: () => ["0.98.0"],
      pathLookup: () => null,
    }),
    nested,
  );
});

test("codex stays in a read-only sandbox", () => {
  const args = codexExecArgs("gpt-5.1-codex");
  assert.equal(args.includes("--yolo"), false);
  assert.equal(args.includes("danger-full-access"), false);
  assert.ok(args.includes("read-only"));
  assert.ok(args.includes("--json"));
  assert.deepEqual(args.slice(-3), ["--model", "gpt-5.1-codex", "-"]);
  assert.equal(codexExecArgs("default").includes("--model"), false);
  assert.equal(codexExecArgs("bad model").includes("--model"), false);
});

test("codex json events append only the new text", () => {
  const seen = new Map<string, string>();
  const first = consumeCodexEvent({ type: "item.updated", item: { id: "m", type: "agent_message", text: "你" } }, seen);
  const second = consumeCodexEvent({ type: "item.completed", item: { id: "m", type: "agent_message", text: "你好" } }, seen);
  assert.equal(first.kind === "delta" && first.text, "你");
  assert.equal(second.kind === "delta" && second.text, "好");
});

test("permission choices prefer a single allow and never invent approval", () => {
  const options = [
    { optionId: "always", kind: "allow_always", name: "始终允许" },
    { optionId: "once", kind: "allow_once", name: "仅本次" },
    { optionId: "no", kind: "reject_once", name: "拒绝" },
  ];
  assert.equal(pickPermissionOption(options, "allow")?.optionId, "once");
  assert.equal(pickPermissionOption(options, "deny")?.optionId, "no");
  assert.equal(pickPermissionOption([{ optionId: "no", kind: "reject_once" }], "allow"), null);
});

test("acp chunk text is visible to the shared chat", () => {
  const piece = extractSessionUpdate({
    update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "在" } },
  });
  assert.equal(piece?.text, "在");
  assert.equal(piece?.mode, "append");
});

test("a harness turn reports text and denies permission by default", async () => {
  const sent: string[] = [];
  let push: (line: string) => void = () => {};
  let promptId = 0;
  const peer: StdioPeer = {
    send(line) {
      sent.push(line);
      const message = JSON.parse(line) as { id?: number; method?: string; result?: { outcome?: { optionId?: string } } };
      if (message.method === "initialize") push(JSON.stringify({ id: message.id, result: {} }));
      if (message.method === "session/new") push(JSON.stringify({ id: message.id, result: { sessionId: "s1" } }));
      if (message.method === "session/close") push(JSON.stringify({ id: message.id, result: {} }));
      if (message.method === "session/prompt") {
        promptId = message.id || 0;
        push(JSON.stringify({
          jsonrpc: "2.0",
          id: 7,
          method: "session/request_permission",
          params: {
            title: "写入磁盘",
            options: [
              { optionId: "once", kind: "allow_once", name: "仅本次" },
              { optionId: "no", kind: "reject_once", name: "拒绝" },
            ],
          },
        }));
      }
      if (message.result?.outcome?.optionId === "no") {
        push(JSON.stringify({ method: "session/update", params: { update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "已拒绝" } } } }));
        push(JSON.stringify({ id: promptId, result: { stopReason: "end_turn" } }));
      }
    },
    onLine(callback) {
      push = callback;
    },
    close() {},
  };
  let text = "";
  await runAcpTurn({
    peer,
    cwd: "/tmp",
    prompt: "请看共享记录",
    signal: new AbortController().signal,
    onDelta: (chunk) => {
      text += chunk;
    },
    onStatus: () => {},
    onPermission: async () => "deny",
  });
  assert.match(text, /已拒绝/);
  assert.ok(sent.some((line) => line.includes("session/prompt") && line.includes("共享记录")));
  assert.ok(sent.some((line) => line.includes('"optionId":"no"')));
});

test("小选 stays local and does not call a provider", async () => {
  let called = false;
  const chunks: string[] = [];
  await streamModel({
    target: target("picker", "picker"),
    roster: [{ id: "seed-xiaoxuan", name: "小选" }],
    history: [{ role: "user", content: "帮我选一个便宜模型" }],
    secrets: secrets(),
    signal: new AbortController().signal,
    onDelta: (text) => chunks.push(text),
    scoring: { preset: "economy", weights: null },
    readyRoster: [],
    fetchImpl: async () => {
      called = true;
      return new Response("nope");
    },
  });
  assert.equal(called, false);
  assert.match(chunks.join(""), /不调用外部模型/);
});

test("doubao calls the official Ark endpoint", async () => {
  let url = "";
  const chunks: string[] = [];
  await streamModel({
    target: target("doubao", "doubao-seed-2-1-lite-260915"),
    roster: [{ id: "p1", name: "豆包" }],
    history: [{ role: "user", content: "你好" }],
    secrets: secrets({ doubao: "ark-test-key" }),
    signal: new AbortController().signal,
    onDelta: (text) => chunks.push(text),
    fetchImpl: async (input) => {
      url = String(input);
      const payload = `data: ${JSON.stringify({ choices: [{ delta: { content: "好" } }] })}\n\ndata: [DONE]\n\n`;
      return new Response(payload, { status: 200 });
    },
  });
  assert.equal(url, "https://ark.cn-beijing.volces.com/api/v3/chat/completions");
  assert.equal(chunks.join(""), "好");
});

test("workbuddy without an app registration explains how to set it up", async () => {
  await assert.rejects(
    () =>
      streamModel({
        target: target("workbuddy", "default"),
        roster: [{ id: "p1", name: "腰伴" }],
        history: [{ role: "user", content: "你好" }],
        secrets: secrets(),
        signal: new AbortController().signal,
        onDelta: () => {},
      }),
    /开放平台/,
  );
});

function target(provider: Target["provider"], model: string): Target {
  return {
    messageId: "msg-1",
    id: "p1",
    name: "助手",
    provider,
    model,
    systemPrompt: "",
    direct: false,
  };
}

function secrets(partial: Partial<ResolvedSecrets> = {}): ResolvedSecrets {
  return {
    sources: { openai: "none", anthropic: "none", gemini: "none", xai: "none", doubao: "none" },
    custom: [],
    ...partial,
  };
}
