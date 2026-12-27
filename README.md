# exo-cli

`exo-cli` is the external debugging and administration client for Exocortex
daemons. It provides a stateless, shell-friendly interface to daemon sockets.

The native `exo` internal tool handles subagents (start, message, status,
abort) and daemon restarts; it is not the daemon's administration API. Use
this external CLI when you need to:

- read or search other conversations (`exo history <id>`, `exo list`,
  `exo info <id>`);
- inspect or control another daemon/worktree with `--instance`;
- troubleshoot daemon sockets or protocol behavior from the shell;
- script daemon operations outside an AI conversation; or
- transcribe audio, which is intentionally not exposed by the internal tool.

```sh
exo status --instance browse-links
exo list --instance browse-links
exo tasks
exo tasks <conversation-id> --json
exo history <conversation-id> --instance browse-links
exo history <conversation-id> --last 3 --json
exo transcribe recording.wav --mime-type audio/wav
exo models --json
exo --version
```

Commands with one primary opaque payload read it as exact UTF-8 from stdin:

```sh
printf '%s' 'diagnose this daemon' | exo send --instance browse-links
printf '%s' 'follow up' | exo send -c <conversation-id>
printf '%s' 'deliver after the current turn' | exo queue <conversation-id> --end
printf '%s' 'summarize this' | exo llm
```

Inline messages/prompts are rejected. Structural values such as conversation
IDs, models, instance names, and conversation titles remain argv arguments. A
custom secondary LLM system prompt comes from `--system-file PATH`, since stdin
is reserved for the primary prompt.

Run `exo -h` for the complete command reference.

`exo tasks` lists managed background work, subagents and Chrono tasks.
`exo jobs` lists running or unread conversations. For `tasks`, `info` and
`history`, `-c ID` or `--conv ID` can replace the positional conversation ID.

`exo history` requests a peek so current daemons preserve unread state.
Older daemons may ignore this flag. For compact transcripts, use `--full`
to fetch the displayed tool results, including with `--json`. Without
`--full`, JSON preserves the daemon's original display entries.

What `send` and `queue` deliver is never shown as the owner's own message: the
daemon stores it as an automated Exo delegation, from the conversation running
the CLI (`EXOCORTEX_PARENT_CONV_ID`, sent as `sender`) when there is one.

## App API one-shots

`exo run` is a one-shot through the daemon's app API (Exocortex
`docs/app-api.md`): the prompt from stdin, the final text on stdout. It is
ephemeral by default (nothing stored), with only your `--system-file` text as
its system prompt and no tools unless you name them:

```sh
printf '%s' 'Name three primes.' | exo run --model claude-haiku-5-5
printf '%s' 'What does this repo do?' | exo run --tools read,glob,grep --cwd . --base agent
printf '%s' 'Draft a plan' | exo run --app myapp --lifetime saved --json
exo list --apps --saved
```

`--lifetime temporary|saved` (or `--keep`, which means temporary) keeps the
conversation and prints its ID on stderr (continue it with `exo send -c`); `--json` prints the `turn_result`.
`exo list --apps` lists live hidden app conversations (`--saved` adds saved
ones, `--app NAME` filters).
A daemon restart or a dropped connection during a run is only a delay: `exo
run` reconnects under its app session and sends the same run again, which the
daemon carries on with (daemons with app sessions; an older one fails as
before rather than running it twice).

## Delegation models

Almost never use subagents; do the work yourself by default, including testing.
For warranted delegation, omit `--model` and `--effort` to use `/default-model`.
The daemon resolves `astra`, `sol`, `terra`, and `luna` to the newest available
generation of that size. An outdated implicit size default is upgraded for
delegation without rewriting the saved setting. Effort is normalized for the
selected model, not forced to medium.

Explicit older OpenAI IDs require `--legacy`, only when the user requests legacy.
The flag applies to `send`, `queue`, and `llm`, including continued conversations.
An alias always means latest, even with `--legacy`; select an exact old ID when
you need one. A legacy unsized default has no safe same-size replacement and
requires the flag or a current model override. Ordinary interactive conversations
are unaffected.

## Current daemon compatibility

Providers: `openai`, `anthropic`, `deepseek`, `opencode`, and `openrouter`. Read `exo models`
for the daemon's advertised models, reasoning efforts, and service tiers.
Namespaced IDs work as `--model openrouter/nousresearch/hermes-4-405b` or
`--provider openrouter --model nousresearch/hermes-4-405b`.

`--fast`, `--no-fast`, and `--ultrafast` select a tier explicitly; the daemon
validates whether that model/account supports it. Existing-conversation model,
effort, and tier changes are acknowledged before the message is dispatched.

Tool selection and conversation-scoped custom modules are retired. The old
`--custom-tool`, `--internal-tool`, and `--external-tool` flags fail locally with
a migration error; no draft-policy IPC is sent.

`--repo-root PATH` selects an Exocortex checkout/install root. `--instance NAME`
selects a worktree under its `.worktrees` directory. Without either flag, a
process launched by a daemon (which sets `EXOCORTEX_SOCKET`) talks to that same
daemon, so agents inside a worktree or test instance stay there. `EXOCORTEX_CONFIG_DIR` also
selects the same config root as the daemon. The default source installation
remains `<Exocortex>/external-tools/exo-cli`; compiled Windows executables use
the directory beside `exocortexd.exe`.

## Output and completion

Choose one of `--json`, `--stream`, or `--id` for `send`. These modes are also
honored for detached and automatically queued busy-foreground sends.
`--stream` contains only NDJSON: daemon events plus a final `response_complete`,
`response_started`, or `message_queued` CLI envelope. There is no text footer.
JSON mutation commands return structured acknowledgements as well.

Foreground sends follow stream handoffs, ignore prior-stream subscription
snapshots, and preserve persisted partial output on an interruption.
Responses include `status` (`completed`, `interrupted`, or `suspended`) and
an optional `stopReason`. Interrupted/suspended sends exit with code 1/3;
accepted detached/queued sends exit 0 but do not promise eventual task success.
A connection loss fails promptly instead of waiting for the response timeout.
Timeouts must be finite positive seconds; fractions down to 1 ms are supported.
They bound each connection/request/collection wait, not the total invocation.

**A timeout/disconnect is not cancellation or rollback.** A daemon job may still
run. Inspect the conversation before retrying any mutation, including one using
`--new-conversation-id`; duplicate IDs are rejected, not silently resumed.

## Development

```sh
bun install --frozen-lockfile
bun run typecheck
bun run test
bun run build
bun dist/exo.js --version
EXOCORTEX_SOURCE_DIR=/path/to/Exocortex bun run check:contract
```

Generated `dist/` output is ignored rather than checked in stale. Both source
and generated bundles resolve the checkout root; source changes need no rebuild
when using `bin/exo` / `bin/exo.cmd`.

Tests use unique temporary sockets/pipes and never send jobs to the user's
daemon. CI runs on Linux, macOS, and Windows, and checks the projected wire types
against Exocortex's current `main` without running a real daemon or provider API.
