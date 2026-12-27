import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { send } from "./commands";
import { capture, cliEntry, emit, options, runCli, withDaemon } from "./test-utils";
import type { Command } from "./shared/protocol";
import type { Socket } from "node:net";

function complete(command: Command, socket: Socket) {
  if (command.type !== "send_message") return;
  emit(socket, { type: "streaming_started", convId: command.convId, model: "test", startedAt: command.startedAt });
  emit(socket, { type: "text_chunk", convId: command.convId, text: "ok 🐋" });
  emit(socket, { type: "message_complete", convId: command.convId, blocks: [{ type: "text", text: "ok 🐋" }], tokens: 2, endedAt: Date.now() });
  emit(socket, { type: "streaming_stopped", convId: command.convId });
}

describe("isolated daemon integration", () => {
  test("acknowledges all settings before dispatch and prevents rejected-setting sends", async () => {
    await withDaemon((command, socket) => emit(socket, { type: "ack", reqId: command.reqId }), async ({ conn, commands }) => {
      await capture(() => send(conn, "test", "child", "openai", "astra", {
        ...options, detached: true, effort: "high", fastMode: "ultrafast",
      }));
      expect(commands.map(c => c.type)).toEqual(["set_model", "set_effort", "set_fast_mode", "send_message"]);
      expect(commands.every(c => Boolean(c.reqId))).toBe(true);
    });
    for (const setting of ["set_effort", "set_fast_mode"] as const) for (const detached of [false, true]) {
      await withDaemon((command, socket) => emit(socket, {
        type: "error", reqId: command.reqId, convId: "child", message: "setting rejected",
      }), async ({ conn, commands }) => {
        await expect(send(conn, "test", "child", null, null, {
          ...options, detached, ...(setting === "set_effort" ? { effort: "ultra" as const } : { fastMode: true }),
        })).rejects.toThrow("setting rejected");
        expect(commands.map(c => c.type)).toEqual([setting]);
      });
    }
  });

  test("read command help lists timeouts and conversation filters", async () => {
    for (const name of ["list", "jobs", "models", "status", "tasks", "history", "info", "folder", "usage"]) {
      const result = await runCli([name, "--help"]);
      expect(result.output).toContain("--timeout");
      expect(result.output).not.toContain("Max wait time for mutations");
      if (["tasks", "history", "info"].includes(name)) expect(result.output).toContain("--conv");
    }
    expect((await runCli(["help", "tasks"])).output).toContain("owner conversation ID");
  });

  test("missing help topics fail instead of printing unrelated help", async () => {
    for (const args of [["help", "missing"], ["missing", "--help"], ["help", "constructor"]]) {
      const result = await runCli(args);
      expect(result.code).toBe(1);
      expect(result.errors).toContain("Unknown command");
      expect(result.output).toBe("");
    }
    expect((await runCli(["help", "ls"])).output).toContain("exo list");
    expect((await runCli(["help"])).code).toBe(0);
  });

  test("foreground JSON/NDJSON/ID output remains parseable including busy fallback", async () => {
    for (const busy of [false, true]) for (const flag of ["--json", "--stream", "--id"]) {
      await withDaemon((command, socket) => {
        if (command.type === "queue_message") emit(socket, { type: "ack", reqId: command.reqId });
        if (command.type !== "send_message") return;
        if (busy) emit(socket, { type: "error", reqId: command.reqId, convId: command.convId, message: "Already streaming" });
        else complete(command, socket);
      }, async ({ args, commands }) => {
        const result = await runCli([...args, "send", "--foreground", "-c", "child", flag]);
        expect(result.code).toBe(0);
        if (flag === "--id") expect(result.output).toBe("child\n");
        else {
          const events = result.output.trim().split("\n").map(line => JSON.parse(line));
          expect(events.at(-1).convId).toBe("child");
          if (busy) expect(events.at(-1).queued).toBe(true);
          else expect(events.at(-1).status).toBe("completed");
        }
        expect(commands.find(c => c.type === "send_message")).toMatchObject({ text: "audit 🐋 café" });
      });
    }
  });

  test("new and detached sends preserve provider/tier settings and structured output", async () => {
    for (const flag of ["--json", "--stream", "--id"]) {
      await withDaemon((command, socket) => {
        if (command.type === "new_conversation") emit(socket, { type: "conversation_created", reqId: command.reqId, convId: "child", model: command.model! });
        if (command.type === "send_message") emit(socket, { type: "ack", reqId: command.reqId });
      }, async ({ args, commands }) => {
        const result = await runCli([...args, "send", "--detach", "--model", "openrouter/nousresearch/hermes-4-405b", "--ultrafast", flag]);
        expect(result.code).toBe(0);
        if (flag === "--id") expect(result.output).toBe("child\n");
        else expect(JSON.parse(result.output)).toMatchObject({ convId: "child", detached: true });
        expect(commands[0]).toMatchObject({ type: "new_conversation", provider: "openrouter", model: "nousresearch/hermes-4-405b", fastMode: "ultrafast" });
        expect(JSON.stringify(commands)).not.toContain("draftToolPolicy");
      });
    }
  });

  test("follows handoffs and preserves partial interrupted/suspended responses", async () => {
    await withDaemon((command, socket) => {
      if (command.type !== "send_message") return;
      emit(socket, { type: "streaming_stopped", convId: command.convId });
      emit(socket, { type: "streaming_started", convId: command.convId, model: "test", startedAt: command.startedAt });
      emit(socket, { type: "message_complete", convId: command.convId, blocks: [{ type: "text", text: "first" }], tokens: 1, endedAt: 1 });
      emit(socket, { type: "streaming_stopped", convId: command.convId, reason: "handoff" });
      complete(command, socket);
    }, async ({ args }) => {
      const result = await runCli([...args, "send", "--foreground", "-c", "child", "--json"]);
      expect(result.code).toBe(0);
      expect(JSON.parse(result.output)).toMatchObject({ status: "completed", tokens: 3, blocks: [{ type: "text", text: "first" }, { type: "text", text: "ok 🐋" }] });
    });
    for (const reason of [undefined, "daemon-restart", "unwind", "suspended"] as const) {
      await withDaemon((command, socket) => {
        if (command.type === "send_message") {
          emit(socket, { type: "streaming_started", convId: command.convId, model: "test", startedAt: command.startedAt });
          emit(socket, {
            type: "streaming_stopped", convId: command.convId, reason,
            persistedBlocks: [{ type: "text", text: "partial" }],
          });
        }
      }, async ({ args }) => {
        const result = await runCli([...args, "send", "--foreground", "-c", "child", "--json"]);
        expect(result.code).toBe(reason === "suspended" ? 3 : 1);
        expect(JSON.parse(result.output)).toMatchObject({
          status: reason === "suspended" ? "suspended" : "interrupted",
          stopReason: reason ?? "aborted", blocks: [{ type: "text", text: "partial" }],
        });
      });
    }
  });

  test("info and history report missing conversations without retrying or timing out", async () => {
    await withDaemon((command, socket) => {
      emit(socket, { type: "error", reqId: command.reqId, message: "Conversation missing not found" });
    }, async ({ args, commands }) => {
      for (const name of ["info", "history"]) {
        const result = await runCli([...args, name, "-c", "missing", "--json", "--timeout", "1"]);
        expect(result).toEqual({ code: 1, output: "", errors: "Error: Conversation missing not found\n" });
      }
      expect(commands.map(c => c.type)).toEqual(["get_conversation_info", "load_conversation"]);
      expect(commands[0]).toMatchObject({ convId: "missing" });
      expect(commands[1]).toMatchObject({ convId: "missing", peek: true });
    });
  });

  test("history --full fetches only displayed results and matches reused IDs by position", async () => {
    const block = { type: "tool_result", toolCallId: "reused", toolName: "test", isError: false, output: "", outputRef: "4" } as const;
    await withDaemon((command, socket) => {
      if (command.type === "load_conversation") {
        emit(socket, {
          type: "conversation_loaded", reqId: command.reqId, convId: command.convId,
          model: "m", effort: "high", contextTokens: null, toolOutputsIncluded: false,
          entries: [{ type: "ai", metadata: null, blocks: [block] }],
          pendingAI: { metadata: null, blocks: [{ ...block, toolCallId: "live", output: "in progress" }] },
        });
      } else if (command.type === "load_tool_outputs") {
        emit(socket, {
          type: "tool_outputs_loaded", reqId: command.reqId, convId: command.convId,
          outputs: [
            { toolCallId: "reused", outputRef: "2", output: "earlier turn" },
            { toolCallId: "reused", outputRef: "4", output: "selected turn" },
          ],
        });
      }
    }, async ({ args, commands }) => {
      const read = [...args, "history", "owner", "--last=1", "--timeout=1"];
      expect(JSON.parse((await runCli([...read, "--json"])).output)[0].blocks[0]).toEqual(block);
      expect(commands).toHaveLength(1);
      const text = await runCli([...read, "--full"]);
      expect(text.output).toContain("selected turn");
      expect(text.output).not.toContain("earlier turn");
      expect(text.output).toContain("in progress");
      const json = await runCli([...read, "--full", "--json"]);
      expect(JSON.parse(json.output)[0].blocks[0].output).toBe("selected turn");
      expect(commands).toHaveLength(5);
      for (const index of [2, 4]) {
        expect(commands[index]).toMatchObject({ type: "load_tool_outputs", convId: "owner", toolCallIds: ["reused"] });
      }
    });
  });

  test("history warns on ambiguous older results and reports failed output reads", async () => {
    await withDaemon((command, socket) => {
      if (command.type === "load_conversation") {
        const block = { type: "tool_result", toolCallId: "shared", toolName: "test", isError: false, output: "" } as const;
        emit(socket, {
          type: "conversation_loaded", reqId: command.reqId, convId: command.convId, toolOutputsIncluded: false,
          model: "m", effort: "high", contextTokens: null,
          entries: [{ type: "ai", metadata: null, blocks: [block] }],
        });
      } else if (command.type === "load_tool_outputs") {
        if (command.convId === "failed") emit(socket, { type: "error", reqId: command.reqId, message: "read failed" });
        else emit(socket, {
          type: "tool_outputs_loaded", reqId: command.reqId, convId: command.convId,
          outputs: ["one", "two"].map(output => ({ toolCallId: "shared", output })),
        });
      }
    }, async ({ args }) => {
      const read = [...args, "history", "--full", "--json", "--timeout=1"];
      const ambiguous = await runCli([...read, "ambiguous"]);
      expect(ambiguous.errors).toContain("ambiguous");
      expect(JSON.parse(ambiguous.output)[0].blocks[0].output).toBe("");
      expect(await runCli([...read, "failed"])).toEqual({ code: 1, output: "", errors: "Error: read failed\n" });
    });
  });

  test("tasks requests managed work, optionally scoped to one owner, without changing it", async () => {
    const task = {
      id: "task-1", kind: "background", title: "fixture", ownerConversationId: "owner",
      startedAt: 1, status: "running", pid: 42, outputPath: "fixture.log",
    } as const;
    await withDaemon((command, socket) => {
      emit(socket, { type: "tasks_list", reqId: "unrelated", tasks: [] });
      emit(socket, { type: "tasks_list", reqId: command.reqId, tasks: [task] });
    }, async ({ args, commands }) => {
      const all = await runCli([...args, "tasks", "--timeout=1", "--json"]);
      expect(all.code).toBe(0);
      expect(JSON.parse(all.output)).toEqual([task]);
      for (const filter of [["owner"], ["-c", "owner"]]) {
        const scoped = await runCli([...args, "tasks", ...filter, "--timeout=1"]);
        expect(scoped.code).toBe(0);
        expect(scoped.output).toContain("task-1  background  running  owner  fixture");
      }
      for (const bad of [[""], ["a", "b"], ["a", "--conv=b"]]) {
        expect((await runCli([...args, "tasks", ...bad])).code).not.toBe(0);
      }
      expect(commands).toEqual([
        { type: "list_tasks", reqId: expect.any(String) },
        { type: "list_tasks", reqId: expect.any(String), convId: "owner" },
        { type: "list_tasks", reqId: expect.any(String), convId: "owner" },
      ]);
    });
  });

  test("reads model capabilities from the daemon rather than a hardcoded generation", async () => {
    const providers = [{
      id: "openrouter" as const, label: "OpenRouter", defaultModel: "future/model",
      allowsCustomModels: true, supportsFastMode: false,
      models: [{ id: "future/model", label: "Future", maxContext: 123, defaultEffort: "none" as const, supportedEfforts: [], supportsUltrafastMode: true }],
    }];
    await withDaemon((_command, socket) => emit(socket, { type: "tools_available", tools: [], providers }), async ({ args }) => {
      const result = await runCli([...args, "models", "--json"]);
      expect(result.code).toBe(0);
      expect(JSON.parse(result.output)).toEqual(providers);
    });
  });

  test("targets the invoking daemon's EXOCORTEX_SOCKET unless an instance is named", async () => {
    const providers: never[] = [];
    await withDaemon((_command, socket) => emit(socket, { type: "tools_available", tools: [], providers }), async ({ args, commands, endpoint }) => {
      const root = args[1]!;
      const viaSocket = await runCli(["models", "--json"], "", undefined, { EXOCORTEX_SOCKET: endpoint });
      expect(viaSocket.code).toBe(0);
      expect(commands.length).toBe(1);
      const explicit = await runCli([...args, "models", "--json"], "", undefined, { EXOCORTEX_SOCKET: join(root, "missing.sock") });
      expect(explicit.code).toBe(0);
      expect(commands.length).toBe(2);
    });
  });

  test.skipIf(process.platform === "win32")("list and history tolerate early readers under pipefail", async () => {
    const title = "x".repeat(512);
    await withDaemon((command, socket) => {
      if (command.type === "list_conversations") {
        const row = {
          id: "fixture", title, model: "test", effort: "high" as const, createdAt: 0, updatedAt: 0,
          messageCount: 1, marked: false, pinned: false, streaming: false, unread: false, sortOrder: 0,
        };
        emit(socket, { type: "conversations_list", reqId: command.reqId, conversations: Array(4096).fill(row) });
      } else if (command.type === "load_conversation") {
        emit(socket, {
          type: "conversation_loaded", reqId: command.reqId, convId: command.convId,
          model: "test", effort: "high", contextTokens: null,
          entries: [{ type: "user", text: title.repeat(4096) }],
        });
      }
    }, async ({ endpoint }) => {
      for (const command of [["list"], ["list", "--json"], ["history", "fixture"], ["history", "fixture", "--json"]]) {
        const child = Bun.spawn([
          "bash", "-o", "pipefail", "-c", '"$@" | head -c 1', "pipe-test",
          process.execPath, cliEntry, ...command, "--timeout=2",
        ], { stdout: "pipe", stderr: "pipe", env: { ...process.env, EXOCORTEX_SOCKET: endpoint } });
        const [code, output, errors] = await Promise.all([
          child.exited, new Response(child.stdout).text(), new Response(child.stderr).text(),
        ]);
        expect(errors).toBe("");
        expect(code).toBe(0);
        expect(output).toHaveLength(1);
      }
    });
  });

  test("large structured responses drain completely without truncation", async () => {
    const text = "🐋".repeat(262_144);
    await withDaemon((command, socket) => {
      if (command.type !== "send_message") return;
      emit(socket, { type: "streaming_started", convId: command.convId, model: "test", startedAt: command.startedAt });
      emit(socket, { type: "message_complete", convId: command.convId, blocks: [{ type: "text", text }], tokens: 1, endedAt: 1 });
      emit(socket, { type: "streaming_stopped", convId: command.convId });
    }, async ({ args }) => {
      const result = await runCli([...args, "send", "--foreground", "-c", "child", "--json"]);
      expect(result.code).toBe(0);
      expect(JSON.parse(result.output).blocks[0].text).toBe(text);
    });
  });

  test("streams a correlated global dispatch error as JSON, not a timeout", async () => {
    await withDaemon((command, socket) => {
      if (command.type === "send_message") emit(socket, { type: "error", reqId: command.reqId, message: "dispatch rejected" });
    }, async ({ args }) => {
      const result = await runCli([...args, "send", "--foreground", "-c", "child", "--stream"]);
      expect(result.code).toBe(1);
      expect(JSON.parse(result.output)).toMatchObject({ type: "error", message: "dispatch rejected" });
      expect(result.errors).not.toContain("Timeout");
    });
  });
});
