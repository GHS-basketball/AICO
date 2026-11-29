import fs from "node:fs/promises";
import path from "node:path";
import { PRESET_PROMPTS, type StudioAgent, type StudioState } from "../lib/orchestrator";

export type StudioDb = {
  agents: StudioAgent[];
  topics: StudioState[];
};

const COLORS = ["#0b6b57", "#9f2330", "#1d4ed8", "#7c3aed"];

export function seedAgents(): StudioAgent[] {
  return (["modeling", "programmer", "reviewer", "explainer"] as const).map((preset, index) => {
    const info = PRESET_PROMPTS[preset];
    return {
      id: `preset-${preset}`,
      name: info.name,
      color: COLORS[index] || "#0b6b57",
      systemPrompt: info.prompt,
      provider: "demo",
      model: "demo",
      temperature: 0.4,
      maxTokens: 800,
      tags: info.tags,
      budgetPerTopic: 4,
      preset,
    };
  });
}

export function emptyStudio(): StudioDb {
  return { agents: seedAgents(), topics: [] };
}

function studioFile(): string {
  const dir = process.env.AICO_DATA_DIR || path.join(process.cwd(), "data");
  return path.join(dir, "studio.json");
}

export async function loadStudio(): Promise<StudioDb> {
  try {
    const raw = await fs.readFile(studioFile(), "utf8");
    const parsed = JSON.parse(raw) as StudioDb;
    if (!Array.isArray(parsed.agents) || !Array.isArray(parsed.topics)) throw new Error("协作数据格式不对。");
    return parsed;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return emptyStudio();
    throw error;
  }
}

export async function saveStudio(db: StudioDb): Promise<void> {
  const file = studioFile();
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(db, null, 2), { mode: 0o600 });
  await fs.rename(tmp, file);
}
