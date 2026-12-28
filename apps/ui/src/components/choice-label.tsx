import { Dot } from "@/components/dot";
import { ProjectKey } from "@/components/project-key";

/** What a client looks like inside a select: its color dot, then the name. */
export function ClientChoiceLabel({ name, color, suffix }: { name: string; color: string | null; suffix?: string }) {
  return (
    <span className="flex min-w-0 items-center">
      <Dot color={color} />
      <span className="truncate">{name}</span>
      {suffix && <span className="ml-1 shrink-0 text-muted-foreground">{suffix}</span>}
    </span>
  );
}

/** What a project looks like inside a select: the key chip, the name, and the client after it when known. */
export function ProjectChoiceLabel({
  projectKey,
  name,
  client,
  color,
}: {
  projectKey: string;
  name: string;
  client?: string | null;
  color: string | null;
}) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <ProjectKey value={projectKey} color={color} className="shrink-0" />
      <span className="truncate">{name}</span>
      {client && <span className="truncate text-muted-foreground">· {client}</span>}
    </span>
  );
}
