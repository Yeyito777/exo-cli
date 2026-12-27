/**
 * @exocortex/shared — IPC protocol.
 *
 * CLI wire projection. The authority is Exocortex/shared/src/protocol.ts;
 * scripts/check-contract.ts verifies outbound commands and inbound events.
 *
 * Transport: Unix domain socket, newline-delimited JSON.
 * Commands flow client → daemon. Events flow daemon → client.
 */

import type { ProviderId, ProviderInfo, FastMode, ModelId, EffortLevel, Block, MessageMetadata, UsageData, ConversationSummary, FolderSummary, SidebarItemRef, ToolDisplayInfo, ExternalToolStyle, ImageAttachment } from "./messages";
export type { ProviderId, ProviderInfo, FastMode, ModelId, EffortLevel, Block, MessageMetadata, UsageData, ConversationSummary, FolderSummary, SidebarItemRef, ToolDisplayInfo, ExternalToolStyle, ImageAttachment };

// ── Commands (client → daemon) ──────────────────────────────────────

export interface PingCommand {
  type: "ping";
  reqId?: string;
}

export interface NewConversationCommand {
  delegation?: boolean;
  legacy?: boolean;
  type: "new_conversation";
  reqId?: string;
  /** Optional client-supplied ID; inspect state before retrying a timed-out creation. */
  convId?: string;
  provider?: ProviderId;
  model?: ModelId;
  effort?: EffortLevel;
  fastMode?: FastMode;
  /** Initial title. Clients that don't set this get an empty title. */
  title?: string;
  /** Prompt text used by the daemon-owned title generation job. */
  titleContext?: string;
  /** Folder to create the conversation in. Null/omitted means the sidebar root. */
  folderId?: string | null;
  /** If true, the daemon creates/reuses the top-level "subagents" folder for this conversation. */
  subagent?: boolean;
}

export interface ParentNotificationTarget {
  /** Parent conversation to notify when this detached child task completes. */
  convId: string;
  /** Maximum characters of child result to include in the parent notification. */
  maxChars?: number;
}

export interface SendMessageCommand {
  delegation?: boolean;
  /** The conversation running this CLI (EXOCORTEX_PARENT_CONV_ID): shown as the prompt's sender. */
  sender?: string;
  legacy?: boolean;
  type: "send_message";
  reqId?: string;
  convId: string;
  text: string;
  /** Client-originated timestamp — the daemon stores this as the message start time. */
  startedAt: number;
  /** Base64-encoded image attachments from clipboard paste. */
  images?: ImageAttachment[];
  /** If true, acknowledge immediately and run the assistant turn in the daemon. */
  detached?: boolean;
  /** Optional parent conversation to notify when the detached turn completes. */
  notifyParent?: ParentNotificationTarget;
}

export interface AbortCommand {
  type: "abort";
  reqId?: string;
  convId: string;
}

export interface SubscribeCommand {
  type: "subscribe";
  reqId?: string;
  convId: string;
}

export interface UnsubscribeCommand {
  type: "unsubscribe";
  reqId?: string;
  convId: string;
}

export interface ListConversationsCommand {
  type: "list_conversations";
  reqId?: string;
}

export interface ListTasksCommand {
  type: "list_tasks";
  reqId?: string;
  convId?: string;
}

/** Read one conversation without loading its history, subscribing or changing unread state. */
export interface GetConversationInfoCommand {
  type: "get_conversation_info";
  reqId?: string;
  convId: string;
}

export interface LoadConversationCommand {
  type: "load_conversation";
  reqId?: string;
  convId: string;
  turns?: number;
  peek?: true;
}

export interface LoadToolOutputsCommand {
  type: "load_tool_outputs";
  reqId?: string;
  convId: string;
  toolCallIds: string[];
}

export interface SetModelCommand {
  delegation?: boolean;
  legacy?: boolean;
  type: "set_model";
  reqId?: string;
  convId: string;
  provider?: ProviderId;
  model: ModelId;
}

export interface SetEffortCommand {
  type: "set_effort";
  reqId?: string;
  convId: string;
  effort: EffortLevel;
}

