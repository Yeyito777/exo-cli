import { expect, test } from "bun:test";
import { formatEntriesAsText } from "./format";

test("history distinguishes queued agent notes from owner messages even without a header", () => {
  const meta = { startedAt: 1, endedAt: 1, model: "m", tokens: 0 };
  const history = formatEntriesAsText([
    { type: "user", text: "fix foliage" },
    { type: "user", text: "about to land", metadata: { ...meta, automation: { kind: "exo_send", sourceId: "crosshair" } } },
    { type: "user", text: "from a shell", metadata: { ...meta, automation: { kind: "exo_send" } } },
  ], false);
  expect(history.match(/▶ You/g)).toHaveLength(1);
  expect(history).toContain("▶ exo:crosshair");
  expect(history).toContain("▶ Exo delegation");
});
