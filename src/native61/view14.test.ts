import { describe, it, expect } from "vitest";
import { agentRouteSchema } from "./aiFirstRouter";

const baseView = {
  display: "ball-and-stick",
  background: "dark",
  labels: true,
  supercell: 1,
};

describe("agentRouteSchema view action", () => {
  it("accepts a ball-and-stick view payload", () => {
    const result = agentRouteSchema.safeParse({
      action: "view",
      searches: [],
      view: baseView,
    });
    expect(result.success).toBe(true);
  });

  it("accepts a space-filling view payload with light background", () => {
    const result = agentRouteSchema.safeParse({
      action: "view",
      searches: [],
      view: {
        display: "space-filling",
        background: "light",
        labels: false,
        supercell: 3,
      },
    });
    expect(result.success).toBe(true);
  });

  it("rejects an empty view object", () => {
    const result = agentRouteSchema.safeParse({
      action: "view",
      searches: [],
      view: {},
    });
    expect(result.success).toBe(false);
  });

  it("rejects unknown nested keys in view", () => {
    const result = agentRouteSchema.safeParse({
      action: "view",
      searches: [],
      view: { ...baseView, spin: true },
    });
    expect(result.success).toBe(false);
  });

  it("rejects an invalid display value", () => {
    const result = agentRouteSchema.safeParse({
      action: "view",
      searches: [],
      view: { ...baseView, display: "wireframe" },
    });
    expect(result.success).toBe(false);
  });

  it("rejects an invalid background value", () => {
    const result = agentRouteSchema.safeParse({
      action: "view",
      searches: [],
      view: { ...baseView, background: "blue" },
    });
    expect(result.success).toBe(false);
  });

  it("rejects a non-boolean labels field", () => {
    const result = agentRouteSchema.safeParse({
      action: "view",
      searches: [],
      view: { ...baseView, labels: "yes" },
    });
    expect(result.success).toBe(false);
  });

  it("rejects a non-integer supercell", () => {
    const result = agentRouteSchema.safeParse({
      action: "view",
      searches: [],
      view: { ...baseView, supercell: 1.5 },
    });
    expect(result.success).toBe(false);
  });

  it("rejects a non-positive supercell", () => {
    const zero = agentRouteSchema.safeParse({
      action: "view",
      searches: [],
      view: { ...baseView, supercell: 0 },
    });
    expect(zero.success).toBe(false);

    const negative = agentRouteSchema.safeParse({
      action: "view",
      searches: [],
      view: { ...baseView, supercell: -2 },
    });
    expect(negative.success).toBe(false);
  });

  it("rejects a view payload on an answer action", () => {
    const result = agentRouteSchema.safeParse({
      action: "answer",
      searches: [],
      view: baseView,
    });
    expect(result.success).toBe(false);
  });

  it("rejects a view action missing the view payload", () => {
    const result = agentRouteSchema.safeParse({
      action: "view",
      searches: [],
    });
    expect(result.success).toBe(false);
  });
});
