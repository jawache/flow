// flow/flow.ts — the `flow` binary, and the only file in this package that reaches the world on
// its own account.
//
// It is the CLI SHELL: it reads argv, loads a config file off disk, prints, and sets an exit code.
// Every judgement it prints was made in a domain file that could not have done any of those things
// — which is the same seam the adapter sits on for the live hooks.
//
// EIGHT VERBS, in three halves.
//
//   THE LIVE HALF, invoked by something else rather than by a person:
//     flow hook <event>    what the harness's registrations call, payload on stdin
//     flow hook commit     what git's commit-msg hook calls; it asks git what the commit changes
//
//   THE ASKING HALF, which a person types:
//     flow test [config] [--all]   the repo's own packs' cases, driven — --all for every bound entry's
//     flow status          what is bound here, and what is not wired yet
//     flow replay <file>   a recorded session back through the engine, with no repo and no harness
//     flow facts           what the record and the conversations say about this repo
//
//   THE SETUP, typed once:
//     flow init [--empty] [--harness <names>]  scaffold a config, arm the gate, register the hooks of each harness
//     flow uninstall       remove what init wrote, but the config, before the package goes;
//                          --machine takes the hooks out of the machine-wide settings file too
//
// Anything else refuses, loudly, rather than doing nothing quietly.
//
// The hook and commit verbs are one line each here, and that is the seam working: everything they
// do is the adapter's, and this file only owns argv, the three IO edges and the exit code.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join, resolve } from "node:path";
import { VERSION } from "./version.ts";
import { entriesOrThrow, FlowConfigError } from "./errors.ts";
import { isInstalledPack, loadConfig, type FlowConfig, type LoadedEntry } from "./language/domain.ts";
import { casesOf, runCases, testTail, type CaseResult } from "./checks/domain.ts";
import { claudeCode } from "./adapter/claude/claude.ts";
import { antigravity } from "./adapter/antigravity/antigravity.ts";
import { codex } from "./adapter/codex/codex.ts";
import { commitEntry, projectRoot, registerGrammars } from "./adapter/shell.ts";
import { facts } from "./adapter/archive.ts";
import { readKey, sortPrompts } from "./adapter/jev.ts";
import { hookEntry, realPath } from "./adapter/hook.ts";
import {
  CONFIG_FILE,
  configLoadFault,
  formatFacts,
  reportPage,
  JEV_KEY,
  loadsAsStrippedModule,
  snip,
  withPrompts,
} from "./adapter/domain.ts";
import type { HookResult } from "./adapter/harness.ts";
import { runInit, runStatus, runUninstall, type Terminal, type VerbResult } from "./adapter/product.ts";
import { diffRows, replay, type Row } from "./engine/domain.ts";
import { loadRecording, readRowsFile } from "./engine/state.ts";

// THE HARNESSES this binary runs for. The one place flow chooses them; everything below takes a
// `Harness` and names none. The first is the one a hook payload that no harness claims is run as.
const harnesses = [claudeCode, codex, antigravity] as const;
const harness = claudeCode;

const argv = process.argv.slice(2);

// Loading a TypeScript config makes node print an ExperimentalWarning about type stripping, to
// stderr, on every single run. flow is a GUARD: its binary is invoked by a hook on every write,
// every command and every commit, and stderr is where its refusals are read. Two lines of node
// housekeeping in front of every one of them is how a real message stops being noticed. Replacing
// the default handler rather than passing `--no-warnings` keeps every OTHER warning — a real one
// deserves to be seen.
process.removeAllListeners("warning");
process.on("warning", (w: Error) => {
  if (w.name !== "ExperimentalWarning") process.stderr.write(`${w.stack ?? w.message}\n`);
});

