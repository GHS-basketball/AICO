import type { Turn } from "./transcript";

/** 把共享对话收成一段文本，给只接受单条指令的本地或云端智能体。 */
export function renderSharedPrompt(system: string, messages: Turn[]): string {
  const lines = [system.trim(), "", "共享聊天记录：", ""];
  for (const message of messages) {
    lines.push(message.role === "assistant" ? `（你之前的回复）\n${message.content}` : message.content);
    lines.push("");
  }
  lines.push("请只以你自己的身份回复，不要代替用户或其他参与者。");
  return lines.join("\n");
}
