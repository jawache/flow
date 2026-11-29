// guards/house.ts — THIS REPO'S TERRAIN, and the one pack here that is about this repo itself.
//
// Everything else this repo's guard binds is the one pack flow ships, `flow`, from
// `@jawache/flow/packs`, the eight packs of `@jawache/flow-packs`, and `work` beside this file in
// `guards/`. What is in this file is the half that could never
// travel: the project map, this package's internal layout, the one-way import fences that ARE its
// architecture, and one ratchet about its own verb surface. "House" is what a repo's own pack is
// called; the line between it and a shipped pack is a module boundary and nothing more.
//
// It imports `@jawache/flow` — the public door — exactly as any other repo's guard does, never a
// layer path. That is deliberate: the doors are proved by a real
// consumer, and this one is the first to notice when either stops exporting something.

// EVERYTHING from the grammar door, and nothing from the packs door any more. Until F5 this file
// took one configured check from `@jawache/flow/packs` — a verb ratchet no shipped pack ever bound,
// which turned out to be `commitReason` with one condition missing. The condition is core now, so
// the house pack binds a stock check like every other entry here does.
import {
  breadcrumb,
  commit,
  commitReason,
  definePack,
  depcruise,
  guardrail,
  protectedPath,
  session,
  fileChange,
} from "@jawache/flow";

/**
 * HOW `flow.ts` REGISTERS A VERB, as a regex over a diff's ADDED lines — and it is ONE shape,
 * because that is how many shapes the file has: an `else if (verb === "x")` chain, top to bottom.
 *
 * IT WAS THREE, AND ALL THREE WERE WRONG. The list read `case "x":`, `command === "x"` and
 * `sub === "x"` — the work CLI's shapes, inherited wholesale when the ratchet was a shared check
 * with those spellings baked in. `flow.ts` contains not one `case` line and never has, so the entry
 * below could not fire on a real diff of the file it names. It loaded, it counted, `flow status`
 * showed it armed, and its own cases were green because they were written against synthetic lines
 * this file cannot produce. That is the exact failure flow exists to delete, sitting in flow's own
 * house pack, and it was equally dead before the parameter existed — making the shapes visible at
 * the binding is what let anyone see it.
 *
 * So the rule now is: the list is the surface's fact, not a fleet's. A shape this file does not
 * spell does not belong here, and the block case below is driven off a line `flow.ts` really has.
 */
const REGISTERS = ['verb\\s*===\\s*"([a-z][a-z-]*)"'];

/** The punctuation a finished line of prose ends on. Anything else is a sentence still going. */
const FINISHED = /[.:;!?)"—]$/;

/** A whole string literal, alone on its line — the shape every element of a prose array has. */
const ELEMENT = /^\s*"((?:[^"\\]|\\.)*)",?$/;

/**
 * Every line of a pack's PROSE that is a hand-wrapped continuation of the line above it, 1-based.
 *
 * The rule it enforces is one sentence — a string in `.text(…)` or `.message(…)` is never broken
 * across lines to fit an editor — and the reason is that nothing human reads it: the model gets one
 * string, and the wrap is invisible there and load-bearing nowhere. What it costs is real: a reader
 * comparing two entries cannot tell a deliberate line break from a wrap.
 *
 * A CONTINUATION, precisely: the previous element did not finish (no closing punctuation) and this
 * one opens with a space or a lower-case letter. That pair is what separates a wrap from the two
 * shapes that legitimately indent — an aligned table and a bulleted list — where every line is a
 * complete unit of its own and the line above it ends on a full stop or a bracket. Both live in
 * the fcis pack today, and neither is a wrap.
 *
 * Only prose is read. A `.check(…)`'s option arrays are full of one-word strings on their own
 * lines — regexes, globs, command examples — and none of them is a sentence at all.
 */
export function handWrappedProse(text: string): number[] {
  const lines = text.split("\n");
  const wrapped: number[] = [];
  let inProse = false;
  let previous: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string;
    if (/\.(text|message)\(\s*$/.test(line)) {
      inProse = true;
      previous = null;
      continue;
    }
    if (!inProse) continue;
    if (/^\s*(\]|\))/.test(line)) {
      inProse = false;
      continue;
    }
    const element = ELEMENT.exec(line);
    if (element === null) {
      previous = null;
      continue;
    }
    const content = element[1] as string;
    if (previous !== null && !FINISHED.test(previous.trimEnd()) && /^(\s|[a-z])/.test(content)) wrapped.push(i + 1);
    previous = content;
  }
  return wrapped;
}

/** A breadcrumb entry opening: the key, and the verb that says which kind of entry it is. */
const BREADCRUMB_KEY = /^\s*([A-Za-z_][A-Za-z0-9_]*):\s*breadcrumb\(\)/;

/**
 * Every breadcrumb whose key carries no doc comment, as `{ name, line }` (1-based).
 *
 * A breadcrumb's text is INSTRUCTIONS — it tells an agent what to do and never explains itself —
 * so the only place its reason can live is a doc comment on its key, and that comment is where
 * it is said, for whoever edits the entry next. Left empty, the entry is one nobody can judge: the
 * delete-it test — what goes wrong in a repo without this — has no answer in the file.
 *
 * IMMEDIATELY ABOVE, so the comment is unmistakably the key's: a note wedged between the comment
 * and the key is a comment a tool may no longer attach to anything. Placement notes go above the
 * doc comment.
 */
