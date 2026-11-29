// flow/adapter/antigravity/domain.test.ts — the Antigravity CLI dialect, proved as decisions.
//
// A payload is an object and a hooks file is JSON, so every claim here is a function of its arguments. The
// shape of `.agents/hooks.json` is the one `agy` 1.5.19 loaded in the probe of flow-38
// (`.work/flow-38/artifacts/spike/hooks.json`): hooks by name, a flat command under four events and a
// matcher with its commands under the other two.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import type { HookPayload } from "../harness.ts";
import { refused, sessionFactsFrom, type Answer } from "../domain.ts";
import { spawnedAs } from "../../index.ts";
import { HOST_SURFACE, REPO_HOOKS, claimsPayload, brainOf, classifyStore, compactionsIn, editedFile, hookCommand, hooksFile, parseEvents, psLine, readPayload, replyOf, requestsOf, spawnMeta, spawnsOf, startedAs, subagentOf, subagentRecordPath, tokensFromTranscript, transcriptHead, turnActions, walksOn } from "./domain.ts";

/** Payloads `agy` 1.5.19 gave a hook in the probe of flow-38: a `SessionStart`, a `PreToolUse` of `run_command` and of `read_file`, and the two `Stop`s around a held turn. */
const [started, ranCommand, readFile, firstStop, secondStop] = readFileSync(new URL("../../__fixtures__/agy-payloads.jsonl", import.meta.url), "utf8")
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line) as HookPayload);

const subagentRecord = readFileSync(new URL("../../__fixtures__/agy-subagent-record.json", import.meta.url), "utf8");

const { registrations, hooks: costs, registeredEvents, staleRegistrations, bareRegistrations, withRegistrations, withoutRegistrations } = hooksFile;

const events = ["SessionStart", "PreToolUse", "PostToolUse", "PreInvocation", "Stop"];
const words = ["session-start", "pre-tool-use", "post-tool-use", "pre-invocation", "stop"] as const;

/** A file as `flow init` writes it into a repo that has none. */
const written = (): Record<string, Record<string, unknown[]>> => withRegistrations(undefined).settings as Record<string, Record<string, unknown[]>>;

describe("which payloads are Antigravity CLI's", () => {
  it("claims a payload that names its conversation, and leaves the rest to the harnesses before it", () => {
    expect(claimsPayload({ conversationId: "c1", hookEventName: "PreToolUse", toolCall: { name: "run_command" } })).toBe(true);
    expect(claimsPayload({ session_id: "s", tool_name: "Bash" })).toBe(false);
    expect(claimsPayload({ conversationId: "" })).toBe(false);
  });
});

describe("the hooks flow registers in .agents/hooks.json", () => {
  it("is five hooks, in the docs' order, each running its own event through the repo git finds", () => {
    expect(REPO_HOOKS).toBe(".agents/hooks.json");
    expect(registrations.map((r) => r.event)).toEqual(events);
    expect(registrations.map((r) => r.matcher)).toEqual([undefined, "run_command", "*", undefined, undefined]);
    expect(hookCommand("pre-invocation")).toBe(
      'f="$(git rev-parse --show-toplevel)/node_modules/@jawache/flow/dist/flow.mjs"; [ -f "$f" ] && exec node "$f" hook pre-invocation; exec flow hook pre-invocation',
    );
    expect(registrations.map((r) => r.command)).toEqual(words.map((word) => hookCommand(word)));
  });

  it("says what goes unjudged without each one, and guards the files that steer Antigravity CLI", () => {
    expect(costs.map((cost) => cost.event)).toEqual(events);
    for (const cost of costs) expect(cost.unregistered, cost.event).not.toBe("");
    expect(HOST_SURFACE).toEqual([".agents/hooks.json", ".agents/agents/**"]);
  });
});

