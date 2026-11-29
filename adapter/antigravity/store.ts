// flow/adapter/antigravity/store.ts — Antigravity CLI's transcript store, read after the fact.
//
// `agy` keeps one folder to a conversation under `~/.gemini/antigravity-cli/brain/`, for every project of the machine. Read-only,
// always: nothing here creates, moves or deletes anything under `~/.gemini`. Which files are a conversation's and which
// conversations are this repo's (`classifyStore`) are decided in domain.ts; this opens files.

import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { sessionIds } from "../../engine/state.ts";
import { readText, storedTranscripts } from "../shell.ts";
import type { SpawnMeta, Store, StoredTranscript } from "../harness.ts";
import { classifyStore, spawnMeta } from "./domain.ts";

/** The folder `agy` keeps its conversations in. A `home` passed in is taken as the user's home. */
export function brainDir(home?: string): string {
  return join(home ?? homedir(), ".gemini", "antigravity-cli", "brain");
}

/** The names in a folder, or none when it cannot be read. */
function names(at: string): string[] {
  try {
    return readdirSync(at);
  } catch {
    return [];
  }
}

/** The files `classifyStore` sorts: each conversation's transcripts and each record of a subagent it started, found by the two shapes there are. */
function listing(dir: string): string[] {
  const out: string[] = [];
  for (const conversation of names(dir)) {
    const system = join(dir, conversation, ".system_generated");
    for (const file of ["transcript_full.jsonl", "transcript.jsonl"]) if (existsSync(join(system, "logs", file))) out.push(`${conversation}/.system_generated/logs/${file}`);
    for (const record of names(join(system, "subagents"))) if (record.endsWith(".json")) out.push(`${conversation}/.system_generated/subagents/${record}`);
  }
  return out;
}

/**
 * What `agy` has recorded that this repo had. No line of a transcript names a folder, so the conversations are the ones the repo's
 * `.flow/log/` has a session log of. A `copy` is a folder kept elsewhere, laid out as `brain/` is, and all of it is read.
 */
export function readStore(cwd: string, home?: string, copy?: string): Store {
  const dir = copy ?? brainDir(home);
  if (!existsSync(dir)) return { dir, exists: false, transcripts: [], ignored: [] };
  const logged = copy === undefined ? new Set(sessionIds(cwd)) : null;
  return { dir, exists: true, transcripts: storedTranscripts(dir, classifyStore(listing(dir), logged)), ignored: [] };
}

/** One conversation's bytes, and the record of it in its parent's folder when it is a subagent's. */
export function readTranscript(dir: string, held: StoredTranscript): { jsonl: string; meta: SpawnMeta | null } {
  return { jsonl: readText("", held.file) ?? "", meta: held.ref.meta === null ? null : spawnMeta(readText("", join(dir, held.ref.meta))) };
}
