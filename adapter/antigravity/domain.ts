// flow/adapter/antigravity/domain.ts — THE ANTIGRAVITY CLI DIALECT, as pure decisions: which payloads are
// Antigravity CLI's, and what its hooks file holds and flow writes there.
//
// Antigravity CLI's own words are in docs/user/reference/antigravity.md. Its hooks file is not shaped as
// Claude Code's settings file or Codex's `hooks.json` are: `.agents/hooks.json` maps a hook's NAME to the
// events it handles. Under `PreToolUse` and `PostToolUse` an entry has a `matcher` and the commands it
// runs, as in the other two. Under `SessionStart`, `PreInvocation`, `PostInvocation` and `Stop` each entry
// is the command itself, with no `matcher` and no `hooks` inside it.
//
//   { "flow": { "SessionStart": [ { "type": "command", "command": "…" } ],
//               "PreToolUse":   [ { "matcher": "run_command", "hooks": [ { "type": "command", "command": "…" } ] } ] } }
//
// So the shared reading and writing of a hooks file (`hooksFileOf`, ../domain.ts) is told where the events are,
// in the hook named for flow, and which of them hold a command alone.

import { posix } from "node:path";
import { parseShellSteps, type TurnAction } from "../../language/domain.ts";
import { ALLOW, bashReads, briefBlock, hookLine, hooksFileOf, parseObject, refused, relativise, text, type Answer, type HookEvent, type HooksFileHook } from "../domain.ts";
import type { HookPayload, HookResult, ModelRequest, Registering, Spawn, SpawnMeta, ToolAction, TranscriptEvent, TranscriptHead, TranscriptRef } from "../harness.ts";

/**
 * Is this payload Antigravity CLI's? Its payloads name the conversation as `conversationId`, which Claude Code
 * and Codex never send: they send `session_id`.
 */
export function claimsPayload(payload: HookPayload): boolean {
  return typeof payload["conversationId"] === "string" && payload["conversationId"] !== "";
}

/** The repo's own hooks file, relative to the repo root: where `flow init` registers flow's hooks and `flow uninstall` takes them out. */
export const REPO_HOOKS = ".agents/hooks.json";

/** The files that steer Antigravity CLI here: its hooks, and the agents defined for it. Guarded like flow's own config. */
export const HOST_SURFACE: readonly string[] = [REPO_HOOKS, ".agents/agents/**"];

/** The name of the hook flow registers in the file: the one key flow writes, and reads its own registrations from. */
const HOOK_NAME = "flow";

/**
 * The events whose entries are a command and nothing else. The host ignores a matcher on them, and reads
 * a list of commands directly under the event.
 */
const FLAT = ["SessionStart", "PreInvocation", "PostInvocation", "Stop"];

/**
 * The five hooks, as docs/user/reference/antigravity.md lists them. `PreToolUse` takes `run_command`, the
 * one thing flow refuses before it happens; `PostToolUse` takes every tool, as the host's own `*`.
 */
const REGISTERED: readonly HooksFileHook[] = [
  { hook: "session-start", unregistered: "no note is shown when a session starts" },
  { hook: "pre-tool-use", matcher: "run_command", unregistered: "no rule judges a command before it runs" },
  { hook: "post-tool-use", matcher: "*", unregistered: "no note is shown for the file a tool call changed" },
  { hook: "pre-invocation", unregistered: "no note is shown after a file or a command, or after a compaction" },
  { hook: "stop", unregistered: "no turn-end rule runs when an agent hands back" },
];

/**
 * The command each registration runs: the repo's own `@jawache/flow` first, then the PATH's. Antigravity CLI
 * runs a hook in the repo's `.agents` folder, so git finds the repo from there.
 */
export function hookCommand(hook: HookEvent): string {
  return hookLine("$(git rev-parse --show-toplevel)", hook);
}

/** The words after `flow hook` that Antigravity CLI calls, in the order flow registers them. */
export const HOOK_WORDS: readonly HookEvent[] = REGISTERED.map(({ hook }) => hook);

/** What `flow init` and `flow status` ask of the hook flow wrote. */
const shared = hooksFileOf({ registered: REGISTERED, retired: new Map(), command: hookCommand, home: HOOK_NAME, flat: FLAT });

