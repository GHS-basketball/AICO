import { encodeGithubPath, parseGithubLocation, type GithubLocation } from "../lib/github-url";
import { classifySkillFiles, isInstructionFile, parseSkillMarkdown } from "../lib/skill";
import { ProviderError } from "../lib/errors";

const API = "https://api.github.com";

export type SkillPreview = {
  owner: string;
  repo: string;
  ref: string;
  path: string;
  name: string;
  description: string;
  files: Array<{ path: string; instruction: boolean }>;
};

type FetchImpl = typeof fetch;

export async function githubRequest(options: {
  path: string;
  token?: string;
  accept?: string;
  fetchImpl?: FetchImpl;
  signal?: AbortSignal;
}): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: options.accept || "application/vnd.github+json",
    "User-Agent": "AICO",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const response = await (options.fetchImpl ?? fetch)(`${API}${options.path}`, {
    headers,
    signal: options.signal,
  });
  return response;
}

export async function testGithub(token: string | undefined, fetchImpl?: FetchImpl): Promise<string> {
  const response = await githubRequest({
    path: token ? "/user" : "/rate_limit",
    token,
    fetchImpl,
  });
  if (response.status === 401) throw new ProviderError("GitHub 拒绝了这枚令牌。请检查是否仍然有效。");
  if (response.status === 403) throw new ProviderError("GitHub 限制了请求。公开仓库可以稍后再试，或保存一只只读令牌。");
  if (!response.ok) throw new ProviderError(`GitHub 接口返回 ${response.status}。`);
  return token ? "令牌可用。私有仓库需要 Contents: Read。" : "可以读取公开仓库。未登录时 GitHub 有频率限制。";
}

export async function discoverSkills(source: string, token: string | undefined, fetchImpl?: FetchImpl): Promise<SkillPreview[]> {
  const parsed = parseGithubLocation(source);
  if ("error" in parsed) throw new ProviderError(parsed.error);
  const ref = parsed.ref || (await defaultBranch(parsed, token, fetchImpl));
  const tree = await repositoryTree(parsed, ref, token, fetchImpl);
  const skillFiles = tree.filter((file) => file.endsWith("/SKILL.md") || file === "SKILL.md" || file.endsWith("SKILL.md"));
  const rooted = skillFiles.filter((file) => !parsed.path || file === `${parsed.path}/SKILL.md` || file.startsWith(`${parsed.path}/`));
  if (!rooted.length) throw new ProviderError("这里没有找到 SKILL.md。");
  if (rooted.length > 40) throw new ProviderError("技能太多。请粘贴更具体的目录链接。");

  const previews: SkillPreview[] = [];
  for (const file of rooted) {
    const dir = file.endsWith("/SKILL.md") ? file.slice(0, -"/SKILL.md".length) : file.slice(0, -"SKILL.md".length).replace(/\/$/, "");
    const markdown = await readFile(parsed, ref, file, token, fetchImpl);
    const front = parseSkillMarkdown(markdown);
    if ("error" in front) continue;
    const files = classifySkillFiles(dir, tree).slice(0, 80);
    previews.push({
      owner: parsed.owner,
      repo: parsed.repo,
      ref,
      path: dir,
      name: front.name,
      description: front.description,
      files,
    });
  }
  if (!previews.length) throw new ProviderError("找到了 SKILL.md，但说明头缺少 name 或 description。");
  return previews;
}

export async function downloadInstructionFiles(input: {
  owner: string;
  repo: string;
  ref: string;
  path: string;
  files: Array<{ path: string; instruction: boolean }>;
  token?: string;
  fetchImpl?: FetchImpl;
}): Promise<Array<{ path: string; text: string }>> {
  const selected = input.files.filter((file) => file.instruction && isInstructionFile(file.path)).slice(0, 30);
  const skillDoc = selected.some((file) => file.path === "SKILL.md") ? selected : [{ path: "SKILL.md", instruction: true }, ...selected];
  const saved: Array<{ path: string; text: string }> = [];
  for (const file of skillDoc) {
    if (!isInstructionFile(file.path)) continue;
    const remote = input.path ? `${input.path}/${file.path}` : file.path;
    const text = await readFile({ owner: input.owner, repo: input.repo }, input.ref, remote, input.token, input.fetchImpl);
    if (text.length > 200_000) continue;
    saved.push({ path: file.path, text });
  }
  if (!saved.some((file) => file.path === "SKILL.md")) throw new ProviderError("没有下载到 SKILL.md。");
  return saved;
}

async function defaultBranch(location: GithubLocation, token: string | undefined, fetchImpl?: FetchImpl): Promise<string> {
  const response = await githubRequest({
    path: `/repos/${encodeURIComponent(location.owner)}/${encodeURIComponent(location.repo)}`,
    token,
    fetchImpl,
  });
  if (response.status === 404) throw new ProviderError("找不到这个仓库。私有仓库需要在设置里保存 GitHub 只读令牌。");
  if (!response.ok) throw new ProviderError(`读取仓库失败（${response.status}）。`);
  const body = (await response.json()) as { default_branch?: string };
  if (!body.default_branch) throw new ProviderError("GitHub 没有返回默认分支。");
  return body.default_branch;
}

async function repositoryTree(location: GithubLocation, ref: string, token: string | undefined, fetchImpl?: FetchImpl): Promise<string[]> {
  const response = await githubRequest({
    path: `/repos/${encodeURIComponent(location.owner)}/${encodeURIComponent(location.repo)}/git/trees/${encodeURIComponent(ref)}?recursive=1`,
    token,
    fetchImpl,
  });
  if (response.status === 404) throw new ProviderError("找不到这个分支、标签或目录。");
  if (!response.ok) throw new ProviderError(`读取文件列表失败（${response.status}）。`);
  const body = (await response.json()) as { truncated?: boolean; tree?: Array<{ path?: string; type?: string }> };
  if (body.truncated) throw new ProviderError("仓库太大，文件列表不完整。请粘贴具体技能目录的链接。");
  return (body.tree || []).filter((item) => item.type === "blob" && item.path).map((item) => item.path as string);
}

async function readFile(location: Pick<GithubLocation, "owner" | "repo">, ref: string, filePath: string, token: string | undefined, fetchImpl?: FetchImpl): Promise<string> {
  const response = await githubRequest({
    path: `/repos/${encodeURIComponent(location.owner)}/${encodeURIComponent(location.repo)}/contents/${encodeGithubPath(filePath)}?ref=${encodeURIComponent(ref)}`,
    token,
    accept: "application/vnd.github.raw+json",
    fetchImpl,
  });
  if (!response.ok) throw new ProviderError(`读取 ${filePath} 失败（${response.status}）。`);
  return response.text();
}
