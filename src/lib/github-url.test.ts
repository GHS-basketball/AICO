import assert from "node:assert/strict";
import test from "node:test";
import { parseGithubLocation } from "./github-url";

test("parses owner/repo and official github tree or blob links", () => {
  assert.deepEqual(parseGithubLocation("openai/skills"), { owner: "openai", repo: "skills", path: "" });
  assert.deepEqual(parseGithubLocation("https://github.com/openai/skills.git"), { owner: "openai", repo: "skills", path: "" });
  assert.deepEqual(parseGithubLocation("https://github.com/acme/kit/tree/main/skills/demo"), {
    owner: "acme",
    repo: "kit",
    ref: "main",
    path: "skills/demo",
  });
  assert.deepEqual(parseGithubLocation("https://github.com/acme/kit/blob/v1.2.0/skills/demo/SKILL.md"), {
    owner: "acme",
    repo: "kit",
    ref: "v1.2.0",
    path: "skills/demo",
  });
});

test("rejects non-github and parent paths", () => {
  assert.ok("error" in parseGithubLocation("https://gitlab.com/acme/kit"));
  assert.ok("error" in parseGithubLocation("https://github.com/acme/kit/tree/main/../secrets"));
  assert.ok("error" in parseGithubLocation("javascript:alert(1)"));
});