/** The names of the hooks in the file. Loose: it is somebody's hand-edited JSON, and a member that is not an object is not a hook. */
function hookNames(file: unknown): string[] {
  const held = file && typeof file === "object" && !Array.isArray(file) ? (file as Record<string, unknown>) : {};
  return Object.entries(held).flatMap(([name, value]) => (value && typeof value === "object" && !Array.isArray(value) ? [name] : []));
}

/**
 * A file with flow's commands taken out of every hook in it, not only the one flow named: a command of flow's that
 * somebody moved under another name is still flow's. A hook left with no event goes, and a hook left with only
 * its other keys stays.
 */
function withoutRegistrations(file: unknown): { settings: unknown; removed: string[] } {
  let settings = file;
  const removed: string[] = [];
  for (const name of hookNames(file)) {
    const taken = hooksFileOf({ registered: REGISTERED, retired: new Map(), command: hookCommand, home: name, flat: FLAT }).withoutRegistrations(settings);
    settings = taken.settings;
    removed.push(...taken.removed.filter((event) => !removed.includes(event)));
  }
  return { settings, removed };
}

/** What `flow init`, `flow status` and `flow uninstall` ask of Antigravity CLI's hooks file. */
export const hooksFile: Pick<Registering, "registrations" | "hooks" | "registeredEvents" | "staleRegistrations" | "bareRegistrations" | "withRegistrations" | "withoutRegistrations"> = {
  registrations: shared.registrations,
  hooks: shared.hooks,
  registeredEvents: shared.registeredEvents,
  staleRegistrations: shared.staleRegistrations,
  bareRegistrations: shared.bareRegistrations,
  withRegistrations: shared.withRegistrations,
  withoutRegistrations,
};

// ════════════════════════════════════════════════════════════════════════════════════════════════
// THE PAYLOAD AND THE REPLY — Antigravity CLI's words for what the shared hook run reads and says
// ════════════════════════════════════════════════════════════════════════════════════════════════

/** What each of Antigravity CLI's tools does, in flow's words: the one list of its tool names. */
const ACTIONS: Readonly<Record<string, ToolAction>> = { read_file: "read", write_file: "write", edit_file: "edit", run_command: "shell" };

/** Antigravity CLI's shell tool. The shared run knows a shell command by the name `Bash`. */
const SHELL_TOOL = "run_command";

/** The tools that change a file, each naming it in `Path`. */
const EDIT_TOOLS: ReadonlySet<string> = new Set(Object.entries(ACTIONS).flatMap(([name, action]) => (action === "write" || action === "edit" ? [name] : [])));

/** A call's arguments as the rest of flow reads them: a command as `command`, and the file a call names as `file_path`, as Claude Code's tools do. */
function inputOf(name: string, args: Record<string, unknown>): Record<string, unknown> {
  if (name === SHELL_TOOL) return { ...args, command: text(args["CommandLine"]) };
  return text(args["Path"]) === "" ? args : { ...args, file_path: text(args["Path"]) };
}

// ════════════════════════════════════════════════════════════════════════════════════════════════
// WHO IS ACTING — no payload names the type of the agent; `agy` records it elsewhere
// ════════════════════════════════════════════════════════════════════════════════════════════════
//
// A subagent has a conversation id of its own, and `agy` writes a record of it in its PARENT's folder, which the record
// does not name:
// `brain/<parent>/.system_generated/subagents/<the subagent>.json`, with the type in `subagentDescriptor.typeName`.
// A session has no record, and no type unless it was started with `agy --agent <name>`: the name is on that command line.

/** A subagent, as `agy`'s record of it names it: the conversation that spawned it, and the type the parent started it as. */
export interface Subagent {
  readonly parent: string;
  readonly type: string | null;
}

/** The folder that holds every conversation's folder, from a payload's own `artifactDirectoryPath`. Null when it names none. */
export function brainOf(payload: HookPayload): string | null {
  const own = text(payload["artifactDirectoryPath"]);
  return own === "" ? null : posix.dirname(own.replace(/\\/g, "/"));
}

