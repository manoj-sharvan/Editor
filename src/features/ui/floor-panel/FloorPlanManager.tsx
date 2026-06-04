import React, {
  memo,
  useMemo,
  useState,
  useCallback,
  useRef,
  useEffect,
} from "react";
import {
  Plus,
  Trash2,
  Copy,
  Edit3,
  Check,
  X,
  ChevronDown,
  GripVertical,
  Info,
} from "lucide-react";
import { useSceneStore } from "../../../store/sceneStore";
import { useUIStore } from "../../../store/uiStore";
import { useNotificationStore } from "../../../store/notificationStore";
import { FloorPlanPreview } from "./FloorPlanPreview";
import type { Layer, Line } from "../../../core/models/Scene";
import { toDisplay, toInternal } from "../../../core/utils/units";
import {
  DndContext,
  closestCenter,
  useSensor,
  useSensors,
  PointerSensor,
  KeyboardSensor,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import CommonDialog from "../../../components/CommonDialog";
import Tooltip from "@mui/material/Tooltip";

// ─── Types ──────────────────────────────────────────────────────────────────────

export type FloorPlanVariant = "full" | "compact" | "bottom";

export interface FloorPlanManagerProps {
  /** 'full'    → Left panel: preview + rooms + altitude + actions + drag reorder
   *  'compact' → Right panel: floor list with selection (current look)
   *  'bottom'  → Bottom bar: pill button with popup selector */
  variant: FloorPlanVariant;
  /** Theme tokens from right panel (compact variant only) */
  theme?: any;
  /** Max floors allowed (default: 3) */
  maxFloors?: number;
}

// ─── Constants ──────────────────────────────────────────────────────────────────

const ACCENT = "#29B0A1";
const ACCENT_BG = "#e6f7f5";
const MAX_FLOORS_DEFAULT = 5;

// ─── Helpers ────────────────────────────────────────────────────────────────────

const getFloorDisplayName = (name: string): string => {
  const lower = name.toLowerCase();
  if (lower.includes("basement")) return "B";
  if (lower.includes("ground")) return "GF";
  if (lower.includes("first")) return "1F";
  if (lower.includes("second")) return "2F";
  if (lower.includes("third")) return "3F";
  const match = name.match(/(\d+)/);
  if (match) return `${match[1]}F`;
  return name.substring(0, 2).toUpperCase();
};

const getNextFloorName = (layers: Record<string, Layer>): string => {
  const orderedNames = [
    "Ground Floor",
    "First Floor",
    "Second Floor",
    "Third Floor",
  ];
  const existingNames = new Set(
    Object.values(layers).map((l) => l.name.toLowerCase().trim()),
  );

  for (const n of orderedNames) {
    // Check multiple common variants: "Ground Floor", "Ground Layer", etc.
    const lower = n.toLowerCase();
    const keyword = lower.split(" ")[0]; // "ground", "first", "second", "third"
    const alreadyExists = [...existingNames].some((e) => e.includes(keyword));
    if (!alreadyExists) return n;
  }
  return `Floor ${Object.keys(layers).length + 1}`;
};

const isWallStructureEqual = (layerA: Layer, layerB: Layer): boolean => {
  const getWallKey = (line: Line, layer: Layer) => {
    const v1 = layer.vertices[line.vertices[0]];
    const v2 = layer.vertices[line.vertices[1]];
    if (!v1 || !v2) return "";
    const p1 = v1.x < v2.x || (v1.x === v2.x && v1.y < v2.y) ? v1 : v2;
    const p2 = p1 === v1 ? v2 : v1;
    const thickness = line.properties?.thickness?.length ?? 0;
    const alignment = line.properties?.alignment ?? "center";
    return `${p1.x.toFixed(2)},${p1.y.toFixed(2)}->${p2.x.toFixed(2)},${p2.y.toFixed(2)}|${thickness}|${alignment}`;
  };

  const linesA = Object.values(layerA.lines || {});
  const linesB = Object.values(layerB.lines || {});

  const wallsA = new Set(
    linesA.map((l) => getWallKey(l, layerA)).filter(Boolean),
  );
  const wallsB = new Set(
    linesB.map((l) => getWallKey(l, layerB)).filter(Boolean),
  );

  if (wallsA.size !== wallsB.size) return false;
  for (const wall of wallsA) {
    if (!wallsB.has(wall)) return false;
  }
  return true;
};

// ─── useFloorPlanData hook (shared across variants) ─────────────────────────────

function useFloorPlanData() {
  const layers = useSceneStore((s) => s.project.layers);
  const selectedLayer = useSceneStore((s) => s.project.selectedLayer);
  const showAllFloors = useSceneStore((s) => s.project.showAllFloors ?? false);
  const setActiveLayer = useSceneStore((s) => s.setActiveLayer);
  const addLayer = useSceneStore((s) => s.addLayer);
  const deleteLayer = useSceneStore((s) => s.deleteLayer);
  const duplicateLayer = useSceneStore((s) => s.duplicateLayer);
  const updateLayer = useSceneStore((s) => s.updateLayer);
  const addBasement = useSceneStore((s) => s.addBasement);
  const updateBasement = useSceneStore((s) => s.updateBasement);
  const toggleShowAllFloors = useSceneStore((s) => s.toggleShowAllFloors);
  const unit = useUIStore((s) => s.unit);
  const viewMode = useUIStore((s) => s.viewMode);
  const sortedLayers = useMemo(
    () =>
      Object.values(layers).sort((a, b) => {
        if (a.isBasement) return -1;
        if (b.isBasement) return 1;
        return (a.order ?? 0) - (b.order ?? 0);
      }),
    [layers],
  );

  return {
    layers,
    selectedLayer,
    showAllFloors,
    sortedLayers,
    setActiveLayer,
    addLayer,
    deleteLayer,
    duplicateLayer,
    updateLayer,
    addBasement,
    updateBasement,
    toggleShowAllFloors,
    unit,
    viewMode,
  };
}

// ─── Bottom Variant ─────────────────────────────────────────────────────────────

const BottomVariant: React.FC<{ maxFloors: number }> = memo(({ maxFloors }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const {
    layers,
    selectedLayer,
    sortedLayers,
    setActiveLayer,
    addLayer,
    addBasement,
    updateBasement,
    showAllFloors,
    toggleShowAllFloors,
    viewMode,
  } = useFloorPlanData();

  const activeLayer = layers[selectedLayer];
  const basementLayer = Object.values(layers).find((l) => l.isBasement);
  const basementExists = !!basementLayer;
  const selectedIsBasement = selectedLayer
    ? layers[selectedLayer]?.isBasement
    : false;
  const candidateLayers = useMemo(() => {
    return Object.values(layers).filter((l) => {
      if (l.isBasement) return false;
      return (
        Object.keys(l.lines || {}).length > 0 ||
        Object.keys(l.areas || {}).length > 0
      );
    });
  }, [layers]);
  const canAddOrUpdateBasement = useMemo(() => {
    if (selectedIsBasement || candidateLayers.length === 0) return false;
    if (!basementExists) return true;
    if (
      basementLayer &&
      activeLayer &&
      basementLayer.basementSourceLayerId === selectedLayer
    ) {
      return !isWallStructureEqual(activeLayer, basementLayer);
    }
    return true;
  }, [
    selectedIsBasement,
    candidateLayers,
    basementExists,
    basementLayer,
    activeLayer,
    selectedLayer,
  ]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const handleAddOrUpdateBasement = useCallback(
    (sourceId: string, height: number) => {
      if (basementExists) {
        updateBasement(sourceId, height);
      } else {
        addBasement(sourceId, height);
      }
      setOpen(false);
    },
    [basementExists, addBasement, updateBasement],
  );
  const floorLabel = activeLayer ? getFloorDisplayName(activeLayer.name) : "GF";

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node))
        setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const handleAdd = useCallback(() => {
    if (Object.keys(layers).length >= maxFloors) {
      useNotificationStore
        .getState()
        .showNotification(`Maximum of ${maxFloors} floors allowed.`, "error");
      return;
    }
    addLayer(getNextFloorName(layers));
    setOpen(false);
  }, [layers, maxFloors, addLayer]);

  const layerCount = Object.keys(layers).length;

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          padding: "2px 4px",
          gap: "6px",
          background: open ? "rgba(41,176,161,0.08)" : "#fff",
          borderRadius: "24px",
          cursor: "pointer",
          // boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
          border: "1px solid #f3f4f6",
          pointerEvents: "auto",
        }}
        onClick={() => setOpen(!open)}
      >
        <span style={{ fontSize: "12px", fontWeight: 700, color: ACCENT }}>
          {floorLabel}
        </span>
      </div>

      {open && (
        <div
          style={{
            position: "absolute",
            bottom: "calc(100% + 12px)",
            left: 0,
            width: "200px",
            background: "#fff",
            borderRadius: "12px",
            boxShadow: "0 8px 32px rgba(0,0,0,0.12)",
            border: "1px solid rgba(0,0,0,0.06)",
            zIndex: 2000,
            padding: "12px",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "8px",
            }}
          >
            <div
              style={{
                fontSize: "11px",
                fontWeight: 700,
                color: "#6B7280",
                textTransform: "uppercase",
                letterSpacing: "0.5px",
              }}
            >
              Floors
            </div>
            <label
              title={
                viewMode === "2d" ? "Show All is only available in 3D mode" : ""
              }
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                fontSize: "10px",
                fontWeight: 600,
                color: "#6B7280",
                cursor: viewMode === "2d" ? "not-allowed" : "pointer",
                opacity: viewMode === "2d" ? 0.5 : 1,
              }}
            >
              {" "}
              <input
                type="checkbox"
                checked={showAllFloors}
                disabled={viewMode === "2d"}
                onChange={toggleShowAllFloors}
                style={{
                  accentColor: ACCENT,
                  margin: 0,
                  width: 12,
                  height: 12,
                }}
              />
              Show All
            </label>
          </div>
          {sortedLayers.map((layer) => (
            <div
              key={layer.id}
              onClick={() => {
                setActiveLayer(layer.id);
                setOpen(false);
              }}
              style={{
                padding: "8px 12px",
                borderRadius: "8px",
                cursor: "pointer",
                fontSize: "13px",
                fontWeight: layer.id === selectedLayer ? 700 : 500,
                color: layer.id === selectedLayer ? ACCENT : "#374151",
                background:
                  layer.id === selectedLayer ? ACCENT_BG : "transparent",
                transition: "background 0.15s",
                marginBottom: "2px",
                display: "flex",
                alignItems: "center",
                gap: "4px",
              }}
              onMouseEnter={(e) => {
                if (layer.id !== selectedLayer)
                  (e.target as HTMLElement).style.background = "#f9fafb";
              }}
              onMouseLeave={(e) => {
                if (layer.id !== selectedLayer)
                  (e.target as HTMLElement).style.background = "transparent";
              }}
            >
              <span>{getFloorDisplayName(layer.name)} — {layer.name}</span>
              {layer.isBasement && layer.basementSourceLayerId && layers[layer.basementSourceLayerId] && (
                <Tooltip title={`Created from ${layers[layer.basementSourceLayerId].name}`} arrow>
                  <Info
                    size={13}
                    color="#9CA3AF"
                    style={{ cursor: "pointer", flexShrink: 0 }}
                  />
                </Tooltip>
              )}
            </div>
          ))}
          <div
            style={{
              borderTop: "1px solid #f3f4f6",
              marginTop: "8px",
              paddingTop: "8px",
              display: "flex",
              gap: "6px",
            }}
          >
            <button
              onClick={() => setIsModalOpen(true)}
              disabled={!canAddOrUpdateBasement}
              style={{
                flex: 1,
                padding: "8px 6px",
                borderRadius: "8px",
                border: "1px solid #e5e7eb",
                background: canAddOrUpdateBasement ? "#f3f4f6" : "#fafafa",
                color: canAddOrUpdateBasement ? "#374151" : "#b9b9b9",
                fontSize: "11px",
                fontWeight: 600,
                cursor: canAddOrUpdateBasement ? "pointer" : "not-allowed",
                opacity: canAddOrUpdateBasement ? 1 : 0.6,
                whiteSpace: "nowrap",
              }}
            >
              {basementExists ? "Update Basement" : "+ Basement"}
            </button>
            <button
              onClick={handleAdd}
              disabled={layerCount >= maxFloors}
              style={{
                flex: 1,
                padding: "8px 6px",
                borderRadius: "8px",
                border: "none",
                background: ACCENT_BG,
                color: ACCENT,
                fontSize: "11px",
                fontWeight: 600,
                cursor: layerCount >= maxFloors ? "not-allowed" : "pointer",
                opacity: layerCount >= maxFloors ? 0.5 : 1,
                whiteSpace: "nowrap",
              }}
            >
              + Floor
            </button>
          </div>
        </div>
      )}
      <BasementSettingsModal
        key={`${isModalOpen}-${selectedLayer}-${Object.keys(layers).join(",")}`}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onConfirm={handleAddOrUpdateBasement}
        layers={layers}
        initialSourceLayerId={selectedLayer}
        initialHeight={basementLayer?.basementHeight}
      />
    </div>
  );
});
BottomVariant.displayName = "BottomVariant";

