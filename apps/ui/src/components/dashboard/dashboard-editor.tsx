import {
  type CollisionDetection,
  closestCenter,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { CaretDownIcon, DotsSixVerticalIcon, PlusIcon, TrashIcon, XIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import {
  addRow,
  addWidget,
  canMove,
  columnsOf,
  firstFreeSlot,
  type Layout,
  moveRow,
  moveWidget,
  ROW_KINDS,
  type Row,
  type RowKind,
  removeRow,
  removeWidget,
  type SlotRef,
  sameLayout,
  WIDGET_IDS,
  type WidgetId,
  widgetAt,
} from "@track/shared/dashboard-layout";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { LayoutGlyph } from "@/components/dashboard/layout-glyph";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { api } from "@/lib/api";
import { useErrorToast, useRefresh } from "@/lib/use-notify";
import { cn } from "@/lib/utils";

/** What the widget picker shows for a widget. */
export type WidgetInfo = { id: WidgetId; title: string; description: string };

type Widgets = Partial<Record<WidgetId, ReactNode>>;
type SlotData = { rowId: string; slot: number };
/** What a dragged widget carries: where it comes from (the same widget can sit in several slots). */
type DragData = { widget: WidgetId | null; rowId: string; slot: number };

const rowGrid: Record<RowKind, string> = {
  full: "grid grid-cols-1 gap-4",
  two: "grid grid-cols-1 gap-4 sm:grid-cols-2",
  three: "grid grid-cols-1 gap-4 sm:grid-cols-3",
};

/** Row drags only meet rows, widget drags only meet slots. */
const collision: CollisionDetection = (args) => {
  const isRow = String(args.active.id).startsWith("row:");
  const prefix = isRow ? "rowdrop:" : "slot:";
  const droppableContainers = args.droppableContainers.filter((c) => String(c.id).startsWith(prefix));
  return (isRow ? closestCenter : rectIntersection)({ ...args, droppableContainers });
};

/**
 * One row: a drop target for other rows and a draggable itself (by the handle in its latch). The latch hangs on the
 * row's top edge, hidden until the row is hovered or focused (always there on touch screens, and while a menu is open).
 */
function RowFrame({
  row,
  index,
  onDelete,
  children,
}: {
  row: Row;
  index: number;
  onDelete: () => void;
  children: ReactNode;
}) {
  const t = useTranslations("dashboard.edit");
  const drag = useDraggable({ id: `row:${row.id}`, data: { rowId: row.id } });
  const drop = useDroppable({ id: `rowdrop:${row.id}`, data: { rowId: row.id } });
  const number = index + 1;
  return (
    <section
      ref={(node) => {
        drag.setNodeRef(node);
        drop.setNodeRef(node);
      }}
      className={cn(
        "group/row relative rounded-4xl transition-shadow",
        drag.isDragging && "opacity-40",
        drop.isOver && !drag.isDragging && "ring-primary ring-2 ring-offset-8",
      )}
    >
      <div className="bg-background absolute -top-3.5 right-4 z-30 flex items-center gap-0.5 rounded-full border p-0.5 opacity-0 shadow-xs transition-opacity group-focus-within/row:opacity-100 group-hover/row:opacity-100 has-aria-expanded:opacity-100 pointer-coarse:opacity-100">
        <Button
          variant="ghost"
          size="icon-xs"
          className="cursor-grab touch-none"
          aria-label={t("dragRow", { number })}
          {...drag.listeners}
          {...drag.attributes}
        >
          <DotsSixVerticalIcon />
        </Button>
        <Button variant="ghost" size="icon-xs" aria-label={t("deleteRow")} onClick={onDelete}>
          <TrashIcon />
        </Button>
      </div>
      {children}
    </section>
  );
}

/** One slot of a row: a drop target, holding a widget (with its handle and remove button) or an invitation to add one. */
function Slot({
  row,
  slot,
  widget,
  info,
  node,
  blocked,
  onRemove,
  onAdd,
}: {
  row: Row;
  slot: number;
  widget: WidgetId | null;
  info: WidgetInfo | undefined;
  node: ReactNode;
  /** A drag is on and this slot can't take that widget. */
  blocked: boolean;
  onRemove: () => void;
  onAdd: () => void;
}) {
  const t = useTranslations("dashboard.edit");
  const data: SlotData = { rowId: row.id, slot };
  const { setNodeRef, isOver } = useDroppable({ id: `slot:${row.id}:${slot}`, data, disabled: blocked });
  const drag = useDraggable({
    id: `widget:${row.id}:${slot}`,
    data: { widget, rowId: row.id, slot } satisfies DragData,
    disabled: !widget,
  });
  const title = info?.title ?? widget ?? "";

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "relative rounded-4xl border-2 border-dashed transition-colors",
        !widget && "min-h-28",
        isOver && "border-primary bg-primary/5",
        !isOver && "border-border",
        blocked && "opacity-40",
        drag.isDragging && "opacity-40",
      )}
    >
      {widget ? (
        <div ref={drag.setNodeRef} className="relative h-full">
          <div className="bg-background/90 absolute top-5 right-3 z-10 flex items-center gap-0.5 rounded-full border p-0.5 shadow-xs">
            <Button
              variant="ghost"
              size="icon-sm"
              className="cursor-grab touch-none"
              aria-label={t("dragWidget", { title })}
              {...drag.listeners}
              {...drag.attributes}
            >
              <DotsSixVerticalIcon />
            </Button>
            <Button variant="ghost" size="icon-xs" aria-label={t("removeWidget", { title })} onClick={onRemove}>
              <XIcon />
            </Button>
          </div>
          {/* The widget is a preview here: nothing in it should react to clicks while arranging. */}
          <div className="pointer-events-none h-full select-none *:h-full" inert>
            {node ?? <div className="text-muted-foreground p-6 text-sm">{t("notAvailable")}</div>}
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={onAdd}
          className="text-muted-foreground hover:text-foreground flex h-full min-h-28 w-full flex-col items-center justify-center gap-1 text-sm"
        >
          <PlusIcon />
          {isOver ? t("emptySlot") : t("addHere")}
        </button>
      )}
    </div>
  );
}