export interface SetFastModeCommand {
  type: "set_fast_mode";
  reqId?: string;
  convId: string;
  enabled: FastMode;
}

export interface DeleteConversationCommand {
  type: "delete_conversation";
  reqId?: string;
  convId: string;
}

export interface MarkConversationCommand {
  type: "mark_conversation";
  reqId?: string;
  convId: string;
  marked: boolean;
}

export interface PinConversationCommand {
  type: "pin_conversation";
  reqId?: string;
  convId: string;
  pinned: boolean;
}

export interface MoveConversationCommand {
  type: "move_conversation";
  reqId?: string;
  convId: string;
  direction: "up" | "down";
}

export interface RenameConversationCommand {
  type: "rename_conversation";
  reqId?: string;
  convId: string;
  title: string;
}

export interface GenerateTitleCommand {
  type: "generate_title";
  reqId?: string;
  convId: string;
}

export interface CloneConversationCommand {
  type: "clone_conversation";
  reqId?: string;
  convId: string;
}

export interface CreateFolderCommand {
  type: "create_folder";
  reqId?: string;
  name: string;
  parentId?: string | null;
  /** Optional items to move into the new folder, preserving the given order. */
  items?: SidebarItemRef[];
}

export interface MoveSidebarItemsOptions {
  /** When moving within a folder for reordering, keep the existing pinned state. */
  preservePinned?: boolean;
  /** Used when no insertion anchor exists, e.g. moving a visual block to the bottom. */
  placement?: "bottom";
}

export interface MoveSidebarItemsCommand extends MoveSidebarItemsOptions {
  type: "move_sidebar_items";
  reqId?: string;
  items: SidebarItemRef[];
  parentId: string | null;
  /** Optional insertion anchor in the destination parent. Items are inserted before it. */
  before?: SidebarItemRef;
}

export interface DeleteFolderCommand {
  type: "delete_folder";
  reqId?: string;
  folderId: string;
  mode?: "recursive" | "unwrap";
}

export interface UndoDeleteCommand {
  type: "undo_delete";
  reqId?: string;
}

export type QueueTiming = "steer" | "next-turn" | "message-end";

export interface QueueMessageCommand {
  delegation?: boolean;
  /** As SendMessageCommand.sender. */
  sender?: string;
  legacy?: boolean;
  type: "queue_message";
  reqId?: string;
  convId: string;
  text: string;
  timing: QueueTiming;
}

export interface UnqueueMessageCommand {
  type: "unqueue_message";
  reqId?: string;
  convId: string;
  text: string;
}

export interface UnwindConversationCommand {
  type: "unwind_conversation";
  reqId?: string;
  convId: string;
  /** Index counting only user messages (0-based). Everything from this message onward is removed. */
  userMessageIndex: number;
}

export interface LlmCompleteCommand {
  delegation?: boolean;
  legacy?: boolean;
  effort?: EffortLevel;
  type: "llm_complete";
  reqId?: string;
  provider?: ProviderId;
  system: string;
  userText: string;
  /** Model to use. Defaults to the provider's default model. */
  model?: ModelId;
  /** Max output tokens. Defaults to 16000 (must exceed thinking budget for non-adaptive models). */
  maxTokens?: number;
}

export interface GetSystemPromptCommand {
  type: "get_system_prompt";
  reqId?: string;
}

export interface TranscribeAudioCommand {
  type: "transcribe_audio";
  reqId?: string;
  /** Base64-encoded audio payload, usually WAV. */
  audioBase64: string;
  /** MIME type for the uploaded audio. */
  mimeType: string;
}

export interface AnnounceResetCommand {
  type: "announce_reset";
  reqId?: string;
  provider?: ProviderId;
  /** When it is due (ms); null clears. Omitted: only list. */
  landsBy?: number | null;
  url?: string | null;
  note?: string | null;
}

export interface LoginCommand {
  type: "login";
  reqId?: string;
}

export interface LogoutCommand {
  type: "logout";
  reqId?: string;
}