/*
 * TEACH THIS PROCESS TO LOAD THE GUARDED REPO'S TYPESCRIPT ITSELF — registered here, at the top of
 * the binary, before either door below imports a config. The reason flow works in a repo that is
 * not `type: "module"`.
 *
 * `module.registerHooks` is node's synchronous, in-thread loader hook (node >= 22.15, and flow's
 * floor is 24). The load hook is handed a url and returns the source and the format to evaluate it
 * as, so `loadsAsStrippedModule` picks out the consumer's own `.ts` files and this hands node the
 * type-stripped text as `module`. The nearest `package.json` never gets a say, which is the whole
 * point: a config is written in `import` statements and a guard may not require a repo to change
 * its own module system to be guarded.
 *
 * WHY THE SOURCE IS READ HERE rather than asked of `nextLoad`: node decides the format BEFORE the
 * hook chain returns, and `nextLoad(url, { ...context, format: "module" })` is not a request to
 * strip — it hands the raw TypeScript to the ESM compiler, which dies on the first `interface`.
 * Measured on node v24.1.0 while this was written; the failure is a `SyntaxError: Unexpected strict
 * mode reserved word`, pointing at a line that is valid TypeScript.
 *
 * ONE REGISTRATION, at module scope rather than behind a function somebody has to remember to
 * call: the binary has two doors onto a config file (`flow test` loads one by path, the live rails
 * load the repo's own) and this covers both without either knowing it is there.
 *
 * `stripTypeScriptTypes` in `strip` mode erases types and rewrites nothing, so a line number in a
 * stack trace is still the line in the file; `sourceUrl` is what keeps the file's own name on it.
 */
registerHooks({
  load(url, context, nextLoad) {
    if (!loadsAsStrippedModule(url)) return nextLoad(url, context);
    const source = readFileSync(fileURLToPath(url), "utf8");
    return {
      format: "module",
      shortCircuit: true,
      source: stripTypeScriptTypes(source, { mode: "strip", sourceUrl: url }),
    };
  },
});

/**
 * Load a config FILE — the one thing in flow that turns a path into a regime.
 *
 * The import is dynamic and the file is TypeScript, which node runs directly by stripping the types.
 * A node too old to do that fails on the import with a syntax error that says nothing useful about
 * the cause, so the message is rewritten — by `configLoadFault`, which is also what the live hook
 * rail uses, because one breakage described two ways is a guard nobody learns to read.
 */
async function loadFile(path: string): Promise<FlowConfig> {
  const absolute = resolve(process.cwd(), path);
  let module: { default?: unknown };
  try {
    module = (await import(pathToFileURL(absolute).href)) as { default?: unknown };
  } catch (error) {
    throw new Error(configLoadFault(path, (error as Error).message, process.versions.node));
  }
  const config = module.default;
  if (!config || typeof config !== "object" || !Array.isArray((config as FlowConfig).bindings)) {
    throw new Error(
      `${path} has no default export from \`defineConfig([…])\` — that call IS the config, and its result is what flow reads.`,
    );
  }
  // The grammars a config declares are registered the moment it is read, against the config's OWN
  // directory — the same call the hook rail makes, so `flow test` and a live write resolve a
  // language the same way. A config that declares none clears the list, which is what makes
  // `flow test <other-config>` an honest answer rather than one coloured by the last file read.
  registerGrammars((config as FlowConfig).settings, dirname(absolute));
  return config as FlowConfig;
}

/** One line per case, and a hit is quoted with what it should have done instead. */
function report(entries: readonly LoadedEntry[], results: readonly CaseResult[], leftOut = 0, loaded = entries): number {
  const failed = results.filter((r) => !r.ok);
  const bound = entries.filter((e) => e.spec.kind === "guardrail" && !e.spec.disabled).length;
  for (const r of failed) {
    process.stdout.write(`  ✗ ${r.entry} · ${r.expect} case ${r.index + 1}\n      ${r.detail}\n`);
  }
  const disabled = loaded.filter((e) => e.spec.disabled).length;
  const tail = testTail(disabled, leftOut);
  if (failed.length === 0) {
    process.stdout.write(`flow test — ${results.length} cases over ${bound} guardrails, all green${tail}\n`);
    return 0;
  }
  process.stdout.write(
    `flow test — ${failed.length} of ${results.length} cases failed, over ${bound} guardrails${tail}\n`,
  );
  return 1;
}

