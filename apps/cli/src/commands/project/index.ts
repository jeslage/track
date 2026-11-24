import { defineCommand } from "citty";

export default defineCommand({
  meta: { name: "project", description: "Your projects (a repo can have several)" },
  subCommands: {
    list: () => import("./list").then((m) => m.default),
    add: () => import("./add").then((m) => m.default),
    edit: () => import("./edit").then((m) => m.default),
    link: () => import("./link").then((m) => m.default),
    unlink: () => import("./unlink").then((m) => m.default),
    merge: () => import("./merge").then((m) => m.default),
    remove: () => import("./remove").then((m) => m.default),
  },
});
