const PUNCTUATION = /[\s，。！？、,.!?:：;；@（）()「」【】"'“”]/;

export type Mentionable = { id: string; name: string };

/**
 * 找出文本里 @到的参与者。中文名字后面可以不空格（@小策帮我看看）。
 * 英文名字必须停在边界上，避免 @Review 误匹配 @Reviewer。
 * 较长的名字优先，避免 @小策 吃掉 @小策划。
 */
export function findMentions(text: string, participants: Mentionable[]): string[] {
  const sorted = [...participants]
    .filter((item) => item.name.trim())
    .sort((a, b) => b.name.trim().length - a.name.trim().length);
  const ids: string[] = [];
  const occupied: Array<[number, number]> = [];

  const overlaps = (start: number, end: number) => occupied.some(([s, e]) => start < e && end > s);

  for (const participant of sorted) {
    const name = participant.name.trim();
    const needle = `@${name}`;
    const asciiName = /^[\x00-\x7F]+$/.test(name);
    let from = 0;
    while (from < text.length) {
      const index = text.indexOf(needle, from);
      if (index < 0) break;
      const end = index + needle.length;
      const next = text[end];
      const boundary =
        next === undefined || PUNCTUATION.test(next) || (!asciiName && !/[A-Za-z0-9_-]/.test(next));
      if (boundary && !overlaps(index, end)) {
        occupied.push([index, end]);
        if (!ids.includes(participant.id)) ids.push(participant.id);
      }
      from = end;
    }
  }

  return ids;
}

/** 把 @名字 写进输入框。若光标处正在输入一个未完成的 @，则补全它；否则追加。 */
export function insertMentionText(current: string, name: string): string {
  if (/(^|\s)@[^\s@]*$/.test(current)) {
    return current.replace(/(^|\s)@[^\s@]*$/, (full) => {
      const lead = full.startsWith("@") ? "" : full[0];
      return `${lead}@${name} `;
    });
  }
  const spacer = current.length === 0 || /\s$/.test(current) ? "" : " ";
  return `${current}${spacer}@${name} `;
}