describe("writing the hooks file", () => {
  it("writes one hook named flow, a command alone under the four events that take one and a matcher with its commands under the other two", () => {
    const file = written();
    expect(Object.keys(file)).toEqual(["flow"]);
    expect(file["flow"]).toEqual({
      SessionStart: [{ type: "command", command: hookCommand("session-start") }],
      PreToolUse: [{ matcher: "run_command", hooks: [{ type: "command", command: hookCommand("pre-tool-use") }] }],
      PostToolUse: [{ matcher: "*", hooks: [{ type: "command", command: hookCommand("post-tool-use") }] }],
      PreInvocation: [{ type: "command", command: hookCommand("pre-invocation") }],
      Stop: [{ type: "command", command: hookCommand("stop") }],
    });
    expect(withRegistrations(undefined).changed).toEqual(events);
  });

  it("has nothing to add the second time, and the file it hands back is the one it was given", () => {
    const file = written();
    const again = withRegistrations(file);
    expect(again.changed).toEqual([]);
    expect(again.settings).toBe(file);
    expect(registeredEvents(file)).toEqual(events);
    expect(staleRegistrations(file)).toEqual([]);
    expect(bareRegistrations(file)).toEqual([]);
  });

  it("keeps every other hook and key of the file as it was, whatever shape the entry is in", () => {
    const theirs = {
      lint: { PostToolUse: [{ matcher: "run_command", hooks: [{ command: "./lint.sh", timeout: 10 }] }], SessionStart: [{ type: "command", command: "./init.sh" }] },
      gate: { enabled: false, PreToolUse: [{ matcher: "run_command", hooks: [{ command: "./check.sh" }] }] },
      note: "kept",
    };
    const result = withRegistrations(theirs).settings as typeof theirs & { flow: unknown };
    expect(result.lint).toBe(theirs.lint);
    expect(result.gate).toBe(theirs.gate);
    expect(result.note).toBe("kept");
    expect(Object.keys(result)).toEqual(["lint", "gate", "note", "flow"]);
    expect(theirs, "the file it was given is not changed").not.toHaveProperty("flow");
  });

  it("adds only what flow's own hook lacks, and leaves the other commands of its events beside it", () => {
    const file = written();
    const flow = file["flow"] as Record<string, unknown[]>;
    delete flow["Stop"];
    flow["SessionStart"]?.push({ type: "command", command: "./mine.sh" });
    const added = withRegistrations(file);
    expect(added.changed).toEqual(["Stop"]);
    const after = (added.settings as typeof file)["flow"] as Record<string, unknown[]>;
    expect(after["SessionStart"]).toEqual([{ type: "command", command: hookCommand("session-start") }, { type: "command", command: "./mine.sh" }]);
    expect(after["Stop"]).toEqual([{ type: "command", command: hookCommand("stop") }]);
  });

  it("finds a hook whose matcher is not today's stale, rewrites it in place, and finds a bare `flow hook` command", () => {
    const old = { flow: { PreToolUse: [{ matcher: "*", hooks: [{ type: "command", command: hookCommand("pre-tool-use") }] }], Stop: [{ type: "command", command: "flow hook stop" }] } };
    expect(staleRegistrations(old)).toEqual(["PreToolUse"]);
    expect(bareRegistrations(old)).toEqual(["Stop"]);
    const fixed = withRegistrations(old);
    expect(fixed.changed).toEqual(["SessionStart", "PreToolUse (matcher brought up to date)", "PostToolUse", "PreInvocation", "Stop (now runs the flow in node_modules/@jawache/flow first)"]);
    const flow = (fixed.settings as typeof old)["flow"] as Record<string, unknown[]>;
    expect(flow["PreToolUse"]).toEqual([{ matcher: "run_command", hooks: [{ type: "command", command: hookCommand("pre-tool-use") }] }]);
    expect(flow["Stop"], "a flat event stays flat").toEqual([{ type: "command", command: hookCommand("stop") }]);
  });
});

