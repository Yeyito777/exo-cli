/**
 * Help text for the CLI.
 *
 * Extracted from main.ts to keep the entry point focused on
 * arg parsing and dispatch logic.
 */

const b = (s: string) => `\x1b[1m${s}\x1b[0m`;

const INSTANCE_FLAG_SUMMARY = `  --instance <worktree>             Target another worktree daemon instance
  --repo-root <path>                Select the daemon source/install root`;

const READ_FLAGS = `${INSTANCE_FLAG_SUMMARY}
  --timeout <sec>                   Max wait per connection or request (default 300)`;

const CONVERSATION_READ_FLAGS = `${READ_FLAGS}
  -c, --conv <id>                   Use instead of a positional conversation ID`;

const MODEL_FLAG_SUMMARY = `  --model <spec>                    Model ID or latest size alias: openai/astra | openai/sol
  --legacy                         Explicitly allow older delegation models
  --effort <level>                  none | minimal | low | medium | high | xhigh | max | ultra | persistent
  --provider <id>                   openai | anthropic | gemini | deepseek | opencode | openrouter`;

const MODEL_FLAG_SUMMARY_SEND = `  --model <spec>                    Model ID or latest size alias: openai/astra | openai/sol
  --legacy                         Explicitly allow older delegation models
  --provider <id>                   openai | anthropic | gemini | deepseek | opencode | openrouter
  --effort <level>                  none | minimal | low | medium | high | xhigh | max | ultra | persistent`;

const SUBAGENT_WORKING_DIRECTORY_GUIDANCE = `  Subagents start in the configured global working directory. For project-specific
  work, include the target absolute working directory in the prompt.`;

const SUBAGENT_MODEL_GUIDANCE = `  Almost never use subagents; do the work yourself by default, including testing.
  Omit --model and --effort to use the user's /default-model, not the parent's
  model or a cheaper substitute. astra/sol/terra/luna always select the latest
  available generation of that size. Outdated implicit size defaults upgrade
  without changing the saved setting. Older explicit IDs require --legacy,
  only when the user explicitly requests legacy. Do not downgrade substantial
  implementation, architecture, or correctness-sensitive work from Astra to Sol.`;