async function test(path: string, all: boolean): Promise<number> {
  const config = await loadFile(path);
  // Every refusal, not the first: a config with three mistakes should report three, and the second
  // one is usually the informative one.
  const entries = entriesOrThrow(loadConfig(config));
  if (all) return report(entries, await runCases(entries));
  // The repo is the git work tree that holds the config, or the config's folder when there is none. A pack's file is judged with its links followed: the `flow`
  // pack is reached through a link in `node_modules` that points back into this checkout.
  const root = realPath(projectRoot(dirname(resolve(process.cwd(), path))));
  const own = entries.filter((e) => !isInstalledPack(e.origin && realPath(fileURLToPath(e.origin)), root));
  const leftOut = entries.filter((e) => !own.includes(e)).reduce((n, e) => n + casesOf(e), 0);
  return report(own, await runCases(own), leftOut, entries);
}

/**
 * A hook's three IO edges, performed. The ONE place flow turns an answer into an exit code.
 *
 * The adapter decides what to say and how loudly; this writes it. Keeping the write here rather
 * than inside the adapter is what lets every rail be asserted as a value in a unit test — the whole
 * reason `HookResult` is data and not a `process.exit`.
 */
function perform(result: HookResult): void {
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  process.exitCode = result.exitCode;
}

/** `--name value` and `--name`, off a flat argv. The whole of flow's option dialect. */
function flag(args: readonly string[], name: string): string | null {
  const at = args.indexOf(`--${name}`);
  if (at === -1) return null;
  const next = args[at + 1];
  return next === undefined || next.startsWith("--") ? "" : next;
}

/** A folder an option names, from where the command was run. Null when the option is not given. */
function pathFlag(args: readonly string[], name: string): string | null {
  const value = flag(args, name);
  return value === null || value === "" ? null : resolve(process.cwd(), value);
}

const positional = (args: readonly string[]): string[] => {
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const word = args[i] as string;
    if (!word.startsWith("--")) {
      out.push(word);
      continue;
    }
    const next = args[i + 1];
    if (next !== undefined && !next.startsWith("--")) i += 1;
  }
  return out;
};

/**
 * REPLAY — J5.2, and the one verb that proves the seam rather than using it.
 *
 * A recording is the canonical event stream plus the answers the checks reached for while it was
 * live, so this opens no file the recording did not bring with it, runs no command, and asks git
 * nothing. `--against` diffs the judgements it produced against a live log: an EMPTY diff is the
 * proof, and it is what makes a bug a fixture before it is a fix.
 */
