import { expect, test } from "bun:test";
import { guardStream } from "../lib/stream-guard";

const tick = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("the stream is ended once the check says no, and not before", async () => {
  let ok = true;
  let ended = 0;
  guardStream(
    async () => ok,
    () => ended++,
    10,
  );
  await tick(40);
  expect(ended).toBe(0);
  ok = false;
  await tick(40);
  expect(ended).toBe(1);
  await tick(40);
  expect(ended).toBe(1); // once
});

test("a check that fails counts as no, and stopping the guard stops the checks", async () => {
  let ended = 0;
  guardStream(
    async () => {
      throw new Error("db locked");
    },
    () => ended++,
    10,
  );
  await tick(40);
  expect(ended).toBe(1);

  let calls = 0;
  const stop = guardStream(
    async () => {
      calls++;
      return true;
    },
    () => {},
    10,
  );
  await tick(35);
  stop();
  const seen = calls;
  await tick(40);
  expect(calls).toBe(seen);
});
