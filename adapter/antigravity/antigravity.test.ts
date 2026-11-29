// flow/adapter/antigravity/antigravity.test.ts — what `flow init` is told of Antigravity CLI.

import { describe, it, expect } from "vitest";
import { detection } from "../domain.ts";
import { antigravity } from "./antigravity.ts";

describe("Antigravity CLI as a harness", () => {
  it("is chosen as `antigravity`, named for the prompt, and needs nobody to trust a folder or approve a hook", () => {
    expect(antigravity.id).toBe("antigravity");
    expect(antigravity.name).toBe("Antigravity CLI");
    expect(antigravity.trustNote).toBeNull();
    expect(antigravity.noHookNote).toBeNull();
    expect(antigravity.events).toEqual(["session-start", "pre-tool-use", "post-tool-use", "pre-invocation", "stop"]);
  });

  it("is detected by its hooks file in the repo, or its program on the PATH, and the prompt names the file", () => {
    expect(detection({ harness: antigravity, marker: true, program: false })).toBe(".agents/hooks.json");
    expect(detection({ harness: antigravity, marker: false, program: true })).toBe("agy on the PATH");
    expect(detection({ harness: antigravity, marker: false, program: false })).toBeNull();
  });
});
