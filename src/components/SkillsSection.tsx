"use client";

import { useEffect, useState } from "react";
import type { SettingsResponse } from "@/lib/types";

type Preview = {
  owner: string;
  repo: string;
  ref: string;
  path: string;
  name: string;
  description: string;
  files: Array<{ path: string; instruction: boolean }>;
};

type Installed = {
  id: string;
  name: string;
  description: string;
  owner: string;
  repo: string;
  ref: string;
  sourcePath: string;
  enabled: boolean;
  files: string[];
};

export function SkillsSection(props: { settings: SettingsResponse; toast: (text: string) => void; onChanged: () => void }) {
  const github = props.settings.github;
  const [token, setToken] = useState("");
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState(false);
  const [previews, setPreviews] = useState<Preview[]>([]);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [installed, setInstalled] = useState<Installed[]>([]);

  useEffect(() => {
    void refresh();
  }, []);

  async function refresh() {
    const response = await fetch("/api/skills");
    if (!response.ok) return;
    const data = (await response.json()) as { skills: Installed[] };
    setInstalled(data.skills || []);
  }

  async function postSettings(body: Record<string, unknown>) {
    setBusy(true);
    try {
      const response = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as { error?: string; message?: string };
      if (!response.ok) {
        props.toast(data.error || "操作失败。");
        return;
      }
      props.onChanged();
      if (data.message) props.toast(data.message);
      setToken("");
    } catch {
      props.toast("无法连接本机服务。");
    } finally {
      setBusy(false);
    }
  }

  async function discover() {
    setBusy(true);
    try {
      const response = await fetch("/api/skills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "discover", source }),
      });
      const data = (await response.json()) as { error?: string; skills?: Preview[] };
      if (!response.ok) {
        props.toast(data.error || "没有找到技能。");
        setPreviews([]);
        return;
      }
      setPreviews(data.skills || []);
      const next: Record<string, boolean> = {};
      for (const skill of data.skills || []) next[keyOf(skill)] = true;
      setPicked(next);
    } catch {
      props.toast("无法连接本机服务。");
    } finally {
      setBusy(false);
    }
  }

  async function install() {
    const skills = previews.filter((skill) => picked[keyOf(skill)]);
    if (!skills.length) {
      props.toast("请先勾选要安装的技能。");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/skills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "install", skills }),
      });
      const data = (await response.json()) as { error?: string; installed?: string[] };
      if (!response.ok) {
        props.toast(data.error || "安装失败。");
        return;
      }
      props.toast(`已安装：${(data.installed || []).join("、") || "所选技能"}。只会保存说明文件，不会执行脚本。`);
      setPreviews([]);
      await refresh();
    } catch {
      props.toast("无法连接本机服务。");
    } finally {
      setBusy(false);
    }
  }

  async function mutate(body: Record<string, unknown>) {
    const response = await fetch("/api/skills", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await response.json()) as { error?: string };
    if (!response.ok) props.toast(data.error || "操作失败。");
    await refresh();
  }

  return (
    <section className="custom-block">
      <h3>技能</h3>
      <p>
        从 GitHub 下载带 SKILL.md 的技能。公开仓库不需要令牌。私有仓库或更高频率请用
        <a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noreferrer">细粒度个人访问令牌</a>
        ，权限只需 Contents: Read。令牌只存在这台电脑。
      </p>
      <p className="msg-error">技能是第三方内容。AICO 只保存说明文字，不会执行其中的脚本、命令或程序。</p>
      <p>
        状态：{github?.configured ? (github.source === "env" ? "使用环境变量" : "已保存令牌") : "未登录，只能读公开仓库"}
        {github?.masked ? ` · ${github.masked}` : ""}
      </p>
      {github?.source === "env" ? (
        <p className="mono">环境变量：GITHUB_TOKEN</p>
      ) : (
        <div className="key-row">
          <input
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="可选：粘贴 GitHub 令牌"
            value={token}
            onChange={(event) => setToken(event.target.value)}
          />
          <button className="btn" type="button" disabled={busy} onClick={() => void postSettings({ type: "save-github", token })}>
            保存
          </button>
        </div>
      )}
      <div className="person-actions">
        <button className="text" type="button" disabled={busy} onClick={() => void postSettings({ type: "test-github" })}>
          测试连接
        </button>
        {github?.source === "file" ? (
          <button className="text danger" type="button" disabled={busy} onClick={() => void postSettings({ type: "clear-github" })}>
            移除令牌
          </button>
        ) : null}
      </div>
      <label>
        仓库或目录
        <input
          value={source}
          placeholder="owner/repo 或 https://github.com/owner/repo/tree/main/skills/foo"
          onChange={(event) => setSource(event.target.value)}
        />
      </label>
      <div className="form-actions">
        <button className="btn" type="button" disabled={busy || !source.trim()} onClick={() => void discover()}>
          查找技能
        </button>
      </div>
      {previews.length > 0 ? (
        <div className="custom-list">
          {previews.map((skill) => (
            <article key={keyOf(skill)} className="provider-card">
              <label className="check">
                <input
                  type="checkbox"
                  checked={Boolean(picked[keyOf(skill)])}
                  onChange={(event) => setPicked({ ...picked, [keyOf(skill)]: event.target.checked })}
                />
                <strong>{skill.name}</strong>
              </label>
              <p>{skill.description}</p>
              <p className="mono">
                {skill.owner}/{skill.repo}@{skill.ref}
                {skill.path ? `/${skill.path}` : ""}
              </p>
              <ul>
                {skill.files.slice(0, 12).map((file) => (
                  <li key={file.path}>
                    {file.path}
                    {file.instruction ? "" : "（不保存、不执行）"}
                  </li>
                ))}
              </ul>
            </article>
          ))}
          <button className="btn" type="button" disabled={busy} onClick={() => void install()}>
            确认安装所选
          </button>
        </div>
      ) : null}
      <h3>已安装</h3>
      {installed.length === 0 ? <p className="empty-inline">还没有安装技能。没有技能时，聊天和演示助手照常可用。</p> : null}
      <div className="custom-list">
        {installed.map((skill) => (
          <article key={skill.id} className="provider-card">
            <div className="person-title">
              <strong>{skill.name}</strong>
              <span className={skill.enabled ? "pill ok" : "pill warn"}>{skill.enabled ? "已启用" : "已停用"}</span>
            </div>
            <p>{skill.description}</p>
            <p className="mono">
              {skill.owner}/{skill.repo}@{skill.ref}
              {skill.sourcePath ? `/${skill.sourcePath}` : ""}
            </p>
            <div className="person-actions">
              <button className="text" type="button" onClick={() => void mutate({ type: "set-enabled", id: skill.id, enabled: !skill.enabled })}>
                {skill.enabled ? "停用" : "启用"}
              </button>
              <button className="text danger" type="button" onClick={() => void mutate({ type: "delete", id: skill.id })}>
                删除
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function keyOf(skill: Preview): string {
  return `${skill.owner}/${skill.repo}@${skill.ref}:${skill.path}`;
}
