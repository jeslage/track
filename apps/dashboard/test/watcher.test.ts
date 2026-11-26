import { expect, test } from "bun:test";
import { createWatcher } from "../lib/watcher";

const tick = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("notifies on change, not on a stable value, and stops when unsubscribed", async () => {
  let v = 1;
  const w = createWatcher(() => v, 10);
  let calls = 0;
  const off = w.subscribe(() => calls++);
  expect(w.running).toBe(true);
  await tick(40);
  expect(calls).toBe(0);
  v = 2;
  await tick(40);
  expect(calls).toBe(1);
  off();
  expect(w.running).toBe(false);
  v = 3;
  await tick(40);
  expect(calls).toBe(1);
});

test("survives read errors and shares one timer between subscribers", async () => {
  let v = 1;
  let fail = false;
  const w = createWatcher(() => {
    if (fail) throw new Error("locked");
    return v;
  }, 10);
  let a = 0;
  let b = 0;
  const offA = w.subscribe(() => a++);
  const offB = w.subscribe(() => b++);
  fail = true;
  await tick(30);
  fail = false;
  v = 2;
  await tick(40);
  expect([a, b]).toEqual([1, 1]);
  offA();
  expect(w.running).toBe(true);
  offB();
  expect(w.running).toBe(false);
});

test("notify tells subscribers now, for writes this process made itself", () => {
  const w = createWatcher(() => 1, 10_000);
  let calls = 0;
  const off = w.subscribe(() => calls++);
  w.notify();
  w.notify();
  expect(calls).toBe(2);
  off();
  w.notify();
  expect(calls).toBe(2); // nobody is listening any more
});
