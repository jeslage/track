import { expect, test } from "bun:test";
import { ForgottenReminder, IdleMonitor, idleThreshold } from "../src/idle-monitor";

const t = (minutes: number) => new Date(Date.UTC(2026, 0, 5, 9, 0) + minutes * 60_000);
const timer = { startedAt: t(-5), forgotten: false };

test("the threshold: default, off, custom, junk", () => {
  expect(idleThreshold(undefined)).toBe(600);
  expect(idleThreshold("0")).toBe(0);
  expect(idleThreshold("5")).toBe(300);
  expect(idleThreshold("abc")).toBe(600);
  expect(idleThreshold("-3")).toBe(600);
});

test("a long break with a timer running asks once, on return, with where the break started", () => {
  const m = new IdleMonitor(600);
  expect(m.observe(t(10), 600, timer)).toBeNull(); // away since minute 0... of input
  expect(m.observe(t(30), 1200, timer)).toBeNull(); // still away
  const prompt = m.observe(t(31), 5, timer);
  expect(prompt?.awaySince).toEqual(t(0));
  expect(prompt?.returnedAt).toEqual(new Date(t(31).getTime() - 5000));
  expect(m.observe(t(32), 5, timer)).toBeNull(); // only once
});

test("no timer, a forgotten timer, a short break or a timer started during the break ask nothing", () => {
  const a = new IdleMonitor(600);
  a.observe(t(20), 700, null);
  expect(a.observe(t(21), 1, null)).toBeNull();

  const b = new IdleMonitor(600);
  b.observe(t(20), 700, { ...timer, forgotten: true });
  expect(b.observe(t(21), 1, { ...timer, forgotten: true })).toBeNull();

  const c = new IdleMonitor(600);
  c.noteSleep(t(5), 0);
  expect(c.observe(t(6), 0, timer)).toBeNull(); // 1 minute

  const d = new IdleMonitor(600);
  d.observe(t(20), 700, timer); // away since ~minute 8
  expect(d.observe(t(40), 1, { startedAt: t(30), forgotten: false })).toBeNull();
});

test("sleep starts the break at the last input; off means off", () => {
  const m = new IdleMonitor(600);
  m.noteSleep(t(0), 30);
  expect(m.observe(t(60), 0, { startedAt: t(-60), forgotten: false })?.awaySince).toEqual(
    new Date(t(0).getTime() - 30_000),
  );
  const off = new IdleMonitor(0);
  off.noteSleep(t(0), 0);
  expect(off.observe(t(60), 0, timer)).toBeNull();
});

test("a forgotten timer is reminded once, and a new timer re-arms it", () => {
  const r = new ForgottenReminder();
  expect(r.shouldRemind(null)).toBe(false);
  expect(r.shouldRemind({ startedAt: "a", forgotten: false })).toBe(false);
  expect(r.shouldRemind({ startedAt: "a", forgotten: true })).toBe(true);
  expect(r.shouldRemind({ startedAt: "a", forgotten: true })).toBe(false);
  expect(r.shouldRemind({ startedAt: "b", forgotten: true })).toBe(true);
});
