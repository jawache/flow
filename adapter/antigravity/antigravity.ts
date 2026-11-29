// flow/adapter/antigravity/antigravity.ts — the Antigravity CLI adapter's SHELL: the live side of `agy`, wired.
//
// Everything it acts on was decided somewhere else. The dialect is next door in domain.ts; the hook run
// every harness shares is ../hook.ts. This file says where Antigravity CLI's repo is and what it is
// called, and it makes no decisions a reader has to reason about.
//
// It is the one file that hands the rest of flow a `Harness` (../harness.ts), as `antigravity`: flow.ts
// chooses it, and nothing else outside this folder imports it.

import { homedir } from "node:os";
import { join } from "node:path";
import { projectRoot } from "../shell.ts";
import type { Harness, Store } from "../harness.ts";
import { HOOK_WORDS, HOST_SURFACE, REPO_HOOKS, claimsPayload, compactionsIn, editedFile, hooksFile, readPayload, replyOf, tokensFromTranscript, turnActions } from "./domain.ts";

/** The machine-wide hooks file. flow wrote nothing for Antigravity CLI there, so a run of `flow uninstall --machine` finds nothing of flow's in it. */
function machineSettingsPath(): string {
  return join(homedir(), ".gemini", "config", "hooks.json");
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
  read: readPayload,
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