export function breadcrumbsWithoutWhy(text: string): { name: string; line: number }[] {
  const lines = text.split("\n");
  const bare: { name: string; line: number }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const opening = BREADCRUMB_KEY.exec(lines[i] as string);
    if (opening === null) continue;
    if ((lines[i - 1] ?? "").trimEnd().endsWith("*/")) continue;
    bare.push({ name: opening[1] as string, line: i + 1 });
  }
  return bare;
}

/** The `version` a package.json names, or null when it names none or does not parse. */
function packageVersion(text: string): string | null {
  try {
    const parsed: unknown = JSON.parse(text);
    const version = typeof parsed === "object" && parsed !== null ? (parsed as { version?: unknown }).version : undefined;
    return typeof version === "string" ? version : null;
  } catch {
    return null;
  }
}

/** What this repo calls pure. The import fence's `pure` layer is exactly this list. */
export interface Terrain {
  /**
   * Every pure HOME, as the fence names them — the same list `fcis` is given.
   *
   * A PARAMETER rather than a copy: stated twice, the day a pure home is added or renamed one of
   * the two is updated and the other quietly keeps fencing a shape nobody writes any more. The
   * rails would move and the fence would not, and both would still read as armed.
   */
  readonly pure: readonly string[];
}

/**
 * This repo's own terrain — the half of its guard that could never travel.
 *
 * The project map, the package's internal layout, the one-way import fences that ARE its
 * architecture, the ratchet on its own verb surface. Everything a stranger's repo would recognise is the one pack
 * flow ships, bound from `@jawache/flow/packs`; "house" is what a repo's own pack is called, and
 * the line between it and a shipped pack is a module boundary and nothing more.
 */