describe("taking flow out of the hooks file", () => {
  it("leaves no command of flow's, and no hook of flow's own", () => {
    const taken = withoutRegistrations(written());
    expect(taken.removed).toEqual(events);
    expect(taken.settings).toEqual({});
  });

  it("keeps every other command, hook and key, beside flow's own commands in a shared event", () => {
    const file = written();
    const flow = file["flow"] as Record<string, unknown[]>;
    flow["Stop"]?.push({ type: "command", command: "./mine.sh" });
    const theirs = { lint: { PostToolUse: [{ matcher: "run_command", hooks: [{ command: "./lint.sh" }] }] }, note: 1 };
    const taken = withoutRegistrations({ ...theirs, ...file });
    expect(taken.settings).toEqual({ ...theirs, flow: { Stop: [{ type: "command", command: "./mine.sh" }] } });
  });

  it("finds flow's commands in a hook of another name, and keeps the hook's other keys", () => {
    const moved = { mine: { enabled: true, PreToolUse: [{ matcher: "run_command", hooks: [{ type: "command", command: hookCommand("pre-tool-use") }, { command: "./check.sh" }] }] } };
    const taken = withoutRegistrations(moved);
    expect(taken.removed).toEqual(["PreToolUse"]);
    expect(taken.settings).toEqual({ mine: { enabled: true, PreToolUse: [{ matcher: "run_command", hooks: [{ command: "./check.sh" }] }] } });
  });

  it("removes nothing from a file that holds none of flow's, and hands the file back", () => {
    const file = { lint: { Stop: [{ type: "command", command: "./lint.sh" }] } };
    expect(withoutRegistrations(file)).toEqual({ settings: file, removed: [] });
    expect(withoutRegistrations({}).removed).toEqual([]);
  });
});

describe("a payload as the shared run reads it", () => {
  it("names the conversation, the transcript, the folder and the shell line, and keeps what else was sent", () => {
    const read = readPayload(ranCommand as HookPayload);
    expect(read.session_id).toBe(ranCommand?.["conversationId"]);
    expect(read.transcript_path).toBe(ranCommand?.["transcriptPath"]);
    expect(read.cwd).toBe(ranCommand?.["cwd"]);
    expect(read.tool_name).toBe("Bash");
    expect(read.tool_input?.["command"]).toBe("echo forbidden");
    expect(read["conversationId"]).toBe(ranCommand?.["conversationId"]);
  });

  it("calls a tool that is not the shell by its own name, with its arguments and the file it names as `file_path`", () => {
    const read = readPayload(readFile as HookPayload);
    const args = (readFile?.["toolCall"] as { args: { Path: string } }).args;
    expect(read.tool_name).toBe("read_file");
    expect(read.tool_input).toEqual({ ...args, file_path: args.Path });
  });

  it("names no tool at a start or a hand-back", () => {
    for (const payload of [started, firstStop, secondStop]) expect(readPayload(payload as HookPayload).tool_name).toBeUndefined();
  });
});

describe("what the run answered, in Antigravity CLI's words", () => {
  const refusal: Answer = { refused: [{ moment: "command", block: { do: "block", entry: "demo.noForce", message: "Never force-push.", subject: "git push --force", detail: "--force" } }], shown: [] };
  const reason = refused(refusal.refused)?.stderr.trim() ?? "";
  const text = "# breadcrumb: demo.hello (session)\nHello.";
  const note: Answer = { refused: [], shown: [{ entry: "demo.hello", cause: "session", moment: "session", body: "Hello." }] };
  const nothing: Answer = { refused: [], shown: [] };

  it("refuses a command with `decision: deny` and the message as the reason, and exits 0", () => {
    const said = replyOf("pre-tool-use", refusal);
    expect(JSON.parse(said.stdout)).toEqual({ decision: "deny", reason });
    expect(reason).toContain("Never force-push.");
    expect(said.exitCode).toBe(0);
    expect(said.stderr).toBe("");
  });

  it("lets a command run with `decision: allow`, since `{}` would refuse it", () => {
    expect(JSON.parse(replyOf("pre-tool-use", nothing).stdout)).toEqual({ decision: "allow" });
  });

  it("shows a breadcrumb as `injectSteps` holding a `systemMessage`", () => {
    expect(JSON.parse(replyOf("session-start", note).stdout)).toEqual({ injectSteps: [{ systemMessage: { systemMessage: text } }] });
    expect(JSON.parse(replyOf("pre-tool-use", note).stdout)).toEqual({ decision: "allow", injectSteps: [{ systemMessage: { systemMessage: text } }] });
  });

  it("holds a turn open with `decision: continue`: the guardrail's message, then the breadcrumb beside it, or the breadcrumb alone", () => {
    expect(JSON.parse(replyOf("stop", refusal).stdout)).toEqual({ decision: "continue", reason });
    expect(JSON.parse(replyOf("stop", { ...refusal, shown: note.shown }).stdout)).toEqual({ decision: "continue", reason: `${reason}\n\n${text}` });
    expect(JSON.parse(replyOf("stop", note).stdout)).toEqual({ decision: "continue", reason: text });
  });

  it("says nothing where there is nothing to say", () => {
    for (const hook of ["stop", "session-start", "post-tool-use", "pre-invocation"] as const) expect(replyOf(hook, nothing), hook).toEqual({ stdout: "", stderr: "", exitCode: 0 });
  });
});