// ─── Compact Variant (Right Panel) ──────────────────────────────────────────────

const CompactVariant: React.FC<{ theme: any; maxFloors: number }> = memo(
  ({ theme: t, maxFloors }) => {
    const {
      layers,
      selectedLayer,
      sortedLayers,
      setActiveLayer,
      addLayer,
      addBasement,
      updateBasement,
      unit,
    } = useFloorPlanData();

    const basementLayer = Object.values(layers).find((l) => l.isBasement);
    const basementExists = !!basementLayer;
    const selectedIsBasement = selectedLayer
      ? layers[selectedLayer]?.isBasement
      : false;
    const candidateLayers = useMemo(() => {
      return Object.values(layers).filter((l) => {
        if (l.isBasement) return false;
        return (
          Object.keys(l.lines || {}).length > 0 ||
          Object.keys(l.areas || {}).length > 0
        );
      });
    }, [layers]);
    const canAddOrUpdateBasement = useMemo(() => {
      if (selectedIsBasement || candidateLayers.length === 0) return false;
      if (!basementExists) return true;
      const activeLayer = layers[selectedLayer];
      if (
        basementLayer &&
        activeLayer &&
        basementLayer.basementSourceLayerId === selectedLayer
      ) {
        return !isWallStructureEqual(activeLayer, basementLayer);
      }
      return true;
    }, [
      selectedIsBasement,
      candidateLayers,
      basementExists,
      basementLayer,
      layers,
      selectedLayer,
    ]);

    const [isModalOpen, setIsModalOpen] = useState(false);
    const handleAdd = useCallback(() => {
      if (Object.keys(layers).length >= maxFloors) return;
      addLayer(getNextFloorName(layers));
    }, [layers, maxFloors, addLayer]);

    const handleAddOrUpdateBasement = useCallback(
      (sourceId: string, height: number) => {
        if (basementExists) {
          updateBasement(sourceId, height);
        } else {
          addBasement(sourceId, height);
        }
      },
      [basementExists, addBasement, updateBasement],
    );

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        <div style={{ display: "flex", gap: "8px" }}>
          <button
            onClick={() => setIsModalOpen(true)}
            disabled={!canAddOrUpdateBasement}
            style={{
              flex: 1,
              padding: "8px",
              background: canAddOrUpdateBasement ? "#f3f4f6" : "#fafafa",
              color: canAddOrUpdateBasement ? "#374151" : "#b9b9b9",
              border: "1.5px solid #e5e7eb",
              borderRadius: "8px",
              fontSize: "12px",
              fontWeight: 600,
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              gap: "6px",
              cursor: canAddOrUpdateBasement ? "pointer" : "not-allowed",
              opacity: canAddOrUpdateBasement ? 1 : 0.6,
              transition: "all 0.2s",
              whiteSpace: "nowrap",
            }}
          >
            {basementExists ? <Edit3 size={14} /> : <Plus size={14} />}{" "}
            {basementExists ? "Update Basement" : "Add Basement"}
          </button>
          <button
            onClick={handleAdd}
            style={{
              flex: 1,
              padding: "8px",
              background: `rgba(${t.accentRgb}, 0.08)`,
              color: t.accent,
              border: `1.5px solid rgba(${t.accentRgb}, 0.2)`,
              borderRadius: "8px",
              fontSize: "12px",
              fontWeight: 600,
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              gap: "6px",
              cursor: "pointer",
              transition: "all 0.2s",
              whiteSpace: "nowrap",
            }}
          >
            <Plus size={14} /> Add Floor
          </button>
        </div>
        {sortedLayers.map((f) => (
          <div
            key={f.id}
            onClick={() => setActiveLayer(f.id)}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "10px 12px",
              borderRadius: "8px",
              cursor: "pointer",
              background:
                f.id === selectedLayer ? t.floorItemBgActive : t.floorItemBg,
              border:
                f.id === selectedLayer
                  ? t.floorItemBorderActive
                  : t.floorItemBorder,
              transition: "all 0.2s",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <div
                style={{
                  width: "12px",
                  height: "12px",
                  borderRadius: "50%",
                  background: f.id === selectedLayer ? t.accent : f.color,
                  boxShadow:
                    f.id === selectedLayer
                      ? `0 0 8px rgba(${t.accentRgb}, 0.4)`
                      : "none",
                }}
              />
              <span
                style={{
                  fontSize: "13px",
                  fontWeight: 600,
                  color: t.floorItemText,
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                {f.name}
                {f.isBasement && f.basementSourceLayerId && layers[f.basementSourceLayerId] && (
                  <Tooltip title={`Created from ${layers[f.basementSourceLayerId].name}`} arrow>
                    <Info
                      size={13}
                      color="#9CA3AF"
                      style={{ cursor: "pointer", flexShrink: 0 }}
                    />
                  </Tooltip>
                )}
              </span>
            </div>
            <span style={{ fontSize: "11px", color: t.floorItemSub }}>
              Elev {parseFloat(toDisplay(f.altitude ?? 0, unit).toFixed(2))}{" "}
              {unit === "inch" ? "in" : unit}
            </span>
          </div>
        ))}
        <BasementSettingsModal
          key={`${isModalOpen}-${selectedLayer}-${Object.keys(layers).join(",")}`}
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          onConfirm={handleAddOrUpdateBasement}
          layers={layers}
          initialSourceLayerId={selectedLayer}
          initialHeight={basementLayer?.basementHeight}
        />
      </div>
    );
  },
);
CompactVariant.displayName = "CompactVariant";

// ─── Inline Editable Name ───────────────────────────────────────────────────────

const InlineEditName: React.FC<{
  value: string;
  onSave: (val: string) => void;
  onEditingChange?: (editing: boolean) => void;
}> = memo(({ value, onSave, onEditingChange }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) inputRef.current?.focus();
    onEditingChange?.(editing);
  }, [editing, onEditingChange]);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  if (!editing) {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          minWidth: 0,
          flex: 1,
        }}
      >
        <span
          style={{
            fontSize: 13,
            fontWeight: 600,
            color: "#374151",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {value}
        </span>
        <Edit3
          size={12}
          color="#9CA3AF"
          style={{ cursor: "pointer", flexShrink: 0 }}
          onClick={(e) => {
            e.stopPropagation();
            setEditing(true);
          }}
        />
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 4,
        flex: 1,
        minWidth: 0,
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <input
        ref={inputRef}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            onSave(draft);
            setEditing(false);
          }
          if (e.key === "Escape") {
            setDraft(value);
            setEditing(false);
          }
        }}
        style={{
          fontSize: 13,
          fontWeight: 600,
          color: "#374151",
          border: "1px solid rgba(41,176,161,0.3)",
          borderRadius: 4,
          padding: "2px 6px",
          flex: 1,
          minWidth: 40,
          width: 0,
          outline: "none",
          background: "#fff",
        }}
      />
      <Check
        size={14}
        color={ACCENT}
        style={{ cursor: "pointer" }}
        onClick={() => {
          onSave(draft);
          setEditing(false);
        }}
      />
      <X
        size={14}
        color="#9CA3AF"
        style={{ cursor: "pointer" }}
        onClick={() => {
          setDraft(value);
          setEditing(false);
        }}
      />
    </div>
  );
});
InlineEditName.displayName = "InlineEditName";