export function printHelp(): void {
  process.stdout.write(`${b("exo")} — Exocortex daemon debugging CLI

${b("PURPOSE")}
  Debug, inspect, and control Exocortex daemon instances from the shell.
  Agents talk to other conversations only with the native ${b("exo")} tool
  (message, subagent); \`exo send\` and \`exo queue\` refuse inside an agent's
  turn unless --force. This external CLI handles reading conversations
  (history, info, list), folders, administration, worktree targeting with
  --instance, socket/protocol troubleshooting, audio transcription, and
  sends from shells and scripts outside agent turns.

${b("USAGE")}
  exo status --instance browse-links                Inspect another daemon
  exo list --instance browse-links                  List its conversations
  printf '%s' 'diagnose this' | exo send --instance browse-links
  exo transcribe call-segment.wav --mime-type audio/wav
  exo status                                         Inspect the default daemon

${b("COMMANDS")}
  ${b("Chat")}
  send                              Send stdin message to the AI
  list                              List conversations
  jobs                              List running/done conversation jobs
  tasks [id]                        List managed tasks, optionally by owner conversation
  models                            Read daemon provider/model capabilities
  info <id>                         Conversation metadata
  history <id> [--last N]           Conversation history
  delete <id>                       Delete a conversation
  abort <id>                        Abort an in-flight stream
  queue <id> [--end]                Queue stdin message for delivery
  rename <id> <title>               Rename a conversation
  generate-title <id>               Start daemon-owned title generation
  llm [--system-file <path>]        One-shot LLM from stdin
  run [--tools ...] [--cwd ...]     One-shot app conversation from stdin (app API)
  transcribe <audio-file>           Transcribe audio through exocortexd
  usage [announce <provider> ...]   List or set announced weekly-limit resets
  status                            Check if daemon is running
  help [command]                    Show help

  ${b("Folder management")}
  folder ls [path]                  List folder contents
  folder tree [path]                Show a recursive folder tree
  folder mkdir <path>               Create folder path(s)
  folder mv <source...> <dest>      Move conversations/folders
  folder rm <path>                  Delete a folder recursively

${b("ALIASES")}
  ls -> list        rm -> delete        mv -> rename

${b("FLAGS")}
${INSTANCE_FLAG_SUMMARY}
${MODEL_FLAG_SUMMARY}
  -c, --conv <id>                   Conversation ID
  --json                            Structured JSON output
  --full                            Include thinking + tool results
  --stream                          Stream events as NDJSON
  --id                              Print only conversation ID
  --timeout <sec>                   Max wait time (default 300)
  --system-file <path>              Custom system prompt file (for llm, run)
  --mime-type <type>                Audio MIME type (for transcribe)
  --detach, --background            Start exo send and return immediately
  --foreground                      Disable parent-agent auto-detach for send
  --notify-parent <id>              Notify a parent conversation on send completion
  --no-notify                       Detach send without parent notification
  --force                           send/queue from inside an agent's turn anyway (scripts)
  --folder <path>                    Create the conversation in this sidebar folder, creating it if needed
  --auto-title                       Let the daemon title-generation job name the conversation
  --fast / --no-fast                 Enable/disable OpenAI fast service tier
  --ultrafast                        Request the advertised ultrafast service tier
  --new-conversation-id <id>         Reserve an explicit ID; inspect before retrying creation
  --version                         Print the CLI version without connecting

${b("SUBAGENTS")}
  Agents start subagents with the native exo tool, not \`exo send\`. From a
  script inside an agent's turn (--force), \`exo send\` auto-detaches and
  notifies that conversation when done. \`--timeout\` controls how long this CLI waits; detached children
  continue in the daemon until they finish or are aborted.
${SUBAGENT_WORKING_DIRECTORY_GUIDANCE}

${b("SUBAGENT MODEL SELECTION")}
${SUBAGENT_MODEL_GUIDANCE}

${b("PAYLOAD INPUT")}
  send, queue, and llm read their exact UTF-8 message/prompt from stdin.
  Inline payload arguments are rejected. Structural values remain argv.

Run ${b("exo <command> --help")} for command-specific usage.
`);
}