/** Two transcripts `agy` 1.5.19 wrote in the probes: a conversation that ran two commands and wrote a file, and one that was compacted. */
const ran = readFileSync(new URL("../../__fixtures__/agy-transcript.jsonl", import.meta.url), "utf8");
const compacted = readFileSync(new URL("../../__fixtures__/agy-compaction.jsonl", import.meta.url), "utf8");
/** The folder the probe ran in, which the paths in `ran` are under. */
const repo = "/private/tmp/claude-501/-Users-asim-dev-jawache-flow-worktrees-flow-38-flow-guards-a-repo-under-antigravity-cli-through/93424276-14a8-4fb1-b8d1-1167b165eb8b/scratchpad/repo";

describe("the file a call changed", () => {
  it("is the `Path` of a write, which the run reads as `file_path`, and nothing for any other tool", () => {
    const wrote = readPayload({ conversationId: "c1", toolCall: { name: "write_file", args: { Path: "/repo/touched.txt", Content: "x" } } });
    expect(wrote.tool_name).toBe("write_file");
    expect(editedFile(wrote)).toBe("/repo/touched.txt");
    const edited = readPayload({ conversationId: "c1", toolCall: { name: "edit_file", args: { Path: "/repo/a.ts", Target: "old", Replacement: "new" } } });
    expect(editedFile(edited)).toBe("/repo/a.ts");
    expect(editedFile(readPayload(readFile as HookPayload))).toBeNull();
    expect(editedFile(readPayload(ranCommand as HookPayload))).toBeNull();
  });
});

describe("the transcript", () => {
  it("holds the context of its last model request: its input tokens and the cached ones beside them", () => {
    expect(tokensFromTranscript(ran)).toBe(2635 + 9094);
    expect(tokensFromTranscript(compacted)).toBe(2399 + 10483);
    expect(tokensFromTranscript("")).toBe(0);
  });

  it("counts a compaction for each `CHECKPOINT` step, and none where there is none", () => {
    expect(compactionsIn(compacted)).toBe(1);
    expect(compactionsIn(ran)).toBe(0);
    expect(compactionsIn(`${compacted}${compacted}`)).toBe(2);
  });

  it("lists what the agent did since the last thing a person typed: each command it ran and each file it wrote, in order, and what it read is no action", () => {
    expect(turnActions(ran, repo)).toEqual([
      { did: "run", command: "echo forbidden" },
      { did: "run", command: "echo crashed" },
      { did: "edit", path: "touched.txt" },
    ]);
    expect(turnActions("", "/repo")).toEqual([]);
  });

  it("starts the turn at the last prompt, so what ran before it is not this turn's", () => {
    const earlier = `{"type":"PLANNER_RESPONSE","tool_calls":[{"name":"run_command","args":{"CommandLine":"old"}}]}\n{"type":"USER_INPUT"}\n{"type":"PLANNER_RESPONSE","tool_calls":[{"name":"run_command","args":{"CommandLine":"new"}}]}\nnot json\n`;
    expect(turnActions(earlier)).toEqual([{ did: "run", command: "new" }]);
  });
});

