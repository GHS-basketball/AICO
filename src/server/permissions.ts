import { randomUUID } from "node:crypto";
import type { ChatEvent } from "../lib/types";

type Pending = {
  resolve: (decision: "allow" | "deny") => void;
};

const pending = new Map<string, Pending>();

export type PermissionChoice = {
  optionId: string;
  kind?: string;
  name?: string;
};

export function pickPermissionOption(options: PermissionChoice[], decision: "allow" | "deny"): PermissionChoice | null {
  const kindOf = (option: PermissionChoice) => (option.kind || "").toLowerCase();
  if (decision === "deny") {
    return (
      options.find((option) => kindOf(option).includes("reject")) ||
      options.find((option) => /拒绝|reject|deny|cancel/i.test(option.name || "")) ||
      null
    );
  }
  return (
    options.find((option) => kindOf(option) === "allow_once" || kindOf(option) === "allow-once") ||
    options.find((option) => kindOf(option).includes("allow") && !kindOf(option).includes("always")) ||
    options.find((option) => kindOf(option).includes("allow")) ||
    null
  );
}

export function permissionLabels(options: PermissionChoice[]): { allowLabel: string; denyLabel: string } {
  const allow = pickPermissionOption(options, "allow");
  const deny = pickPermissionOption(options, "deny");
  const allowKind = (allow?.kind || "").toLowerCase();
  const allowLabel = allow
    ? allowKind.includes("always")
      ? `允许：${allow.name || "始终允许"}（没有单次选项）`
      : `允许：${allow.name || "仅本次"}`
    : "允许";
  return { allowLabel, denyLabel: deny?.name ? `拒绝：${deny.name}` : "拒绝" };
}

export function askPermission(input: {
  messageId: string;
  title: string;
  detail: string;
  options: PermissionChoice[];
  emit: (event: ChatEvent) => void;
  signal: AbortSignal;
}): Promise<"allow" | "deny"> {
  const requestId = randomUUID();
  const labels = permissionLabels(input.options);
  input.emit({
    type: "permission",
    messageId: input.messageId,
    requestId,
    title: input.title,
    detail: input.detail.slice(0, 500),
    allowLabel: labels.allowLabel,
    denyLabel: labels.denyLabel,
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(requestId);
      resolve("deny");
    }, 180_000);
    const finish = (decision: "allow" | "deny") => {
      clearTimeout(timer);
      input.signal.removeEventListener("abort", onAbort);
      resolve(decision);
    };
    const onAbort = () => {
      clearTimeout(timer);
      pending.delete(requestId);
      reject(new DOMException("aborted", "AbortError"));
    };
    if (input.signal.aborted) {
      onAbort();
      return;
    }
    input.signal.addEventListener("abort", onAbort, { once: true });
    pending.set(requestId, { resolve: finish });
  });
}

export function decidePermission(requestId: string, decision: "allow" | "deny"): boolean {
  const item = pending.get(requestId);
  if (!item) return false;
  pending.delete(requestId);
  item.resolve(decision);
  return true;
}
