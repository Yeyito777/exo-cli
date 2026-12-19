/**
 * exo usage: announced weekly-limit resets (the daemon's `announce_reset`).
 *
 *   exo usage                                   list announced resets
 *   exo usage announce PROVIDER --by TIME [--url URL] [--note TEXT]
 *   exo usage announce PROVIDER --clear
 */
import type { Connection } from "./conn";
import type { OutputOptions } from "./commands";
import type { AnnouncedReset, AnnouncedResetsEvent, ProviderId } from "./shared/protocol";
import { isProviderId } from "./model-spec";

const PROVIDER_ALIASES: Record<string, ProviderId> = { claude: "anthropic", chatgpt: "openai", codex: "openai" };
const ISO_WITH_OFFSET = /^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d(?::\d\d(?:\.\d+)?)?)(Z|[+-]\d\d(?::?\d\d)?)$/i;

export interface AnnounceRequest {
  provider: ProviderId;
  /** null: clear. */
  landsBy: number | null;
  url: string | null;
  note: string | null;
}

/** "2026-12-20T16:00-08:00" (or Z, +0800, -08) → ms; throws on anything without an offset. */
export function parseAnnouncedTime(value: string): number {
  const match = ISO_WITH_OFFSET.exec(value.trim());
  if (!match) throw new Error(`--by needs an ISO 8601 time with an offset, e.g. 2026-12-20T16:00-08:00 (got ${value})`);
  const [, date, time, rawOffset] = match;
  const offset = rawOffset.toUpperCase() === "Z" ? "Z"
    : rawOffset.length === 3 ? `${rawOffset}:00`
    : rawOffset.includes(":") ? rawOffset : `${rawOffset.slice(0, 3)}:${rawOffset.slice(3)}`;
  const ms = Date.parse(`${date}T${time}${offset}`);
  if (!Number.isFinite(ms)) throw new Error(`--by is not a valid time: ${value}`);
  return ms;
}

export function parseProvider(value: string | undefined): ProviderId {
  const name = value?.trim().toLowerCase() ?? "";
  const provider = PROVIDER_ALIASES[name] ?? name;
  if (!isProviderId(provider)) throw new Error(`Unknown provider: ${value ?? ""} (openai, anthropic/claude, gemini, …)`);
  return provider;
}

/** The `exo usage` positionals and flags; null: list. */
export function parseAnnounceArgs(
  positionals: string[],
  flags: { by: string | null; url: string | null; note: string | null; clear: boolean },
): AnnounceRequest | null {
  const [action, provider, ...rest] = positionals;
  const usage = "Usage: exo usage announce <provider> --by <ISO time with offset> [--url URL] [--note TEXT] | --clear";
  if (action === undefined || action === "announced" || action === "list") {
    if (provider !== undefined || flags.by || flags.url || flags.note || flags.clear) throw new Error(usage);
    return null;
  }
  if (action !== "announce" || provider === undefined || rest.length) throw new Error(usage);
  if (flags.clear) return { provider: parseProvider(provider), landsBy: null, url: null, note: null };
  if (!flags.by) throw new Error(`--by is required (or --clear). ${usage}`);
  return { provider: parseProvider(provider), landsBy: parseAnnouncedTime(flags.by), url: flags.url, note: flags.note };
}

let reqCounter = 0;
const nextReqId = () => `cli_usage_${++reqCounter}_${Date.now()}`;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

/** "Sun 2026-12-20 19:00 -05:00": local time with its offset. */
export function formatLocal(ms: number): string {
  const date = new Date(ms);
  const offset = -date.getTimezoneOffset();
  const sign = offset < 0 ? "-" : "+";
  const abs = Math.abs(offset);
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][date.getDay()];
  return `${day} ${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())} ${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
}

function formatResets(resets: Partial<Record<ProviderId, AnnouncedReset>>): string {
  const lines = Object.entries(resets).map(([provider, reset]) =>
    `${provider}: reset by ${formatLocal(reset!.landsBy)}${reset!.note ? ` · ${reset!.note}` : ""}${reset!.url ? ` · ${reset!.url}` : ""}`);
  return lines.length ? `${lines.join("\n")}\n` : "No announced resets.\n";
}

async function request(conn: Connection, command: { provider?: ProviderId; landsBy?: number | null; url?: string | null; note?: string | null }, timeout?: number) {
  const reqId = nextReqId();
  return conn.request<AnnouncedResetsEvent>(
    { type: "announce_reset", reqId, ...command },
    (e): e is AnnouncedResetsEvent => e.type === "announced_resets" && e.reqId === reqId,
    timeout,
  );
}

export async function listAnnouncedResets(conn: Connection, opts: OutputOptions): Promise<number> {
  const { resets } = await request(conn, {}, opts.timeout);
  process.stdout.write(opts.json ? `${JSON.stringify(resets)}\n` : formatResets(resets));
  return 0;
}

export async function announceReset(conn: Connection, announce: AnnounceRequest, opts: OutputOptions): Promise<number> {
  const { resets } = await request(conn, {
    provider: announce.provider,
    landsBy: announce.landsBy,
    ...(announce.url ? { url: announce.url } : {}),
    ...(announce.note ? { note: announce.note } : {}),
  }, opts.timeout);
  if (opts.json) process.stdout.write(`${JSON.stringify(resets)}\n`);
  else {
    process.stdout.write(announce.landsBy === null ? `Cleared ${announce.provider}'s announced reset.\n` : `Announced ${announce.provider} reset by ${formatLocal(announce.landsBy)}.\n`);
    process.stdout.write(formatResets(resets));
  }
  return 0;
}