/** Where `agy` records a subagent: in the folder of the conversation that spawned it. */
export function subagentRecordPath(brain: string, parent: string, conversation: string): string {
  return posix.join(brain, parent, ".system_generated", "subagents", `${conversation}.json`);
}

/**
 * `agy`'s record of a subagent, read, as found in the folder of the conversation `parent`: the record does not name its parent,
 * only the folder it is in does. Null when there is no record, or it is not JSON or an object.
 */
export function subagentOf(raw: string | null, parent: string): Subagent | null {
  const record = parseObject(raw);
  if (record === null) return null;
  const type = text(descriptorOf(record)["typeName"]);
  return { parent, type: type === "" ? null : type };
}

/** The `subagentDescriptor` of a subagent's record: its type and its role. Empty when the record has none. */
function descriptorOf(record: Record<string, unknown>): Record<string, unknown> {
  const descriptor = record["subagentDescriptor"];
  return descriptor && typeof descriptor === "object" && !Array.isArray(descriptor) ? (descriptor as Record<string, unknown>) : {};
}

/** How many processes up from the hook flow looks for `agy`. */
const ANCESTOR_DEPTH = 4;

/** Does the walk up the process tree go on: fewer than the depth taken, and a process above that is not init? */
export function walksOn(pid: number, taken: number): boolean {
  return taken < ANCESTOR_DEPTH && pid > 1;
}

/** One line of `ps -o ppid=,args=`: the process's parent, and its command line. Null when the line is not one. */
export function psLine(line: string): { readonly ppid: number; readonly args: string } | null {
  const found = /^\s*(\d+)\s+(.*)$/s.exec(line.trim());
  return found === null ? null : { ppid: Number(found[1]), args: found[2] ?? "" };
}

/**
 * The name after `--agent` on the command line `agy` was started with, in the command lines of the hook's ancestors, nearest first.
 * Both `--agent <name>` and `--agent=<name>`. The first of them that is `agy` and names one decides.
 */
export function startedAs(commandLines: readonly string[]): string | null {
  for (const line of commandLines) {
    const words = line.trim().split(/\s+/);
    if (posix.basename(words[0] ?? "") !== "agy") continue;
    for (const [at, word] of words.entries()) {
      const name = word === "--agent" ? (words[at + 1] ?? "") : word.startsWith("--agent=") ? word.slice("--agent=".length) : "";
      if (name !== "") return name;
    }
  }
  return null;
}

/**
 * A payload as the shared hook run reads it: the conversation, the transcript and the tool call, named as the
 * run names them. Everything Antigravity CLI sent stays beside them.
 *
 * A subagent's calls are its parent's session's: the session is the parent's conversation, and the subagent is
 * the agent in it, by its own conversation id, with the type `agy` recorded for it.
 */
export function readPayload(payload: HookPayload, subagent: Subagent | null = null): HookPayload {
  const call = payload["toolCall"];
  const held = call && typeof call === "object" && !Array.isArray(call) ? (call as Record<string, unknown>) : {};
  const args = held["args"] && typeof held["args"] === "object" && !Array.isArray(held["args"]) ? (held["args"] as Record<string, unknown>) : {};
  const name = text(held["name"]);
  return {
    ...payload,
    session_id: subagent === null ? text(payload["conversationId"]) : subagent.parent,
    ...(subagent === null ? {} : { agent_id: text(payload["conversationId"]), ...(subagent.type === null ? {} : { agent_type: subagent.type }) }),
    transcript_path: text(payload["transcriptPath"]),
    ...(name === "" ? {} : { tool_name: name === SHELL_TOOL ? "Bash" : name, tool_input: inputOf(name, args) }),
  };
}

/** The file an edit tool's call names, in a payload as the shared run reads it; null for any other call, or none named. */
export function editedFile(payload: HookPayload): string | null {
  if (!EDIT_TOOLS.has(text(payload.tool_name))) return null;
  const named = text((payload.tool_input ?? {})["file_path"]);
  return named === "" ? null : named;
}