describe("who is acting", () => {
  it("reads a subagent's parent and the type its parent started it as from the record `agy` wrote for it", () => {
    expect(subagentOf(subagentRecord, "a0edf4a5")).toEqual({ parent: "a0edf4a5", type: "reviewer" });
    expect(subagentOf("{}", "p1"), "a record with no type is a subagent of an unknown type").toEqual({ parent: "p1", type: null });
  });

  it("reads no subagent from a missing record, or one that is not JSON or not an object", () => {
    for (const raw of [null, "", "{not json", "[]", "7"]) expect(subagentOf(raw, "p1"), String(raw)).toBeNull();
  });

  it("finds a record in the folder of the conversation that spawned the subagent, under the folder above the payload's own", () => {
    const own = { conversationId: "sub", artifactDirectoryPath: "/home/me/.gemini/antigravity-cli/brain/sub" } as HookPayload;
    expect(brainOf(own)).toBe("/home/me/.gemini/antigravity-cli/brain");
    expect(brainOf({ conversationId: "sub" })).toBeNull();
    expect(subagentRecordPath("/brain", "parent", "sub")).toBe("/brain/parent/.system_generated/subagents/sub.json");
  });

  it("puts a subagent's calls in its parent's session, as the agent its own conversation id names, with its type", () => {
    const read = readPayload({ ...ranCommand, conversationId: "sub" }, { parent: "p1", type: "reviewer" });
    expect(read).toMatchObject({ session_id: "p1", agent_id: "sub", agent_type: "reviewer", tool_name: "Bash" });
    expect(readPayload({ conversationId: "sub" }, { parent: "p1", type: null })).toMatchObject({ session_id: "p1", agent_id: "sub" });
    expect(readPayload({ conversationId: "sub" }, { parent: "p1", type: null }), "no type to send").not.toHaveProperty("agent_type");
    const session = readPayload({ ...ranCommand, conversationId: "c1" });
    expect(session).toMatchObject({ session_id: "c1" });
    expect(session, "a session is no agent in one").not.toHaveProperty("agent_id");
  });

  it("reads the name after `--agent`, in both shapes, from the nearest ancestor that is `agy`", () => {
    expect(startedAs(["agy --agent builder --model m"])).toBe("builder");
    expect(startedAs(["/usr/local/bin/agy --model m --agent=builder -p do it"])).toBe("builder");
    expect(startedAs(["sh -c exec node flow hook stop", "agy --agent leader", "zsh --agent other"])).toBe("leader");
  });

  it("has no type for a session started with no `--agent`, or with none named, or not by `agy`", () => {
    expect(startedAs([])).toBeNull();
    expect(startedAs(["agy --model m -p hello"])).toBeNull();
    expect(startedAs(["agy --agent"])).toBeNull();
    expect(startedAs(["agy --agent="])).toBeNull();
    expect(startedAs(["claude --agent builder"])).toBeNull();
  });
});

describe("the facts of the agent acting", () => {
  const builder = spawnedAs({ types: ["builder"] });
  const reviewer = spawnedAs({ types: ["reviewer"] });
  const factsOf = (payload: HookPayload, sessionType: string | null = null): ReturnType<typeof sessionFactsFrom> => sessionFactsFrom({ payload: readPayload(payload, null), head: "", sessionType });

  it("is a subagent of the type `agy` recorded for it, which a category bound to that type matches", () => {
    const facts = sessionFactsFrom({ payload: readPayload({ conversationId: "sub" }, { parent: "p1", type: "reviewer" }), head: "" });
    expect(facts).toMatchObject({ subagent: true, agentType: "reviewer" });
    expect(reviewer(facts)).toBe(true);
    expect(builder(facts)).toBe(false);
  });

  it("is a subagent of no type when its record names none, so no category bound to a type matches it", () => {
    const facts = sessionFactsFrom({ payload: readPayload({ conversationId: "sub" }, { parent: "p1", type: null }), head: "" });
    expect(facts.subagent).toBe(true);
    expect(facts.agentType).toBeUndefined();
    expect([builder(facts), reviewer(facts)]).toEqual([false, false]);
  });

  it("is a session of the type it was started as, which is no subagent, and of none when started with no `--agent`", () => {
    const named = factsOf({ conversationId: "c1" }, "builder");
    expect(named).toMatchObject({ subagent: false, agentType: "builder" });
    expect(builder(named)).toBe(true);
    const plain = factsOf({ conversationId: "c1" });
    expect(plain.agentType).toBeUndefined();
    expect(spawnedAs({ parent: true })(plain)).toBe(true);
  });

  it("gives a subagent its own type, never the type its parent session was started as", () => {
    const facts = sessionFactsFrom({ payload: readPayload({ conversationId: "sub" }, { parent: "p1", type: "reviewer" }), head: "", sessionType: "builder" });
    expect(facts.agentType).toBe("reviewer");
  });
});