// ─── Basement Settings Modal ───────────────────────────────────────────────────

interface BasementSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (sourceLayerId: string, height: number) => void;
  layers: Record<string, Layer>;
  initialSourceLayerId?: string;
  initialHeight?: number;
}

const BasementSettingsModal: React.FC<BasementSettingsModalProps> = memo(
  ({
    isOpen,
    onClose,
    onConfirm,
    layers,
    initialSourceLayerId,
    initialHeight,
  }) => {
    const unit = useUIStore((s) => s.unit);
    const defaultWallHeight = useUIStore.getState().defaultWallHeight;

    const candidateLayers = useMemo(() => {
      return Object.values(layers).filter((l) => !l.isBasement);
    }, [layers]);

    const [selectedLayerId, setSelectedLayerId] = useState("");
    const [heightStr, setHeightStr] = useState("");

    const selectedHasNoWalls = useMemo(() => {
      if (!selectedLayerId) return false;
      const layer = layers[selectedLayerId];
      return !layer || Object.keys(layer.lines || {}).length === 0;
    }, [selectedLayerId, layers]);

    useEffect(() => {
      if (isOpen) {
        let initId = initialSourceLayerId || "";
        const isValid = candidateLayers.some((l) => l.id === initId);
        if (!isValid && candidateLayers.length > 0) {
          initId = candidateLayers[0].id;
        }
        setSelectedLayerId(initId);

        const displayVal = parseFloat(
          toDisplay(initialHeight ?? defaultWallHeight, unit).toFixed(2),
        );
        setHeightStr(String(displayVal));
      }
    }, [
      isOpen,
      initialSourceLayerId,
      initialHeight,
      candidateLayers,
      unit,
      defaultWallHeight,
    ]);

    const handleConfirm = () => {
      if (!selectedLayerId) return;
      const parsedHeight = parseFloat(heightStr);
      if (isNaN(parsedHeight) || parsedHeight <= 0) {
        useNotificationStore
          .getState()
          .showNotification("Please enter a valid positive height.", "error");
        return;
      }
      const heightMm = toInternal(parsedHeight, unit);
      onConfirm(selectedLayerId, heightMm);
      onClose();
    };

    return (
      <CommonDialog
        show={isOpen}
        onHide={onClose}
        header="Basement Options"
        maxWidth="xs"
        hideDivider
        contentNode={
          <div
            style={{ display: "flex", flexDirection: "column", gap: "16px" }}
          >
            <div
              style={{ display: "flex", flexDirection: "column", gap: "6px" }}
            >
              <label
                style={{ fontSize: "12px", fontWeight: 600, color: "#4B5563" }}
              >
                Selected Floor
              </label>
              {candidateLayers.length > 0 ? (
                <>
                  <select
                    value={selectedLayerId}
                    onChange={(e) => setSelectedLayerId(e.target.value)}
                    style={{
                      padding: "8px 12px",
                      fontSize: "13px",
                      borderRadius: "8px",
                      border: "1px solid #D1D5DB",
                      outline: "none",
                      background: "#fff",
                      color: "#1F2937",
                      cursor: "pointer",
                    }}
                  >
                    {candidateLayers.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                  {selectedHasNoWalls && (
                    <div style={{ fontSize: "12px", color: "#EF4444", marginTop: "4px" }}>
                      The selected floor does not have any walls.
                    </div>
                  )}
                </>
              ) : (
                <div
                  style={{
                    fontSize: "12px",
                    color: "#EF4444",
                    fontStyle: "italic",
                  }}
                >
                  No valid floors with walls or rooms found.
                </div>
              )}
            </div>

            <div
              style={{ display: "flex", flexDirection: "column", gap: "6px" }}
            >
              <label
                style={{ fontSize: "12px", fontWeight: 600, color: "#4B5563" }}
              >
                Basement Height ({unit === "inch" ? "in" : unit})
              </label>
              <input
                type="text"
                value={heightStr}
                minLength={1}
                maxLength={6}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val.length > 6) return;
                  if (val === "" || val === "-" || /^-?\d*\.?\d*$/.test(val)) {
                    setHeightStr(val);
                  }
                }}
                style={{
                  padding: "8px 12px",
                  fontSize: "13px",
                  borderRadius: "8px",
                  border: "1px solid #D1D5DB",
                  outline: "none",
                }}
              />
            </div>
          </div>
        }
        actionNode={
          <>
            <button
              onClick={onClose}
              style={{
                flex: 1,
                padding: "10px",
                fontSize: "13px",
                fontWeight: 600,
                borderRadius: "8px",
                border: "1px solid #D1D5DB",
                background: "#fff",
                color: "#374151",
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
            <button
              onClick={handleConfirm}
              disabled={!selectedLayerId || selectedHasNoWalls}
              style={{
                flex: 1,
                padding: "10px",
                fontSize: "13px",
                fontWeight: 600,
                borderRadius: "8px",
                border: "none",
                background: (selectedLayerId && !selectedHasNoWalls) ? "#29B0A1" : "#E5E7EB",
                color: (selectedLayerId && !selectedHasNoWalls) ? "#fff" : "#9CA3AF",
                cursor: (selectedLayerId && !selectedHasNoWalls) ? "pointer" : "not-allowed",
              }}
            >
              OK
            </button>
          </>
        }
      />
    );
  },
);
BasementSettingsModal.displayName = "BasementSettingsModal";