/**
 * What the run answered, in Antigravity CLI's words. Its hook answers on standard output as JSON, and exit codes are read as a fault:
 *
 *   a command refused      `decision: "deny"`, with the guardrail's message as the `reason`
 *   a command let run      `decision: "allow"`: a `PreToolUse` hook that prints nothing runs it, and one that prints `{}` refuses it
 *   a turn held open       `decision: "continue"`, with the message, or the breadcrumb to read, as the `reason`
 *   a breadcrumb shown     `injectSteps`, with the breadcrumb as a `systemMessage`
 */
export function replyOf(hook: HookEvent, answer: Answer): HookResult {
  const refusal = refused(answer.refused)?.stderr.trim() ?? null;
  const prose = briefBlock(answer.shown);
  const said = (reply: Record<string, unknown>): HookResult => ({ stdout: JSON.stringify(reply), stderr: "", exitCode: 0 });
  const inject = prose === "" ? {} : { injectSteps: [{ systemMessage: { systemMessage: prose } }] };
  if (hook === "pre-tool-use") return refusal === null ? said({ decision: "allow", ...inject }) : said({ decision: "deny", reason: refusal });
  if (hook === "stop") {
    if (refusal !== null) return said({ decision: "continue", reason: prose === "" ? refusal : `${refusal}\n\n${prose}` });
    return prose === "" ? ALLOW : said({ decision: "continue", reason: prose });
  }
  return prose === "" ? ALLOW : said(inject);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════
// THE TRANSCRIPT — `transcript_full.jsonl`, one step to a line, read as text a shell already read
// ════════════════════════════════════════════════════════════════════════════════════════════════
//
// A step has a `type`: `USER_INPUT` for what a person typed, `PLANNER_RESPONSE` for one model request, with its
// `input_tokens`, `cache_read_tokens` and `tool_calls`, and `CHECKPOINT` where the conversation was compacted.
// A line that is not a step is skipped.

interface Step {
  /** The line of the file it is on, counted from 1. */
  readonly line: number;
  readonly type: string;
  readonly record: Record<string, unknown>;
}

function steps(jsonl: string): Step[] {
  const out: Step[] = [];
  const lines = jsonl.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const record = parseObject(lines[i] as string);
    if (record !== null) out.push({ line: i + 1, type: text(record["type"]), record });
  }
  return out;
}

/** How many tokens the context held at the last model request: its `input_tokens` and the `cache_read_tokens` beside them. 0 when no request is there. */
export function tokensFromTranscript(jsonl: string): number {
  return requestsOf(jsonl).at(-1)?.context ?? 0;
}

/** How many times the conversation was compacted: its `CHECKPOINT` steps. */
export function compactionsIn(jsonl: string): number {
  return steps(jsonl).filter((step) => step.type === "CHECKPOINT").length;
}

/** What the agent did since the last thing a person typed: each file it wrote and each command it ran, in order. */
export function turnActions(jsonl: string, root = ""): TurnAction[] {
  const all = steps(jsonl);
  const from = Math.max(0, all.map((step) => step.type).lastIndexOf("USER_INPUT"));
  const out: TurnAction[] = [];
  for (const step of all.slice(from)) {
    const calls = step.record["tool_calls"];
    if (!Array.isArray(calls)) continue;
    for (const call of calls as { name?: unknown; args?: Record<string, unknown> }[]) {
      const name = text(call.name);
      const args = call.args ?? {};
      if (EDIT_TOOLS.has(name) && text(args["Path"]) !== "") out.push({ did: "edit", path: relativise(text(args["Path"]), root) });
      else if (name === SHELL_TOOL && text(args["CommandLine"]) !== "") out.push({ did: "run", command: text(args["CommandLine"]) });
    }
  }
  return out;
}


// ════════════════════════════════════════════════════════════════════════════════════════════════
// WHAT HAPPENED IN A CONVERSATION — read after the fact, for `flow facts`
// ════════════════════════════════════════════════════════════════════════════════════════════════
//
// `transcript_full.jsonl` has what `transcript.jsonl` shortens: whole tool results, and arguments as the model wrote them. A model
// request's tool calls are in its `PLANNER_RESPONSE` step. Each call's result is a later `GENERIC` step, in the order the calls were
// made, with `status: "ERROR"` where the call failed or a hook refused it.

