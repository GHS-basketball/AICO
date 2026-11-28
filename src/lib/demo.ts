import type { HistoryItem } from "./types";

export function craftDemoReply(input: {
  name: string;
  systemPrompt: string;
  history: HistoryItem[];
  roster: string[];
  direct: boolean;
}): string {
  const lastUser = [...input.history].reverse().find((item) => item.role === "user");
  const quote = (lastUser?.content || "（还没有具体问题）").replace(/\s+/g, " ").slice(0, 80);
  const partner = input.roster.find((name) => name !== input.name) || "其他参与者";
  const critic = /审|评|挑|风险|检查|质疑/.test(`${input.name}${input.systemPrompt}`);
  const called = input.direct ? "你点名了我，我只说自己这一部分。" : "这一轮是发给所有人的，我先从自己的角色说。";

  if (critic) {
    return [
      "【演示模式 · 不是真实模型】",
      "",
      `我是${input.name}。${called}`,
      `我先不展开写方案，只检查「${quote}」里容易漏掉的地方：`,
      "1. 目标是否具体到可以验收；",
      "2. 谁负责哪一块，有没有互相依赖；",
      `3. 如果和${partner}的建议冲突，以哪条为准。`,
      "",
      `建议${partner}先给一版步骤，我再对着这三条做一次核对。配置真实密钥后，这里会换成模型的回答。`,
    ].join("\n");
  }

  return [
    "【演示模式 · 不是真实模型】",
    "",
    `我是${input.name}。${called}`,
    `围绕「${quote}」，可以这样分工：`,
    "- 我整理目标、步骤和交付物；",
    `- ${partner}负责挑风险、边界和需要你拍板的点。`,
    "",
    "这是本地演示回复，用来体验同一个聊天室里的多人协作。配置 API 密钥并添加真实参与者后，大家仍会看到这段完整对话。",
  ].join("\n");
}