// ─── Full Variant Floor Accordion ───────────────────────────────────────────────

interface FloorAccordionProps {
  floor: Layer;
  isSelected: boolean;
  isExpanded: boolean;
  onToggle: () => void;
  onSelect: () => void;
  onRename: (name: string) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onDeleteRoom: (areaId: string) => void;
  onCopyRoom: (areaId: string) => void;
  onAltitudeChange: (altitude: number) => void;
  canDelete: boolean;
  sourceLayerName?: string;
}

const FloorAccordion: React.FC<FloorAccordionProps> = memo(
  ({
    floor,
    isSelected,
    isExpanded,
    onToggle,
    onSelect,
    onRename,
    onDuplicate,
    onDelete,
    onDeleteRoom,
    // onCopyRoom,
    onAltitudeChange,
    canDelete,
    sourceLayerName,
  }) => {
    const {
      attributes,
      listeners,
      setNodeRef,
      transform,
      transition,
      isDragging,
    } = useSortable({ id: floor.id });
    const unit = useUIStore((s) => s.unit);
    const getFormattedDraft = useCallback(
      (val: number) => {
        return String(parseFloat(toDisplay(val, unit).toFixed(2)));
      },
      [unit],
    );

    const [isEditingName, setIsEditingName] = useState(false);
    const [altDraft, setAltDraft] = useState(
      getFormattedDraft(floor.altitude ?? 0),
    );
    const [altFocused, setAltFocused] = useState(false);

    // Sync external altitude changes when not focused
    useEffect(() => {
      if (!altFocused) setAltDraft(getFormattedDraft(floor.altitude ?? 0));
    }, [floor.altitude, altFocused, getFormattedDraft]);
    const areas = useMemo(
      () => Object.values(floor.areas || {}),
      [floor.areas],
    );

    const style = {
      transform: floor.isBasement
        ? undefined
        : CSS.Transform.toString(transform),
      transition: floor.isBasement ? undefined : transition || "all 0.2s",
      zIndex: isDragging ? 20 : 1,
      position: "relative" as const,
      border: isSelected
        ? "1.5px solid rgba(41,176,161,0.35)"
        : "1px solid #e5e7eb",
      borderRadius: 10,
      overflow: "hidden",
      background: isSelected ? "rgba(41,176,161,0.03)" : "#fff",
    };

    return (
      <div ref={setNodeRef} style={style}>
        {/* Header */}
        <div
          onClick={() => {
            onSelect();
            onToggle();
          }}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "10px 12px",
            cursor: "pointer",
            background: isSelected ? "rgba(41,176,161,0.06)" : "#fafafa",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              minWidth: 0,
              flex: 1,
            }}
          >
            {!floor.isBasement && (
              <div
                {...attributes}
                {...listeners}
                onClick={(e) => e.stopPropagation()}
                style={{
                  cursor: "grab",
                  display: "flex",
                  alignItems: "center",
                  flexShrink: 0,
                  touchAction: "none",
                }}
              >
                <GripVertical size={14} color="#bbb" />
              </div>
            )}
            <div
              style={{
                width: 10,
                height: 10,
                borderRadius: "50%",
                flexShrink: 0,
                background: isSelected ? ACCENT : floor.color || "#ffd93d",
              }}
            />
            {floor.isBasement && (
              <span
                style={{
                  fontSize: "9px",
                  fontWeight: 700,
                  background: "#e5e7eb",
                  color: "#374151",
                  padding: "1px 5px",
                  borderRadius: "4px",
                  marginRight: "2px",
                  border: "1px solid #d1d5db",
                  textTransform: "uppercase",
                }}
              >
                Basement
              </span>
            )}
            {floor.isBasement && sourceLayerName && (
              <Tooltip title={`Created from ${sourceLayerName}`} arrow>
                <Info
                  size={13}
                  color="#6B7280"
                  style={{ cursor: "pointer", flexShrink: 0, marginLeft: "4px" }}
                />
              </Tooltip>
            )}
            <InlineEditName
              value={floor.name}
              onSave={onRename}
              onEditingChange={setIsEditingName}
            />
          </div>
          {!isEditingName && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                flexShrink: 0,
              }}
            >
              <span style={{ fontSize: 10, color: "#9CA3AF", marginRight: 4 }}>
                {getFloorDisplayName(floor.name)}
              </span>
              <ChevronDown
                size={14}
                color="#9CA3AF"
                style={{
                  transform: isExpanded ? "rotate(0deg)" : "rotate(-90deg)",
                  transition: "transform 0.2s",
                }}
              />
            </div>
          )}
        </div>

        {/* Expanded Content */}
        {isExpanded && (
          <div style={{ padding: "0 12px 12px" }}>
            {/* Preview */}
            <div style={{ margin: "8px 0" }}>
              <FloorPlanPreview
                vertices={floor.vertices}
                lines={floor.lines}
                areas={floor.areas}
              />
            </div>

            {/* Room List */}
            <div style={{ marginBottom: 8 }}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: "#6B7280",
                  textTransform: "uppercase",
                  letterSpacing: "0.5px",
                  marginBottom: 6,
                }}
              >
                {floor.isBasement
                  ? `Total Spaces (${areas.length})`
                  : `Total Rooms (${areas.length})`}
              </div>
              {areas.length > 0 ? (
                <div
                  style={{ display: "flex", flexDirection: "column", gap: 3 }}
                >
                  {areas.map((area) => (
                    <div
                      key={area.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "6px 8px",
                        borderRadius: 6,
                        background: "#f9fafb",
                        fontSize: 12,
                        color: "#374151",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <div
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: "50%",
                            background: ACCENT,
                          }}
                        />
                        <span>
                          {area.properties?.label ||
                            area.name ||
                            (floor.isBasement
                              ? "Unnamed Space"
                              : "Unnamed Room")}
                        </span>
                      </div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        {/* <Copy
                                                size={12} color={ACCENT}
                                                style={{ cursor: 'pointer', opacity: 0.6 }}
                                                onClick={(e) => { e.stopPropagation(); onCopyRoom(area.id); }}
                                            /> */}
                        <Trash2
                          size={12}
                          color="#EF4444"
                          style={{ cursor: "pointer", opacity: 0.6 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteRoom(area.id);
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div
                  style={{
                    fontSize: 11,
                    color: "#9CA3AF",
                    fontStyle: "italic",
                    padding: "4px 0",
                  }}
                >
                  {floor.isBasement
                    ? "No spaces on this floor"
                    : "No rooms on this floor"}
                </div>
              )}
            </div>

            {/* Altitude */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "6px 0",
                borderTop: "1px solid #f3f4f6",
                marginBottom: 8,
              }}
            >
              <span style={{ fontSize: 11, fontWeight: 600, color: "#6B7280" }}>
                Layer Altitude
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <input
                  type="text"
                  value={altDraft}
                  onFocus={() => setAltFocused(true)}
                  onBlur={() => {
                    setAltFocused(false);
                    const parsedNum = parseFloat(altDraft);
                    if (!isNaN(parsedNum)) {
                      const parsedMm = toInternal(parsedNum, unit);
                      if (Math.abs(parsedMm - (floor.altitude ?? 0)) > 0.01) {
                        onAltitudeChange(parsedMm);
                      }
                    } else {
                      setAltDraft(getFormattedDraft(floor.altitude ?? 0));
                    }
                  }}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (
                      val === "" ||
                      val === "-" ||
                      /^-?\d*\.?\d*$/.test(val)
                    ) {
                      setAltDraft(val);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      (e.target as HTMLInputElement).blur();
                    }
                    if (e.key === "Escape") {
                      setAltDraft(getFormattedDraft(floor.altitude ?? 0));
                      setAltFocused(false);
                    }
                  }}
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    width: 70,
                    textAlign: "right",
                    fontSize: 12,
                    fontWeight: 600,
                    color: ACCENT,
                    border: altFocused
                      ? `1px solid ${ACCENT}`
                      : "1px solid transparent",
                    borderRadius: 4,
                    padding: "2px 6px",
                    outline: "none",
                    background: altFocused ? "#fff" : "transparent",
                    transition: "all 0.15s",
                  }}
                />
                <span
                  style={{ fontSize: 11, fontWeight: 600, color: "#6B7280" }}
                >
                  {unit === "inch" ? "in" : unit}
                </span>
              </div>
            </div>

            {/* Action Buttons */}
            <div style={{ display: "flex", gap: 6 }}>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onDuplicate();
                }}
                disabled={floor.isBasement}
                style={{
                  ...actionBtnStyle,
                  color: floor.isBasement ? "#ccc" : "#374151",
                  borderColor: floor.isBasement ? "#e5e7eb" : "#e5e7eb",
                  cursor: floor.isBasement ? "not-allowed" : "pointer",
                }}
              >
                <Copy size={12} /> Duplicate
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete();
                }}
                disabled={!canDelete}
                style={{
                  ...actionBtnStyle,
                  color: canDelete ? "#EF4444" : "#ccc",
                  borderColor: canDelete ? "rgba(239,68,68,0.2)" : "#e5e7eb",
                  cursor: canDelete ? "pointer" : "not-allowed",
                }}
              >
                <Trash2 size={12} /> Delete
              </button>
            </div>
          </div>
        )}
      </div>
    );
  },
);
FloorAccordion.displayName = "FloorAccordion";