/** One thing in a conversation, before it is told as events: what a person typed, or a tool call and the result that answered it. */
type Item =
  | { readonly kind: "prompt"; readonly line: number; readonly text: string; readonly before: string }
  | {
      readonly kind: "call";
      readonly line: number;
      readonly ts: string | null;
      readonly id: string;
      readonly name: string;
      readonly args: Record<string, unknown>;
      readonly result: { readonly line: number; readonly content: string; readonly failed: boolean } | null;
    };

/** What a person typed, out of the `<USER_REQUEST>` the host wraps it in. */
function typedIn(content: string): string {
  return (/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/.exec(content)?.[1] ?? content).trim();
}

/**
 * The conversation told in order: each thing a person typed, with the last words the agent said before it, and each tool call with the
 * result that answered it. The PAIRING is here: the k-th `GENERIC` step after a model request answers its k-th call, and a call whose
 * result is not in the transcript yet has none.
 */
function conversation(jsonl: string): Item[] {
  const out: Item[] = [];
  let said = "";
  let waiting: Extract<Item, { kind: "call" }>[] = [];
  const answered = new Map<string, NonNullable<Extract<Item, { kind: "call" }>["result"]>>();
  for (const step of steps(jsonl)) {
    if (step.type === "USER_INPUT") {
      waiting = [];
      out.push({ kind: "prompt", line: step.line, text: typedIn(text(step.record["content"])), before: said });
    } else if (step.type === "PLANNER_RESPONSE") {
      if (text(step.record["content"]).trim() !== "") said = text(step.record["content"]).trim();
      const calls = Array.isArray(step.record["tool_calls"]) ? (step.record["tool_calls"] as { name?: unknown; args?: unknown }[]) : [];
      waiting = calls.map((call, i) => ({
        kind: "call",
        line: step.line,
        ts: text(step.record["created_at"]) || null,
        id: `${text(step.record["step_index"])}.${i}`,
        name: text(call.name),
        args: call.args && typeof call.args === "object" && !Array.isArray(call.args) ? (call.args as Record<string, unknown>) : {},
        result: null,
      }));
      out.push(...waiting);
    } else if (step.type === "GENERIC") {
      const call = waiting.shift();
      if (call !== undefined) answered.set(call.id, { line: step.line, content: text(step.record["content"]) || text(step.record["error"]), failed: step.record["status"] === "ERROR" });
    }
  }
  return out.map((item) => (item.kind === "call" ? { ...item, result: answered.get(item.id) ?? null } : item));
}

/**
 * A conversation → the events in it: what was typed, each tool call and what it answered. A call's id is its model request's step
 * and its place among that request's calls.
 */
export function parseEvents(jsonl: string, root = "", home?: string): TranscriptEvent[] {
  const out: TranscriptEvent[] = [];
  for (const item of conversation(jsonl)) {
    if (item.kind === "prompt") {
      out.push({ line: item.line, kind: "prompt", text: item.text, ...(item.before === "" ? {} : { before: item.before }) });
      continue;
    }
    const action = ACTIONS[item.name] ?? "other";
    const input = inputOf(item.name, item.args);
    const command = text(input["command"]);
    const where = { cwd: root, root, home };
    const reads = action === "shell" && root !== "" ? bashReads(parseShellSteps(command, where), where).reads : [];
    out.push({
      line: item.line,
      kind: "use",
      ts: item.ts,
      id: item.id,
      name: item.name,
      action,
      input,
      path: relativise(text(input["file_path"]), root),
      ...(reads.length === 0 ? {} : { reads }),
    });
    if (item.result !== null) out.push({ line: item.result.line, kind: "result", id: item.id, content: item.result.content, failed: item.result.failed });
  }
  return out;
}

/** The model requests a conversation made: each `PLANNER_RESPONSE` that counted tokens, with the context it held. */
export function requestsOf(jsonl: string): ModelRequest[] {
  return steps(jsonl).flatMap((step) => {
    const input = step.record["input_tokens"];
    if (step.type !== "PLANNER_RESPONSE" || typeof input !== "number") return [];
    const cached = step.record["cache_read_tokens"];
    return [{ line: step.line, model: text(step.record["model"]) || null, context: input + (typeof cached === "number" ? cached : 0) }];
  });
}

