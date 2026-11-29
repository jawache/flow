// flow/adapter/antigravity/antigravity.ts — the Antigravity CLI adapter's SHELL: the live side of `agy`, wired.
//
// Everything it acts on was decided somewhere else. The dialect is next door in domain.ts; the hook run
// every harness shares is ../hook.ts. This file says where Antigravity CLI's repo is and what it is
// called, and it makes no decisions a reader has to reason about.
//
// It is the one file that hands the rest of flow a `Harness` (../harness.ts), as `antigravity`: flow.ts
// chooses it, and nothing else outside this folder imports it.

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { projectRoot } from "../shell.ts";
import type { Harness, HookPayload, Store } from "../harness.ts";
import { HOOK_WORDS, HOST_SURFACE, REPO_HOOKS, claimsPayload, brainOf, compactionsIn, editedFile, hooksFile, psLine, readPayload, replyOf, startedAs, subagentOf, subagentRecordPath, tokensFromTranscript, turnActions, walksOn, type Subagent } from "./domain.ts";

/** The machine-wide hooks file. flow wrote nothing for Antigravity CLI there, so a run of `flow uninstall --machine` finds nothing of flow's in it. */
function machineSettingsPath(): string {
  return join(homedir(), ".gemini", "config", "hooks.json");
}

/**
 * `agy`'s record of this conversation as a subagent, found by looking in every conversation's folder for it: the record is in the
 * spawning conversation's, which a payload does not name. Null for a session, and when the folder cannot be read.
 */
function subagentOfPayload(payload: HookPayload): Subagent | null {
  const brain = brainOf(payload);
  const conversation = typeof payload["conversationId"] === "string" ? payload["conversationId"] : "";
  if (brain === null || conversation === "") return null;
  try {
    for (const parent of readdirSync(brain)) {
      const file = subagentRecordPath(brain, parent, conversation);
      if (existsSync(file)) return subagentOf(readFileSync(file, "utf8"), parent);
    }
  } catch {
    /* no folder, no record: the conversation is a session */
  }
  return null;
}

/** The command lines of this hook's ancestors, nearest first: `agy` started the hook, and its own command line says how `agy` was started. */
function ancestorCommandLines(): string[] {
  const lines: string[] = [];
  let pid = process.ppid;
  while (walksOn(pid, lines.length)) {
    let asked: ReturnType<typeof psLine> = null;
    try {
      asked = psLine(execFileSync("ps", ["-ww", "-o", "ppid=,args=", "-p", String(pid)], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
    } catch {
      /* a process that is gone has no command line */
    }
    if (asked === null) break;
    lines.push(asked.args);
    pid = asked.ppid;
  }
  return lines;
}

/** Antigravity CLI keeps no store flow reads yet. */
const noStore: Store = { dir: "", exists: false, transcripts: [], ignored: [] };

/** Antigravity CLI, `agy`. A value flow.ts chooses, and what the rest of flow is handed in its place. */
export const antigravity: Harness = {
  id: "antigravity",
  name: "Antigravity CLI",
  detect: { marker: ".agents/hooks.json", program: "agy" },
  // Antigravity CLI runs a repo's hooks file with nobody approving it, in a folder it has not been told to trust.
  trustNote: null,
  noHookNote: null,
  events: HOOK_WORDS,
  // The commit, which git delivers, and what flow answers at a command, a session start, before a model request and a hand-back.
  delivers: { guard: ["command", "commit", "turn-end"], brief: ["session", "file-change", "command", "turn-end"] },
  claims: claimsPayload,
  read: (payload) => readPayload(payload, subagentOfPayload(payload)),
  sessionType: () => startedAs(ancestorCommandLines()),
  reply: replyOf,
  // `agy` sends `continuationActive`, which was false at the `Stop` that follows a held turn.
  saysHeld: false,
  // A breadcrumb added at `PostToolUse` is not shown to the model, and one added at `PreInvocation` is: before its next request.
  showsAt: "pre-invocation",
  projectRoot,
  machineSettingsPath,
  editedFile,
  registering: { repoFile: REPO_HOOKS, hostSurface: HOST_SURFACE, ...hooksFile },
  transcripts: {
    own: (payload) => (typeof payload["transcriptPath"] === "string" && payload["transcriptPath"] !== "" ? payload["transcriptPath"] : null),
    tokens: tokensFromTranscript,
    compactions: compactionsIn,
    turn: turnActions,
    brief: () => "",
    sessionAgent: () => null,
    readStore: () => noStore,
    readTranscript: () => ({ jsonl: "", meta: null }),
    events: () => [],
    requests: () => [],
    head: () => ({ cwd: null, branch: null, started: null }),
    spawns: () => new Map(),
    spawnMeta: () => null,
    steer: () => null,
  },
};
