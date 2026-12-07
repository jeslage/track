"use client";

import {
  ArchiveIcon,
  ArrowsLeftRightIcon,
  ArrowUUpLeftIcon,
  BuildingsIcon,
  DesktopIcon,
  DevicesIcon,
  FileTextIcon,
  FolderSimpleIcon,
  MagnifyingGlassIcon,
  MoonIcon,
  PencilSimpleIcon,
  PlayIcon,
  PlusIcon,
  SignOutIcon,
  SlidersIcon,
  SquaresFourIcon,
  StopIcon,
  SunIcon,
  TimerIcon,
  UserIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { type EditableClient, useClientEditor } from "@/components/client-editor";
import { Dot } from "@/components/dot";
import { Elapsed } from "@/components/elapsed";
import { useEntryEditor } from "@/components/entry-editor";
import type { ManagedProject } from "@/components/project-actions";
import { useProjectEditor } from "@/components/project-editor";
import { ProjectKey } from "@/components/project-key";
import { useSignOut } from "@/components/sign-out-button";
import { StopTimerDialog } from "@/components/stop-timer-button";
import { TimerDialog } from "@/components/timer-dialog";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { archiveProjectAction } from "@/lib/actions/projects";
import { startTimer, stopTimer } from "@/lib/actions/timer";
import type { RecentProject, RunningTimer, SearchIndex } from "@/lib/data";

/** What the menu offers besides the clients and projects: decided on the server from the person's rights. */
export type CommandMenuOptions = {
  index: SearchIndex;
  /** The running timer, if any: Stop and Switch act on it. */
  running: Pick<RunningTimer, "id" | "key" | "project" | "clientColor" | "startedAt" | "forgotten"> | null;
  /** The last few projects tracked, for one-click timers while idle. */
  recent: RecentProject[];
  canTrack: boolean;
  canCreateClient: boolean;
  canCreateProject: boolean;
  showMembers: boolean;
  /** Accounts mode: Account, Devices and Sign out exist. */
  accounts: boolean;
};

/** The page the person is on, when it has actions of its own (set by `<PageCommands>`). */
export type PageContext =
  | { kind: "project"; project: ManagedProject }
  | { kind: "client"; client: EditableClient & { canManage: boolean; canCreateProject: boolean } };

type Menu = {
  open: boolean;
  setOpen: (open: boolean) => void;
  page: PageContext | null;
  setPage: (update: PageContext | null | ((current: PageContext | null) => PageContext | null)) => void;
};

const MenuContext = createContext<Menu | null>(null);

export function useCommandMenu(): Menu {
  const menu = useContext(MenuContext);
  if (!menu) throw new Error("useCommandMenu needs <CommandMenuProvider>");
  return menu;
}

/** Second key of a "g then …" navigation shortcut. */
const PAGES = [
  { href: "/", label: "Dashboard", icon: SquaresFourIcon, key: "d" },
  { href: "/entries", label: "Time entries", icon: TimerIcon, key: "e" },
  { href: "/projects", label: "Projects", icon: FolderSimpleIcon, key: "p" },
  { href: "/clients", label: "Clients", icon: BuildingsIcon, key: "c" },
  { href: "/reports", label: "Reports", icon: FileTextIcon, key: "r" },
];

/** Combos for the timer and entry commands: ⌘⇧ on a Mac, Ctrl+Shift elsewhere. Browsers keep ⌘N, ⌘S, ⌘⇧N for themselves. */
const COMBOS = { start: "s", stop: "x", entry: "e" } as const;

/** Mac or not, known only in the browser: false while rendering on the server, so the first paint matches. */
function useIsMac(): boolean {
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform)), []);
  return mac;
}

/** The labels of a combo: `["⌘", "⇧", "S"]` or `["Ctrl", "Shift", "S"]`. */
function comboKeys(mac: boolean, letter: string): string[] {
  return [mac ? "⌘" : "Ctrl", mac ? "⇧" : "Shift", letter.toUpperCase()];
}

