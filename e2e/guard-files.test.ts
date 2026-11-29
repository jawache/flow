// flow/e2e/guard-files.test.ts — the files `flow init` writes are the files `flow.noDeleteGuardrails` guards.
//
// Fast, and in e2e/ only because the fences let this folder reach the pack, the product's names and
// each harness's own constants at once, which no other folder may. The three harnesses flow.ts hands the
// product are named here, so what `flow init` asks of all three at once is proved here too.

import { describe, it, expect } from "vitest";
import { CONFIG_FILE, defaultHarnesses, harnessPrompt } from "../adapter/domain.ts";
import { claudeCode } from "../adapter/claude/claude.ts";
import { antigravity } from "../adapter/antigravity/antigravity.ts";
import { codex } from "../adapter/codex/codex.ts";
import { defineConfig, loadConfig, pack, type Ctx } from "../index.ts";
import { flow as flowPack } from "../packs/index.ts";

describe("the files flow writes", () => {
  // `flow.noDeleteGuardrails` names its files in the pack; init writes them under the adapter's own
  // names. A rename on one side alone would leave a file flow writes with no refusal behind it.
  it("are each one the flow pack refuses a commit to delete", async () => {
    const loaded = loadConfig(defineConfig([pack(flowPack)]));
    const entry = loaded.ok ? loaded.entries.find((e) => e.id === "flow.noDeleteGuardrails") : undefined;
    const check = (entry?.spec as { check: (ctx: Ctx) => Promise<{ ok: boolean }> }).check;
    const files = [CONFIG_FILE, ...[claudeCode, codex, antigravity].map((harness) => harness.registering.repoFile)];
    for (const file of files) {
      const verdict = await check({ staged: [], deleted: [file], ok: () => ({ ok: true }), fail: () => ({ ok: false }) } as unknown as Ctx);
      expect(verdict.ok, `${file} is deleted by a commit`).toBe(false);
    }
  });
});


describe("the three harnesses flow init is handed", () => {
  const harnesses = [claudeCode, codex, antigravity];
  const found = (marked: readonly string[]) => harnesses.map((harness) => ({ harness, marker: marked.includes(harness.id), program: false }));

  it("lists Antigravity CLI third in the prompt, selected and named by its hooks file when detected", () => {
    expect(harnessPrompt(found([]), [])).toEqual([
      "Which harnesses run agents in this repo?",
      "  [ ] Claude Code       not found",
      "  [ ] Codex             not found",
      "  [ ] Antigravity CLI   not found",
    ]);
    expect(harnessPrompt(found(["claude-code", "antigravity"]), ["claude-code", "antigravity"]).slice(1)).toEqual([
      "  [x] Claude Code       detected: .claude/",
      "  [ ] Codex             not found",
      "  [x] Antigravity CLI   detected: .agents/hooks.json",
    ]);
  });

  it("registers all three when it detects none, as a run outside a terminal does, and only the detected ones otherwise", () => {
    expect(defaultHarnesses(found([]))).toEqual(["claude-code", "codex", "antigravity"]);
    expect(defaultHarnesses(found(["antigravity"]))).toEqual(["antigravity"]);
  });
});