async function replayFile(args: readonly string[]): Promise<number> {
  const [file, configPath] = positional(args);
  if (file === undefined) {
    process.stderr.write("flow replay <recording.jsonl> [config] [--against <log.jsonl>]\n");
    return 2;
  }
  const config = await loadFile(configPath ?? CONFIG_FILE);
  const load = loadConfig(config);
  const recording = loadRecording(resolve(process.cwd(), file));
  if (recording.steps.length === 0) {
    process.stderr.write(`flow replay — ${file} holds no steps. Arm the recorder with \`touch .flow/record\`.\n`);
    return 2;
  }
  const result = await replay({ load, recording, settings: config.settings });

  // A row is read back off disk, so every field is `unknown` until something says otherwise — and
  // a subject can be a whole multi-line shell command, which would break the one-line-per-judgement
  // promise this listing makes. `snip` is the ONE "make it printable and short", ellipsis and all.
  const said = (row: Row, key: string): string => snip(row[key], 100);
  const judgements = result.rows.filter((row) => row.kind === "guardrail" || row.kind === "breadcrumb");
  for (const row of judgements) {
    const subject = said(row, "subject");
    process.stdout.write(
      row.kind === "guardrail"
        ? `  ✗ ${said(row, "id")} · ${said(row, "moment")}${subject === "" ? "" : ` · ${subject}`}\n`
        : `  🍞 ${said(row, "id")} · ${said(row, "moment")} · ${said(row, "cause")}\n`,
    );
  }
  process.stdout.write(
    `flow replay — ${recording.steps.length} steps · ${judgements.filter((r) => r.kind === "guardrail").length} blocked · ` +
      `${judgements.filter((r) => r.kind === "breadcrumb").length} shown, with no repo and no harness\n`,
  );

  // An unanswered reach means the recording did not capture something a check asked for, so the
  // verdict above rests on a silence rather than on evidence. It is reported as a failure, never
  // absorbed — a replay you cannot trust is worse than none.
  for (const miss of result.unanswered)
    process.stderr.write(`  ! the recording never answered a ${miss.kind} of \`${miss.asked}\`\n`);

  const against = flag(args, "against");
  if (against === null) return result.unanswered.length > 0 ? 1 : 0;
  const differences = diffRows(result.rows, readRowsFile(resolve(process.cwd(), against)));
  for (const row of differences) process.stderr.write(`  ${row.side === "replay" ? "+" : "-"} [${row.at}] ${row.row}\n`);
  process.stdout.write(
    differences.length === 0
      ? `flow replay — the replay and ${against} agree on every block and every injection. Diff empty.\n`
      : `flow replay — ${differences.length} difference(s) against ${against}.\n`,
  );
  return differences.length === 0 && result.unanswered.length === 0 ? 0 : 1;
}

/**
 * FACTS — what the record and the conversations say about this repo.
 *
 * The numbers come from flow's own rows and the pointers come from the transcripts, and the two
 * are never mixed: `--json` hands the whole structure over for a reader that wants to do its own
 * thinking, and `formatFacts` is the headline for one that does not. The prose is a pure home's,
 * not this file's — a report is a pile of branches about what a reader most needs to know, and the
 * branch that matters most is the one that fires least.
 *
 * `--report <file>` writes the page `reportPage` builds, beside either output.
 */
async function readFacts(args: readonly string[]): Promise<number> {
  const root = process.cwd();
  const config = existsSync(join(root, CONFIG_FILE)) ? await loadFile(CONFIG_FILE) : null;
  const load = config === null ? ({ ok: true, entries: [] } as const) : loadConfig(config);
  const limit = flag(args, "limit");
  const since = flag(args, "since");
  // Jev sorts the prompts, so it needs its key: without it, and without `--no-prompts`, nothing is read.
  const sorting = flag(args, "no-prompts") === null;
  const key = sorting ? readKey(root) : null;
  if (sorting && key === null) {
    process.stdout.write(`flow facts sends each prompt to Jev and needs ${JEV_KEY}: set it in the environment, in a .env file in the repo's root that git ignores, or in the .env of flow's main checkout, or pass --no-prompts\n`);
    return 1;
  }
  const counted = facts(root, load, harnesses, {
    session: flag(args, "session"),
    branch: flag(args, "branch"),
    limit: limit === null || limit === "" ? null : Number(limit),
    all: flag(args, "all") !== null,
    largest: flag(args, "largest") !== null,
    since: since === null || since === "" ? null : Date.parse(since),
    mark: flag(args, "mark") !== null,
    transcripts: pathFlag(args, "transcripts"),
    log: pathFlag(args, "log"),
    testRuns: config?.settings.testRuns,
  });
  const read = withPrompts(counted, key === null ? null : await sortPrompts(counted.narrative.prompts, key));

  const report = pathFlag(args, "report");
  if (report !== null) writeFileSync(report, reportPage(read));
  if (flag(args, "json") !== null) {
    process.stdout.write(`${JSON.stringify(read, null, 2)}\n`);
    return read.health.blocked === null ? 0 : 1;
  }
  const lines = formatFacts(read);
  process.stdout.write(`${lines.join("\n")}\n`);
  return read.health.blocked === null ? 0 : 1;
}

