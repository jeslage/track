# Customizable dashboard (widgets, rows, edit mode)

Status: built (steps 1 to 7); the "Add widget" drawer is a right-side drawer with real-size example cards; the "Add widget" drawer shows each widget with example data (`renderPreviews`, `lib/widget-samples.ts`). Differences from the first draft: the draft survives `router.refresh()` (client state is kept), so auto-refresh is not paused; rows move by dragging a handle (no up/down buttons), and a row's column count is chosen when it is added and never changed afterwards (no row-type switcher; delete the row and add another); the weekly goal widget is not built yet (it needs a target-hours setting); the default layout holds only the original five widgets, the others start unplaced.

## Context
The home page (`apps/dashboard/app/(app)/page.tsx`) is a fixed layout: TimerCard, PeriodNav, StatStrip, then three hard-coded chart cards (day, client, project). The user wants to pick which charts/widgets appear and arrange them. Rearranging only happens in a separate **edit mode**, toggled by a button top right. Layout is a stack of **rows**, each row being 1 (full), 2 or 3 columns; widgets are dragged between slots. Layout is stored **per user**. The period (`?range=&date=`) stays global.

## Data model (pure, `apps/dashboard/lib/dashboard-layout.ts`, no db, tested)
```ts
type RowKind = "full" | "two" | "three";            // 1 / 2 / 3 slots
type Layout = { v: 1; rows: { id: string; kind: RowKind; slots: (WidgetId | null)[] }[] };
```
- `WidgetId` = string id from a registry; the same widget may appear several times (no per-instance config, so copies look alike).
- Zod schema `dashboardLayout` in `lib/schemas.ts` (kept client-safe, messages as `validation.*` keys). Unknown widget ids are dropped on read (forward compatible), slot count is forced to match `kind`.
- Pure operations, all tested: `moveWidget(layout, from, to)` (swap if target occupied), `moveRow`, `addRow`, `removeRow`, `addWidget(id, slot)`, `removeWidget`, `defaultLayout()` (= today's page: timer full, stats full, day+client two, project full).
- Tray: widgets not placed. Widget picker lists all registry entries minus placed ones.

## Storage
- Accounts: new nullable column `user.dashboard` (text, JSON) in `packages/db/src/schema.ts` → `bun run db:generate` (migration 0016). Same pattern as `user.theme`; add `getUserDashboard/setUserDashboard` next to `setUserTheme` in `@track/auth`.
- No accounts: `meta` key `display.dashboard` (`setMeta/getMeta`), like `display.theme`.
- Null/invalid → `defaultLayout()`. Not part of the sync protocol (device UI state).
- `Session` gets `dashboard` (`lib/session.ts`) so the page reads it without extra queries.
- Server action `saveDashboardAction` in `lib/actions/preferences.ts` (or new `lib/actions/dashboard.ts`) via `runAction(dashboardLayout, …)`; `resetDashboardAction` deletes it. Text in `actions` namespace, en + de.

## Widget registry (`apps/dashboard/components/dashboard/registry.tsx`)
Each entry: `{ id, titleKey, descriptionKey, icon, minKind?: RowKind, data: (ctx) => Data, render: (data, ctx) => ReactNode }`.
- Widgets are **server components** rendered by the page and passed as nodes into the client grid (same pattern as `CellsTable` cells: formatting stays out of client bundles). Chart internals reuse `components/week-charts.tsx` (recharts) and `StatStrip`.
- `minKind`: wide charts (timeline, heatmap, per-day stacked) refuse a 3-column slot; the editor shows why and blocks the drop.
- Data: the page computes only what placed widgets need (`neededData(layout)`), reusing `getPeriodStats`; new widgets add small functions to `lib/data.ts` (each takes `actor` first, `mine: true`).

## UI
- `components/dashboard/dashboard-grid.tsx` (client): receives `layout` + `widgets: Record<WidgetId, ReactNode>` + titles. View mode renders rows as CSS grid (`grid-cols-1 | md:grid-cols-2 | lg:grid-cols-3`, collapsing to 1 column on small screens). 
- **Edit mode**: state in the URL `?edit=1` (consistent with "state lives in the URL"; leaving the page leaves edit mode). Button "Customize" in `PageHeader` actions top right → becomes "Save" / "Cancel" (+ "Reset to default"). Edit works on local draft state; **Save** saves via the action, **Cancel** discards. No autosave.
- In edit mode: each widget card gets a drag handle + remove button; empty slots render as dashed drop zones; each row has a header with the row-type switcher (1 / 2 / 3 columns), delete row; "Add row" at the bottom; "Add widget" drawer (a right-side `Drawer`, a vertical list of cards with real-size examples) listing the unplaced widgets with description and preview icon, and adding into the first empty slot.
- Drag and drop: `@dnd-kit/core` (+ `@dnd-kit/sortable` not needed — slots are droppables, widgets are draggables; use `DragOverlay`, keyboard sensor for accessibility, pointer sensor with 4px activation so the remove button still clicks). Row reordering via the same library (sortable rows) or up/down buttons for v1.
- Timer card and period nav: TimerCard becomes a widget (`timer`), PeriodNav stays fixed in the header area (global period).
- Live updates (`AutoRefresh` → `router.refresh()`) must not wipe the draft: draft lives in client state keyed by saved layout; refresh is paused while `edit=1`.
- i18n: new namespace `dashboard` keys extended (or `dashboard-widgets`, add to `lib/message-namespaces.ts`) in en + de; every widget title/description; no literals in components. Dates/numbers via `intlTag(locale)`, durations `formatDuration(ms, tag)`. Zone-dependent widget code takes the zone first and has a two-zone test (Europe/Berlin, Pacific/Auckland).
- Dependency check: `components/ui` gets nothing new except maybe `toggle-group` (row type switcher) via `bunx shadcn@latest add toggle-group`; confirm `style` stays `base-luma`.

## Widget catalogue
**Already exist (move into the registry)**
1. Timer card (running timer / start)
2. Stat strip (today, period total, avg per tracked day)
3. Tracked per day (stacked by client)
4. By client (donut/bar)
5. By project (bar)

**New, cheap (data already in `getPeriodStats`)**
6. Single KPI tiles: Today, Period total, Avg/tracked day (split the strip into individual tiles)
7. Top 5 projects (ranked list with share bars)
8. Recent projects (one-click start; `getRecentProjects` exists)
9. Billable vs non-billable split (donut)
10. Period vs previous period (delta, sparkline)

**New, needs small queries**
11. Weekly goal / progress ring (target hours stored in the layout widget config or Preferences)
12. Heatmap of the year (GitHub-style, tracked hours per day, fixed 12-month window)
13. Streak and consistency (days tracked in a row, tracked days this month)
14. Start-of-day / end-of-day pattern (average first start and last stop per weekday)
15. Weekday distribution (avg hours per weekday bar)
16. Time-of-day histogram (when you work, per hour)
17. Budget burn-down (projects with a planned budget, usage share via `ProjectNode.usedShare`, `BudgetUsage` styles)
18. Revenue this month (billable amount per currency, only with rates visible; reuse `getReport` / `billableAmount`)
19. Today's timeline (mini rail of today's entries and gaps, reuse `groupByDay` from `lib/timeline.ts`)
20. Latest entries (last 5–10, link to /entries)
21. Untracked/idle gaps today (gaps of 15+ min)
22. Longest entries / outliers (forgotten-timer candidates)
23. Team widgets (need `entry:read-all`/accounts): hours per person this period, who is tracking right now

