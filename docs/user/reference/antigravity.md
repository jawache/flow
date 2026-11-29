---
summary: "what flow reads from Antigravity CLI and what it writes: the hooks, the payload fields, how an agent's type is learned, and the transcript"
---

# flow under Antigravity CLI

Antigravity CLI, `agy`, is a [harness](./glossary.md#harness): it runs the agent and calls flow's hooks. The same `flow.config.ts` guards a repo under Antigravity CLI, Claude Code and Codex, with no rule rewritten. This page lists everything flow reads from Antigravity CLI and writes to it.

## The hooks

When Antigravity CLI is chosen, `flow init` registers five hooks in the repo's `.agents/hooks.json`, under the name `flow`.

| Hook | Matcher | Runs | Delivers |
| --- | --- | --- | --- |
| `SessionStart` | none | `flow hook session-start` | the `session` [moment](./glossary.md#moment), for the session and for each subagent |
| `PreToolUse` | `run_command` | `flow hook pre-tool-use` | the `command` moment |
| `PostToolUse` | every tool | `flow hook post-tool-use` | the files a tool call changed, for the `file-change` moment |
| `PreInvocation` | none | `flow hook pre-invocation` | the [breadcrumbs](./glossary.md#breadcrumb) of the `file-change` and `command` moments, and a [compaction](./moments.md#when-a-breadcrumb-is-shown-again) |
| `Stop` | none | `flow hook stop` | the `turn-end` moment, for the session and for each subagent |

Each registration runs this command, with its own event. It finds the repo with git, from the folder Antigravity CLI runs the hook in:

```
f="$(git rev-parse --show-toplevel)/node_modules/@jawache/flow/dist/flow.mjs"; [ -f "$f" ] && exec node "$f" hook <event>; exec flow hook <event>
```

Antigravity CLI runs a project's hooks with no approval, in any folder.

## What flow reads from a payload

| Field | Used for |
| --- | --- |
| `conversationId` | the session log's file name, and the state kept for each agent. A subagent has a conversation id of its own |
| `transcriptPath` | the transcript, below |
| `cwd` | the folder a shell command starts in |
| `toolCall.name`, `toolCall.args` | the shell line, in `toolCall.args.CommandLine`, and the log's `tool` row. Antigravity CLI names its shell tool `run_command` |
| `artifactDirectoryPath` | the folder Antigravity CLI keeps its record of each subagent under |

## What flow writes back

| Reply | How |
| --- | --- |
| Refuse a command | `decision: "deny"` in the hook's JSON output, with the [guardrail](./glossary.md#guardrail)'s message as the `reason` |
| Let a command run | `decision: "allow"` in the hook's JSON output |
| Show a breadcrumb | `injectSteps` in the hook's JSON output, with the breadcrumb as a `systemMessage` |
| Hold a turn open | `decision: "continue"` in the hook's JSON output, with the guardrail's message as the `reason` |

## How an agent's type is learned

No payload names the type of agent that is acting.

- **A subagent** has the type Antigravity CLI records for it, which is the name its parent started it as. The record is `subagents/<the subagent's conversation id>.json`, under `.system_generated/` in the parent conversation's folder.
- **The session** has no type. Started with `agy --agent <name>`, it has that name as its type. flow reads the name from the command line of the `agy` process that runs the hook.

## The transcript

Antigravity CLI names the conversation's transcript in each payload: `~/.gemini/antigravity-cli/brain/<conversation id>/.system_generated/logs/transcript.jsonl`. A subagent's conversation has its own.

- **The context size** is read from the tokens of its last model step, for `driftTokens`.
- **A compaction** is read from its `CHECKPOINT` steps.
- **Prompts and the end of the agent's message before each, tool calls and their results, model requests, context sizes and models** are read for `flow facts`. A transcript does not name its folder, so `flow facts` reads the conversations that have a session log in `.flow/log/`.

flow writes nothing to a transcript.

## What differs from Claude Code

- **A breadcrumb of the `file-change` or `command` moment is shown before the model's next request,** not with the tool's result. The agent reads it before its next call.
- **No hook runs at a compaction.** flow reads the compaction from the transcript before the model's next request, and shows each `session` breadcrumb again then.
- **A hook that fails refuses the call.** When the hooks cannot find `flow`, Antigravity CLI refuses every shell command.
- **The conversation id is Antigravity CLI's own.** The tool that starts a session cannot choose it.

---

[Index](../index.md) · the other harnesses: [flow under Claude Code](./claude-code.md), [flow under Codex](./codex.md) · when each moment runs: [moments](./moments.md) · what `flow init` writes: [the flow command](./cli.md#what-flow-init-writes)