/** Keys shown next to a command; the handlers are in the effect of `CommandMenu`. */
function Keys({ keys, before }: { keys: string[]; before?: ReactNode }) {
  // A CommandShortcut (data-slot) also hides the item's reserved check icon, so the keys sit at the right edge.
  return (
    <CommandShortcut className="flex shrink-0 items-center gap-1 tracking-normal">
      {before && <span className="mr-1">{before}</span>}
      {keys.map((k) => (
        <kbd key={k} className="rounded border bg-muted px-1.5 font-sans text-[10px] text-muted-foreground">
          {k}
        </kbd>
      ))}
    </CommandShortcut>
  );
}

/** True while another dialog, menu or select is open: a shortcut must not stack a second one on top of it. */
function overlayOpen(): boolean {
  return document.querySelector('[role="dialog"], [role="alertdialog"], [role="listbox"], [role="menu"]') !== null;
}

/** True while the person types in a field: plain keys stay theirs (combos with ⌘/Ctrl still work). */
function typing(e: KeyboardEvent): boolean {
  const el = e.target;
  return el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

/** One command menu for the app (in the layout, inside the editor providers); ⌘K / Ctrl+K opens it, the header button too. */
export function CommandMenuProvider({ options, children }: { options: CommandMenuOptions; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<PageContext | null>(null);
  const menu = useMemo(() => ({ open, setOpen, page, setPage }), [open, page]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <MenuContext.Provider value={menu}>
      {children}
      <CommandMenu options={options} page={page} open={open} onOpenChange={setOpen} />
    </MenuContext.Provider>
  );
}

function CommandMenu({
  options,
  page,
  open,
  onOpenChange,
}: {
  options: CommandMenuOptions;
  page: PageContext | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const { setTheme } = useTheme();
  const entryEditor = useEntryEditor();
  const clientEditor = useClientEditor();
  const projectEditor = useProjectEditor();
  const signOut = useSignOut();
  const { index, running, recent, canTrack, canCreateClient, canCreateProject, showMembers, accounts } = options;

  /** Close first, then act: an editor opening while the menu closes would fight over focus. */
  const run = useCallback(
    (fn: () => void) => () => {
      onOpenChange(false);
      fn();
    },
    [onOpenChange],
  );
  const go = (href: string) => run(() => router.push(href));

  async function start(key: string) {
    const result = await startTimer({ project: key, description: "" });
    if (result.ok) toast.success(result.data.message);
    else toast.error(result.error);
  }

  const [stopOpen, setStopOpen] = useState(false);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [switchHereOpen, setSwitchHereOpen] = useState(false);
  const runningLabel = running ? `${running.key} ${running.project}` : "";

  async function toggleArchive(project: ManagedProject) {
    const result = await archiveProjectAction({ id: project.id, archived: !project.archived });
    if (result.ok) toast.success(result.data.message);
    else toast.error(result.error);
  }

  async function stop() {
    if (!running) return;
    const result = await stopTimer({ id: running.id, at: "" });
    if (result.ok) toast.success(result.data.message);
    else toast.error(result.error);
  }

  const [startOpen, setStartOpen] = useState(false);
  const mac = useIsMac();

  // Shortcuts: ⌘⇧S start/switch, ⌘⇧X stop, ⌘⇧E add entry (Ctrl+Shift on Windows and Linux);
  // plain `g` then d/e/p/c/r goes to a page and `?` opens this menu.
  const latest = useRef({ running, canTrack, stop, router, entryEditor });
  latest.current = { running, canTrack, stop, router, entryEditor };
  useEffect(() => {
    let goUntil = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.repeat || overlayOpen()) return;
      const { running: r, canTrack: track, stop: doStop, router: rt, entryEditor: editor } = latest.current;
      const k = e.key.toLowerCase();

      const mod = navigator.platform.match(/Mac|iPhone|iPad/) ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
      if (mod && e.shiftKey && !e.altKey) {
        if (!track) return;
        if (e.code === "KeyS") {
          e.preventDefault();
          if (r) setSwitchOpen(true);
          else setStartOpen(true);
        } else if (e.code === "KeyX" && r) {
          e.preventDefault();
          if (r.forgotten) setStopOpen(true);
          else void doStop();
        } else if (e.code === "KeyE") {
          e.preventDefault();
          editor.add();
        }
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey || typing(e)) return;
      const page = Date.now() < goUntil ? PAGES.find((p) => p.key === k) : undefined;
      goUntil = 0;
      if (page) {
        e.preventDefault();
        rt.push(page.href);
      } else if (k === "g" && !e.shiftKey) {
        goUntil = Date.now() + 1500;
      } else if (e.key === "?") {
        e.preventDefault();
        onOpenChange(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onOpenChange]);

  let contextGroup: ReactNode = null;
  if (page?.kind === "project") {
    const p = page.project;
    const canEdit = p.canEdit !== false;
    const canStartHere = canTrack && !p.archived;
    contextGroup = (
      <>
        <CommandGroup heading={`${p.key} ${p.name}`}>
          {canTrack && (
            <CommandItem
              value={`this project add entry ${p.key} ${p.name}`}
              onSelect={run(() => entryEditor.add(p.key))}
            >
              <PlusIcon /> Add entry to this project
            </CommandItem>
          )}
          {canStartHere && (
            <CommandItem
              value={`this project start timer here ${p.key} ${p.name}`}
              onSelect={run(() => (running ? setSwitchHereOpen(true) : void start(p.key)))}
            >
              {running ? <ArrowsLeftRightIcon /> : <PlayIcon />}
              {running ? "Switch timer to this project" : "Start timer here"}
            </CommandItem>
          )}
          {canEdit && (
            <>
              <CommandItem value={`this project edit ${p.key} ${p.name}`} onSelect={run(() => projectEditor.edit(p))}>
                <PencilSimpleIcon /> Edit project
              </CommandItem>
              <CommandItem
                value={`this project ${p.archived ? "restore" : "archive"} ${p.key} ${p.name}`}
                onSelect={run(() => void toggleArchive(p))}
              >
                {p.archived ? <ArrowUUpLeftIcon /> : <ArchiveIcon />}
                {p.archived ? "Restore project" : "Archive project"}
              </CommandItem>
            </>
          )}
        </CommandGroup>
        <CommandSeparator />
      </>
    );
  } else if (page?.kind === "client") {
    const c = page.client;
    contextGroup = (
      <>
        <CommandGroup heading={c.name}>
          {c.canCreateProject && (
            <CommandItem value={`this client new project ${c.name}`} onSelect={run(() => projectEditor.add(c.id))}>
              <PlusIcon /> New project for this client
            </CommandItem>
          )}
          {c.canManage && (
            <CommandItem value={`this client edit ${c.name}`} onSelect={run(() => clientEditor.edit(c))}>
              <PencilSimpleIcon /> Edit client
            </CommandItem>
          )}
        </CommandGroup>
        <CommandSeparator />
      </>
    );
  }

  const pages: { href: string; label: string; icon: typeof SquaresFourIcon; key?: string }[] = showMembers
    ? [...PAGES, { href: "/members", label: "Members", icon: UsersThreeIcon }]
    : PAGES;
  const live = index.projects.filter((p) => !p.archived);
  const recentKeys = new Set(recent.map((p) => p.key));
  const others = live.filter((p) => !recentKeys.has(p.key));

  return (
    <>
      <CommandDialog
        open={open}
        onOpenChange={onOpenChange}
        title="Search"
        className="top-[10%] sm:max-w-2xl"
        description="Jump to a page, project or client, or run a command."
      >
        {/* cmdk's items need its <Command> root; the generated CommandDialog doesn't add one */}
        <Command>
          <CommandInput placeholder="Search pages, projects, clients, commands…" />
          <CommandList className="max-h-[min(30rem,65vh)]">
            <CommandEmpty>Nothing found.</CommandEmpty>

            {canTrack && running && (
              <>
                <CommandGroup heading="Timer">
                  <CommandItem
                    value={`stop timer ${running.key} ${running.project}`}
                    onSelect={run(() => (running.forgotten ? setStopOpen(true) : void stop()))}
                  >
                    <StopIcon />
                    <ProjectKey value={running.key} color={running.clientColor} />
                    <span className="truncate">Stop {running.project}</span>
                    <Keys keys={comboKeys(mac, COMBOS.stop)} before={<Elapsed startedAt={running.startedAt} />} />
                  </CommandItem>
                  <CommandItem value="switch timer to another project" onSelect={run(() => setSwitchOpen(true))}>
                    <ArrowsLeftRightIcon /> Switch timer to…
                    <Keys keys={comboKeys(mac, COMBOS.start)} />
                  </CommandItem>
                </CommandGroup>
                <CommandSeparator />
              </>
            )}
            {canTrack && !running && (
              <>
                <CommandGroup heading="Timer">
                  <CommandItem value="start timer choose project" onSelect={run(() => setStartOpen(true))}>
                    <PlayIcon /> Start timer…
                    <Keys keys={comboKeys(mac, COMBOS.start)} />
                  </CommandItem>
                </CommandGroup>
                <CommandSeparator />
              </>
            )}
            {canTrack && !running && recent.length > 0 && (
              <>
                <CommandGroup heading="Recent timers">
                  {recent.map((p) => (
                    <CommandItem
                      key={p.key}
                      value={`recent start timer ${p.key} ${p.name} ${p.client ?? ""}`}
                      onSelect={run(() => void start(p.key))}
                    >
                      <PlayIcon />
                      <ProjectKey value={p.key} color={p.color} />
                      <span className="truncate">{p.name}</span>
                      {p.client && <CommandShortcut className="truncate tracking-normal">{p.client}</CommandShortcut>}
                    </CommandItem>
                  ))}
                </CommandGroup>
                <CommandSeparator />
              </>
            )}

            {contextGroup}

            <CommandGroup heading="Go to">
              {pages.map(({ href, label, icon: Icon, key: hotkey }) => (
                <CommandItem key={href} value={`go ${label}`} onSelect={go(href)}>
                  <Icon /> {label}
                  {hotkey && <Keys keys={["g", hotkey]} />}
                </CommandItem>
              ))}
            </CommandGroup>

            {(canTrack || canCreateClient || canCreateProject) && (
              <>
                <CommandSeparator />
                <CommandGroup heading="Create">
                  {canTrack && (
                    <CommandItem value="create add time entry" onSelect={run(() => entryEditor.add())}>
                      <PlusIcon /> Add time entry
                      <Keys keys={comboKeys(mac, COMBOS.entry)} />
                    </CommandItem>
                  )}
                  {canCreateProject && (
                    <CommandItem value="create new project" onSelect={run(() => projectEditor.add())}>
                      <PlusIcon /> New project
                    </CommandItem>
                  )}
                  {canCreateClient && (
                    <CommandItem value="create new client" onSelect={run(() => clientEditor.add())}>
                      <PlusIcon /> New client
                    </CommandItem>
                  )}
                </CommandGroup>
              </>
            )}

            {index.projects.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup heading="Projects">
                  {index.projects.map((p) => (
                    <CommandItem
                      key={p.key}
                      value={`project ${p.key} ${p.name} ${p.client ?? ""}`}
                      onSelect={go(`/projects/${p.key}`)}
                    >
                      <ProjectKey value={p.key} color={p.color} />
                      <span className="truncate">{p.name}</span>
                      {(p.client || p.archived) && (
                        <CommandShortcut className="truncate tracking-normal">
                          {[p.client, p.archived ? "archived" : null].filter(Boolean).join(" · ")}
                        </CommandShortcut>
                      )}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}

            {index.clients.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup heading="Clients">
                  {index.clients.map((c) => (
                    <CommandItem
                      key={c.slug}
                      value={`client ${c.name} ${c.code ?? ""}`}
                      onSelect={go(`/clients/${c.slug}`)}
                    >
                      <Dot color={c.color} />
                      <span className="truncate">{c.name}</span>
                      {c.code && <CommandShortcut className="tracking-normal">{c.code}</CommandShortcut>}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}

            {canTrack && !running && others.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup heading="Start timer">
                  {others.map((p) => (
                    <CommandItem
                      key={p.key}
                      value={`start timer ${p.key} ${p.name} ${p.client ?? ""}`}
                      onSelect={run(() => void start(p.key))}
                    >
                      <PlayIcon />
                      <ProjectKey value={p.key} color={p.color} />
                      <span className="truncate">{p.name}</span>
                      {p.client && <CommandShortcut className="truncate tracking-normal">{p.client}</CommandShortcut>}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}

            <CommandSeparator />
            <CommandGroup heading="Settings">
              <CommandItem value="theme light" onSelect={run(() => setTheme("light"))}>
                <SunIcon /> Light theme
              </CommandItem>
              <CommandItem value="theme dark" onSelect={run(() => setTheme("dark"))}>
                <MoonIcon /> Dark theme
              </CommandItem>
              <CommandItem value="theme system" onSelect={run(() => setTheme("system"))}>
                <DesktopIcon /> System theme
              </CommandItem>
              <CommandItem value="settings preferences" onSelect={go("/settings/preferences")}>
                <SlidersIcon /> Preferences
              </CommandItem>
              {accounts && (
                <>
                  <CommandItem value="settings account" onSelect={go("/settings/account")}>
                    <UserIcon /> Account
                  </CommandItem>
                  <CommandItem value="settings devices" onSelect={go("/settings/devices")}>
                    <DevicesIcon /> Devices
                  </CommandItem>
                  <CommandItem value="sign out" onSelect={run(signOut.run)}>
                    <SignOutIcon /> Sign out
                  </CommandItem>
                </>
              )}
            </CommandGroup>
          </CommandList>
        </Command>
      </CommandDialog>
      {page?.kind === "project" && running && (
        <TimerDialog
          mode="switch"
          fixed={{ key: page.project.key, label: `${page.project.key} ${page.project.name}` }}
          forgotten={running.forgotten ? { label: runningLabel } : undefined}
          open={switchHereOpen}
          onOpenChange={setSwitchHereOpen}
        />
      )}
      {canTrack && !running && (
        <TimerDialog mode="start" projects={live} open={startOpen} onOpenChange={setStartOpen} />
      )}
      {running && (
        <>
          <StopTimerDialog id={running.id} label={runningLabel} open={stopOpen} onOpenChange={setStopOpen} />
          <TimerDialog
            mode="switch"
            projects={live}
            forgotten={running.forgotten ? { label: runningLabel } : undefined}
            open={switchOpen}
            onOpenChange={setSwitchOpen}
          />
        </>
      )}
    </>
  );
}

/** The header's search button: opens the menu and shows the shortcut. */
export function CommandMenuTrigger() {
  const { setOpen } = useCommandMenu();
  return (
    <Button
      variant="outline"
      size="sm"
      className="gap-2 text-muted-foreground"
      onClick={() => setOpen(true)}
      aria-label="Search"
    >
      <MagnifyingGlassIcon />
      <span className="hidden sm:inline">Search</span>
      <kbd className="hidden rounded border bg-muted px-1.5 font-sans text-[10px] sm:inline" title="Shortcuts: ?">
        ⌘K
      </kbd>
    </Button>
  );
}
