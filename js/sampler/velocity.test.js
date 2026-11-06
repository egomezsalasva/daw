import { describe, expect, it } from "vitest";
import { clampVelocitySens, velocityToGain } from "./velocity.js";

describe("clampVelocitySens", () => {
  it("clamps to 0…1", () => {
    expect(clampVelocitySens(-1)).toBe(0);
    expect(clampVelocitySens(0)).toBe(0);
    expect(clampVelocitySens(0.5)).toBe(0.5);
    expect(clampVelocitySens(1)).toBe(1);
    expect(clampVelocitySens(2)).toBe(1);
    expect(clampVelocitySens("nope")).toBe(0);
  });
});

describe("velocityToGain", () => {
  it("ignores velocity when sensitivity is 0", () => {
    expect(velocityToGain(1, 0)).toBe(1);
    expect(velocityToGain(127, 0)).toBe(1);
  });

  it("maps velocity linearly when sensitivity is 1", () => {
    expect(velocityToGain(0, 1)).toBe(0);
    expect(velocityToGain(64, 1)).toBeCloseTo(64 / 127);
    expect(velocityToGain(127, 1)).toBe(1);
  });

  it("blends full level with velocity at partial sensitivity", () => {
    const sens = 0.5;
    expect(velocityToGain(0, sens)).toBeCloseTo(0.5);
    expect(velocityToGain(127, sens)).toBe(1);
    expect(velocityToGain(64, sens)).toBeCloseTo(0.5 + 0.5 * (64 / 127));
  });

  it("clamps out-of-range velocity", () => {
    expect(velocityToGain(-10, 1)).toBe(0);
    expect(velocityToGain(200, 1)).toBe(1);
  });
});
