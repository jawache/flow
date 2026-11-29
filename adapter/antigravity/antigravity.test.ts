// flow/adapter/antigravity/antigravity.test.ts — what `flow init` is told of Antigravity CLI.

import { describe, it, expect } from "vitest";
import { antigravity } from "./antigravity.ts";

describe("Antigravity CLI as a harness", () => {
  it("is chosen as `antigravity`, named for the prompt, found by its hooks file or `agy`, and needs nobody to trust a folder or approve a hook", () => {
    expect(antigravity.id).toBe("antigravity");
    expect(antigravity.name).toBe("Antigravity CLI");
    expect(antigravity.detect).toEqual({ marker: ".agents/hooks.json", program: "agy" });
    expect(antigravity.trustNote).toBeNull();
    expect(antigravity.noHookNote).toBeNull();
    expect(antigravity.events).toEqual(["session-start", "pre-tool-use", "post-tool-use", "pre-invocation", "stop"]);
  });
});
