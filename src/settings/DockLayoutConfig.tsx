import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCenter, pointerWithin, useDraggable, useDroppable, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AppWindow, Bell, CalendarDays, ChevronUp, Clock, CloudSun, Folder, Grid2x2, HardDrive, LayoutGrid, MonitorSmartphone, MoveHorizontal, PanelsTopLeft, Power, RotateCcw, Search, SquareStack, Trash2, Volume2, X, AlignHorizontalJustifyStart } from "lucide-react";
import type { ComponentType } from "react";
import { DOCK_WIDTHS, DOCK_ZONES, defaultDockLayout, isDefaultDockLayout, moveApps, parseDockLayout, parseDockWidth, placePart, zoneOf, type DockLayout, type DockPart, type DockZone } from "../dockLayout";
import { useSettingsSync } from "../hooks/useSettingsSync";
import { useT } from "../i18n";
import { isLinux } from "../platform";
import { Dropdown } from "./Dropdown";
import { SettingRow } from "./SettingRow";

const ICONS: Record<DockPart, ComponentType<{ size?: number; strokeWidth?: number }>> = {
  power: Power, weather: CloudSun, desktops: SquareStack, start: Grid2x2, search: Search, calendar: CalendarDays, "tray-icon": ChevronUp, taskview: PanelsTopLeft,
  drives: HardDrive, recycle: Trash2, apps: AppWindow, folders: Folder, tools: LayoutGrid, tray: ChevronUp, status: Volume2, clock: Clock, notifications: Bell,
};

function save(key: string, value: string) {
  localStorage.setItem(key, value);
  invoke("save_setting", { key, value }).catch(() => { });
}

function PoolChip({ id, onAdd }: { id: DockPart; onAdd: () => void }) {
  const t = useT();
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id });
  const Icon = ICONS[id];
  return (
    <div ref={setNodeRef} className={`widget-pill widget-pill--available${isDragging ? " dragging" : ""}`} {...attributes} {...listeners} onClick={onAdd} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onAdd(); } }}>
      <Icon size={12} strokeWidth={2} />
      <span>{t(`dock.part.${id}`)}</span>
    </div>
  );
}

function PlacedChip({ id, onRemove }: { id: DockPart; onRemove?: () => void }) {
  const t = useT();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const Icon = ICONS[id];
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }} className={`widget-pill widget-pill--placed${isDragging ? " dragging" : ""}`}>
      <div ref={setActivatorNodeRef} {...attributes} {...listeners} className="widget-pill-drag-handle">
        <Icon size={12} strokeWidth={2} />
        <span>{t(`dock.part.${id}`)}</span>
      </div>
      {onRemove && (
        <div className="widget-pill-btns">
          <button type="button" className="widget-pill-btn widget-pill-btn--x" title={t("widgets.remove")} aria-label={`${t("widgets.remove")}: ${t(`dock.part.${id}`)}`} onClick={onRemove}>
            <X size={10} />
          </button>
        </div>
      )}
    </div>
  );
}

function Zone({ zone, parts, onRemove }: { zone: DockZone; parts: DockPart[]; onRemove: (id: DockPart) => void }) {
  const t = useT();
  const { setNodeRef, isOver } = useDroppable({ id: `zone-${zone}` });
  return (
    <div ref={setNodeRef} className={`widget-config-zone${isOver ? " widget-config-zone--over" : ""}`}>
      <span className="widget-config-side">{t(`dock.zone.${zone}`)}</span>
      <div className="widget-config-chips">
        <SortableContext items={parts} strategy={rectSortingStrategy}>
          {parts.length > 0
            ? parts.map((id) => <PlacedChip key={id} id={id} onRemove={id === "apps" ? undefined : () => onRemove(id)} />)
            : <span className="widget-config-empty">{t("widgets.drop")}</span>}
        </SortableContext>
      </div>
    </div>
  );
}

/** The part under the pointer, else the row under it; with the keyboard, whatever is nearest. */
const collide: CollisionDetection = (args) => {
  if (!args.pointerCoordinates) return closestCenter(args);
  const hits = pointerWithin(args);
  const part = hits.filter((hit) => !String(hit.id).startsWith("zone-"));
  return part.length ? part : hits;
};

/** Parts that also have a switch of their own under Buttons: taking them out here turns that switch off.
 *  `usual` is how Portik ships it (defaultLook.ts); a reset goes back to that. */
export type DockSwitches = Partial<Record<DockPart, { on: boolean; usual: boolean; toggle: () => void }>>;

