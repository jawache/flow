// flow/adapter/antigravity/antigravity.test.ts — what `flow init` is told of Antigravity CLI.

import { describe, it, expect } from "vitest";
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { readRows } from "../../engine/state.ts";
import { runHook } from "../hook.ts";
import type { HookPayload } from "../harness.ts";
import type { Harness } from "../harness.ts";
import type { HookEvent } from "../domain.ts";
import { antigravity } from "./antigravity.ts";
import { readStore, readTranscript } from "./store.ts";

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

describe("breadcrumbs after a tool call, under `agy`", () => {
  const config = `import { breadcrumb, command, defineConfig, definePack, fileChange, pack, session } from ${JSON.stringify(new URL("../../index.ts", import.meta.url).pathname)};
const demo = definePack("demo", {
  hello: breadcrumb().at(session).text("Hello."),
  area: breadcrumb().at(fileChange).on("src/**").text("src is the product."),
  history: breadcrumb().at(command).on("git log*").text("The journal owns the past."),
});
export default defineConfig([pack(demo)]);
`;
  const fixtures = (name: string): string => new URL(`../../__fixtures__/${name}`, import.meta.url).pathname;
  const withRepo = async (body: (repo: string, transcript: string) => Promise<void>): Promise<void> => {
    const repo = realpathSync(mkdtempSync(join(tmpdir(), "flow-agy-")));
    try {
      writeFileSync(join(repo, "flow.config.ts"), config);
      for (const args of [["init", "-q"], ["add", "."], ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]]) execFileSync("git", args, { cwd: repo });
      mkdirSync(join(repo, "src"));
      await body(repo, join(repo, "transcript_full.jsonl"));
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  };
  const sent = (repo: string, transcript: string, event: string, more: Record<string, unknown> = {}): HookPayload => ({ conversationId: "c1", hookEventName: event, cwd: repo, transcriptPath: transcript, ...more });
  const said = (stdout: string): string => (stdout === "" ? "" : JSON.parse(stdout).injectSteps?.[0]?.systemMessage?.systemMessage ?? "");
  const shell = (line: string): Record<string, unknown> => ({ toolCall: { name: "run_command", args: { CommandLine: line } } });
  const write = (path: string): Record<string, unknown> => ({ toolCall: { name: "write_file", args: { Path: path, Content: "x" } } });

  it("shows a file-change breadcrumb before the next model request, once, and not with the tool's own hook", async () => {
    await withRepo(async (repo, transcript) => {
      copyFileSync(fixtures("agy-transcript.jsonl"), transcript);
      await runHook(antigravity, "session-start", sent(repo, transcript, "SessionStart"), repo);
      const file = join(repo, "src/a.ts");
      writeFileSync(file, "x");
      const after = await runHook(antigravity, "post-tool-use", sent(repo, transcript, "PostToolUse", write(file)), repo);
      expect(after.stdout, "a note at PostToolUse is not shown to the model").toBe("");
      expect(said((await runHook(antigravity, "pre-invocation", sent(repo, transcript, "PreInvocation"), repo)).stdout)).toContain("src is the product.");
      expect((await runHook(antigravity, "pre-invocation", sent(repo, transcript, "PreInvocation"), repo)).stdout, "shown once").toBe("");
      expect(readRows(repo, "c1").filter((row) => row.kind === "breadcrumb" && row["moment"] === "file-change")).toHaveLength(1);
    });
  });

  it("shows a command breadcrumb before the next model request, not with the command's own hook", async () => {
    await withRepo(async (repo, transcript) => {
      copyFileSync(fixtures("agy-transcript.jsonl"), transcript);
      const before = await runHook(antigravity, "pre-tool-use", sent(repo, transcript, "PreToolUse", shell("git log --oneline")), repo);
      expect(JSON.parse(before.stdout)).toEqual({ decision: "allow" });
      expect(said((await runHook(antigravity, "pre-invocation", sent(repo, transcript, "PreInvocation"), repo)).stdout)).toContain("The journal owns the past.");
    });
  });

  it("shows the session breadcrumb again at the model request after a compaction, once for the transcript's checkpoint, and logs it", async () => {
    await withRepo(async (repo, transcript) => {
      copyFileSync(fixtures("agy-transcript.jsonl"), transcript);
      await runHook(antigravity, "session-start", sent(repo, transcript, "SessionStart"), repo);
      expect((await runHook(antigravity, "pre-invocation", sent(repo, transcript, "PreInvocation"), repo)).stdout, "nothing was compacted").toBe("");
      copyFileSync(fixtures("agy-compaction.jsonl"), transcript);
      expect(said((await runHook(antigravity, "pre-invocation", sent(repo, transcript, "PreInvocation"), repo)).stdout)).toContain("Hello.");
      expect((await runHook(antigravity, "pre-invocation", sent(repo, transcript, "PreInvocation"), repo)).stdout, "the same checkpoint is not a second compaction").toBe("");
      const rows = readRows(repo, "c1");
      expect(rows.filter((row) => row.kind === "compaction")).toHaveLength(1);
      expect(rows.filter((row) => row.kind === "breadcrumb" && row["moment"] === "session")).toHaveLength(2);
    });
  });

  it("reads the turn from the transcript, so a turn-end rule sees what the agent ran and wrote", async () => {
    await withRepo(async (repo, transcript) => {
      copyFileSync(fixtures("agy-transcript.jsonl"), transcript);
      writeFileSync(join(repo, "flow.config.ts"), config.replace("history:", `quiet: guardrail().at(turnEnd).check((ctx) => ((ctx.turn ?? []).some((a) => a.did === "run" && a.command === "echo crashed") ? ctx.fail("ran it") : ctx.ok())).message("It ran.").test({ pass: [{ actions: [] }], block: [{ actions: [{ did: "run", command: "echo crashed" }] }] }),\n  history:`).replace("command, defineConfig", "command, defineConfig, guardrail, turnEnd"));
      const held = await runHook(antigravity, "stop", sent(repo, transcript, "Stop"), repo);
      expect(JSON.parse(held.stdout)).toMatchObject({ decision: "continue", reason: expect.stringContaining("It ran.") });
    });
  });

  it("shows the load error before the next model request, once for each tool call, while the config will not load", async () => {
    await withRepo(async (repo, transcript) => {
      copyFileSync(fixtures("agy-transcript.jsonl"), transcript);
      writeFileSync(join(repo, "flow.config.ts"), "export default {{{\n");
      const ran = await runHook(antigravity, "pre-tool-use", sent(repo, transcript, "PreToolUse", shell("echo hi")), repo);
      expect(said(ran.stdout), "not with the call's own hook").toBe("");
      expect(said((await runHook(antigravity, "pre-invocation", sent(repo, transcript, "PreInvocation"), repo)).stdout)).toContain("flow is OFF");
      expect((await runHook(antigravity, "pre-invocation", sent(repo, transcript, "PreInvocation"), repo)).stdout, "once").toBe("");
      await runHook(antigravity, "post-tool-use", sent(repo, transcript, "PostToolUse", write(join(repo, "src/a.ts"))), repo);
      expect(said((await runHook(antigravity, "pre-invocation", sent(repo, transcript, "PreInvocation"), repo)).stdout), "again for the next call").toContain("flow is OFF");
    });
  });
});

