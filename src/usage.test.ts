import { describe, expect, test } from "bun:test";
import { parseArgs } from "./args";
import { parseAnnounceArgs, parseAnnouncedTime, parseProvider } from "./usage";

const flags = (over: Partial<{ by: string | null; url: string | null; note: string | null; clear: boolean }> = {}) =>
  ({ by: null, url: null, note: null, clear: false, ...over });

describe("exo usage", () => {
  test("parses ISO times with an offset only", () => {
    const expected = Date.parse("2026-12-21T00:00:00Z");
    expect(parseAnnouncedTime("2026-12-20T16:00-08:00")).toBe(expected);
    expect(parseAnnouncedTime("2026-12-20T16:00:00-0800")).toBe(expected);
    expect(parseAnnouncedTime("2026-12-20 16:00-08")).toBe(expected);
    expect(parseAnnouncedTime("2026-12-21T00:00Z")).toBe(expected);
    expect(() => parseAnnouncedTime("2026-12-20T16:00")).toThrow("offset");
    expect(() => parseAnnouncedTime("tomorrow 4pm")).toThrow("offset");
  });

  test("provider aliases", () => {
    expect(parseProvider("claude")).toBe("anthropic");
    expect(parseProvider("OpenAI")).toBe("openai");
    expect(() => parseProvider("grok")).toThrow("Unknown provider");
  });

  test("announce, clear and list", () => {
    expect(parseAnnounceArgs([], flags())).toBeNull();
    expect(parseAnnounceArgs(["announced"], flags())).toBeNull();
    expect(parseAnnounceArgs(["announce", "claude"], flags({ clear: true }))).toEqual({ provider: "anthropic", landsBy: null, url: null, note: null });
    expect(parseAnnounceArgs(["announce", "openai"], flags({ by: "2026-12-21T00:00Z", url: "https://x.com/a/status/1" })))
      .toEqual({ provider: "openai", landsBy: Date.parse("2026-12-21T00:00Z"), url: "https://x.com/a/status/1", note: null });
    expect(() => parseAnnounceArgs(["announce", "openai"], flags())).toThrow("--by is required");
    expect(() => parseAnnounceArgs(["announce"], flags({ by: "2026-12-21T00:00Z" }))).toThrow("Usage");
    expect(() => parseAnnounceArgs([], flags({ clear: true }))).toThrow("Usage");
  });

  test("the flags belong to exo usage", () => {
    const args = parseArgs(["usage", "announce", "openai", "--by", "2026-12-21T00:00Z", "--url", "https://x.com/a"]);
    expect(args.parseError).toBeNull();
    expect(args.subcommand).toBe("usage");
    expect(args.positionals).toEqual(["announce", "openai"]);
    expect(args.by).toBe("2026-12-21T00:00Z");
    expect(parseArgs(["list", "--clear"]).parseError).toContain("exo usage");
    expect(parseArgs(["usage", "announce", "openai", "--clear", "--by", "2026-12-21T00:00Z"]).parseError).toContain("--clear");
  });
});
