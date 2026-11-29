export type GithubLocation = {
  owner: string;
  repo: string;
  ref?: string;
  path: string;
};

const NAME = /^[A-Za-z0-9_.-]+$/;

/** 解析 owner/repo，或 github.com 的仓库、tree、blob 链接。只接受 github.com。 */
export function parseGithubLocation(input: string): GithubLocation | { error: string } {
  const raw = input.trim();
  if (!raw) return { error: "请粘贴 GitHub 仓库或目录地址。" };
  if (/[\r\n]/.test(raw) || raw.length > 500) return { error: "地址太长或格式不对。" };
  if (raw.split("/").some((segment) => segment === ".." || segment === ".")) {
    return { error: "路径不能包含 .. 。" };
  }

  const short = raw.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?$/);
  if (short) {
    return { owner: short[1], repo: short[2], path: "" };
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { error: "这不是 GitHub 地址。公开仓库可以写 owner/repo，也可以粘贴 github.com 链接。" };
  }
  if (url.protocol !== "https:" || url.hostname !== "github.com") {
    return { error: "只接受 https://github.com 上的官方仓库地址。" };
  }

  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (parts.length < 2 || !NAME.test(parts[0]) || !NAME.test(parts[1].replace(/\.git$/, ""))) {
    return { error: "链接里没有仓库名。" };
  }
  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/, "");
  if (parts.length === 2) return { owner, repo, path: "" };

  const kind = parts[2];
  if (kind !== "tree" && kind !== "blob") {
    return { error: "请使用仓库首页，或 tree / blob 链接。" };
  }
  if (!parts[3]) return { error: "链接里没有分支或标签。" };
  const rest = parts.slice(4);
  let path = rest.join("/");
  if (kind === "blob" && path.endsWith("/SKILL.md")) path = path.slice(0, -"/SKILL.md".length);
  else if (kind === "blob" && path.endsWith("SKILL.md")) path = path.slice(0, -"SKILL.md".length).replace(/\/$/, "");
  if (path.split("/").some((segment) => segment === ".." || segment === ".")) {
    return { error: "路径不能包含 .. 。" };
  }
  return { owner, repo, ref: parts[3], path };
}

export function encodeGithubPath(filePath: string): string {
  return filePath
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}
