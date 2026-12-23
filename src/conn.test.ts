import { describe, expect, test } from "bun:test";
import { Connection } from "./conn";
import { collectResponse } from "./collect";
import { emit, withDaemon } from "./test-utils";
import type { PongEvent, Event } from "./shared/protocol";

describe("socket transport", () => {
  test("preserves Unicode across every byte boundary and multiple JSON lines", () => {
    const bytes = Buffer.from(JSON.stringify({ type: "text_chunk", convId: "test", text: "🐋 café 日本語" }) + "\n");
    for (let split = 1; split < bytes.length; split++) {
      const conn = new Connection();
      const events: Event[] = [];
      conn.onEvent(event => events.push(event));
      (conn as any).onData(bytes.subarray(0, split));
      (conn as any).onData(bytes.subarray(split));
      expect(events).toEqual([{ type: "text_chunk", convId: "test", text: "🐋 café 日本語" }]);
    }
  });

  test("a line of many megabytes is read once, however many pieces it comes in", () => {
    const text = "é long ".repeat(3_000_000);
    const bytes = Buffer.from(`${JSON.stringify({ type: "text_chunk", convId: "test", text })}\n${JSON.stringify({ type: "pong" })}\n`);
    const conn = new Connection();
    const events: Event[] = [];
    conn.onEvent(event => events.push(event));
    const started = performance.now();
    for (let at = 0; at < bytes.length; at += 65_536) (conn as any).onData(bytes.subarray(at, at + 65_536));
    expect(events.map(event => event.type)).toEqual(["text_chunk", "pong"]);
    expect((events[0] as any).text === text).toBe(true);
    // Searched from its start for each piece, it takes several seconds.
    expect(performance.now() - started).toBeLessThan(1_500);
  });

  test("handles fragmented Unicode and matches correlated requests over a real socket", async () => {
    await withDaemon((command, socket) => {
      const bytes = Buffer.from(JSON.stringify({ type: "text_chunk", convId: "test", text: "🐋 café" }) + "\n");
      const split = bytes.indexOf(Buffer.from("🐋")) + 1;
      socket.write(bytes.subarray(0, split));
      setTimeout(() => {
        socket.write(bytes.subarray(split));
        socket.write("not JSON\n");
        emit(socket, { type: "pong", reqId: "unrelated" });
        emit(socket, { type: "pong", reqId: command.reqId });
      }, 10);
    }, async ({ conn }) => {
      const text: string[] = [];
      conn.onEvent(event => { if (event.type === "text_chunk") text.push(event.text); });
      const event = await conn.request<PongEvent>(
        { type: "ping", reqId: "ours" }, (e): e is PongEvent => e.type === "pong" && e.reqId === "ours",
      );
      expect(event.reqId).toBe("ours");
      expect(text).toEqual(["🐋 café"]);
    });
  });

  for (const operation of ["request", "collector"] as const) {
    test(`${operation} rejects promptly on real peer disconnect`, async () => {
      // Each CLI invocation owns a fresh connection. Use an independent server
      // for each case too: Bun's Windows pipe listener did not accept a second
      // connection after server-side end(), so a reconnect here tested neither
      // collector EOF handling nor an actual second daemon disconnect.
      await withDaemon((_command, socket) => socket.end(), async ({ conn, commands }) => {
        const started = Date.now();
        const pending = operation === "request" ? conn.request(
          { type: "ping", reqId: "close" }, (e): e is PongEvent => e.type === "pong", 2_000,
        ) : collectResponse(conn, "test", "test", 2_000);
        await expect(pending).rejects.toThrow("closed");
        expect(Date.now() - started).toBeLessThan(2000);
        expect(commands.map(command => command.type)).toEqual([
          operation === "request" ? "ping" : "send_message",
        ]);
        expect((conn as any).listeners).toHaveLength(0);
        expect((conn as any).disconnectListeners.size).toBe(0);
      });
    });
  }

  test("readable EOF rejects pending work even when close is deferred", async () => {
    await withDaemon(() => {}, async ({ conn }) => {
      const socket = (conn as any).socket;
      const request = conn.request(
        { type: "ping", reqId: "eof" }, (e): e is PongEvent => e.type === "pong", 2_000,
      );
      const response = collectResponse(conn, "test", "test", 2_000);
      // Simulate a transport delivering EOF without an immediate close event.
      socket.emit("end");
      await expect(request).rejects.toThrow("closed");
      await expect(response).rejects.toThrow("closed");
      expect(socket.destroyed).toBe(true);
      expect((conn as any).socket).toBeNull();
      expect((conn as any).listeners).toHaveLength(0);
      expect((conn as any).disconnectListeners.size).toBe(0);
    });
  });

  test("send failures and match/callback failures reject and clean up", async () => {
    const disconnected = new Connection();
    await expect(disconnected.request({ type: "ping" }, (e): e is PongEvent => e.type === "pong")).rejects.toThrow("Not connected");
    await expect(collectResponse(disconnected, "test", "test", 30_000)).rejects.toThrow("Not connected");
    expect((disconnected as any).listeners).toHaveLength(0);
    expect((disconnected as any).disconnectListeners.size).toBe(0);
    await withDaemon((command, socket) => emit(socket, { type: "pong", reqId: command.reqId }), async ({ conn }) => {
      await expect(conn.request(
        { type: "ping" }, (_e): _e is PongEvent => { throw new Error("predicate failed"); },
      )).rejects.toThrow("predicate failed");
      expect((conn as any).listeners).toHaveLength(0);
    });
  });

  test("late data/end/close from a disconnected socket cannot affect a new connection", async () => {
    await withDaemon((command, socket) => emit(socket, { type: "pong", reqId: command.reqId }), async ({ conn }) => {
      const old = (conn as any).socket;
      const events: Event[] = [];
      conn.onEvent(event => events.push(event));
      conn.disconnect();
      await conn.connect();
      old.emit("data", Buffer.from('{"type":"text_chunk","convId":"old","text":"stale"}\n'));
      old.emit("end");
      old.emit("close");
      await conn.request({ type: "ping", reqId: "new" }, (e): e is PongEvent => e.type === "pong" && e.reqId === "new");
      expect(events).toEqual([{ type: "pong", reqId: "new" }]);
    });
  });
});
