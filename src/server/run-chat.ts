import { errorMessage, redactSecrets } from "../lib/errors";
import type { ChatEvent, ChatRequest, HistoryItem, ResolvedSecrets } from "../lib/types";
import { askPermission } from "./permissions";
import { secretValues } from "./secrets";
import { streamModel } from "./providers";
import { skillContextForQuestion } from "./skills-store";
import { isBillable } from "../lib/scoring";

export async function runChat(options: {
  request: ChatRequest;
  secrets: ResolvedSecrets;
  signal: AbortSignal;
  emit: (event: ChatEvent) => void;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  const hidden = secretValues(options.secrets);
  const question = [...options.request.history].reverse().find((item) => item.role === "user")?.content || "";
  const skillContext = await skillContextForQuestion(question).catch(() => "");

  const runOne = async (target: ChatRequest["targets"][number], history: HistoryItem[]) => {
    let accumulated = "";
    options.emit({ type: "start", messageId: target.messageId });
    try {
      await streamModel({
        target,
        roster: options.request.roster,
        history,
        secrets: options.secrets,
        signal: options.signal,
        fetchImpl: options.fetchImpl,
        onDelta: (text) => {
          accumulated += text;
          options.emit({ type: "delta", messageId: target.messageId, text });
        },
        onStatus: (text) => options.emit({ type: "status", messageId: target.messageId, text }),
        onPermission: (request) =>
          askPermission({
            messageId: target.messageId,
            title: request.title,
            detail: request.detail,
            options: request.options,
            emit: options.emit,
            signal: options.signal,
          }),
        scoring: options.request.advise?.scoring,
        readyRoster: options.request.advise?.roster,
        skillContext: isBillable(target.provider) ? skillContext : "",
      });
      if (!accumulated.trim()) {
        const note = "（模型返回了空内容）";
        accumulated = note;
        options.emit({ type: "delta", messageId: target.messageId, text: note });
      }
      options.emit({ type: "done", messageId: target.messageId });
      return accumulated;
    } catch (error) {
      const message = errorMessage(error);
      if (!message) return "";
      options.emit({
        type: "error",
        messageId: target.messageId,
        error: redactSecrets(message, hidden),
      });
      return "";
    }
  };

  if (options.request.mode === "serial") {
    let history = options.request.history;
    for (const target of options.request.targets) {
      if (options.signal.aborted) return;
      const reply = await runOne(target, history);
      if (reply.trim()) {
        history = [
          ...history,
          {
            role: "assistant",
            content: reply,
            participantId: target.id,
            participantName: target.name,
          },
        ];
      }
    }
    return;
  }

  await Promise.all(options.request.targets.map((target) => runOne(target, options.request.history)));
}
