import { confirm, intro, outro } from "@clack/prompts";
import { entryCount, mergeProjects } from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { pickProject } from "../../lib/pickers";
import { fail, guard, orFail } from "../../lib/ui";

export default defineCommand({
  meta: { name: "merge", description: "Move all entries and directories of one project into another, then remove it" },
  args: {
    from: { type: "positional", required: false, description: "Project to merge away" },
    into: { type: "positional", required: false, description: "Project to keep" },
    yes: { type: "boolean", alias: "y", description: "Skip confirmation" },
  },
  async run({ args }) {
    intro(pc.inverse(" track project merge "));
    const from = await pickProject(args.from, "Merge which project…");
    const into = await pickProject(args.into, `…into which project?`);
    if (from.id === into.id) fail("Pick two different projects.");
    const n = entryCount(from.id);
    if (
      !args.yes &&
      !guard(
        await confirm({ message: `Move ${n} entries from ${from.name} into ${into.name} and remove ${from.name}?` }),
      )
    )
      fail("Cancelled.");
    orFail(() => mergeProjects(from.id, into.id));
    outro(`Merged ${from.name} into ${into.name}`);
  },
});
