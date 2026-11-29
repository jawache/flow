// flow/adapter/antigravity/antigravity.test.ts — what `flow init` is told of Antigravity CLI.

import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { readRows } from "../../engine/state.ts";
import { runHook } from "../hook.ts";
import type { HookPayload } from "../harness.ts";
import { antigravity } from "./antigravity.ts";

describe("Antigravity CLI as a harness", () => {
  it("is chosen as `antigravity`, named for the prompt, found by its hooks file or `agy`, and needs nobody to trust a folder or approve a hook", () => {
    expect(antigravity.id).toBe("antigravity");
    expect(antigravity.name).toBe("Antigravity CLI");
    expect(antigravity.detect).toEqual({ marker: ".agents/hooks.json", program: "agy" });
    expect(antigravity.trustNote).toBeNull();
    expect(antigravity.noHookNote).toBeNull();
    expect(antigravity.events).toEqual(["session-start", "pre-tool-use", "post-tool-use", "pre-invocation", "stop"]);
  });
});

describe("a hook run over payloads `agy` sent", () => {
  const config = `import { breadcrumb, command, defineConfig, definePack, guardrail, pack, session, turnEnd } from ${JSON.stringify(new URL("../../index.ts", import.meta.url).pathname)};
const demo = definePack("demo", {
  hello: breadcrumb().at(session).text("Hello."),
  noTodo: guardrail().at(command).check((ctx) => (ctx.command?.includes("TODO") ? ctx.fail("TODO") : ctx.ok())).message("No TODOs.").test({ pass: ["echo ok"], block: ["echo TODO"] }),
  tidy: guardrail().at(turnEnd).check((ctx) => ctx.fail("untidy")).message("Tidy up before you stop.").test({ block: [{ actions: [] }] }),
});
export default defineConfig([pack(demo)]);
`;
  const sent = (repo: string, event: string, more: Record<string, unknown> = {}): HookPayload => ({
    conversationId: "c1",
    hookEventName: event,
    cwd: repo,
    transcriptPath: "/home/me/.gemini/antigravity-cli/brain/c1/.system_generated/logs/transcript_full.jsonl",
    ...more,
  });
  const shell = (line: string): Record<string, unknown> => ({ toolCall: { name: "run_command", args: { CommandLine: line } } });
  const withRepo = async (body: (repo: string) => Promise<void>): Promise<void> => {
    const repo = realpathSync(mkdtempSync(join(tmpdir(), "flow-agy-")));
    try {
      writeFileSync(join(repo, "flow.config.ts"), config);
      await body(repo);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  };

  it("shows the session breadcrumb, refuses a command and lets another run, and names antigravity in the log's first row", async () => {
    await withRepo(async (repo) => {
      const started = await runHook(antigravity, "session-start", sent(repo, "SessionStart"), repo);
      expect(JSON.parse(started.stdout).injectSteps[0].systemMessage.systemMessage).toContain("Hello.");
      const refused = await runHook(antigravity, "pre-tool-use", sent(repo, "PreToolUse", shell("echo TODO")), repo);
      expect(JSON.parse(refused.stdout)).toMatchObject({ decision: "deny", reason: expect.stringContaining("No TODOs.") });
      expect(refused.exitCode).toBe(0);
      const allowed = await runHook(antigravity, "pre-tool-use", sent(repo, "PreToolUse", shell("echo ok")), repo);
      expect(JSON.parse(allowed.stdout)).toEqual({ decision: "allow" });
      const [meta, ...rows] = readRows(repo, "c1");
      expect(meta).toMatchObject({ kind: "meta", harness: "antigravity", session: "c1" });
      expect(rows.map((row) => row.kind)).toEqual(expect.arrayContaining(["breadcrumb", "tool", "guardrail"]));
    });
  });

  it("holds a turn open once, and lets the next hand-back through though `agy` does not say it was held", async () => {
    await withRepo(async (repo) => {
      const first = await runHook(antigravity, "stop", sent(repo, "Stop", { continuationActive: false, executionNum: 0 }), repo);
      expect(JSON.parse(first.stdout)).toMatchObject({ decision: "continue", reason: expect.stringContaining("Tidy up before you stop.") });
      const second = await runHook(antigravity, "stop", sent(repo, "Stop", { continuationActive: false, executionNum: 1 }), repo);
      expect(second.stdout).toBe("");
      const third = await runHook(antigravity, "stop", sent(repo, "Stop", { continuationActive: false, executionNum: 2 }), repo);
      expect(JSON.parse(third.stdout).decision, "a later hand-back is held again").toBe("continue");
      expect(readFileSync(join(repo, ".flow", "log", "c1.jsonl"), "utf8")).toContain("guardrail");
    });
  });

  it("holds a turn open for a breadcrumb at turn-end, and lets the hand-back after it through", async () => {
    await withRepo(async (repo) => {
      writeFileSync(
        join(repo, "flow.config.ts"),
        config.replace(/  tidy: .*\n/, `  bye: breadcrumb().at(turnEnd).text("Say goodbye."),\n`),
      );
      const first = await runHook(antigravity, "stop", sent(repo, "Stop"), repo);
      expect(JSON.parse(first.stdout)).toMatchObject({ decision: "continue", reason: expect.stringContaining("Say goodbye.") });
      const second = await runHook(antigravity, "stop", sent(repo, "Stop"), repo);
      expect(second.stdout).toBe("");
    });
  });
});