/**
 * The person at the keyboard, when there is one: `flow init` asks questions only when its standard
 * input and output are both a terminal. An agent or a script runs it with neither, and it prompts for nothing.
 */
function terminal(): (Terminal & { readonly close: () => void }) | null {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return null;
  const lines = createInterface({ input: process.stdin, output: process.stdout });
  return {
    ask: (question) => lines.question(question),
    say: (text) => {
      process.stdout.write(text);
    },
    close: () => {
      lines.close();
    },
  };
}

const [verb, ...rest] = argv;

if (argv.includes("--version") || argv.includes("-v")) {
  process.stdout.write(`${VERSION}\n`);
} else if (verb === "test") {
  try {
    const [path = "flow.config.ts"] = rest.filter((a) => a !== "--all");
    process.exitCode = await test(path, rest.includes("--all"));
  } catch (error) {
    // A config that will not load is a REFUSAL, printed whole. Exit 2 rather than 1, because
    // "your rules are broken" and "your rules caught something" are different answers and a
    // caller — a hook, a git gate, a CI step — must be able to tell them apart.
    process.stderr.write(`${error instanceof FlowConfigError ? error.message : (error as Error).message}\n`);
    process.exitCode = 2;
  }
} else if (verb === "hook" && rest[0] === "commit") {
  // Git's hook, not the harness's: it carries no payload on stdin, so it never reaches the reader.
  perform(await commitEntry(rest.slice(1), process.cwd()));
} else if (verb === "hook") {
  perform(await hookEntry(harnesses, rest[0] ?? "", process.cwd()));
} else if (verb === "commit") {
  // The name an older pre-commit hook calls. Kept so those commits still run the gate;
  // `flow status` tells the repo to update the hook, and the file list it passes is ignored.
  perform(await commitEntry(rest, process.cwd(), true));
} else if (verb === "init" || verb === "status" || verb === "uninstall") {
  // The product surface. Each answers with the same three edges every other verb does, which is why
  // none of them writes to a stream or picks an exit code of its own.
  let answer: VerbResult;
  if (verb === "init") {
    const person = terminal();
    try {
      answer = await runInit(process.cwd(), rest, harnesses, person);
    } finally {
      person?.close();
    }
  } else if (verb === "uninstall") answer = runUninstall(process.cwd(), rest, harnesses);
  else answer = await runStatus(process.cwd(), rest, harnesses);
  if (answer.stdout) process.stdout.write(answer.stdout);
  if (answer.stderr) process.stderr.write(answer.stderr);
  process.exitCode = answer.exitCode;
} else if (verb === "replay" || verb === "facts") {
  try {
    process.exitCode = verb === "replay" ? await replayFile(rest) : await readFacts(rest);
  } catch (error) {
    // Same split as `flow test`: exit 2 is "your rules are broken", exit 1 is "the answer is no".
    process.stderr.write(`${error instanceof FlowConfigError ? error.message : (error as Error).message}\n`);
    process.exitCode = 2;
  }
} else {
  process.stderr.write(
    [
      `flow ${VERSION}`,
      "",
      "  flow init [--empty] [--harness <names>]  scaffold flow.config.ts, arm the git gate, register each harness's hooks",
      "  flow uninstall         remove what flow init wrote here, but flow.config.ts — before npm uninstall",
      "                         --machine also removes flow's hooks from the machine-wide settings file",
      "  flow status [--json]   what is bound here, at which moments — and what is not wired yet",
      "  flow test [config] [--all]  run the cases of the repo's own packs — --all runs every bound entry's (default config: flow.config.ts)",
      `  flow hook <event>      a harness hook, payload on stdin — ${harness.events.join(" · ")}`,
      "  flow hook commit [<file>]  git's commit-msg gate, over the staged changes and the message in <file> — --all for the whole tree",
      "  flow replay <file>     a recorded session, back through the engine — --against <log> diffs it",
      "  flow facts             what the record and the conversations say about this repo — --json for all of it, --no-prompts to skip Jev",
      "",
    ].join("\n"),
  );
  process.exitCode = 2;
}