Priority for v1: 1–5 (migration), 7, 8, 11, 12, 15, 17, 19, 20. Rest later; the registry makes each one a self-contained file + two message entries.

## Implementation steps
1. Pure layout module + zod schema + tests (`apps/dashboard/test/dashboard-layout.test.ts`, run in both zones as a suite).
2. Schema column + migration + auth helpers; `Session.dashboard`; save/reset actions + tests (actions run with `requireExplicitActors()`).
3. Registry with the five existing widgets; page renders from the layout in view mode (visually identical to today with the default layout).
4. Edit mode UI: `?edit=1`, header button, draft state, row type switcher, add/remove row and widget, drawer.
5. dnd-kit drag and drop across slots, drag overlay, keyboard support. (Later: no width rules; every widget adapts to its slot with container queries.)
6. New v1 widgets from the catalogue, with data functions, empty states and translations.
7. Docs: add a "Dashboard layout" bullet to AGENTS.md and `docs/plans/dashboard-widgets.md` (copy of this plan).

## Verification
- `bun run test`, `bun run typecheck`, `bun run lint` clean (tests include en/de message parity, client-bundle purity, native-input checks).
- `bun run dev:dashboard:local`: with no stored layout the page looks like today; enter edit mode, drag a widget to another row, switch a row 3→2→1 (widgets are not lost), add and remove a widget, Done → reload keeps it; Cancel discards; Reset restores the default.
- Accounts mode: two users keep separate layouts; a layout referencing an unknown widget id loads without error.
- Mobile width: rows collapse to one column; edit mode usable via keyboard sensor.
- Use a copy of the repo with a temp `TRACK_DB` for click-through of writes (per AGENTS.md).
