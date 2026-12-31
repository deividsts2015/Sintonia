import assert from "node:assert/strict";
import test from "node:test";
import {
  clampDb,
  eqGainCompensation,
  fadeFactorForRemaining,
  formatBytes,
  formatCountdown,
} from "./player-utils.ts";

test("fade do timer só nos últimos 10s", () => {
  assert.equal(fadeFactorForRemaining(60), 1);
  assert.equal(fadeFactorForRemaining(10), 1);
  assert.equal(fadeFactorForRemaining(5), 0.5);
  assert.equal(fadeFactorForRemaining(0), 0);
  assert.equal(fadeFactorForRemaining(-3), 0);
});

test("contagem do timer", () => {
  assert.equal(formatCountdown(15 * 60), "15:00");
  assert.equal(formatCountdown(61), "1:01");
  assert.equal(formatCountdown(3600), "1:00:00");
  assert.equal(formatCountdown(0), "0:00");
});

test("EQ clamp e compensação", () => {
  assert.equal(clampDb(99), 12);
  assert.equal(clampDb(-99), -12);
  assert.equal(clampDb(Number.NaN), 0);
  assert.equal(eqGainCompensation(0, 0), 1);
  assert.ok(eqGainCompensation(12, 0) < 1);
  assert.ok(eqGainCompensation(12, 12) >= 0.5);
});

test("tamanho de download", () => {
  assert.equal(formatBytes(0), "0 MB");
  assert.equal(formatBytes(512 * 1024), "512 KB");
  assert.equal(formatBytes(5 * 1024 * 1024), "5,0 MB");
  assert.equal(formatBytes(2 * 1024 * 1024 * 1024), "2,00 GB");
});
