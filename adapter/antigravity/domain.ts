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

import { contextOf, hookLine, hooksFileOf, text, type HookEvent, type HooksFileHook } from "../domain.ts";
import type { HookPayload, HookResult, Registering } from "../harness.ts";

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

/** Antigravity CLI's shell tool. The shared run knows a shell command by the name `Bash`. */
const SHELL_TOOL = "run_command";

/**
 * A payload as the shared hook run reads it: the conversation, the transcript and the tool call, named as the
 * run names them. Everything Antigravity CLI sent stays beside them.
 */
export function readPayload(payload: HookPayload): HookPayload {
  const call = payload["toolCall"];
  const held = call && typeof call === "object" && !Array.isArray(call) ? (call as Record<string, unknown>) : {};
  const args = held["args"] && typeof held["args"] === "object" && !Array.isArray(held["args"]) ? (held["args"] as Record<string, unknown>) : {};
  const name = text(held["name"]);
  return {
    ...payload,
    session_id: text(payload["conversationId"]),
    transcript_path: text(payload["transcriptPath"]),
    hook_event_name: text(payload["hookEventName"]),
    ...(name === "" ? {} : { tool_name: name === SHELL_TOOL ? "Bash" : name, tool_input: name === SHELL_TOOL ? { ...args, command: text(args["CommandLine"]) } : args }),
  };
}

/**
 * What the shared run answered, in Antigravity CLI's words. Its hook answers on standard output as JSON, and
 * exit codes are read as a fault:
 *
 *   a command refused      `decision: "deny"`, with the guardrail's message as the `reason`
 *   a command let run      `decision: "allow"`: a `PreToolUse` hook that prints nothing runs it, and one that prints `{}` refuses it
 *   a turn held open       `decision: "continue"`, with the message, or the breadcrumb to read, as the `reason`
 *   a breadcrumb shown     `injectSteps`, with the breadcrumb as a `systemMessage`
 */
export function replyOf(hook: string, result: HookResult): HookResult {
  const prose = contextOf(result.stdout);
  const said = (reply: Record<string, unknown>, stderr = ""): HookResult => ({ stdout: JSON.stringify(reply), stderr, exitCode: 0 });
  const inject = prose === "" ? {} : { injectSteps: [{ systemMessage: { systemMessage: prose } }] };
  if (hook === "pre-tool-use") return result.exitCode === 2 ? said({ decision: "deny", reason: result.stderr.trim() }) : said({ decision: "allow", ...inject }, result.stderr);
  if (hook === "stop" || hook === "subagent-stop") {
    if (result.exitCode === 2) return said({ decision: "continue", reason: result.stderr.trim() });
    return prose === "" ? { ...result, stdout: "" } : said({ decision: "continue", reason: prose }, result.stderr);
  }
  return prose === "" ? { ...result, exitCode: 0 } : said(inject, result.stderr);
}
