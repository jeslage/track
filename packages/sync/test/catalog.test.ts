import { describe, expect, test } from "bun:test";
import { planCatalog } from "../src";
import { at, client, project } from "./helpers";

const plan = (over: Partial<Parameters<typeof planCatalog>[0]>) =>
  planCatalog({ clients: [], projects: [], serverClients: [], serverProjects: [], ...over });

describe("clients", () => {
  test("the same id is an update, a twin by name is a match, anything else is new (a shared code is not enough)", () => {
    const known = client({ id: "c-known", name: "Known" });
    const byName = client({ id: "c-a", name: "  acme  ", code: "ZZ" });
    const byCode = client({ id: "c-b", name: "Other name", code: "mx" });
    const fresh = client({ id: "c-new", name: "Fresh", code: "FR" });
    const serverAcme = client({ id: "s-acme", name: "Acme", code: "AC" });
    const serverMax = client({ id: "s-max", name: "Maxwell", code: "MX" });
    const p = plan({ clients: [known, byName, byCode, fresh], serverClients: [known, serverAcme, serverMax] });
    expect(p.clients.map((c) => c.action)).toEqual([
      { kind: "update", serverId: "c-known" },
      { kind: "match", serverId: "s-acme" },
      { kind: "create", serverId: "c-b" }, // same code as Maxwell, but another client: never merged on a code alone
      { kind: "create", serverId: "c-new" },
    ]);
    expect(p.clientIds.get("c-a")).toBe("s-acme");
    expect(p.clientIds.get("c-b")).toBe("c-b");
  });

  test("a deleted client is never merged into a live one", () => {
    const gone = client({ id: "c-gone", name: "Acme", deletedAt: at(5) });
    const serverAcme = client({ id: "s-acme", name: "Acme" });
    expect(plan({ clients: [gone], serverClients: [serverAcme] }).clients[0].action).toEqual({
      kind: "create",
      serverId: "c-gone",
    });
  });

  test("a live client doesn't match a deleted server client", () => {
    const serverGone = client({ id: "s-gone", name: "Acme", deletedAt: at(5) });
    expect(
      plan({ clients: [client({ id: "c1", name: "Acme" })], serverClients: [serverGone] }).clients[0].action,
    ).toEqual({
      kind: "create",
      serverId: "c1",
    });
  });
});

describe("projects", () => {
  test("the same id is an update, the same slug or client and name is a match, anything else is new", () => {
    const serverClient = client({ id: "s-acme", name: "Acme" });
    const localClient = client({ id: "c-acme", name: "Acme" }); // matched to the server's
    const known = project({ id: "p-known" });
    const bySlug = project({ id: "p-1", slug: "acme/site", name: "Renamed", clientId: "c-acme" });
    const byName = project({ id: "p-2", name: "Shop", clientId: "c-acme" });
    const fresh = project({ id: "p-3", name: "Brand new", clientId: "c-acme" });
    const serverSite = project({ id: "s-site", slug: "Acme/Site", name: "Site", clientId: "s-acme" });
    const serverShop = project({ id: "s-shop", name: "shop", clientId: "s-acme" });
    const p = plan({
      clients: [localClient],
      projects: [known, bySlug, byName, fresh],
      serverClients: [serverClient],
      serverProjects: [known, serverSite, serverShop],
    });
    expect(p.projects.map((x) => x.action)).toEqual([
      { kind: "update", serverId: "p-known" },
      { kind: "match", serverId: "s-site" },
      { kind: "match", serverId: "s-shop" },
      { kind: "create", serverId: "p-3" },
    ]);
  });

  test("an uploaded project's client id becomes the server's", () => {
    const p = plan({
      clients: [client({ id: "c-acme", name: "Acme" })],
      projects: [
        project({ id: "p1", clientId: "c-acme" }),
        project({ id: "p2", clientId: "already-there" }),
        project({ id: "p3", clientId: null }),
      ],
      serverClients: [client({ id: "s-acme", name: "Acme" })],
    });
    expect(p.projects.map((x) => x.clientId)).toEqual(["s-acme", "already-there", null]);
  });

  test("the same git repo under two clients stays two projects (a slug only matches within the same client)", () => {
    const sA = client({ id: "s-a", name: "Client A" });
    const sB = client({ id: "s-b", name: "Client B" });
    const serverSiteA = project({ id: "s-site-a", name: "SiteA", slug: "org/repo", clientId: "s-a" });
    const serverSiteB = project({ id: "s-site-b", name: "SiteB", slug: "org/repo", clientId: "s-b" });
    const localB = project({ id: "p-b", name: "SiteB", slug: "org/repo", clientId: "c-b" });
    const p = plan({
      clients: [client({ id: "c-b", name: "Client B" })],
      projects: [localB],
      serverClients: [sA, sB],
      serverProjects: [serverSiteA, serverSiteB],
    });
    expect(p.projects[0].action).toEqual({ kind: "match", serverId: "s-site-b" }); // not SiteA
  });

  test("same name under another client, or deleted, is not a match", () => {
    const serverShop = project({ id: "s-shop", name: "Shop", clientId: "s-a" });
    const otherClient = project({ id: "p1", name: "Shop", clientId: "s-b" });
    const deleted = project({ id: "p2", name: "Shop", clientId: "s-a", deletedAt: at(9) });
    const p = plan({ projects: [otherClient, deleted], serverProjects: [serverShop] });
    expect(p.projects.map((x) => x.action.kind)).toEqual(["create", "create"]);
  });
});