/**
 * The dashboard while arranging it. Works on a draft: nothing is saved until "Done", "Cancel" throws it away. Slots are
 * drop targets, widgets are dragged by a handle (pointer or keyboard); a widget never lands in a row too wide for it.
 */
export function DashboardEditor({
  initial,
  widgets,
  previews,
  infos,
  exit,
}: {
  initial: Layout;
  widgets: Widgets;
  /** Every widget with made-up data, shown as an example in the "Add widget" drawer. */
  previews: Widgets;
  /** Every widget the registry offers, in picker order. */
  infos: WidgetInfo[];
  /** Where to go when leaving edit mode: this page without `?edit=1`. */
  /** Leaves the editing mode (back to the normal view). */
  exit: () => void;
}) {
  const t = useTranslations("dashboard.edit");
  const tc = useTranslations("common");
  const ta = useTranslations("actions");
  const refresh = useRefresh();
  const failed = useErrorToast();
  const [layout, setLayout] = useState(initial);
  const [active, setActive] = useState<{ widget: WidgetId; from: SlotRef } | null>(null);
  const [activeRow, setActiveRow] = useState<string | null>(null);
  // The slot an "add" was started from (null = the first free one) and whether the drawer is open.
  const [adding, setAdding] = useState<{ open: boolean; at: SlotRef | null }>({ open: false, at: null });
  const [confirm, setConfirm] = useState<"discard" | "reset" | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor),
  );
  const info = (id: WidgetId | null) => infos.find((i) => i.id === id);
  const dirty = !sameLayout(layout, initial);

  const rowIndex = (rowId: string) => layout.rows.findIndex((r) => r.id === rowId);

  function onDragStart(e: DragStartEvent) {
    const rowId = e.active.data.current?.rowId as string | undefined;
    if (rowId) return setActiveRow(rowId);
    const d = e.active.data.current as Partial<DragData> | undefined;
    const row = layout.rows.findIndex((r) => r.id === d?.rowId);
    if (d?.widget && row >= 0 && d.slot !== undefined) setActive({ widget: d.widget, from: { row, slot: d.slot } });
  }
  function onDragEnd(e: DragEndEvent) {
    const over = e.over?.data.current as Partial<SlotData> | undefined;
    if (activeRow) {
      const rowId = activeRow;
      setActiveRow(null);
      if (over?.rowId) {
        const to = over.rowId;
        setLayout((l) =>
          moveRow(
            l,
            l.rows.findIndex((r) => r.id === rowId),
            l.rows.findIndex((r) => r.id === to),
          ),
        );
      }
      return;
    }
    const from = active?.from ?? null;
    setActive(null);
    if (!from || over?.slot === undefined || !over.rowId) return;
    const { rowId, slot } = over;
    setLayout((l) => moveWidget(l, from, { row: l.rows.findIndex((r) => r.id === rowId), slot }));
  }
  const blockedFor = (rowIdx: number, slot: number) => {
    const from = active?.from ?? null;
    return !!from && !canMove(layout, from, { row: rowIdx, slot });
  };

  function add(widget: WidgetId) {
    setLayout((l) => {
      const target = adding.at && !widgetAt(l, adding.at) ? adding.at : firstFreeSlot(l);
      if (target) {
        const placed = addWidget(l, widget, target);
        if (placed !== l) return placed;
      }
      // No room anywhere: a new full-width row for it.
      const id = crypto.randomUUID().slice(0, 8);
      return addWidget(addRow(l, "full", id), widget, { row: l.rows.length, slot: 0 });
    });
    setAdding({ open: false, at: null });
  }

  function leave() {
    exit();
  }
  const saving = useMutation({
    mutationFn: () => api.dashboard.save(layout),
    onSuccess: () => {
      toast.success(ta("preferences.dashboardSaved"));
      refresh();
      leave();
    },
    onError: failed,
  });
  const resetting = useMutation({
    mutationFn: () => api.dashboard.reset(),
    onSuccess: () => {
      toast.success(ta("preferences.dashboardReset"));
      refresh();
      leave();
    },
    onError: failed,
  });
  const pending = saving.isPending || resetting.isPending;
  const save = () => saving.mutate();
  const reset = () => resetting.mutate();

  return (
    <div className="space-y-6">
      {/* Where the filter bar (and its "Customize" button) is in the normal view. */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">{t("hint")}</p>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => setConfirm("reset")} disabled={pending}>
            {t("reset")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => (dirty ? setConfirm("discard") : leave())}
            disabled={pending}
          >
            {t("cancel")}
          </Button>
          <Button size="sm" onClick={save} disabled={pending}>
            {pending ? t("saving") : t("done")}
          </Button>
        </div>
      </div>

      <DndContext
        id="dashboard-editor"
        sensors={sensors}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        collisionDetection={collision}
        onDragCancel={() => {
          setActive(null);
          setActiveRow(null);
        }}
      >
        {layout.rows.map((row, ri) => (
          <RowFrame key={row.id} row={row} index={ri} onDelete={() => setLayout((l) => removeRow(l, ri))}>
            <div className={rowGrid[row.kind]}>
              {row.slots.map((widget, si) => (
                <Slot
                  // biome-ignore lint/suspicious/noArrayIndexKey: a slot is its position; the same widget can fill several
                  key={`${row.id}:${si}`}
                  row={row}
                  slot={si}
                  widget={widget}
                  info={info(widget)}
                  node={widget ? widgets[widget] : null}
                  blocked={blockedFor(ri, si)}
                  onRemove={() => setLayout((l) => removeWidget(l, { row: ri, slot: si }))}
                  onAdd={() => setAdding({ open: true, at: { row: rowIndex(row.id), slot: si } })}
                />
              ))}
            </div>
          </RowFrame>
        ))}
        <DragOverlay>
          {active ? (
            <div className="bg-card text-card-foreground w-64 rounded-4xl border p-4 text-sm font-medium shadow-lg">
              {info(active.widget)?.title}
            </div>
          ) : activeRow ? (
            <div className="bg-card text-card-foreground flex w-64 items-center gap-2 rounded-4xl border p-4 text-sm font-medium shadow-lg">
              <LayoutGlyph kind={layout.rows.find((r) => r.id === activeRow)?.kind ?? "full"} />
              {t("rowLabel", { number: rowIndex(activeRow) + 1 })}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      <div className="flex justify-center">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
            <PlusIcon /> {t("addRow")} <CaretDownIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="center">
            {ROW_KINDS.map((kind) => (
              <DropdownMenuItem
                key={kind}
                onClick={() => setLayout((l) => addRow(l, kind, crypto.randomUUID().slice(0, 8)))}
              >
                <LayoutGlyph kind={kind} /> {t("columns", { count: columnsOf(kind) })}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* The widgets not on the page yet, down the right: scroll, click one to add it. */}
      <Drawer
        open={adding.open}
        onOpenChange={(open) => !open && setAdding({ open: false, at: null })}
        swipeDirection="right"
      >
        <DrawerContent className="data-[swipe-axis=x]:sm:[--drawer-content-width:28rem]">
          <DrawerHeader className="border-b pb-4">
            <DrawerTitle>{t("addWidget")}</DrawerTitle>
            <DrawerDescription>{t("addWidgetDescription")}</DrawerDescription>
          </DrawerHeader>
          <ScrollArea className="min-h-0 flex-1">
            <ul className="space-y-3 p-4">
              {WIDGET_IDS.map((id) => (
                <li key={id} className="hover:bg-muted relative flex flex-col gap-0.5 rounded-xl border p-3">
                  {/* The button's overlay covers the whole card, preview included, so a click anywhere adds it. */}
                  <button
                    type="button"
                    onClick={() => add(id)}
                    className="flex flex-col gap-0.5 text-left after:absolute after:inset-0 after:rounded-xl after:content-['']"
                  >
                    <span className="text-sm font-medium">{info(id)?.title}</span>
                    <span className="text-muted-foreground text-xs">{info(id)?.description}</span>
                  </button>
                  {/* A lifeless copy of the widget at its real size, as it would look in a slot this wide. */}
                  <div aria-hidden inert className="pointer-events-none mt-3 w-full select-none">
                    {previews[id]}
                  </div>
                </li>
              ))}
            </ul>
          </ScrollArea>
        </DrawerContent>
      </Drawer>

      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === "reset" ? t("resetTitle") : t("discardTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "reset" ? t("resetDescription") : t("discardDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{confirm === "reset" ? tc("cancel") : t("keepEditing")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => (confirm === "reset" ? reset() : leave())}>
              {confirm === "reset" ? t("resetConfirm") : t("discard")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