export const house = definePack("house", (repo: Terrain) => ({
  /**
   * Without it, every session in this repo starts by rediscovering what flow is, which of the two
   * doors it is behind, and which of the two suites answers the question it is about to ask.
   */
  orientation: breadcrumb()
    .at(session)
    .description("The project map — what flow is, where things live, how a change is proved.")
    .text(
      [
        "Purpose. You are in `flow`: guardrails and breadcrumbs as code for coding agents. It is one package, `@jawache/flow`: the engine, the `flow` binary and the one pack it ships, `flow`. A guarded repo's whole guard is one TypeScript file that imports from here. Code outside the package imports two files: `index.ts` is the grammar (`@jawache/flow`), and `packs/index.ts` is the shipped pack (`@jawache/flow/packs`). The layout is by pipeline stage, `language → checks → engine → adapter`, with one `domain.ts` for each layer. This repo's guard is flow itself. `flow.config.ts` binds `flow` through `node_modules/@jawache/flow`, a link back to this checkout, so a missing export or a broken bundle refuses this repo's next commit first. It also binds eight packs from `@jawache/flow-packs`, installed from its GitHub tag, and `work` and `house`, written in `guards/` and shipped to nobody. A guarded repo installs flow from a GitHub tag that holds the built files, never from npm. flow's state is `.flow/`, which git ignores. Tests are vitest. People read `docs/user/`, and `docs/agent/` is archival context.",
        "## Rules",
        "- `HSE-R2` In a new clone or worktree, run `just install` first.",
        "  why: It links `node_modules/@jawache/flow` back to this checkout.",
        "- `HSE-R3` To run one test, pass `just test` a test file and a name.",
        "- `HSE-R4` To check that the guard works, run `just guard-status`.",
        "- `HSE-R5` To prove the rules of a pack in `guards/`, run `just test-rules`.",
        "- `HSE-R6` To prove the shipped pack, run `just test-packs`.",
        "  why: It runs the pack in a throwaway repo that has never had flow.",
        "- `HSE-R7` To run every bound rule's cases, those of flow-packs included, run `flow test --all`.",
        "- `HSE-R8` To check coverage of the pure home, run `just test-coverage`.",
        "- `HSE-R9` Do not import a layer path from outside the package.",
        "- `HSE-R10` If you add or drop an export of `index.ts` or `packs/index.ts`, change its exact-list test.",
        "- `HSE-R11` Change a `@jawache/flow-packs` pack in its own repo, github.com/jawache/flow-packs.",
        "- `HSE-R12` Before `just release`, run `just release-check` until it is green.",
        "- `HSE-R13` Do not push a release or publish the package. The human types the push.",
      ].join("\n"),
    ),

  /**
   * Without it, a file lands wherever the last repo the author worked in would have put it — a
   * `pure/` folder, a `core/` folder, a second shared module — and the pipeline's one-way shape
   * survives only as long as whoever knows it is in the room.
   */
  layout: breadcrumb()
    .at(fileChange)
    .on("language/**", "checks/**", "engine/**", "adapter/**", "packs/**", "tools/**")
    .description("How the package is laid out — the pipeline layers, one domain.ts each, and the one shared file.")
    .text(
      [
        "Purpose. This package is laid out by pipeline stage, not by topic. The pipeline runs one way: `language → checks → engine → adapter`. The fences are in `house.importBoundaries` in `guards/house.ts`, which refuses a commit that crosses one, and they are why a recorded session can replay with no harness.",
        "· `language/` is the config grammar, which a config file and a pack import: sentences, packs, moments, categories, the Ctx contract and the load.",
        "· `checks/` is the stock checks, as typed functions over ctx.",
        "· `engine/` is matching, categories, effects and the state home.",
        "· `adapter/` is the seam between flow and the harness that runs the agent. `harness.ts` is the interface. The files beside it are flow's own product, which takes a `Harness` and names none: `shell.ts`, `hook.ts`, `product.ts`, `archive.ts` and `domain.ts`. `adapter/claude/`, `adapter/codex/` and `adapter/antigravity/` each hold everything that knows one harness.",
        "· `packs/` is the one pack the package ships, `flow`, behind `@jawache/flow/packs`. It is content written in the grammar, not a pipeline stage.",
        "· `guards/` is this repo's own packs, `work` and `house`, shipped to nobody.",
        "· `tools/` is the code behind a justfile recipe, and none of it ships.",
        "· `e2e/` is the three end-to-end suites, which spawn the built binary over a throwaway git repo, and `harness.ts`, which all three drive. None of it ships. `bash-corpus.test.ts` is there too, because only `e2e/` may import both the adapter and `tools/`.",
        "· `glob.ts`, at the package root, is the one shared file of the product.",
        "## Rules",
        "- `LAY-R1` Import a layer behind yours in the pipeline, never one ahead of it.",
        "- `LAY-R2` Put a layer's pure code in its one `domain.ts`, with `domain.test.ts` beside it.",
        "- `LAY-R3` Do not add a `pure/` folder, a `core/` folder or a second shared file.",
        "  why: A folder of one file for each topic hid which checks were the same check.",
        "- `LAY-R4` In a `domain.ts`, reach the world only through ctx: no `node:fs`, `child_process` or `process.env`.",
        "- `LAY-R5` Do not import a harness's folder from outside it, except in `flow.ts`.",
        "- `LAY-R6` In `packs/`, import `../index.ts` and nothing else in the package.",
        "- `LAY-R7` In `guards/`, import `@jawache/flow` and nothing else in the package.",
        "- `LAY-R8` Do not import `packs/`, `tools/` or `e2e/` from the package.",
        "- `LAY-R9` Put a test beside the code it is about, unless it spawns the built binary.",
        "- `LAY-R10` Put a fixture pack that an end-to-end suite writes into a temp repo in `__fixtures__/`.",
      ].join("\n"),
    ),

  /**
   * Without it, the next rule that needs one fact about a command — its program, a heredoc, a
   * redirect — gets a regex over the raw line or a splitter of its own, and the false refusals
   * #17 removed come back one reader at a time: a verb in one command paired with a target in the
   * next, a banned name read out of a quoted argument, a backtick in a quoted heredoc read as live.
   * Five hand-written scanners grew that way before the parse replaced them all.
   */
  shellParse: breadcrumb()
    .at(fileChange)
    .on("language/domain.ts", "checks/domain.ts", "engine/domain.ts", "adapter/domain.ts", "adapter/claude/domain.ts", "adapter/codex/domain.ts", "adapter/antigravity/domain.ts", "packs/**", "guards/**")
    .description("Every reading of a shell command goes through the one parse — never a regex or a splitter over the raw line.")
    .text(
      [
        "Purpose. Every reading of a shell command goes through one parse. `parseCommandLine` in `language/domain.ts` parses the line as bash with `unbash`, once. Checks read it as `ctx.commands`, and the adapter's read and recipe detection read the same walk as `parseShellSteps`. How the parse works and what it cannot know: `docs/user/reference/parse.md`. Why: `docs/user/explanation/what-flow-reads.md` § At a command: the parse.",
        "## Rules",
        "- `PRS-R1` In a check, a pack or a guard, read `ctx.commands`.",
        "- `PRS-R2` If an older engine may pass no parse, read `shellCommands(ctx)` and `gitCommands(ctx)`.",
        "- `PRS-R3` To find which command runs, compare `programName(c.program)` and `c.args`, or name the command with `banCommands`.",
        "- `PRS-R4` Do not match a regex against a command's `text` or against `ctx.command`.",
        "- `PRS-R5` Use a regex only for text, such as a commit message, a file or a heredoc's body.",
        "- `PRS-R6` Do not split the line on `;`, `&&`, `|` or a newline.",
        "- `PRS-R7` Do not scan for where a quote, a `$(` or a heredoc closes.",
        "- `PRS-R8` Never find a program, an argument, a heredoc, a substitution or a redirect with a regex on the raw line.",
        "- `PRS-R9` If the parse lacks a fact the rule needs, add it to the parse in `language/domain.ts`.",
        "- `PRS-R10` When you add a fact to the parse, add its row to `docs/user/reference/ctx.md`.",
        "- `PRS-R11` If `ctx.commands` is null, stand aside, or look for the program and its arguments as whole words.",
        "  why: A null means the line did not parse: \"cannot tell\".",
        "- `PRS-R12` If a pattern spans commands on purpose, set `wholeLine` on `banCommands`.",
        "  why: It matches the line less its heredoc bodies, which the same parse cuts.",
      ].join("\n"),
    ),

  // The fence config IS this repo's architecture, so it is local by design — the dialect comes
  // from the package, the boundaries are ours. See https://github.com/sverweij/dependency-cruiser.
  importBoundaries: guardrail()
    .at(commit)
    .description("Directed import fences over the real import graph — the pipeline runs one way, and the packs sit outside it.")
    .check(
      depcruise({
        // Named folder by folder rather than swept with `**`, so the cruise never walks
        // node_modules, dist/ or the deliberately-wrong fixtures. The leading `*.ts` is the
        // package root — index.ts, flow.ts, glob.ts, errors.ts, version.ts.
        scan: "{*.ts,language/**/*.ts,checks/**/*.ts,engine/**/*.ts,adapter/**/*.ts,packs/**/*.ts,guards/**/*.ts,tools/**/*.ts,e2e/**/*.ts}",
        layers: {
          // THE SAME LIST the fcis rails are scoped to, handed in once by the config. This package
          // keeps no pure folder and states its pure home as a filename per pipeline layer, plus
          // the one shared file.
          pure: repo.pure,
          // Glob-shaped on purpose: depcruise reports builtins stripped of `node:`, and the
          // dialect reads a bare name as an npm package — so "path*" is the one spelling that
          // matches the builtin.
          "node-path": ["path*", "node:path"],
          // A PARSER, and that is why it may sit in the pure allowlist. The `astGrep` check reaches
          // it with a dynamic `import()`, which depcruise sees as a real edge out of the pure home.
          // Spelled as a PATH glob, not as a bare name: the dialect reads a bare name as an npm
          // package and anchors it, which cannot work for a SCOPED package.
          "astgrep-lib": ["**/node_modules/@ast-grep/napi/**"],
          // THE OTHER PARSER, and it sits in the allowlist for the same reason: `unbash` reads a
          // shell line as bash, with no dependencies and no I/O, and the parse behind
          // `ctx.commands` lives in the pure home. Spelled twice: depcruise cannot resolve the
          // package through its `exports` and reports the edge as the bare name, which `unbash*`
          // matches the way `path*` matches a builtin; the bare `unbash` is the path under
          // node_modules, for the day it resolves.
          "unbash-lib": ["unbash*", "unbash"],
          // THE PACKAGE ROOT — index.ts, flow.ts, glob.ts, errors.ts, version.ts and the three
          // test files beside them. A layer for ONE reason: without it these files belong to no
          // layer at all, so every `from:` rule below skips them and an import of `e2e/` from
          // `index.ts` — the public door, the file whose contents ARE the shipped surface — passed
          // the fence that says nothing may import e2e. A claim with a hole where the door is.
          //
          // A star because the layer is EVERY `.ts` at the root, not because a bare name would be
          // misread — the dialect reads a dotted entry with no slash as a root-relative path now,
          // so `index.ts` would name that one file correctly. Here the whole level is wanted.
          root: ["*.ts"],
          language: ["language/**"],
          checks: ["checks/**"],
          engine: ["engine/**"],
          adapter: ["adapter/**"],
          // THE ADAPTER, TWO WAYS. A harness is one folder, `adapter/claude/` for Claude Code, and
          // flow's own product is everything else in `adapter/`: `harness.ts` (the interface), the
          // shell every harness shares, `init`, `status`, `uninstall` and `facts`. The product is
          // handed a `Harness` and names none, so a second harness is a second folder and no change to
          // the product. Both are layers inside `adapter` above, which still carries every fence the
          // pipeline has.
          "claude-code": ["adapter/claude/**"],
          codex: ["adapter/codex/**"],
          antigravity: ["adapter/antigravity/**"],
          product: { path: ["adapter/**"], not: ["adapter/claude/**", "adapter/codex/**", "adapter/antigravity/**"] },
          // THE PACK THE PACKAGE SHIPS, and it is NOT a pipeline stage — it is content written in
          // the grammar, so it sits outside the one-way run rather than at the end of it. Its fence
          // is the strictest here and it is two rules: a pack may reach the public door and nothing
          // else, and nothing may reach a pack.
          packs: ["packs/**"],
          // THE CODE BEHIND THE RECIPES, and a layer for the same reason `guards` is one: it is a
          // CONSUMER of the public doors, and nothing in the package may reach back into it. Without the layer these files belong
          // to no layer at all, which is the hole the `root` entry above was added to close.
          tools: ["tools/**"],
          // THIS REPO'S GUARD, as code. It is a CONSUMER of the public door and of nothing else —
          // the same fence a stranger's guard obeys from outside the package, which is what makes
          // this one worth having: it is the proof the door works from the outside.
          guards: ["guards/**"],
          // THE END-TO-END SUITES. Named as a layer for ONE reason and it is the inward half: no
          // file in this package may import e2e/. Outward it is deliberately unfenced — the whole
          // job of these three is to reach the product from outside, and two of them did exactly
          // that from inside `adapter/` and `packs/` until F5 moved them here, which is the fence
          // being asked for by the shape rather than imposed on it.
          e2e: ["e2e/**"],
        },
        only: {
          // The pure home reaches pure code, `node:path` and two parsers, and nothing else. No
          // disk, no process, no clock — that is what makes a `.test()` case and a replay drive
          // the same code, and it is this package's one load-bearing invariant.
          pure: ["pure", "node-path", "astgrep-lib", "unbash-lib"],
        },
        except: ["type-only"],
        forbid: [
          // The pipeline runs one way: language → checks → engine → adapter. A layer may reach
          // BACKWARD (checks import the grammar's types; the engine imports both) and never
          // forward, so each stage below names every stage after it.
          { from: "language", to: "checks", why: "the grammar defines what a check IS; the moment it imports one, the sentence types depend on the library written in them" },
          { from: "language", to: "engine", why: "the grammar is what the engine reads — a config file's types cannot depend on the thing that will later run them" },
          { from: "language", to: "adapter", why: "flow.config.ts imports the grammar, so a grammar reaching the adapter would put Claude Code's hook payloads in every config author's type graph" },
          { from: "checks", to: "engine", why: "a check answers about one event and knows nothing of matching, scoping or effects — that coupling is what made the old engine's registry unreplayable" },
          { from: "checks", to: "adapter", why: "a check reads the world only through ctx; importing the adapter is how it would reach past ctx to the harness, and determinism-given-ctx is what replay stands on" },
          { from: "engine", to: "adapter", why: "the engine must not be able to tell which harness recorded an event — that is the seam a second harness fills and the reason a recorded session replays without one" },
          // INSIDE THE ADAPTER, the seam itself. A harness is chosen once, in flow.ts, and handed to the
          // product as a `Harness`; a product file that imported the harness would name it, and the
          // second harness would then be a change to the product, which is what the seam is for.
          { from: "product", to: "claude-code", why: "flow's own product — init, status, uninstall, facts, the git gate — is handed a Harness by flow.ts and names none; importing the adapter's folder is how it would stop being harness-blind, and a second harness would then be an edit to the product instead of a second folder" },
          { from: "product", to: "codex", why: "flow's own product is handed a Harness by flow.ts and names none; importing Codex's folder is how it would stop being harness-blind" },
          { from: "product", to: "antigravity", why: "flow's own product is handed a Harness by flow.ts and names none; importing Antigravity CLI's folder is how it would stop being harness-blind" },
          { from: "claude-code", to: "codex", why: "a harness is one folder and knows no other; the hook run they share is in the product, and a harness that read another's dialect would make the two one" },
          { from: "codex", to: "claude-code", why: "a harness is one folder and knows no other; the hook run they share is in the product, and a harness that read another's dialect would make the two one" },
          { from: "claude-code", to: "antigravity", why: "a harness is one folder and knows no other; the hook run they share is in the product, and a harness that read another's dialect would make the two one" },
          { from: "codex", to: "antigravity", why: "a harness is one folder and knows no other; the hook run they share is in the product, and a harness that read another's dialect would make the two one" },
          { from: "antigravity", to: "claude-code", why: "a harness is one folder and knows no other; the hook run they share is in the product, and a harness that read another's dialect would make the two one" },
          { from: "antigravity", to: "codex", why: "a harness is one folder and knows no other; the hook run they share is in the product, and a harness that read another's dialect would make the two one" },
          // THE PACKS, both ways. Outward first: a pack reaches `index.ts` and stops, which is the
          // same rule a guarded repo's own pack obeys from outside and the reason the door can be
          // trusted — a door only one kind of consumer has to use is not a door.
          { from: "packs", to: "language", why: "a pack writes sentences in the grammar; importing the grammar's own file would couple a shipped opinion to a layer path that is free to move" },
          { from: "packs", to: "checks", why: "the stock checks come through `index.ts` like every other symbol — a pack that reached the layer would be the first consumer allowed to, and `index.ts` would stop meaning the whole surface" },
          { from: "packs", to: "engine", why: "a pack states rules; matching, scoping and effects are the engine's, and a pack that knew them could no longer be read as a list of claims" },
          { from: "packs", to: "adapter", why: "a pack must not be able to tell which harness is running it — that is what lets the same pack bind in a repo flow has never seen" },
          // And inward: NOTHING imports a pack. The packs are content, and content the machinery
          // depends on is machinery. This is what keeps every pack removable, and what
          // makes an unbound pack genuinely cost nothing — a module nothing imported.
          { from: "language", to: "packs", why: "the grammar cannot know what has been written in it" },
          { from: "checks", to: "packs", why: "a check is a function a pack calls, never the other way round" },
          { from: "engine", to: "packs", why: "the engine runs whatever a config bound; a shipped pack it imported would be a rule nobody opted into" },
          { from: "adapter", to: "packs", why: "the harness layer must not depend on any pack — `flow init` writes a config that names one, and writing a name is not importing it" },
          // THE GUARD, both ways. It consumes the two public doors and nothing else in this tree;
          // and nothing in the package may import it, or one repo's bindings would become part of
          // what everybody installs.
          { from: "guards", to: "language", why: "this repo's guard is written against the published grammar, through `@jawache/flow` — reaching the layer would prove `index.ts` works only for people who do not use it" },
          { from: "guards", to: "checks", why: "a configured check comes through `@jawache/flow`, the way a stranger's config gets one" },
          { from: "guards", to: "engine", why: "a rule states a claim; running it is the engine's job, and a config that imported the runner could not be read as a list of claims" },
          { from: "guards", to: "adapter", why: "a rule must not be able to tell which harness is asking — that is what lets the same rule fire at a keystroke, at a commit and in a replay" },
          { from: "language", to: "guards", why: "the grammar cannot know what one repo bound in it" },
          { from: "checks", to: "guards", why: "a check is a function a config calls, never the other way round" },
          { from: "engine", to: "guards", why: "the engine reads whatever config it is pointed at; importing this one would make our bindings everyone's" },
          { from: "adapter", to: "guards", why: "the adapter loads a config by path at run time — importing one would bake this repo's guard into the shipped bundle" },
          { from: "packs", to: "guards", why: "a shipped pack that imported this repo's own pack would ship it to everybody who installs flow" },
          // THE TOOLS, both ways, and the outward half is the same claim the guard makes: the code
          // behind a recipe reads this package through the doors a stranger reads it through, so what
          // it prints is read off the shipped surface rather than off our layers.
          { from: "tools", to: "language", why: "a tool that reached the grammar's own file would be reading the package from a layer path, and stop seeing what a consumer sees" },
          { from: "tools", to: "checks", why: "the stock checks come through `index.ts` here too — a second route to them is a second surface to keep working" },
          { from: "tools", to: "engine", why: "a tool asks what a config SAYS; matching, effects and the state home are what happens next, and none of it belongs in a script" },
          { from: "tools", to: "adapter", why: "nothing a recipe prints may depend on which harness is installed — it is the same in every repo that installs this package" },
          { from: "tools", to: "guards", why: "a tool reads what the package SHIPS; this repo's own bindings are not part of that" },
          // …and inward: nothing in the package imports a tool. It ships with nothing
          // (tsconfig.build.json excludes the folder), so an import would be a bundle reaching for
          // a file that is not in the tarball.
          { from: "language", to: "tools", why: "the grammar cannot depend on a script that reads it" },
          { from: "checks", to: "tools", why: "a check reads the world through ctx; a tool reads the disk directly, which is the opposite promise" },
          { from: "engine", to: "tools", why: "the engine runs a config; scoring or documenting one is nothing it does" },
          { from: "adapter", to: "tools", why: "the adapter is the shipped harness column, and tools/ is not in the package's files list at all" },
          { from: "packs", to: "tools", why: "a shipped pack that imported a local script would ship a file the tarball does not carry" },
          { from: "root", to: "tools", why: "index.ts IS the shipped surface — an import here would put a script into `@jawache/flow`" },
          { from: "guards", to: "tools", why: "a rule fires at a gated moment and must load in milliseconds; a tool reads the disk and parses, and the guard reaches it through a recipe instead" },
          { from: "tools", to: "e2e", why: "the end-to-end road builds temp repos and spawns binaries; a tool needs none of it" },
          // NOTHING IMPORTS e2e/. It is test-only, it ships with nothing, and a product file that
          // reached into it would put a temp-repo builder and a binary spawner into the bundle.
          { from: "language", to: "e2e", why: "the grammar cannot depend on the suites that drive it" },
          { from: "checks", to: "e2e", why: "a check reads the world through ctx; the e2e road builds a real repo and spawns a real binary, which is the opposite of that" },
          { from: "engine", to: "e2e", why: "the engine is replayable with no repo and no harness — importing the thing that makes one would end that" },
          { from: "adapter", to: "e2e", why: "the adapter is the shipped harness column; the e2e road is a TEST harness and must never be mistaken for it" },
          { from: "packs", to: "e2e", why: "a shipped pack that imported a test road would ship it to everybody who installs flow" },
          { from: "guards", to: "e2e", why: "a rule loads at every gated moment; the e2e road builds temp repos and spawns binaries" },
          { from: "root", to: "e2e", why: "index.ts IS the shipped surface — an import here would put a temp-repo builder and a binary spawner into `@jawache/flow` itself" },
        ],
      }),
    )
    .message(
      "Import crosses a fence the wrong way (see the named check). The pipeline runs ONE WAY — language → checks → engine → adapter; packs/ sits outside it, reaching index.ts only, with nothing reaching back; guards/ and tools/ are consumers of the two public files, `index.ts` and `packs/index.ts`, and nothing in the package may import either; e2e/ is test-only and nothing may import it, the package root included; and a pure `domain.ts` reaches pure code, node:path and the two parsers (@ast-grep/napi, unbash), nothing else.",
    )
    .test({
      pass: [
        { staged: ["engine/domain.ts"], world: { exec: { depcruise: { stdout: '{"summary":{"violations":[]}}' } } } },
        // The allowlist carries the parser: answered only when the fence's own config names it,
        // so a pure home that lost `unbash` is a case asking for an answer it was never given.
        { staged: ["language/domain.ts"], world: { exec: { "^unbash[^/]*$": { stdout: '{"summary":{"violations":[]}}' } } } },
      ],
      block: [
        // …and it carries nothing else: a pure file reaching any other package still blocks.
        {
          staged: ["language/domain.ts"],
          world: {
            exec: {
              depcruise: {
                code: 1,
                stdout: '{"summary":{"violations":[{"rule":{"name":"pure-only"},"from":"language/domain.ts","to":"left-pad"}]}}',
              },
            },
          },
        },
        {
          staged: ["engine/domain.ts"],
          world: {
            exec: {
              depcruise: {
                code: 1,
                stdout:
                  '{"summary":{"violations":[{"rule":{"name":"no-engine-to-adapter"},"from":"engine/domain.ts","to":"adapter/domain.ts"}]}}',
              },
            },
          },
        },
        // …and the seam inside the adapter: flow's own product reaching the harness's folder.
        {
          staged: ["adapter/product.ts"],
          world: {
            exec: {
              depcruise: {
                code: 1,
                stdout:
                  '{"summary":{"violations":[{"rule":{"name":"no-product-to-claude-code"},"from":"adapter/product.ts","to":"adapter/claude/claude.ts"}]}}',
              },
            },
          },
        },
      ],
    }),

  newFlowCommandNeedsCaller: guardrail()
    .at(commit)
    .description("A commit adding a verb to flow's dispatch surface must name its caller and why nothing existing serves.")
    // THE KNOWN SET IS ON THE BINDING, never inside the check: which verbs already exist is a
    // project's own fact, and a ratchet keyed off a stale list is the same silent failure it exists
    // to catch.
    //
    // `commitReason`'s THIRD condition, and the reason a check of its own died: the question is not
    // "did flow.ts change" — every commit here changes something, and a path condition would ask for
    // a sentence about all of them — but "what did this commit ADD inside it". Same commit
    // detection, same message parse, same token, same one-sentence refusal as the two path
    // conditions beside it.
    .check(
      commitReason({
        diffAdds: [
          {
            file: "flow.ts",
            patterns: REGISTERS,
            known: ["test", "hook", "commit", "init", "status", "replay", "facts", "uninstall"],
          },
        ],
        token: "caller",
      }),
    )
    .message(
      "Adding a verb to `flow.ts` must name its caller and why an existing verb's JSON output — or a few lines at the caller — can't serve. Put `caller: <skill|verifier|human> — <why>` on a line of its own in the commit message. Every question anyone asks a guard looks like a new verb, which is exactly why this ratchets.",
    )
    // EVERY DIFF LINE BELOW IS COPIED OFF flow.ts, and after this entry was found dead that is the
    // discipline rather than a nicety: a case written in a shape the named file cannot produce
    // proves the regex against itself and nothing else. What is here now is the else-if chain
    // exactly as that file spells it, including the one line that registers two verbs at once.
    .test({
      pass: [
        { message: "feat: a thing", staged: ["flow.ts"], world: { exec: { "diff --cached -- 'flow.ts'": { stdout: "" } } } },
        { message: "fix: the uninstall line", staged: ["flow.ts"], world: { exec: { "diff --cached -- 'flow.ts'": { stdout: '+} else if (verb === "uninstall") {' } } } },
        // Verbs already ON the surface, moved in a refactor: known, so neither is new and neither
        // owes anything. The ratchet is about GROWTH, and a rule that fired on every dispatch tidy
        // would be turned off. Two on one line, because that is how this pair is really written.
        {
          message: "refactor: move the dispatch",
          staged: ["flow.ts"],
          world: { exec: { "diff --cached -- 'flow.ts'": { stdout: '+} else if (verb === "init" || verb === "status") {' } } },
        },
        {
          message: "feat: explain\n\ncaller: human — no verb says why one entry did not fire",
          staged: ["flow.ts"],
          world: { exec: { "diff --cached -- 'flow.ts'": { stdout: '+} else if (verb === "explain") {' } } },
        },
      ],
      block: [
        {
          message: "feat: explain",
          staged: ["flow.ts"],
          world: { exec: { "diff --cached -- 'flow.ts'": { stdout: '+} else if (verb === "explain") {' } } },
        },
        // A new verb smuggled in beside a known one on the same line — the surface's own shape for
        // init/status, and what a reader that stopped at the first match on a line would miss.
        {
          message: "feat: two at once",
          staged: ["flow.ts"],
          world: { exec: { "diff --cached -- 'flow.ts'": { stdout: '+} else if (verb === "status" || verb === "why") {' } } },
        },
      ],
    }),

  // A release a guarded repo cannot follow is a release that strands it: the upgrade it has to make
  // lives only in commit bodies nobody there reads. The guide is the page an agent is pointed at.
  releaseHasMigrationGuide: guardrail()
    .at(commit)
    .on("package.json")
    .description("Every version package.json names has its migration guide at docs/user/migrations/<version>.md.")
    .check(async (ctx) => {
      const version = packageVersion(ctx.file?.content ?? "");
      // No readable version is another rule's question; this one is only about the guide.
      if (version === null) return ctx.ok();
      const guide = `docs/user/migrations/${version}.md`;
      return (await ctx.fs.exists(guide)) ? ctx.ok() : ctx.fail(`package.json is at ${version}, and ${guide} does not exist`);
    })
    .message(
      "This version has no migration guide. Write docs/user/migrations/<version>.md — what a repo that uses flow must change to upgrade to it, as numbered steps an agent can follow, in the format .claude/skills/release/migration-guide.md gives — link it from docs/user/migrations/index.md, and stage it with this commit. `just release` asks the same before it writes anything.",
    )
    .test({
      pass: [
        { staged: ["package.json"], world: { fs: { "package.json": '{ "version": "0.2.2" }', "docs/user/migrations/0.2.2.md": "# Upgrade to 0.2.2" } } },
      ],
      block: [{ staged: ["package.json"], world: { fs: { "package.json": '{ "version": "0.2.2" }' } } }],
    }),

  // The `flow` pack protects the config, the gate and the hook registrations, and takes no
  // parameter, so the folder this repo keeps its own packs in is a rule of its own. Changing a
  // pack is what this repo does all day: only a commit that deletes one is refused.
  noDeleteGuards: guardrail()
    .at(commit)
    .description("Refuses a commit that deletes a pack of this repo's own, in guards/.")
    .check((ctx) => protectedPath({ paths: ["guards/**"] })({ ...ctx, staged: [] }))
    .message("This commit deletes a pack from guards/, which flow.config.ts binds. There is no bypass: `override(pack.entry).disabled(\"why\")` in flow.config.ts is the visible, committed route.")
    .test({
      pass: [{ staged: ["guards/git.ts"] }, { staged: [], deleted: ["src/a.ts"] }],
      block: [{ staged: [], deleted: ["guards/git.ts"] }],
    }),

  breadcrumbSaysWhy: guardrail()
    .at(commit)
    .on("packs/**", "guards/**")
    .description("Every breadcrumb's key carries a doc comment saying why the entry exists, for whoever edits it next.")
    .check((ctx) => {
      const bare = breadcrumbsWithoutWhy(ctx.file?.content ?? "");
      return bare.length === 0 ? ctx.ok() : ctx.fail(bare.map((one) => `\`${one.name}\` (line ${one.line}) has no doc comment`).join("\n"));
    })
    .message(
      "A breadcrumb with no `why`. Its text is instructions and never explains itself, so a doc comment on the key — immediately above it — is the only place the reason can live, for whoever edits the entry next. Write the delete-it test: what goes wrong in a repo without this entry. (A guardrail owes one only when its refusal message cannot carry the reason.)",
    )
    // THE COMMIT DIALECT, because the entry fires at the gate: a staged path, and the file's body
    // in the world beside it. The rule reads a whole file, and a commit is the moment a whole file
    // is finished being written.
    .test({
      pass: [
        {
          staged: ["packs/x.ts"],
          world: { fs: { "packs/x.ts": "  /** Without it, nobody knows which door they are behind. */\n  docs: breadcrumb()\n    .at(fileChange)\n" } },
        },
        // A guardrail owes nothing here: its message is the explanation.
        { staged: ["packs/x.ts"], world: { fs: { "packs/x.ts": "  docsShape: guardrail()\n    .at(commit)\n" } } },
      ],
      block: [
        { staged: ["packs/x.ts"], world: { fs: { "packs/x.ts": "  docs: breadcrumb()\n    .at(fileChange)\n" } } },
        // A `//` note is not a doc comment: a tool reading doc comments does not see it, and this is
        // exactly the shape every pack carried before the convention.
        {
          staged: ["packs/x.ts"],
          world: { fs: { "packs/x.ts": "  // the two audiences, in one place\n  docs: breadcrumb()\n    .at(fileChange)\n" } },
        },
      ],
    }),

  proseNeverHandWrapped: guardrail()
    .at(commit)
    .on("packs/**", "guards/**")
    .description("A string in .text() or .message() is one line, however long — the wrap is invisible to the model.")
    // INLINE, because the rule is one function and the function is above. A configured check would
    // be a factory with no options, and a stock one cannot see the shape at all: the tell is not a
    // pattern on a line, it is a line's relationship to the line before it.
    .check((ctx) => {
      const wrapped = handWrappedProse(ctx.file?.content ?? "");
      return wrapped.length === 0
        ? ctx.ok()
        : ctx.fail(`line${wrapped.length === 1 ? "" : "s"} ${wrapped.join(", ")} continue${wrapped.length === 1 ? "s" : ""} the prose string above`);
    })
    .message(
      "Hand-wrapped prose. A string in `.text(…)` or `.message(…)` stays on ONE line however long it gets: only a model reads it, so the wrap buys no reader anything, and a reader cannot tell it from a deliberate break. Join the fragments into one string. (An aligned table or a bulleted list is fine — there every line is a complete unit and the line above it finishes.)",
    )
    .test({
      pass: [
        // A list whose lines each finish: indented, and not a wrap.
        {
          path: "packs/x.ts",
          content: '  .message(\n    [\n      "Effects to keep out of pure:",\n      "  clock   → new Date() (inject a `now`)",\n      "  random  → Math.random (inject an rng)",\n    ].join("\\n"),\n  )\n',
        },
        // A line that ends on a dash is finished, so the lowercase line after it is its own element.
        {
          path: "packs/x.ts",
          content: '  .message(\n    [\n      "Two doors —",\n      "user docs are HTML, agent docs are markdown.",\n    ].join("\\n"),\n  )\n',
        },
        // A `.check(…)`'s options are not prose: one-word strings on their own lines, with no
        // sentence anywhere near them.
        {
          path: "packs/x.ts",
          content: '  .check(\n    textBan({\n      ban: [\n        "sk_live_[0-9a-z]{16,}",\n        "ghp_[0-9A-Za-z]{30,}",\n      ],\n    }),\n  )\n',
        },
      ],
      block: [
        {
          path: "packs/x.ts",
          content: '  .text(\n    [\n      "One page, one job: the quick start",\n      "  teaches by doing; the guide solves situations.",\n    ].join("\\n"),\n  )\n',
        },
        // The lowercase tell on its own: no indent, the line simply carries the sentence on.
        {
          path: "packs/x.ts",
          content: '  .text(\n    [\n      "One page, one job: the quick start",\n      "teaches by doing; the guide solves situations.",\n    ].join("\\n"),\n  )\n',
        },
      ],
    }),
}));
