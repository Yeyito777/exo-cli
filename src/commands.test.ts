import { describe, expect, test } from "bun:test";
import { history, info, type OutputOptions } from "./commands";
import type { Connection } from "./conn";
import type { Command, ConversationLoadedEvent, Event } from "./shared/protocol";

const baseOptions: OutputOptions = {
  json: false,
  full: false,
  stream: false,
  idOnly: false,
  timeout: 1_000,
};

const pendingAI: NonNullable<ConversationLoadedEvent["pendingAI"]> = {
  blocks: [
    { type: "thinking", text: "private reasoning" },
    {
      type: "tool_call",
      toolCallId: "call-1",
      toolName: "bash",
      input: { command: "pwd" },
      summary: "Checked the directory",
    },
    {
      type: "tool_result",
      toolCallId: "call-1",
      toolName: "bash",
      output: "/workspace",
      isError: false,
    },
    { type: "text", text: "Live answer" },
  ],
  metadata: {
    startedAt: 20,
    endedAt: null,
    model: "gpt-5.6-sol",
    tokens: 12,
  },
};

function loadedEvent(overrides: Partial<ConversationLoadedEvent> = {}): ConversationLoadedEvent {
  return {
    type: "conversation_loaded",
    convId: "conv-1",
    model: "gpt-5.6-sol",
    effort: "high",
    entries: [{ type: "user", text: "Question" }],
    pendingAI,
    contextTokens: 42,
    ...overrides,
  };
}

function connectionReturning(event: ConversationLoadedEvent, last?: number): Connection {
  return {
    request: async (command: Command, match: (event: Event) => boolean) => {
      expect(command).toEqual({
        type: "load_conversation", convId: event.convId, reqId: expect.any(String),
        ...(last === undefined ? {} : { turns: last, peek: true }),
      });
      const response = { ...event, reqId: command.reqId };
      expect(match(response)).toBe(true);
      return response;
    },
  } as unknown as Connection;
}

async function captureHistory(
  event: ConversationLoadedEvent,
  overrides: Partial<OutputOptions> = {},
): Promise<string> {
  return captureOutput(() => history(connectionReturning(event, overrides.last), event.convId, { ...baseOptions, ...overrides }));
}

async function captureOutput(run: () => Promise<number>): Promise<string> {
  const originalWrite = process.stdout.write;
  let output = "";
  process.stdout.write = ((chunk: string | Uint8Array) => {
    output += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");
    return true;
  }) as typeof process.stdout.write;

  try {
    expect(await run()).toBe(0);
  } finally {
    process.stdout.write = originalWrite;
  }
  return output;
}

describe("history", () => {
  test("--last requests user turns and preserves pinned instructions, tool blocks and pending AI", async () => {
    const entries = [
      { type: "system_instructions" as const, text: "pinned" },
      { type: "user" as const, text: "new" },
      { type: "system" as const, text: "notice" },
    ];
    const current = loadedEvent({ entries, historyTotalEntries: 100 });
    const old = loadedEvent({ entries: [entries[0], { type: "user", text: "old" }, ...entries.slice(1)] });
    for (const event of [current, old]) {
      expect(JSON.parse(await captureHistory(event, { last: 1, json: true }))).toEqual([...entries, { type: "ai", ...pendingAI }]);
      expect(await captureHistory(event, { last: 1, full: true })).toContain("/workspace");
    }
  });

  test("keeps pinned instructions out of filtered text but includes them in full/JSON", async () => {
    const event = loadedEvent({ entries: [{ type: "system_instructions", text: "Pinned instructions" }] });
    expect(await captureHistory(event)).not.toContain("Pinned instructions");
    expect(await captureHistory(event, { full: true })).toContain("Pinned instructions");
    expect(JSON.parse(await captureHistory(event, { json: true }))[0]).toEqual(event.entries[0]);
  });
  test("includes the pending assistant snapshot in filtered text output", async () => {
    const output = await captureHistory(loadedEvent());

    expect(output).toContain("▶ Assistant");
    expect(output).toContain("  ╸ Checked the directory");
    expect(output).toContain("Live answer");
    expect(output).not.toContain("private reasoning");
    expect(output).not.toContain("/workspace");
  });

  test("applies --full formatting to the pending assistant snapshot", async () => {
    const output = await captureHistory(loadedEvent(), { full: true });

    expect(output).toContain("  💭 private reasoning");
    expect(output).toContain("  ┃ /workspace");
    expect(output).toContain("Live answer");
  });

  test("includes the unfiltered pending assistant snapshot in JSON output", async () => {
    const event = loadedEvent();
    const output = await captureHistory(event, { json: true });

    expect(JSON.parse(output)).toEqual([
      ...event.entries,
      { type: "ai", ...pendingAI },
    ]);
  });

  test("does not duplicate a pending turn that is already a completed assistant entry", async () => {
    const completed = {
      type: "ai" as const,
      blocks: pendingAI.blocks,
      metadata: { ...pendingAI.metadata!, endedAt: 30 },
    };
    const event = loadedEvent({ entries: [{ type: "user", text: "Question" }, completed] });
    const output = await captureHistory(event, { json: true });

    expect(JSON.parse(output)).toEqual(event.entries);
  });
});

describe("info", () => {
  const data = {
    convId: "conv-1", title: "Test", model: "gpt-5.6-sol", provider: "openai", effort: "high",
    fastMode: "ultrafast", contextTokens: 0, messageCount: 120, pinned: true, marked: false,
    streaming: true, createdAt: 1, updatedAt: 2, queuedMessages: [{ text: "more", timing: "next-turn" }],
  } as const;

  test("requests only metadata and preserves the JSON object", async () => {
    const conn = {
      request: async (command: Command, match: (event: Event) => boolean) => {
        expect(command).toMatchObject({ type: "get_conversation_info", convId: data.convId });
        const event = { ...data, type: "conversation_info" as const, reqId: command.reqId, queuedMessages: [...data.queuedMessages] };
        expect(match(event)).toBe(true);
        expect(match({ ...event, reqId: "other" })).toBe(false);
        return event;
      },
    } as unknown as Connection;
    expect(JSON.parse(await captureOutput(() => info(conn, data.convId, { ...baseOptions, json: true })))).toEqual(data);
    const text = await captureOutput(() => info(conn, data.convId, baseOptions));
    expect(text).toContain("Messages:     120");
    expect(text).toContain("Queued:       1 message(s)");
  });

  test("only an unknown command falls back to a one-turn peek and the legacy summary", async () => {
    const calls: string[] = [];
    const conn = {
      request: async (command: Command) => {
        calls.push(command.type);
        if (command.type === "get_conversation_info") throw new Error("Unknown command: get_conversation_info");
        if (command.type === "list_conversations") return { conversations: [{ ...data, id: data.convId, messageCount: 999 }] };
        expect(command).toMatchObject({ type: "load_conversation", turns: 1, peek: true });
        return { ...loadedEvent(), ...data, historyTotalEntries: 120 };
      },
    } as unknown as Connection;
    expect(JSON.parse(await captureOutput(() => info(conn, data.convId, { ...baseOptions, json: true })))).toEqual(data);
    expect(calls).toEqual(["get_conversation_info", "list_conversations", "load_conversation"]);
    const missing = { request: async (cmd: Command) => { throw new Error("not found on " + cmd.type); } } as unknown as Connection;
    await expect(info(missing, data.convId, baseOptions)).rejects.toThrow("not found on get_conversation_info");
  });
});
