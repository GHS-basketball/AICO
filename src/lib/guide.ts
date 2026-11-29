export type GuideSection = { title: string; body: string };

const RULES: Array<{ title: string; pattern: RegExp }> = [
  { title: "豆包", pattern: /豆包|doubao|方舟|volcengine|\bark\b/i },
  { title: "ChatGPT / OpenAI", pattern: /chatgpt|openai|platform\.openai|gpt-4|gpt-4o/i },
  { title: "Codex", pattern: /codex|c神/i },
  { title: "DeepSeek Harness", pattern: /harness|\bdsh\b|deepseek/i },
  { title: "WorkBuddy", pattern: /workbuddy|腰伴/i },
  { title: "Grok", pattern: /grok|\bxai\b/i },
  { title: "Claude", pattern: /claude|anthropic/i },
  { title: "Gemini", pattern: /gemini|google ai studio/i },
  { title: "自定义兼容接口", pattern: /自定义接口|兼容接口|base url|openai-compatible/i },
  { title: "加入一种新的官方参与者", pattern: /新的\s*ai|一种新|新种类|新的官方|还不支持|怎么加入一种|新的参与者/i },
  { title: "GitHub 技能", pattern: /github|技能|skill\.md|下载技能|安装技能/i },
  { title: "众议台", pattern: /众议台|圆桌|辩论|评审模式|黑板|检查点|发言预算|信念/ },
];

export function parseGuide(markdown: string): GuideSection[] {
  const sections: GuideSection[] = [];
  const parts = markdown.split(/^## /m).slice(1);
  for (const part of parts) {
    const newline = part.indexOf("\n");
    const title = (newline === -1 ? part : part.slice(0, newline)).trim();
    const body = newline === -1 ? "" : part.slice(newline + 1).trim();
    if (title) sections.push({ title, body });
  }
  return sections;
}

export function answerFromGuide(question: string, markdown: string): string {
  const sections = parseGuide(markdown);
  const matched = sections.filter((section) => {
    const rule = RULES.find((item) => item.title === section.title);
    if (!rule) return false;
    if (rule.title === "Grok" && /你自己/.test(question) && /接入|加入|连接|密钥|grok|xai/i.test(question)) return true;
    return rule.pattern.test(question);
  });
  const picked = matched.slice(0, 8);
  const distinction =
    picked.some((section) => section.title.startsWith("ChatGPT")) && picked.some((section) => section.title === "Codex")
      ? "ChatGPT 参与者用的是 platform.openai.com 的 API 密钥。Codex 用的是本机 `codex login`，两者不是同一把钥匙。\n\n"
      : "";
  const body = picked.length
    ? picked.map((section) => `## ${section.title}\n\n${section.body}`).join("\n\n")
    : [
        "我只根据《接入指南》回答接入问题，不编造厂商没有公开的做法。",
        "可以直接问：豆包、ChatGPT、Codex、DeepSeek Harness、WorkBuddy、Grok，或「怎么加入一种新的 AI」。",
        sections.length ? `指南里现有这些部分：${sections.map((section) => section.title).join("、")}。` : "仓库里的《接入指南.md》读不到。",
      ].join("\n");
  return [
    "【接入助手 · 不调用外部模型】",
    "",
    "以下内容来自仓库里的《接入指南.md》，只写官方接入方式。",
    "",
    distinction + body,
    "",
    "不要把密钥贴到聊天里。不要操控厂商的桌面程序或网页，也不要编造企业资料去过审。",
  ].join("\n");
}