// ── App API (docs/app-api.md) ───────────────────────────────────────

export type AppLifetime = "saved" | "temporary" | "ephemeral";
export type AppSystemBase = "none" | "agent" | "full";

export interface AppToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  timeoutMs?: number;
}

export interface ClientCapabilitiesCommand {
  type: "client_capabilities";
  reqId?: string;
  capabilities: never[];
  /** Declares an app connection; answered with app_welcome. */
  app?: { name: string; version?: string; session?: string; reconnectGraceMs?: number };
}

/** Create an app conversation, send `prompt`, answer turn_result when the turn ends. */
export interface AppRunCommand {
  type: "app_run";
  reqId?: string;
  app?: string;
  /** Our own id: the same run sent again after a reconnect carries on with it. */
  convId?: string;
  /** The prompt's time; the turn_result's turnId. */
  startedAt?: number;
  lifetime?: AppLifetime;
  title?: string;
  system?: { text?: string; base?: AppSystemBase };
  tools?: { builtin?: string[] | "all"; app?: AppToolDef[] };
  provider?: ProviderId;
  model?: ModelId;
  effort?: EffortLevel;
  cwd?: string;
  prompt: string;
  keep?: boolean;
}

export interface ListAppConversationsCommand {
  type: "list_app_conversations";
  reqId?: string;
  app?: string;
  includeSaved?: boolean;
}

export interface AppConversationInfo {
  convId: string;
  app: string;
  lifetime: AppLifetime;
  title: string;
  provider: string;
  model: string;
  effort?: string;
  createdAt: number;
  lastActivityAt: number;
  expiresAt?: number;
  idleTtlMs?: number;
  ownerConnected: boolean;
  streaming: boolean;
  cwd?: string;
  workspace?: string;
  systemBase: AppSystemBase;
  builtinTools: string[] | "all";
  appTools: string[];
}

export type Command =
  | PingCommand
  | NewConversationCommand
  | SendMessageCommand
  | SetModelCommand
  | SetEffortCommand
  | SetFastModeCommand
  | AbortCommand
  | SubscribeCommand
  | UnsubscribeCommand
  | ListConversationsCommand
  | ListTasksCommand
  | GetConversationInfoCommand
  | LoadConversationCommand
  | LoadToolOutputsCommand
  | DeleteConversationCommand
  | RenameConversationCommand
  | GenerateTitleCommand
  | CreateFolderCommand
  | MoveSidebarItemsCommand
  | DeleteFolderCommand
  | QueueMessageCommand
  | LlmCompleteCommand
  | TranscribeAudioCommand
  | AnnounceResetCommand
  | ClientCapabilitiesCommand
  | AppRunCommand
  | ListAppConversationsCommand;

// ── Events (daemon → client) ────────────────────────────────────────

export interface PongEvent {
  type: "pong";
  reqId?: string;
}

export interface AckEvent {
  type: "ack";
  reqId?: string;
  convId?: string;
}

export interface ConversationCreatedEvent {
  type: "conversation_created";
  reqId?: string;
  convId: string;
  model: ModelId;
}

export interface StreamingStartedEvent {
  type: "streaming_started";
  convId: string;
  model: ModelId;
  /** When the AI started processing. Lets late-joining clients show the correct elapsed time. */
  startedAt: number;
  /** Accumulated blocks so far — included for late-joining clients. */
  blocks?: Block[];
  /** Accumulated output tokens so far — included for late-joining clients. */
  tokens?: number;
}

export type StreamingStopReason = "daemon-restart" | "handoff" | "unwind" | "suspended";

export interface StreamingStoppedEvent {
  type: "streaming_stopped";
  convId: string;
  reason?: StreamingStopReason;
  /** On abort/error: the blocks that were safe to persist. TUI replaces its pending blocks with these. */
  persistedBlocks?: Block[];
}

export interface BlockStartEvent {
  type: "block_start";
  convId: string;
  blockType: "text" | "thinking";
}

export interface TextChunkEvent {
  type: "text_chunk";
  convId: string;
  text: string;
}

