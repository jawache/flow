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
// So the shared reading and writing of a hooks file (`hooksFileOf`, ../domain.ts) is given one hook's
// events as the nested shape it reads, and what it writes back is made flat again for the events that are.

import { hooksFileOf, repoFirst, type HookEvent, type HooksFileHook } from "../domain.ts";
import type { HookPayload, Registering } from "../harness.ts";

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
const FLAT = new Set(["SessionStart", "PreInvocation", "PostInvocation", "Stop"]);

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
  return `${repoFirst("$(git rev-parse --show-toplevel)", `hook ${hook}`)}; exec flow hook ${hook}`;
}

/** The words after `flow hook` that Antigravity CLI calls, in the order flow registers them. */
export const HOOK_WORDS: readonly HookEvent[] = REGISTERED.map(({ hook }) => hook);

const shared = hooksFileOf({ registered: REGISTERED, retired: new Map(), command: hookCommand });

// ── one named hook, in the shape the shared reading takes ──

/** What a hook of the file holds, split: the events it handles, and its other keys, such as `enabled`. */
interface Named {
  readonly events: Record<string, unknown[]>;
  readonly rest: Record<string, unknown>;
}

/** The file's hooks, by name. Loose: it is somebody's hand-edited JSON, and a member that is not an object is not a hook. */
function hooksOf(file: unknown): [string, Record<string, unknown>][] {
  const held = file && typeof file === "object" && !Array.isArray(file) ? (file as Record<string, unknown>) : {};
  return Object.entries(held).flatMap(([name, value]) => (value && typeof value === "object" && !Array.isArray(value) ? [[name, value as Record<string, unknown>] as [string, Record<string, unknown>]] : []));
}

function split(hook: Record<string, unknown>): Named {
  const events: Record<string, unknown[]> = {};
  const rest: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(hook)) {
    if (Array.isArray(value)) events[key] = value;
    else rest[key] = value;
  }
  return { events, rest };
}

/** An entry that is a command itself, as a flat event holds one. */
function isCommand(entry: unknown): boolean {
  const held = entry as { command?: unknown; hooks?: unknown } | null;
  return typeof held?.command === "string" && !Array.isArray(held.hooks);
}

/**
 * A hook's events in the nested shape `hooksFileOf` reads: each command that stands alone is wrapped in an
 * entry of its own. The wrappers are returned, so what `fromNested` writes back for one of them is the command
 * it held, the very object, and a flat entry of somebody else's is written back as it was.
 */
function toNested(hook: Record<string, unknown>): { settings: { hooks: Record<string, unknown[]> }; wrappers: ReadonlySet<unknown>; known: ReadonlySet<unknown> } {
  const wrappers = new Set<unknown>();
  const known = new Set<unknown>();
  const hooks: Record<string, unknown[]> = {};
  for (const [event, entries] of Object.entries(split(hook).events)) {
    hooks[event] = entries.map((entry) => {
      known.add(entry);
      if (!isCommand(entry)) return entry;
      const wrapper = { hooks: [entry] };
      wrappers.add(wrapper);
      return wrapper;
    });
  }
  return { settings: { hooks }, wrappers, known };
}

/**
 * A hook with its events as `hooksFileOf` left them, flat again where the event is. An entry the shared writing
 * made (flow's own, added or rewritten) is not in `known`, and goes flat as the commands it holds.
 */
function fromNested(hook: Record<string, unknown>, nested: ReturnType<typeof toNested>, written: unknown): Record<string, unknown> {
  const hooks = (written as { hooks?: Record<string, unknown[]> } | null)?.hooks ?? {};
  const events = Object.fromEntries(
    Object.entries(hooks).map(([event, entries]) => [
      event,
      entries.flatMap((entry) => {
        if (nested.wrappers.has(entry)) return (entry as { hooks: unknown[] }).hooks;
        if (nested.known.has(entry) || !FLAT.has(event)) return [entry];
        return (entry as { hooks: unknown[] }).hooks;
      }),
    ]),
  );
  return { ...split(hook).rest, ...events };
}

const flowHook = (file: unknown): Record<string, unknown> => hooksOf(file).find(([name]) => name === HOOK_NAME)?.[1] ?? {};

// ── what `flow init`, `flow status` and `flow uninstall` ask of the file ──

/** A file with flow's hook added to, or rewritten: a new object, every other key and hook of the file as it was. */
function withRegistrations(file: unknown): { settings: unknown; changed: string[] } {
  const base = (file && typeof file === "object" && !Array.isArray(file) ? file : {}) as Record<string, unknown>;
  const mine = flowHook(file);
  const nested = toNested(mine);
  const { settings, changed } = shared.withRegistrations(nested.settings);
  if (changed.length === 0) return { settings: base, changed: [] };
  return { settings: { ...base, [HOOK_NAME]: fromNested(mine, nested, settings) }, changed };
}

/**
 * A file with flow's commands taken out of every hook in it, not only the one flow named: a hook of flow's that
 * somebody moved under another name is still flow's command. A hook left with no event goes, and a hook left with
 * only its other keys stays.
 */
function withoutRegistrations(file: unknown): { settings: unknown; removed: string[] } {
  const removed: string[] = [];
  const replaced = new Map<string, Record<string, unknown> | null>();
  for (const [name, hook] of hooksOf(file)) {
    const nested = toNested(hook);
    const taken = shared.withoutRegistrations(nested.settings);
    if (taken.removed.length === 0) continue;
    removed.push(...taken.removed.filter((event) => !removed.includes(event)));
    const kept = fromNested(hook, nested, taken.settings);
    replaced.set(name, Object.keys(kept).length === 0 ? null : kept);
  }
  if (removed.length === 0) return { settings: file, removed: [] };
  const left = Object.entries(file as Record<string, unknown>).flatMap(([name, value]) => (replaced.has(name) ? (replaced.get(name) === null ? [] : [[name, replaced.get(name)]]) : [[name, value]]));
  return { settings: Object.fromEntries(left), removed };
}

/** The events of flow's own hook that the shared reading names. Flow reads only the hook it wrote, so that it never adds a second registration beside one it did not. */
function eventsIn(read: (nested: ReturnType<typeof toNested>["settings"]) => string[]): (file: unknown) => string[] {
  return (file) => read(toNested(flowHook(file)).settings);
}

/** What `flow init`, `flow status` and `flow uninstall` ask of Antigravity CLI's hooks file. */
export const hooksFile: Pick<Registering, "registrations" | "hooks" | "registeredEvents" | "staleRegistrations" | "bareRegistrations" | "withRegistrations" | "withoutRegistrations"> = {
  registrations: shared.registrations,
  hooks: shared.hooks,
  registeredEvents: eventsIn(shared.registeredEvents),
  staleRegistrations: eventsIn(shared.staleRegistrations),
  bareRegistrations: eventsIn(shared.bareRegistrations),
  withRegistrations,
  withoutRegistrations,
};