export function DockLayoutConfig({ switches, hasDrives }: { switches: DockSwitches; hasDrives: boolean }) {
  const t = useT();
  const [layout, setLayout] = useState(() => parseDockLayout(localStorage.getItem("portik-dock-layout")));
  const [width, setWidth] = useState(() => parseDockWidth(localStorage.getItem("portik-dock-width")));
  const [dragged, setDragged] = useState<DockPart | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  useSettingsSync({
    "portik-dock-layout": (v) => setLayout(parseDockLayout(v)),
    "portik-dock-width": (v) => setWidth(parseDockWidth(v)),
  });

  const change = (next: DockLayout) => { setLayout(next); save("portik-dock-layout", JSON.stringify(next)); };
  const known = (id: DockPart) => (id !== "drives" || hasDrives) && !(isLinux && id === "tray-icon");
  const shown = (id: DockPart) => !layout.off.includes(id) && switches[id]?.on !== false;
  const all = [...DOCK_ZONES.flatMap((zone) => layout[zone]), ...layout.off].filter(known);
  const pool = all.filter((id) => !shown(id));

  const add = (id: DockPart, zone?: DockZone, index?: number) => {
    const home = defaultDockLayout();
    const to = zone ?? zoneOf(layout, id) ?? zoneOf(home, id)!;
    if (zone || layout.off.includes(id)) change(placePart(layout, id, to, index));
    if (switches[id]?.on === false) switches[id].toggle();
  };
  const remove = (id: DockPart) => {
    if (switches[id]) switches[id].toggle();
    else change(placePart(layout, id, "off"));
  };

  const moved = Object.values(switches).filter((s) => s.on !== s.usual);
  const reset = () => {
    change(defaultDockLayout());
    moved.forEach((s) => s.toggle());
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setDragged(null);
    if (!over || active.id === over.id) return;
    const id = active.id as DockPart;
    if (String(over.id).startsWith("zone-")) { add(id, String(over.id).slice(5) as DockZone); return; }
    const target = over.id as DockPart, zone = zoneOf(layout, target);
    if (!zone) return;
    // Within a row the parts make room as they do on screen; from another row, the half it is dropped on decides.
    const list = layout[zone], from = list.indexOf(id), at = list.indexOf(target);
    if (from >= 0 && shown(id)) { add(id, zone, at); return; }
    const box = active.rect.current.translated;
    const after = !!box && box.left + box.width / 2 > over.rect.left + over.rect.width / 2;
    add(id, zone, list.filter((x) => x !== id).indexOf(target) + (after ? 1 : 0));
  };

  const appsAt = zoneOf(layout, "apps");
  const Dragged = dragged ? ICONS[dragged] : null;

  return (
    <>
      <SettingRow icon={MoveHorizontal} label={t("dock.width")} desc={t(`dock.width.${width}.desc`)}>
        <Dropdown
          value={width}
          onChange={(v) => { setWidth(parseDockWidth(v)); save("portik-dock-width", v); }}
          options={DOCK_WIDTHS.map((value) => ({ value, label: t(`dock.width.${value}`) }))}
        />
      </SettingRow>

      <SettingRow icon={AlignHorizontalJustifyStart} label={t("dock.appsAt")} desc={t("dock.appsAt.desc")}>
        <div className="unit-toggle-minimal wide">
          {(["left", "middle"] as const).map((zone) => (
            <span key={zone} className={appsAt === zone ? "active" : ""} onClick={() => change(moveApps(layout, zone))}>{t(`dock.zone.${zone}`)}</span>
          ))}
        </div>
      </SettingRow>

      <SettingRow icon={MonitorSmartphone} label={t("dock.layout")} desc={t("dock.layout.desc")} divider={false} />
      <DndContext sensors={sensors} collisionDetection={collide} onDragStart={(e) => setDragged(e.active.id as DockPart)} onDragCancel={() => setDragged(null)} onDragEnd={onDragEnd}>
        <div className="widget-config widget-config--control-center">
          {DOCK_ZONES.map((zone) => (
            <Zone key={zone} zone={zone} parts={layout[zone].filter((id) => known(id) && shown(id))} onRemove={remove} />
          ))}
          {pool.length > 0 && (
            <div className="widget-config-pool">
              <span className="widget-config-side">{t("dock.layout.off")}</span>
              <div className="widget-config-pool-chips">
                {pool.map((id) => <PoolChip key={id} id={id} onAdd={() => add(id)} />)}
              </div>
            </div>
          )}
          {(!isDefaultDockLayout(layout) || moved.length > 0) && (
            <button type="button" className="panel-order-reset" onClick={reset}><RotateCcw size={12} />{t("notch.panelOrder.reset")}</button>
          )}
        </div>
        <DragOverlay>
          {dragged && Dragged && (
            <div className="widget-pill widget-pill--dragging">
              <Dragged size={12} strokeWidth={2} />
              <span>{t(`dock.part.${dragged}`)}</span>
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </>
  );
}
