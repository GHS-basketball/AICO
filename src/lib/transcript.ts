import type { HistoryItem, RosterEntry, Target } from "./types";

export type Turn = { role: "user" | "assistant"; content: string };

export function buildModelInput(args: {
  self: Pick<Target, "id" | "name" | "systemPrompt" | "direct">;
  roster: RosterEntry[];
  history: HistoryItem[];
  skillContext?: string;
}): { system: string; messages: Turn[] } {
  const others = args.roster.filter((item) => item.id !== args.self.id).map((item) => item.name);
  const room = others.length ? `用户以及其他 AI（${others.join("、")}）` : "用户";
  const system = [
    `你是「${args.self.name}」，正在一个共享聊天室里与${room}协作。`,
    "你能看到到目前为止的完整对话。用户的话会直接给出；其他参与者的发言以【名字】开头。",
    "只代表你自己发言，不要代替用户或其他参与者写回复，也不要重复他们已经说过的整段内容。",
    args.self.direct
      ? "用户点名了你，请直接完成交给你的部分。"
      : "这是发给所有参与者的一轮。请从你自己的角色出发回应，并尽量和别人的职责互补。",
    args.self.systemPrompt.trim() ? `你的角色：${args.self.systemPrompt.trim()}` : "",
    args.skillContext?.trim() || "",
  ]
    .filter(Boolean)
    .join("\n");

  const raw: Turn[] = [];
  for (const item of args.history) {
    const content = item.content.trim();
    if (!content) continue;
    if (item.role === "user") {
      raw.push({ role: "user", content });
    } else if (item.participantId === args.self.id) {
      raw.push({ role: "assistant", content });
    } else {
      const name = item.participantName || "参与者";
      raw.push({ role: "user", content: `【${name}】\n${content}` });
    }
  }

  return { system, messages: alternate(raw) };
}

function alternate(turns: Turn[]): Turn[] {
  const merged: Turn[] = [];
  for (const turn of turns) {
    const prev = merged[merged.length - 1];
    if (prev && prev.role === turn.role) {
      prev.content = `${prev.content}\n\n${turn.content}`;
    } else {
      merged.push({ role: turn.role, content: turn.content });
    }
  }
  if (merged.length === 0) {
    merged.push({
      role: "user",
      content: "请根据你的角色做一个简短的自我介绍，并说明你可以如何参与协作。",
    });
  }
  if (merged[0].role === "assistant") {
    merged.unshift({ role: "user", content: "（对话开始）" });
  }
  if (merged[merged.length - 1].role === "assistant") {
    merged.push({ role: "user", content: "请结合以上对话，继续以你的角色回应。" });
  }
  return merged;
}
