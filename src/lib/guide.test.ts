import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { answerFromGuide } from "./guide";
import { withGuideParticipant } from "./storage";
import type { AppState } from "./types";

const guide = fs.readFileSync(path.join(process.cwd(), "接入指南.md"), "utf8");

test("小导按指南回答豆包，并避开不完整的模型名", () => {
  const reply = answerFromGuide("怎么加入豆包", guide);
  assert.match(reply, /接入助手/);
  assert.match(reply, /华北2（北京）/);
  assert.match(reply, /开通管理/);
  assert.match(reply, /doubao-seed-2-1-lite-260915/);
  assert.match(reply, /不要填写不完整的 `doubao-seed-2-0-pro`/);
  assert.match(reply, /404/);
});

test("小导区分 ChatGPT 密钥和 Codex 登录", () => {
  const reply = answerFromGuide("怎么加入 ChatGPT / Codex", guide);
  assert.match(reply, /不是同一把钥匙/);
  assert.match(reply, /platform\.openai\.com\/api-keys/);
  assert.match(reply, /codex login/);
  assert.match(reply, /127\.0\.0\.1:15721/);
  assert.doesNotMatch(reply, /chatgpt\.com 的网页登录可以/);
});

test("小导说明 Harness、WorkBuddy 限制、Grok 和接入新类型", () => {
  const harness = answerFromGuide("怎么加入 DeepSeek Harness", guide);
  assert.match(harness, /Settings → Models → DeepSeek Official/);
  assert.match(harness, /HTTP 402/);
  assert.match(harness, /不是 Harness CI\/CD/);

  const workbuddy = answerFromGuide("怎么加入 WorkBuddy", guide);
  assert.match(workbuddy, /127\.0\.0\.1:3000\/api\/workbuddy\/callback/);
  assert.match(workbuddy, /user\.task\.invokable/);
  assert.match(workbuddy, /不要编造公司资料/);
  assert.match(workbuddy, /先不要把 WorkBuddy 加进对话/);

  const grok = answerFromGuide("怎么加入 Grok / 你自己", guide);
  assert.match(grok, /console\.x\.ai/);
  assert.match(grok, /不是 Grok Bot/);
  assert.match(grok, /docs\.x\.ai\/developers\/pricing/);

  const fresh = answerFromGuide("怎么加入一种新的 AI", guide);
  assert.match(fresh, /官方 CLI 或官方 ACP/);
  assert.match(fresh, /不要去驱动它的桌面程序或网站/);
  assert.match(fresh, /不能用非官方办法代替/);
});

test("小导能说明众议台的四种模式", () => {
  const reply = answerFromGuide("圆桌讨论和辩论怎么用", guide);
  assert.match(reply, /众议台/);
  assert.match(reply, /反驳和补充必须引用/);
  assert.match(reply, /裁判使用的模型必须和两名辩手都不同/);
  assert.match(reply, /产物区只能写入你已经批准的内容/);
  assert.match(reply, /不要用众议台去驱动厂商的桌面程序/);
});

test("旧对话会补上小导，删掉之后不会再自动加回", () => {
  const base = {
    version: 1,
    participants: [],
    conversations: [],
    activeId: "c1",
    replyMode: "parallel",
  } as AppState;
  const added = withGuideParticipant(base);
  assert.equal(added.participants[0]?.name, "小导");
  assert.equal(added.participants[0]?.provider, "guide");
  const removed = withGuideParticipant({ ...added, participants: [] });
  assert.equal(removed.participants.length, 0);
});
