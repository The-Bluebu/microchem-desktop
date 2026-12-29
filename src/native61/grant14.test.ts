import { describe, expect, it } from "vitest";
import { canvasScopeKey, formatAgentCanvasContext } from "./agentCanvasContext";

interface AgentCanvasContext {
  projectId: string;
  scopeVersion: number;
  title: string;
  resources: string[];
  formulas: string[];
  measurements: string[];
  revision: number;
}

function makeContext(overrides: Partial<AgentCanvasContext> = {}): AgentCanvasContext {
  return {
    projectId: "project-alpha",
    scopeVersion: 1,
    title: "Foundation Plan",
    resources: ["beam-01", "column-02"],
    formulas: ["L = span * 1.1"],
    measurements: ["span=12m"],
    revision: 1,
    ...overrides,
  };
}

describe("canvasScopeKey", () => {
  it("stays stable when revision and title change", () => {
    const base = makeContext();
    const revised = makeContext({ revision: 7 });
    const renamed = makeContext({ title: "Renamed Foundation" });
    const both = makeContext({ revision: 9, title: "Final Foundation" });

    expect(canvasScopeKey(base)).toBe(canvasScopeKey(revised));
    expect(canvasScopeKey(base)).toBe(canvasScopeKey(renamed));
    expect(canvasScopeKey(base)).toBe(canvasScopeKey(both));
  });

  it("produces different keys for different projectId values", () => {
    const first = canvasScopeKey(makeContext({ projectId: "project-alpha" }));
    const second = canvasScopeKey(makeContext({ projectId: "project-beta" }));

    expect(first).not.toBe(second);
  });

  it("produces different keys for different scopeVersion values", () => {
    const first = canvasScopeKey(makeContext({ scopeVersion: 1 }));
    const second = canvasScopeKey(makeContext({ scopeVersion: 2 }));

    expect(first).not.toBe(second);
  });
});

describe("formatAgentCanvasContext", () => {
  it("includes the updated title and measurements in the summary", () => {
    const summary = formatAgentCanvasContext(
      makeContext({
        title: "Updated Roof Plan",
        measurements: ["eave=30m", "ridgeHeight=4.5m"],
      }),
    );

    expect(summary).toContain("Updated Roof Plan");
    expect(summary).toContain("eave=30m");
    expect(summary).toContain("ridgeHeight=4.5m");
  });

  it("reflects a subsequent measurement update", () => {
    const before = formatAgentCanvasContext(
      makeContext({ measurements: ["eave=30m"] }),
    );
    const after = formatAgentCanvasContext(
      makeContext({ measurements: ["eave=31m"] }),
    );

    expect(before).toContain("eave=30m");
    expect(after).toContain("eave=31m");
    expect(after).not.toContain("eave=30m");
  });

  it("never includes projectId", () => {
    const uniqueProjectId = "project-secret-identifier-9f3c2b";
    const summary = formatAgentCanvasContext(
      makeContext({ projectId: uniqueProjectId }),
    );

    expect(summary).not.toContain(uniqueProjectId);
  });
});