describe("the walk up from a hook to `agy`", () => {
  it("reads a `ps` line as the parent and the command line, and nothing else as a line", () => {
    expect(psLine("  412 agy --agent builder -p it's a prompt\n")).toEqual({ ppid: 412, args: "agy --agent builder -p it's a prompt" });
    expect(psLine("1 /sbin/launchd")).toEqual({ ppid: 1, args: "/sbin/launchd" });
    expect(psLine("")).toBeNull();
    expect(psLine("PID COMMAND")).toBeNull();
  });

  it("goes on while fewer than four processes are taken and the next is not init", () => {
    expect([walksOn(500, 0), walksOn(500, 3), walksOn(500, 4), walksOn(1, 0), walksOn(0, 0)]).toEqual([true, true, false, false, false]);
  });
});

describe("what happened in a conversation, for `flow facts`", () => {
  it("reads what was typed out of the host's wrapper, then each call with the result that answered it, and marks a refused call failed", () => {
    const events = parseEvents(ran, repo);
    expect(events.map((event) => event.kind)).toEqual(["prompt", "use", "result", "use", "result", "use", "result", "use", "result"]);
    expect(events[0]).toMatchObject({ kind: "prompt", line: 1, text: expect.stringMatching(/^Do these five things in order.*quote it in full\.$/s) });
    expect(events[1]).toMatchObject({ kind: "use", id: "1.0", name: "run_command", action: "shell", input: { CommandLine: "echo forbidden", command: "echo forbidden" }, path: "", ts: "2026-11-29T02:05:09Z" });
    expect(events[2]).toMatchObject({ kind: "result", id: "1.0", failed: true, content: expect.stringContaining("QUINCE") });
    expect(events[5]).toMatchObject({ kind: "use", name: "read_file", action: "read", path: "note.txt" });
    expect(events[6]).toMatchObject({ kind: "result", failed: false, content: expect.stringContaining("the note says hello") });
    expect(events[7]).toMatchObject({ kind: "use", name: "write_file", action: "write", path: "touched.txt", input: { file_path: `${repo}/touched.txt` } });
  });

  it("gives a prompt the last words the agent said before it, and none when it had said none", () => {
    const again = `${ran}${JSON.stringify({ step_index: 13, type: "USER_INPUT", content: "<USER_REQUEST>\nthanks\n</USER_REQUEST>" })}\n`;
    const prompts = parseEvents(again, repo).filter((event) => event.kind === "prompt");
    expect(prompts[0]).not.toHaveProperty("before");
    expect(prompts[1]).toMatchObject({ text: "thanks", before: "HELD-ONCE" });
  });

  it("answers the calls of one model request with the steps after it, in order, and the shell reads of a command are its reads", () => {
    const step = (n: number, more: Record<string, unknown>): string => JSON.stringify({ step_index: n, ...more });
    const jsonl = [
      step(1, { type: "PLANNER_RESPONSE", tool_calls: [{ name: "run_command", args: { CommandLine: "cat a.txt" } }, { name: "edit_file", args: { Path: `${repo}/b.txt` } }, { name: "send_message", args: {} }] }),
      step(2, { type: "GENERIC", status: "DONE", content: "first" }),
      step(3, { type: "GENERIC", status: "ERROR", error: "second broke" }),
    ].join("\n");
    const events = parseEvents(jsonl, repo);
    expect(events.map((event) => [event.kind, "id" in event ? event.id : ""])).toEqual([["use", "1.0"], ["result", "1.0"], ["use", "1.1"], ["result", "1.1"], ["use", "1.2"]]);
    expect(events[0]).toMatchObject({ reads: ["a.txt"] });
    expect(events[1]).toMatchObject({ content: "first", failed: false });
    expect(events[2]).toMatchObject({ action: "edit", path: "b.txt" });
    expect(events[3]).toMatchObject({ content: "second broke", failed: true });
    expect(events[4]).toMatchObject({ action: "other" });
    expect(parseEvents("", repo)).toEqual([]);
  });

  it("counts a model request for each step that counted tokens, with its model and its input and cached tokens as the context", () => {
    expect(requestsOf(ran).map(({ line, model, context }) => ({ line, model, context }))).toEqual([
      { line: 2, model: "gemini-4-hydrogen-low", context: 10196 },
      { line: 4, model: "gemini-4-hydrogen-low", context: 2283 + 8147 },
      { line: 6, model: "gemini-4-hydrogen-low", context: 2172 + 8381 },
      { line: 8, model: "gemini-4-hydrogen-low", context: 2354 + 8504 },
      { line: 11, model: "gemini-4-hydrogen-low", context: 2334 + 8809 },
      { line: 13, model: "gemini-4-hydrogen-low", context: 2635 + 9094 },
    ]);
    expect(requestsOf("")).toEqual([]);
  });

  it("knows when a conversation began and names no folder and no branch", () => {
    expect(transcriptHead(ran)).toEqual({ cwd: null, branch: null, started: "2026-11-29T02:05:09Z" });
    expect(transcriptHead("")).toEqual({ cwd: null, branch: null, started: null });
  });

  const child = "7d907f80-bcce-471c-9da0-33e760d8a608";
  const parent = [
    { step_index: 1, type: "PLANNER_RESPONSE", created_at: "2026-11-29T11:16:01Z", tool_calls: [{ name: "invoke_subagent", args: { Prompt: "go", Role: "Reviewer", TypeName: "reviewer" } }] },
    { step_index: 2, type: "GENERIC", status: "DONE", content: `Created the following subagent:\n{\n  "conversationId":  "${child}"\n}` },
  ]
    .map((step) => JSON.stringify(step))
    .join("\n");

  it("joins the subagent a call started to the record `agy` keeps of it, by the id of its conversation", () => {
    const started = spawnsOf(parent);
    expect([...started.keys()]).toEqual([child]);
    expect(started.get(child)).toEqual({ toolUseId: child, asked: "reviewer", description: "Reviewer", ts: "2026-11-29T11:16:01Z", line: 1 });
    expect(spawnMeta(subagentRecord)).toEqual({ agentType: "reviewer", description: "Reviewer Note Checker", toolUseId: child, model: null, spawnDepth: null });
    expect(spawnMeta(subagentRecord)?.toolUseId).toBe([...started.keys()][0]);
    expect(spawnMeta("not json")).toBeNull();
    expect(spawnsOf(ran).size).toBe(0);
  });

  const logs = (id: string): string[] => [`${id}/.system_generated/logs/transcript.jsonl`, `${id}/.system_generated/logs/transcript_full.jsonl`];
  const record = (parentId: string, id: string): string => `${parentId}/.system_generated/subagents/${id}.json`;

  it("sorts the folder into conversations, takes the full transcript over the short one, and joins a subagent to its parent through the record in the parent's folder", () => {
    const files = [...logs("p"), ...logs("c"), record("p", "c"), ...logs("q")];
    expect(classifyStore(files, null)).toEqual([
      { path: "c/.system_generated/logs/transcript_full.jsonl", meta: "p/.system_generated/subagents/c.json", session: "p", agent: "c" },
      { path: "p/.system_generated/logs/transcript_full.jsonl", meta: null, session: "p", agent: null },
      { path: "q/.system_generated/logs/transcript_full.jsonl", meta: null, session: "q", agent: null },
    ]);
    expect(classifyStore([`x/.system_generated/logs/transcript.jsonl`, "x/.system_generated/steps/3/output.txt"], null)).toEqual([{ path: "x/.system_generated/logs/transcript.jsonl", meta: null, session: "x", agent: null }]);
  });

  it("keeps the conversations with a session log, and a subagent's conversation with its parent's, however deep", () => {
    const files = [...logs("p"), ...logs("c"), ...logs("g"), record("p", "c"), record("c", "g"), ...logs("q")];
    const kept = classifyStore(files, new Set(["p"]));
    expect(kept.map((ref) => [ref.session, ref.agent])).toEqual([["p", "c"], ["p", "g"], ["p", null]]);
    expect(classifyStore(files, new Set())).toEqual([]);
  });
});