export interface ThinkingChunkEvent {
  type: "thinking_chunk";
  convId: string;
  text: string;
}

export interface ToolCallEvent {
  type: "tool_call";
  convId: string;
  toolCallId: string;
  toolName: string;
  input: Record<string, unknown>;
  summary: string;
}

export interface ToolResultEvent {
  type: "tool_result";
  convId: string;
  toolCallId: string;
  toolName: string;
  output: string;
  isError: boolean;
}

export interface TokensUpdateEvent {
  type: "tokens_update";
  convId: string;
  tokens: number;
}

export interface ContextUpdateEvent {
  type: "context_update";
  convId: string;
  contextTokens: number;
}

export interface MessageCompleteEvent {
  type: "message_complete";
  convId: string;
  blocks: Block[];
  endedAt: number;
  tokens: number;
}

export interface UsageUpdateEvent {
  type: "usage_update";
  usage: UsageData | null;
}

export interface TasksListEvent {
  type: "tasks_list";
  reqId?: string;
  tasks: Array<{
    id: string;
    ownerConversationId: string;
    kind: "subagent" | "background" | "chrono";
    status: "running" | "stopping";
    title: string;
    startedAt: number;
  }>;
}

export interface ConversationsListEvent {
  type: "conversations_list";
  reqId?: string;
  conversations: ConversationSummary[];
  folders?: FolderSummary[];
}

export interface AIMessagePayload {
  blocks: Block[];
  metadata: MessageMetadata | null;
}

export type DisplayEntry =
  | { type: "system_instructions"; text: string }
  | { type: "user"; text: string; images?: ImageAttachment[]; metadata?: MessageMetadata | null }
  | { type: "ai"; blocks: Block[]; metadata: MessageMetadata | null }
  | { type: "system"; text: string; color?: string };

export interface QueuedMessageInfo {
  text: string;
  timing: QueueTiming;
}

export interface ConversationInfoEvent extends
  Pick<ConversationLoadedEvent, "reqId" | "convId" | "provider" | "model" | "effort" | "fastMode" | "contextTokens" | "queuedMessages">,
  Pick<ConversationSummary, "title" | "pinned" | "marked" | "streaming" | "createdAt" | "updatedAt"> {
  type: "conversation_info";
  /** Committed display entries excluding pinned instructions, after folding tool rounds. */
  messageCount: number;
}

export interface ConversationLoadedEvent {
  type: "conversation_loaded";
  reqId?: string;
  convId: string;
  provider?: ProviderId;
  model: ModelId;
  effort: EffortLevel;
  fastMode?: FastMode;
  historyTotalEntries?: number;
  toolOutputsIncluded?: boolean;
  /** Requested messages in display order, excluding the currently in-flight assistant snapshot. */
  entries: DisplayEntry[];
  /** Live assistant snapshot for actively streaming conversations. */
  pendingAI?: AIMessagePayload;
  /** Last known input token count for this conversation. */
  contextTokens: number | null;
  /** Messages currently queued for delivery (so the TUI can show shadows). */
  queuedMessages?: QueuedMessageInfo[];
}

export interface ToolOutputsLoadedEvent {
  type: "tool_outputs_loaded";
  reqId?: string;
  convId: string;
  outputs: Array<{ toolCallId: string; outputRef?: string; output: string }>;
}

export interface ConversationUpdatedEvent {
  type: "conversation_updated";
  summary: ConversationSummary;
}

export interface ConversationDeletedEvent {
  type: "conversation_deleted";
  convId: string;
}

export interface ConversationRestoredEvent {
  type: "conversation_restored";
  reqId?: string;
  summary: ConversationSummary;
}

export interface ConversationMarkedEvent {
  type: "conversation_marked";
  convId: string;
  marked: boolean;
}

export interface ConversationPinnedEvent {
  type: "conversation_pinned";
  convId: string;
  pinned: boolean;
}

export interface ConversationMovedEvent {
  type: "conversation_moved";
  conversations: ConversationSummary[];
  folders?: FolderSummary[];
}