/** A conversation's first fact: when its first step was made. `agy` names no folder and no branch. */
export function transcriptHead(jsonl: string): TranscriptHead {
  return { cwd: null, branch: null, started: text(steps(jsonl)[0]?.record["created_at"]) || null };
}

/** The subagent a call started: the result of `invoke_subagent` prints the new conversation's id. */
const STARTED = /"conversationId"\s*:\s*"([^"]+)"/;

/**
 * The subagents a conversation started, by the id of the conversation each began, which is what `agy`'s record of it names
 * (`spawnMeta`). What the parent asked for is the call's `TypeName`.
 */
export function spawnsOf(jsonl: string): Map<string, Spawn> {
  const out = new Map<string, Spawn>();
  for (const item of conversation(jsonl)) {
    if (item.kind !== "call" || item.name !== "invoke_subagent") continue;
    const id = STARTED.exec(item.result?.content ?? "")?.[1];
    if (id === undefined) continue;
    out.set(id, { toolUseId: id, asked: text(item.args["TypeName"]) || null, description: text(item.args["Role"]) || null, ts: item.ts, line: item.line });
  }
  return out;
}

/**
 * `agy`'s record of a subagent, as the sidecar of its transcript: its type and its role. The record names the conversation, not the
 * call that started it, so that id is what joins it to the parent's `invoke_subagent` (`spawnsOf`).
 */
export function spawnMeta(raw: string | null): SpawnMeta | null {
  const record = parseObject(raw);
  if (record === null) return null;
  const descriptor = descriptorOf(record);
  return { agentType: text(descriptor["typeName"]) || null, description: text(descriptor["role"]) || null, toolUseId: text(record["conversationId"]) || null, model: null, spawnDepth: null };
}

// ════════════════════════════════════════════════════════════════════════════════════════════════
// THE STORE — `~/.gemini/antigravity-cli/brain/`, one folder to a conversation
// ════════════════════════════════════════════════════════════════════════════════════════════════

const TRANSCRIPT_FILE = /^([^/]+)\/\.system_generated\/logs\/(transcript_full|transcript)\.jsonl$/;
const SUBAGENT_RECORD = /^([^/]+)\/\.system_generated\/subagents\/([^/]+)\.json$/;

/**
 * The files of `brain/`, relative to it, sorted into conversations. A subagent's conversation has a folder of its own, and the record
 * of it is in its PARENT's folder (`subagentRecordPath`): it joins the topmost conversation above it as the agent of its own id.
 *
 * No line of a transcript names a folder, so which conversations are a repo's is decided by `logged`: the sessions in its
 * `.flow/log/`, each the id of a conversation that is no subagent's. With none, every conversation is kept.
 */
export function classifyStore(files: readonly string[], logged: ReadonlySet<string> | null): TranscriptRef[] {
  const own = new Map<string, string>();
  const parents = new Map<string, { parent: string; meta: string }>();
  for (const path of files) {
    const found = TRANSCRIPT_FILE.exec(path);
    // `transcript_full.jsonl` has what `transcript.jsonl` shortens.
    if (found !== null && (!own.has(found[1] as string) || found[2] === "transcript_full")) own.set(found[1] as string, path);
    const record = SUBAGENT_RECORD.exec(path);
    if (record !== null) parents.set(record[2] as string, { parent: record[1] as string, meta: path });
  }
  const topOf = (id: string): string => {
    let at = id;
    for (let hops = 0; hops < 32 && parents.has(at); hops++) at = (parents.get(at) as { parent: string }).parent;
    return at;
  };
  const out: TranscriptRef[] = [];
  for (const [id, path] of [...own].sort(([a], [b]) => a.localeCompare(b))) {
    const top = topOf(id);
    if (logged !== null && !logged.has(top)) continue;
    const record = parents.get(id);
    out.push(record === undefined ? { path, meta: null, session: id, agent: null } : { path, meta: record.meta, session: top, agent: id });
  }
  return out;
}
