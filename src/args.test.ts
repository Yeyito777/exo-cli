import { describe, expect, test } from "bun:test";
import { agentTurnRefusal, parseArgs } from "./args";

describe("argument validation before connecting", () => {
  test("limits --last to integer history windows the daemon accepts", () => {
    expect(parseArgs(["history", "id", "--last", "1"])).toMatchObject({ last: 1, parseError: null });
    expect(parseArgs(["--last=100", "history", "id", "--json"])).toMatchObject({ last: 100, json: true, parseError: null });
    for (const value of ["", "-1", "0", "101", "2.5", "1e1", "Infinity"]) {
      expect(parseArgs(["history", "id", `--last=${value}`]).parseError).toContain("--last");
    }
    expect(parseArgs(["history", "id", "--last"]).parseError).toContain("requires");
    expect(parseArgs(["info", "id", "--last", "1"]).parseError).toContain("history");
    expect(parseArgs(["history", "id", "--last=1", "--last=2"]).parseError).toContain("once");
  });

  test("supports all providers and nested model namespaces in either flag order", () => {
    for (const provider of ["openai", "deepseek", "opencode", "openrouter"]) {
      expect(parseArgs(["send", "--provider", provider]).parseError).toBeNull();
    }
    for (const flags of [
      ["--provider", "openrouter", "--model", "nousresearch/hermes-4-405b"],
      ["--model", "nousresearch/hermes-4-405b", "--provider", "openrouter"],
      ["--model", "openrouter/nousresearch/hermes-4-405b"],
    ]) expect(parseArgs(["send", ...flags])).toMatchObject({
      parseError: null, provider: "openrouter", model: "nousresearch/hermes-4-405b",
    });
    expect(parseArgs(["send", "--provider", "openai", "--model", "deepseek/pro"]).parseError).toContain("conflicts");
    expect(parseArgs(["send", "--model", ""]).parseError).toContain("non-empty");
  });

  test("accepts ultrafast and rejects conflicting tier/output flags", () => {
    expect(parseArgs(["send", "--ultrafast"]).fastMode).toBe("ultrafast");
    expect(parseArgs(["send", "--fast", "--ultrafast"]).parseError).toContain("Choose only one");
    expect(parseArgs(["send", "--json", "--stream"]).parseError).toContain("output mode");
    expect(parseArgs(["send", "--foreground", "--detach"]).parseError).toContain("cannot be combined");
  });

  test("validates finite positive timeouts and missing/unknown flags", () => {
    for (const value of ["abc", "0", "-1", "Infinity", "1s", "2147484", "0.0001"]) {
      expect(parseArgs(["send", `--timeout=${value}`]).parseError).not.toBeNull();
    }
    expect(parseArgs(["send", "--timeout", "1.5"]).timeout).toBe(1500);
    expect(parseArgs(["send", "--timeout", "1.001"]).timeout).toBe(1001);
    for (const flag of ["--conv", "--timeout", "--mime-type", "--instance"]) {
      expect(parseArgs(["send", flag, "--json"]).parseError).toContain("requires a value");
    }
    expect(parseArgs(["status", "--instnace", "other"]).parseError).toContain("Unknown flag");
    expect(parseArgs(["status", "--instance", "../main"]).parseError).toContain("not a path");
    expect(parseArgs(["send", "--conv", "child", "--provider", "deepseek"]).parseError).toContain("requires --model");
  });

  test("prototype names are not aliases, flags, or shorthand models", () => {
    for (const name of ["constructor", "__proto__", "toString"]) {
      expect(parseArgs([name]).subcommand).toBeNull();
      expect(parseArgs(["send", "--model", name])).toMatchObject({ model: name, provider: null, parseError: null });
    }
  });

  test("retired flags fail locally including equals syntax", () => {
    for (const flag of ["--custom-tool", "--internal-tool", "--external-tool"]) {
      expect(parseArgs(["send", `${flag}=anything`]).parseError).toContain("is retired");
    }
  });
});

describe("exo send/queue inside an agent's turn", () => {
  const turn = { EXOCORTEX_PARENT_CONV_ID: "1796998701822-gegwqn" };
  test("refused, pointing at the native tool; --force lets a script through", () => {
    for (const command of ["send", "queue"]) {
      const refusal = agentTurnRefusal(command, false, turn);
      expect(refusal).toContain(`exo ${command}: refused inside an agent's turn`);
      expect(refusal).toContain("message {conversation: ID, text}");
      expect(agentTurnRefusal(command, true, turn)).toBeNull();
    }
    expect(parseArgs(["queue", "x", "--force"]).force).toBe(true);
    expect(parseArgs(["history", "x", "--force"]).parseError).toContain("--force is only valid");
  });
  test("reads, chrono soft-wake commands and shells outside the daemon are untouched", () => {
    for (const command of ["history", "info", "list", "status"]) expect(agentTurnRefusal(command, false, turn)).toBeNull();
    expect(agentTurnRefusal("send", false, { ...turn, CHRONO_OCCURRENCE_ID: "occ-1" })).toBeNull();
    expect(agentTurnRefusal("queue", false, {})).toBeNull();
  });
});
