import { defineCommand } from "citty";

export default defineCommand({
  meta: { name: "client", description: "Your clients" },
  subCommands: {
    list: () => import("./list").then((m) => m.default),
    add: () => import("./add").then((m) => m.default),
    edit: () => import("./edit").then((m) => m.default),
    remove: () => import("./remove").then((m) => m.default),
  },
});