describe("who is acting, under `agy`", () => {
  const config = `import { breadcrumb, command, defineCategory, defineConfig, definePack, pack, session, spawnedAs, turnEnd } from ${JSON.stringify(new URL("../../index.ts", import.meta.url).pathname)};
const builder = defineCategory("builder", spawnedAs({ types: ["builder"] }));
const reviewer = defineCategory("reviewer", spawnedAs({ types: ["reviewer"] }));
const demo = definePack("demo", {
  forBuilder: breadcrumb().at(session).for(builder).text("For the builder."),
  bye: breadcrumb().at(turnEnd).for(builder).text("Builder, sign off."),
  forReviewer: breadcrumb().at(session).for(reviewer).text("For the reviewer."),
  history: breadcrumb().at(command).on("git log*").text("The journal owns the past."),
  seeYou: breadcrumb().at(turnEnd).text("See you."),
});
export default defineConfig([pack(demo)]);
`;
  const said = (stdout: string): string => (stdout === "" ? "" : JSON.parse(stdout).injectSteps?.[0]?.systemMessage?.systemMessage ?? "");
  const withRepo = async (body: (repo: string, brain: string) => Promise<void>): Promise<void> => {
    const repo = realpathSync(mkdtempSync(join(tmpdir(), "flow-agy-")));
    const brain = join(repo, ".brain");
    try {
      writeFileSync(join(repo, "flow.config.ts"), config);
      mkdirSync(join(brain, "parent", ".system_generated", "subagents"), { recursive: true });
      mkdirSync(join(brain, "other"), { recursive: true });
      await body(repo, brain);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  };
  const record = (brain: string, sub: string, type: string): void => { writeFileSync(join(brain, "parent", ".system_generated", "subagents", `${sub}.json`), JSON.stringify({ conversationId: sub, subagentDescriptor: { typeName: type } })); };
  const sent = (repo: string, brain: string, conversation: string, event: string): HookPayload => ({ conversationId: conversation, hookEventName: event, cwd: repo, artifactDirectoryPath: join(brain, conversation), transcriptPath: join(brain, conversation, "t.jsonl") });
  const startedAs = (type: string | null): Harness => ({ ...antigravity, startedAs: () => type });

  it("writes a subagent's rows in its parent's session log, with its conversation id as `agent` and its type as `agentType`", async () => {
    await withRepo(async (repo, brain) => {
      record(brain, "sub-r", "reviewer");
      await runHook(startedAs("builder"), "session-start", sent(repo, brain, "parent", "SessionStart"), repo);
      await runHook(startedAs(null), "session-start", sent(repo, brain, "sub-r", "SessionStart"), repo);
      const [meta, ...rows] = readRows(repo, "parent");
      expect(meta).toMatchObject({ kind: "meta", session: "parent" });
      expect(rows.filter((row) => row["agent"] === "sub-r").map((row) => row["agentType"])).toEqual(expect.arrayContaining(["reviewer"]));
      expect(rows.filter((row) => row["agent"] === "sub-r").every((row) => row["agentType"] === "reviewer")).toBe(true);
      expect(rows.filter((row) => row["agent"] === "main").length, "the session's rows stay its own").toBeGreaterThan(0);
      expect(readRows(repo, "sub-r"), "no log of its own").toEqual([]);
    });
  });

  it("keeps a subagent's held note and held turn its own, and its parent's the parent's", async () => {
    await withRepo(async (repo, brain) => {
      record(brain, "sub-r", "reviewer");
      const shell = { toolCall: { name: "run_command", args: { CommandLine: "git log --oneline" } } };
      const hook = async (conversation: string, event: string, name: HookEvent, more: Record<string, unknown> = {}): Promise<string> =>
        (await runHook(startedAs(null), name, { ...sent(repo, brain, conversation, event), ...more }, repo)).stdout;
      await hook("sub-r", "PreToolUse", "pre-tool-use", shell);
      expect(said(await hook("parent", "PreInvocation", "pre-invocation")), "the subagent's note is not the parent's").toBe("");
      expect(said(await hook("sub-r", "PreInvocation", "pre-invocation"))).toContain("The journal owns the past.");
      expect(JSON.parse(await hook("sub-r", "Stop", "stop")), "the subagent's turn is held").toMatchObject({ decision: "continue" });
      expect(JSON.parse(await hook("parent", "Stop", "stop")), "its being held did not let the parent's hand-back through").toMatchObject({ decision: "continue" });
      expect(await hook("sub-r", "Stop", "stop"), "its next hand-back is let through").toBe("");
    });
  });

  it("asks for the session's type once, and keeps it for the session's later hooks", async () => {
    await withRepo(async (repo, brain) => {
      let asked = 0;
      const once: Harness = { ...antigravity, startedAs: () => (++asked === 1 ? "builder" : null) };
      expect(said((await runHook(once, "session-start", sent(repo, brain, "parent", "SessionStart"), repo)).stdout)).toContain("For the builder.");
      expect(JSON.parse((await runHook(once, "stop", sent(repo, brain, "parent", "Stop"), repo)).stdout)).toMatchObject({ decision: "continue", reason: expect.stringContaining("Builder, sign off.") });
      expect(asked, "the second hook did not ask").toBe(1);
    });
  });
});

describe("the store of conversations, read from a folder", () => {
  /** A home with a `brain/` of three conversations (a session, the subagent it started, and another repo's), and a repo with a session log for the first. */
  const withBrain = (body: (home: string, repo: string) => void): void => {
    const home = realpathSync(mkdtempSync(join(tmpdir(), "flow-agy-home-")));
    const repo = realpathSync(mkdtempSync(join(tmpdir(), "flow-agy-repo-")));
    try {
      const brain = join(home, ".gemini", "antigravity-cli", "brain");
      for (const id of ["mine", "kid", "other"]) {
        mkdirSync(join(brain, id, ".system_generated", "logs"), { recursive: true });
        writeFileSync(join(brain, id, ".system_generated", "logs", "transcript_full.jsonl"), `{"step_index":0,"type":"USER_INPUT","content":"from ${id}","created_at":"2026-11-29T01:00:00Z"}\n`);
      }
      mkdirSync(join(brain, "mine", ".system_generated", "subagents"), { recursive: true });
      writeFileSync(join(brain, "mine", ".system_generated", "subagents", "kid.json"), JSON.stringify({ conversationId: "kid", subagentDescriptor: { typeName: "reviewer", role: "Reviewer" } }));
      mkdirSync(join(repo, ".flow", "log"), { recursive: true });
      writeFileSync(join(repo, ".flow", "log", "mine.jsonl"), "");
      body(home, repo);
    } finally {
      rmSync(home, { recursive: true, force: true });
      rmSync(repo, { recursive: true, force: true });
    }
  };

  it("holds the conversations this repo has a session log of, a subagent's among its parent's, and another repo's none", () => {
    withBrain((home, repo) => {
      const store = readStore(repo, home);
      expect(store.exists).toBe(true);
      expect(store.dir).toBe(join(home, ".gemini", "antigravity-cli", "brain"));
      expect(store.transcripts.map((held) => [held.ref.session, held.ref.agent])).toEqual([["mine", "kid"], ["mine", null]]);
      const [kid] = store.transcripts;
      expect(readTranscript(store.dir, kid as (typeof store.transcripts)[number])).toEqual({
        jsonl: expect.stringContaining("from kid"),
        meta: { agentType: "reviewer", description: "Reviewer", toolUseId: "kid", model: null, spawnDepth: null },
      });
    });
  });

  it("reads every conversation of a copy kept elsewhere, and says plainly that a folder that is not there is not", () => {
    withBrain((home, repo) => {
      const copy = join(home, ".gemini", "antigravity-cli", "brain");
      expect(readStore(repo, undefined, copy).transcripts.map((held) => held.ref.session).sort()).toEqual(["mine", "mine", "other"]);
      expect(readStore(repo, join(home, "nowhere"))).toEqual({ dir: join(home, "nowhere", ".gemini", "antigravity-cli", "brain"), exists: false, transcripts: [], ignored: [] });
    });
  });
});