const COMMAND_HELP: Record<string, string> = {
  send: `${b("exo send")} [flags]

Send an exact UTF-8 message from stdin. Creates a new conversation unless -c is
given. Inline message arguments are not accepted.

${b("USAGE")}
  printf '%s' 'what is 2+2' | exo send             New conversation
  cat prompt.txt | exo send --model openai/astra
  printf '%s' 'lighter task' | exo send --model openai/luna
  cat prompt.txt | exo send --model deepseek/pro
  printf '%s' 'follow up' | exo send -c <id>       Continue conversation

${b("FLAGS")}
${INSTANCE_FLAG_SUMMARY}
  -c, --conv <id>                   Continue this conversation
${MODEL_FLAG_SUMMARY_SEND}
  --json                            Output as JSON (blocks, tokens, duration)
  --full                            Include thinking blocks and tool results
  --stream                          Stream events as NDJSON as they arrive
  --id                              Print only the conversation ID
  --timeout <sec>                   Max wait time (default 300)
  --detach, --background            Start the turn and return immediately
  --foreground                      Disable parent-agent auto-detach
  --notify-parent <id>              Notify a parent conversation on completion
  --no-notify                       Detach without parent notification
  --force                           Send from inside an agent's turn anyway (scripts)
  --folder <path>                    Place the new conversation in a nested sidebar folder
  --auto-title                       Use daemon-owned title generation instead of a \`cli:\` title
  --fast / --no-fast                 Enable/disable OpenAI fast service tier
  --ultrafast                        Request ultrafast only if advertised by the daemon catalog
  --new-conversation-id <id>         Reserve an explicit ID; inspect before retrying creation

${b("SUBAGENT BEHAVIOR")}
  Inside an agent's turn exo send refuses: agents use the native exo tool.
  With --force (a script started from a turn) it runs detached and the daemon
  notifies that conversation when done.
${SUBAGENT_WORKING_DIRECTORY_GUIDANCE}

${b("SUBAGENT MODEL SELECTION")}
${SUBAGENT_MODEL_GUIDANCE}

${b("SUBAGENT RUNTIME")}
  Detached sends return after the daemon accepts the turn. Use \`exo abort <id>\`
  to stop a detached child conversation if needed. In foreground mode,
  --timeout controls how long this CLI waits for the response.

${b("OUTPUT")}
  Default: response text + tool call summaries, then "exo:<convId>" on the last line.
  Thinking blocks and tool result output are hidden unless --full is given.
  --stream emits only NDJSON: daemon events followed by response_complete.
  Detached/queued outcomes use response_started/message_queued envelopes.
  --json and --id are also honored when a busy foreground send is queued.
  Foreground collection follows handoffs; suspended/interrupted responses retain
  partial blocks and return exit 3/1 instead of claiming successful completion.
  A timeout or disconnect does not cancel/roll back a daemon job. Inspect it
  before retrying. Choose only one of --json, --stream, or --id.
`,

  models: `${b("exo models")} [flags]

Read the daemon's advertised providers, models, supported efforts, and service
tiers. Model IDs/capabilities are never hardcoded in the CLI.

${b("USAGE")}
  exo models
  exo models --json

${b("FLAGS")}
${READ_FLAGS}
  --json                            Output the provider catalog as JSON
`,

  list: `${b("exo list")} [flags]

List all conversations.
Alias: ls

${b("USAGE")}
  exo list
  exo list --json
  exo list --apps                    Live hidden app conversations (temporary, ephemeral)
  exo list --apps --saved --app nvim

${b("FLAGS")}
${READ_FLAGS}
  --json                            Output as JSON array
  --apps                            List app conversations instead (app API)
  --saved                           With --apps: include saved ones
  --app <name>                      With --apps: only this app's

${b("OUTPUT")}
  Default: table with ID, model, message count, title, last updated.
  Pinned conversations show 📌, marked conversations show ★.
  --apps: ID, app, lifetime, model, running/idle, owned or not, title, expiry.
`,

  jobs: `${b("exo jobs")} [flags]

List active conversation jobs: currently running streams and completed jobs
that still have the TUI's done/unread indicator.

${b("USAGE")}
  exo jobs
  exo jobs --json

${b("FLAGS")}
${READ_FLAGS}
  --json                            Output as JSON array

${b("OUTPUT")}
  Conversation ID, status (running or done), and title.
`,


  tasks: `${b("exo tasks")} [convId] [flags]

List active background tasks, subagents and Chrono work. Omit the owner
conversation ID to list all managed tasks. For conversation status, use exo jobs.

${b("USAGE")}
  exo tasks
  exo tasks <convId> --json

${b("FLAGS")}
${CONVERSATION_READ_FLAGS}
  --json                            Output the daemon's task records as a JSON array

${b("OUTPUT")}
  Task ID, kind, status, owner conversation ID and title.
`,

  folder: `${b("exo folder")} <ls|tree|mkdir|mv|rm> [...]

Filesystem-like sidebar folder operations for conversations and folders.
Paths are slash-separated folder paths. Use / for the top level. In mv,
use .. to move items to the parent of their current common folder.

${b("USAGE")}
  exo folder ls /                         List top-level folders/conversations
  exo folder ls record/                   List a folder
  exo folder tree /                       Show the whole tree
  exo folder mkdir record/clips           Create nested folders as needed
  exo folder mv <convId> record/clips/    Move a conversation into a folder
  exo folder mv Work/Clients /            Move a folder to the top level
  exo folder mv <convId> ..               Move to parent of current folder
  exo folder rm record/clips              Delete a folder recursively

${b("FLAGS")}
${INSTANCE_FLAG_SUMMARY}
  --json                            Output as JSON
  --timeout <sec>                   Max wait time for mutations (default 300)

${b("SUBCOMMANDS")}
  ls [path]                         List direct children of path
  tree [path]                       Show recursive folder contents
  mkdir <path>                      Create one or more folder path components
  mv <source...> <dest>             Move conversation IDs or folder paths
  rm <path>                         Recursively delete a folder
`,

  info: `${b("exo info")} <id> [flags]

Show metadata for a conversation.

${b("USAGE")}
  exo info <convId>
  exo info <convId> --json

${b("FLAGS")}
${CONVERSATION_READ_FLAGS}
  --json                            Output as JSON object

${b("OUTPUT")}
  Conversation ID, model, message count, context token count, queued messages.
`,

  history: `${b("exo history")} <id> [flags]

Show all messages or just the most recent user turns.

${b("USAGE")}
  exo history <convId>
  exo history <convId> --last 3
  exo history <convId> --full
  exo history <convId> --json

${b("FLAGS")}
${CONVERSATION_READ_FLAGS}
  --last N                          Newest N user turns (1–100) with their replies
  --json                            Output display entries as JSON (may omit tool output)
  --full                            Include thinking and fetch tool output, also with --json

${b("OUTPUT")}
  Default: user and assistant messages with role labels.
  Tool calls shown as summaries. Thinking and tool results hidden unless --full.
`,

  delete: `${b("exo delete")} <id>

Delete a conversation. The daemon soft-deletes to trash.
Alias: rm

${b("USAGE")}
  exo delete <convId>

${b("FLAGS")}
${INSTANCE_FLAG_SUMMARY}
`,




  abort: `${b("exo abort")} <id>

Abort an in-flight stream for a conversation.

${b("USAGE")}
  exo abort <convId>

${b("FLAGS")}
${INSTANCE_FLAG_SUMMARY}
`,

  queue: `${b("exo queue")} <id> [--end]

Queue an exact UTF-8 message from stdin for delivery to a conversation. Inline
message arguments are not accepted. An idle conversation starts immediately.
A busy one receives the message at its next tool call. If there are no more
calls, or you pass --end, it receives the message after the response ends.

${b("USAGE")}
  printf '%s' 'message' | exo queue <convId>       Queue for the next tool call
  printf '%s' 'message' | exo queue <convId> --end Queue for message-end

Refused inside an agent's turn (agents use the native exo tool's message)
unless --force; chrono soft-wake commands and shells outside the daemon are
not agent turns.

${b("FLAGS")}
${INSTANCE_FLAG_SUMMARY}
  --end                             Deliver after the current response finishes
  --force                           Queue from inside an agent's turn anyway (scripts)
  --legacy                          Explicitly allow an older target model
`,

  rename: `${b("exo rename")} <id> <title>

Rename a conversation.
Alias: mv

${b("USAGE")}
  exo rename <convId> "new title"

${b("FLAGS")}
${INSTANCE_FLAG_SUMMARY}
`,

  "generate-title": `${b("exo generate-title")} <id>

Start the daemon's title-generation job for a conversation. This is useful when
latency-sensitive main turns should finish before cosmetic title generation runs.

${b("USAGE")}
  exo generate-title <convId>

${b("FLAGS")}
${INSTANCE_FLAG_SUMMARY}
`,

  transcribe: `${b("exo transcribe")} <audio-file> [flags]

Transcribe a local audio file through exocortexd. The daemon owns OpenAI OAuth,
so this works from detached/background processes without exposing tokens.

${b("USAGE")}
  exo transcribe segment.wav
  exo transcribe segment.wav --mime-type audio/wav
  exo transcribe call.webm --mime-type audio/webm --json

${b("FLAGS")}
${INSTANCE_FLAG_SUMMARY}
  --mime-type <type>                Audio MIME type (default inferred from extension)
  --json                            Output as JSON object
  --timeout <sec>                   Max wait time (default 300)

${b("OUTPUT")}
  Default: transcript text.
`,

  usage: `${b("exo usage")} [announce <provider> --by <time> [--url URL] [--note TEXT] | --clear]

Announced weekly-limit resets: a reset the provider's staff announced ahead of
time. It shows beside that provider's weekly usage bar until the reset lands,
or 6 hours after its time without one.

${b("USAGE")}
  exo usage                                                     List them
  exo usage announce openai --by 2026-12-20T16:00-08:00 --url https://x.com/…
  exo usage announce claude --clear

${b("FLAGS")}
${INSTANCE_FLAG_SUMMARY}
  --by <time>                       When it is due: ISO 8601 with an offset (Z, -08:00)
  --url <url>                       Where it was announced
  --note <text>                     A short note
  --clear                           Remove the provider's announcement
  --json                            Output every announcement as JSON
`,

  status: `${b("exo status")} [flags]

Check if the daemon is running and show a quick summary.

${b("USAGE")}
  exo status
  exo status --json

${b("FLAGS")}
${READ_FLAGS}
  --json                            Output as JSON object

${b("OUTPUT")}
  Daemon latency, conversation count, active streams.
  Exit code 2 if daemon is not running.
`,

  run: `${b("exo run")} [flags]

One-shot app conversation (Exocortex app API, docs/app-api.md): the prompt
comes from stdin, the final reply's text goes to stdout. By default the
conversation is ephemeral (never stored), has only the --system-file text as
its system prompt and no tools. Exit status 1 when the turn errs or is aborted.

${b("USAGE")}
  printf '%s' 'Name three primes.' | exo run --model claude-haiku-5-5
  printf '%s' 'What does this repo do?' | exo run --tools read,glob,grep --cwd . --base agent
  cat q.txt | exo run --system-file sys.txt --provider openai --json
  printf '%s' 'Draft a plan' | exo run --app myapp --lifetime saved

${b("FLAGS")}
${INSTANCE_FLAG_SUMMARY}
  --app <name>                      App name (default exo-cli); saved runs go to apps/<name>/
  --lifetime <l>                    ephemeral (default) | temporary | saved
  --keep                            Keep the conversation: --lifetime temporary unless given
  --system-file <path>              Exact UTF-8 system prompt file
  --base <b>                        none (default) | agent | full: what the text is added to
  --tools <a,b,...>                 Built-in tools: bash, read, write, edit, glob, grep,
                                     web_search, web_fetch, exo, chrono, goal, attach; or all
  --cwd <dir>                       Existing directory the tools run in
${MODEL_FLAG_SUMMARY_SEND}
  --json                            Print the turn_result object instead of the text
  --timeout <sec>                   Max wait for the turn (default 300)

${b("OUTPUT")}
  The final assistant text. A kept (temporary/saved) conversation's ID goes to
  stderr; continue it with exo send -c <id>.
`,
  llm: `${b("exo llm")} [flags]

One-shot LLM completion from an exact UTF-8 stdin prompt. No conversation is
created or persisted. Inline prompts are not accepted. A custom secondary
system prompt comes from --system-file because stdin is reserved for the
primary prompt.

${b("USAGE")}
  printf '%s' 'summarize this text' | exo llm
  printf '%s' 'translate this' | exo llm --system-file translator.txt
  cat file.txt | exo llm --model openai/gpt-5.6-luna
  cat file.txt | exo llm --system-file summarize.txt --model deepseek/pro

${b("FLAGS")}
${INSTANCE_FLAG_SUMMARY}
  --system-file <path>              Exact UTF-8 system prompt file
                                     (default: "You are a helpful assistant.")
${MODEL_FLAG_SUMMARY_SEND}
  --json                            Output as JSON object
  --timeout <sec>                   Max wait time (default 300)
`,
};

// Resolve the small Unix-style alias set for help lookups.
const HELP_ALIASES: Record<string, string> = {
  ls: "list",
  rm: "delete",
  mv: "rename",
};

function resolveHelp(command: string): string {
  return HELP_ALIASES[command] ?? command;
}

export function printCommandHelp(command: string): void {
  const resolved = resolveHelp(command);
  const help = COMMAND_HELP[resolved];
  if (help) {
    process.stdout.write(help);
  } else {
    process.stderr.write(`No help available for '${command}'.\n`);
  }
}

export function hasCommandHelp(command: string): boolean {
  const resolved = resolveHelp(command);
  return resolved in COMMAND_HELP;
}
