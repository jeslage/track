import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { createClient, updateClient } = await import("../src/clients");
const { createProject, updateProject } = await import("../src/projects");
const { CURRENCIES, billableAmount, effectiveRate, formatMoney, isCurrency, parseRate, rateInput } = await import(
  "../src/pure"
);

test("rates are written the way people write them", () => {
  expect(parseRate("85")).toBe(8500);
  expect(parseRate("85.5")).toBe(8550);
  expect(parseRate(" 85,50 ")).toBe(8550);
  for (const bad of ["", "0", "abc", "-5", "1.234", "99999999", "1e3"]) expect(parseRate(bad)).toBeUndefined();
  expect(rateInput(8550)).toBe("85.50");
  expect(rateInput(null)).toBe("");
});

test("currencies: two-decimal ISO codes only", () => {
  expect(isCurrency("EUR")).toBe(true);
  expect(isCurrency("USD")).toBe(true);
  expect(isCurrency("JPY")).toBe(false); // no hundredths
  expect(isCurrency("eur")).toBe(false);
  expect(isCurrency("XXXX")).toBe(false);
  expect(formatMoney(8550, "EUR")).toBe("€85.50");
});

test("every currency offered in a picker is accepted", () => {
  for (const c of CURRENCIES) expect(isCurrency(c.code)).toBe(true);
  expect(new Set(CURRENCIES.map((c) => c.code)).size).toBe(CURRENCIES.length);
});

test("the project's rate wins over the client's, and money needs a currency", () => {
  const client = { rateCents: 9000, currency: "EUR" };
  expect(effectiveRate({ rateCents: null }, client)).toEqual({ cents: 9000, currency: "EUR" });
  expect(effectiveRate({ rateCents: 12000 }, client)).toEqual({ cents: 12000, currency: "EUR" });
  expect(effectiveRate({ rateCents: null }, { rateCents: null, currency: "EUR" })).toBeNull();
  expect(effectiveRate({ rateCents: 5000 }, { rateCents: null, currency: null })).toBeNull();
  expect(effectiveRate({ rateCents: 5000 }, null)).toBeNull();
  expect(billableAmount(90 * 60_000, 10000)).toBe(15000);
});

test("a client rate needs a currency; a project rate needs a client with one", () => {
  expect(() => createClient({ name: "NoCur", rateCents: 5000 })).toThrow(/currency/);
  expect(() => createClient({ name: "BadCur", currency: "JPY" })).toThrow(/currency/);
  const client = createClient({ name: "Rated", currency: "eur", rateCents: 9000 });
  expect(client).toMatchObject({ currency: "EUR", rateCents: 9000 });
  expect(updateClient(client.id, { rateCents: null }).rateCents).toBeNull();
  expect(() => updateClient(client.id, { currency: null, rateCents: 100 })).toThrow(/currency/);

  const plain = createClient({ name: "Plain" });
  expect(() => createProject({ name: "P1", clientId: plain.id, rateCents: 5000 })).toThrow(/currency/);
  expect(() => createProject({ name: "P2", rateCents: 5000 })).toThrow(/currency/);
  expect(() => createProject({ name: "P3", clientId: client.id, rateCents: 0 })).toThrow(/rate/);
  const project = createProject({ name: "P4", clientId: client.id, rateCents: 12000 });
  expect(project).toMatchObject({ rateCents: 12000, billable: true });
  expect(updateProject(project.id, { billable: false }).billable).toBe(false);
  expect(updateProject(project.id, { rateCents: null }).rateCents).toBeNull();
  expect(() => updateProject(project.id, { rateCents: 1000, clientId: plain.id })).toThrow(/currency/);
});