export interface UserMessageEvent {
  type: "user_message";
  convId: string;
  text: string;
  images?: ImageAttachment[];
}

export interface StreamRetryEvent {
  type: "stream_retry";
  convId: string;
  attempt: number;
  maxAttempts: number;
  errorMessage: string;
  delaySec: number;
}

export interface SystemMessageEvent {
  type: "system_message";
  convId: string;
  text: string;
  color?: string;
}

export interface ToolsAvailableEvent {
  type: "tools_available";
  tools: ToolDisplayInfo[];
  providers?: ProviderInfo[];
  externalToolStyles?: ExternalToolStyle[];
}

export interface HistoryUpdatedEvent {
  type: "history_updated";
  convId: string;
  /** The full message history after modification (same format as conversation_loaded). */
  entries: DisplayEntry[];
  /** Updated input token count. */
  contextTokens: number | null;
}

export interface LlmCompleteResultEvent {
  type: "llm_complete_result";
  reqId?: string;
  text: string;
}

export interface SystemPromptEvent {
  type: "system_prompt";
  reqId?: string;
  systemPrompt: string;
}

export interface TranscriptionResultEvent {
  type: "transcription_result";
  reqId?: string;
  text: string;
}

export interface AnnouncedReset {
  landsBy: number;
  setAt: number;
  url?: string;
  note?: string;
}

export interface AnnouncedResetsEvent {
  type: "announced_resets";
  reqId?: string;
  resets: Partial<Record<ProviderId, AnnouncedReset>>;
}

export interface AuthStatusEvent {
  type: "auth_status";
  reqId?: string;
  message?: string;
  /** When set, the TUI should open this URL in the user's browser. */
  openUrl?: string;
}

export interface AppWelcomeEvent {
  type: "app_welcome";
  reqId?: string;
  appApiVersion: number;
  app: string;
  instance: string;
  pid: number;
  /** The session token (daemons with sessions): sent back to take the session back after a reconnect. */
  session?: string;
  reconnectGraceMs?: number;
  resumed?: boolean;
  conversations?: string[];
}

export interface TurnResultEvent {
  type: "turn_result";
  reqId?: string;
  convId: string;
  /** The startedAt of the prompt that started the turn. */
  turnId: string;
  text: string;
  stopReason: "end_turn" | "aborted" | "error";
  error?: string;
  usage?: { outputTokens: number; durationMs: number };
  /** The turn ran on Claude API credits. */
  billing?: "api-credits";
  /** It stopped at a usage limit it may not wait out. */
  limited?: { resetAt: number | null };
}

export interface AppConversationsListEvent {
  type: "app_conversations_list";
  reqId?: string;
  conversations: AppConversationInfo[];
}

export interface ErrorEvent {
  type: "error";
  reqId?: string;
  convId?: string;
  message: string;
}

export type Event =
  | PongEvent
  | AckEvent
  | ConversationCreatedEvent
  | StreamingStartedEvent
  | StreamingStoppedEvent
  | BlockStartEvent
  | TextChunkEvent
  | ThinkingChunkEvent
  | ToolCallEvent
  | ToolResultEvent
  | TokensUpdateEvent
  | ContextUpdateEvent
  | MessageCompleteEvent
  | UsageUpdateEvent
  | ConversationsListEvent
  | TasksListEvent
  | ConversationLoadedEvent
  | ToolOutputsLoadedEvent
  | ConversationInfoEvent
  | ConversationUpdatedEvent
  | ConversationDeletedEvent
  | ConversationRestoredEvent
  | ConversationMarkedEvent
  | ConversationPinnedEvent
  | ConversationMovedEvent
  | UserMessageEvent
  | StreamRetryEvent
  | SystemMessageEvent
  | ToolsAvailableEvent
  | HistoryUpdatedEvent
  | LlmCompleteResultEvent
  | SystemPromptEvent
  | TranscriptionResultEvent
  | AnnouncedResetsEvent
  | AuthStatusEvent
  | AppWelcomeEvent
  | TurnResultEvent
  | AppConversationsListEvent
  | ErrorEvent;