const actionBtnStyle: React.CSSProperties = {
  flex: 1,
  padding: "6px 10px",
  fontSize: 11,
  fontWeight: 600,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 4,
  borderRadius: 6,
  border: "1px solid #e5e7eb",
  background: "#fff",
  color: "#374151",
  cursor: "pointer",
  transition: "all 0.15s",
};

// ─── Full Variant (Left Panel) ──────────────────────────────────────────────────

const FullVariant: React.FC<{ maxFloors: number }> = memo(({ maxFloors }) => {
  const {
    layers,
    selectedLayer,
    showAllFloors,
    sortedLayers,
    setActiveLayer,
    addLayer,
    deleteLayer,
    duplicateLayer,
    updateLayer,
    addBasement,
    updateBasement,
    toggleShowAllFloors,
    viewMode,
  } = useFloorPlanData();

  const deleteArea = useSceneStore((s) => s.deleteArea);
  const copyArea = useSceneStore((s) => s.copyArea);
  const updateLayerOrder = useSceneStore((s) => s.updateLayerOrder);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor),
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (over && active.id !== over.id) {
        const oldIndex = sortedLayers.findIndex((l) => l.id === active.id);
        const newIndex = sortedLayers.findIndex((l) => l.id === over.id);
        if (oldIndex !== -1 && newIndex !== -1) {
          updateLayerOrder(active.id as string, newIndex);
        }
      }
    },
    [sortedLayers, updateLayerOrder],
  );

  const [expandedId, setExpandedId] = useState<string | null>(selectedLayer);

  const basementLayer = Object.values(layers).find((l) => l.isBasement);
  const basementExists = !!basementLayer;
  const selectedIsBasement = selectedLayer
    ? layers[selectedLayer]?.isBasement
    : false;
  const candidateLayers = useMemo(() => {
    return Object.values(layers).filter((l) => {
      if (l.isBasement) return false;
      return (
        Object.keys(l.lines || {}).length > 0 ||
        Object.keys(l.areas || {}).length > 0
      );
    });
  }, [layers]);
  const canAddOrUpdateBasement = useMemo(() => {
    if (selectedIsBasement || candidateLayers.length === 0) return false;
    if (!basementExists) return true;
    const activeLayer = layers[selectedLayer];
    if (
      basementLayer &&
      activeLayer &&
      basementLayer.basementSourceLayerId === selectedLayer
    ) {
      return !isWallStructureEqual(activeLayer, basementLayer);
    }
    return true;
  }, [
    selectedIsBasement,
    candidateLayers,
    basementExists,
    basementLayer,
    layers,
    selectedLayer,
  ]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const handleAdd = useCallback(() => {
    const count = Object.keys(layers).length;
    if (count >= maxFloors) {
      useNotificationStore
        .getState()
        .showNotification(`Maximum of ${maxFloors} floors allowed.`, "error");
      return;
    }
    addLayer(getNextFloorName(layers));
  }, [layers, maxFloors, addLayer]);

  const handleAddOrUpdateBasement = useCallback(
    (sourceId: string, height: number) => {
      if (basementExists) {
        updateBasement(sourceId, height);
      } else {
        addBasement(sourceId, height);
      }
    },
    [basementExists, addBasement, updateBasement],
  );

  const handleDeleteRoom = useCallback(
    (areaId: string) => {
      deleteArea(areaId);
    },
    [deleteArea],
  );

  const handleCopyRoom = useCallback(
    (areaId: string) => {
      // Ensure we're on the correct layer, then copy
      const floorId = Object.entries(layers).find(([, l]) =>
        Object.keys(l.areas || {}).includes(areaId),
      )?.[0];
      if (floorId && floorId !== selectedLayer) {
        setActiveLayer(floorId);
        setTimeout(() => copyArea(areaId), 50);
      } else {
        copyArea(areaId);
      }
    },
    [layers, selectedLayer, setActiveLayer, copyArea],
  );

  const canDelete = Object.keys(layers).length > 1;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      {/* Header Controls */}
      <div
        style={{
          padding: "12px 16px",
          display: "flex",
          flexDirection: "column",
          gap: 10,
          borderBottom: "1px solid #f3f4f6",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <label
            title={
              viewMode === "2d" ? "Show All is only available in 3D mode" : ""
            }
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontSize: 12,
              fontWeight: 500,
              color: "#6B7280",
              cursor: viewMode === "2d" ? "not-allowed" : "pointer",
              opacity: viewMode === "2d" ? 0.5 : 1,
              whiteSpace: "nowrap",
            }}
          >
            <input
              type="checkbox"
              disabled={viewMode === "2d"}
              checked={showAllFloors}
              onChange={toggleShowAllFloors}
              style={{ accentColor: ACCENT, margin: 0 }}
            />
            Show All
          </label>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={() => setIsModalOpen(true)}
            disabled={!canAddOrUpdateBasement}
            style={{
              flex: 1,
              padding: "6px 12px",
              fontSize: 11,
              fontWeight: 600,
              background: canAddOrUpdateBasement ? "#f3f4f6" : "#fafafa",
              color: canAddOrUpdateBasement ? "#374151" : "#b9b9b9",
              border: "1px solid #e5e7eb",
              borderRadius: 6,
              cursor: canAddOrUpdateBasement ? "pointer" : "not-allowed",
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              gap: 4,
              opacity: canAddOrUpdateBasement ? 1 : 0.5,
              whiteSpace: "nowrap",
            }}
          >
            {basementExists ? <Edit3 size={12} /> : <Plus size={12} />}{" "}
            {basementExists ? "Update Basement" : "Add Basement"}
          </button>
          <button
            onClick={handleAdd}
            disabled={Object.keys(layers).length >= maxFloors}
            style={{
              flex: 1,
              padding: "6px 12px",
              fontSize: 11,
              fontWeight: 600,
              background: ACCENT_BG,
              color: ACCENT,
              border: "none",
              borderRadius: 6,
              cursor:
                Object.keys(layers).length >= maxFloors
                  ? "not-allowed"
                  : "pointer",
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              gap: 4,
              opacity: Object.keys(layers).length >= maxFloors ? 0.5 : 1,
              whiteSpace: "nowrap",
            }}
          >
            <Plus size={12} /> Add Floor
          </button>
        </div>
      </div>

      {/* Floor List */}
      <div
        style={{
          flex: 1,
          overflow: "auto",
          padding: "12px 12px",
          display: "flex",
          flexDirection: "column",
          gap: 8,
        }}
      >
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={sortedLayers
              .filter((l) => !l.isBasement)
              .map((floor) => floor.id)}
            strategy={verticalListSortingStrategy}
          >
            {sortedLayers.map((floor) => (
              <FloorAccordion
                key={floor.id}
                floor={floor}
                isSelected={floor.id === selectedLayer}
                isExpanded={expandedId === floor.id}
                onToggle={() =>
                  setExpandedId(expandedId === floor.id ? null : floor.id)
                }
                onSelect={() => setActiveLayer(floor.id)}
                onRename={(name) => updateLayer(floor.id, { name })}
                onDuplicate={() => {
                  if (Object.keys(layers).length >= maxFloors) {
                    useNotificationStore
                      .getState()
                      .showNotification(
                        `Maximum of ${maxFloors} floors allowed.`,
                        "error",
                      );
                    return;
                  }
                  duplicateLayer(floor.id);
                }}
                onDelete={() => deleteLayer(floor.id)}
                onDeleteRoom={handleDeleteRoom}
                onCopyRoom={handleCopyRoom}
                onAltitudeChange={(altitude) =>
                  updateLayer(floor.id, { altitude })
                }
                canDelete={canDelete}
                sourceLayerName={floor.isBasement && floor.basementSourceLayerId ? layers[floor.basementSourceLayerId]?.name : undefined}
              />
            ))}
          </SortableContext>
        </DndContext>
      </div>
      <BasementSettingsModal
        key={`${isModalOpen}-${selectedLayer}-${Object.keys(layers).join(",")}`}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onConfirm={handleAddOrUpdateBasement}
        layers={layers}
        initialSourceLayerId={selectedLayer}
        initialHeight={basementLayer?.basementHeight}
      />
    </div>
  );
});
FullVariant.displayName = "FullVariant";

// ─── Main Component ─────────────────────────────────────────────────────────────

export const FloorPlanManager: React.FC<FloorPlanManagerProps> = memo(
  ({ variant, theme, maxFloors = MAX_FLOORS_DEFAULT }) => {
    switch (variant) {
      case "bottom":
        return <BottomVariant maxFloors={maxFloors} />;
      case "compact":
        return <CompactVariant theme={theme} maxFloors={maxFloors} />;
      case "full":
        return <FullVariant maxFloors={maxFloors} />;
      default:
        return null;
    }
  },
);
FloorPlanManager.displayName = "FloorPlanManager";
