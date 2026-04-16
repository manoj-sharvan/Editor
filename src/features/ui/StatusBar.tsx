import React from "react";
import { useUIStore } from "../../store/uiStore";
import { useSceneStore } from "../../store/sceneStore";
import { Activity, Database, Ruler, Square } from "lucide-react";
import { formatDimension } from "../../core/utils/units";
import { TotalAreaDisplay } from "./canvascontrols/CanvasControls";
import { useCameraStore } from "../../store/cameraStore";

export const StatusBar: React.FC = () => {
  const EDITORAPPVERSION = import.meta.env.VITE_APP_VERSION || '2.0.0';
  const { viewMode, unit, selectedId, interactionMode3D, editor2DMode } =
    useUIStore();
  const activeLayer = useSceneStore((s) => s.activeLayer);
  const camPos = useCameraStore((s) => s.position);
  const camTarget = useCameraStore((s) => s.target);
  const selection = selectedId ? activeLayer.lines[selectedId] : null;
  const wallLen = selection
    ? Math.sqrt(
        (activeLayer.vertices[selection.vertices[1]].x -
          activeLayer.vertices[selection.vertices[0]].x) **
          2 +
          (activeLayer.vertices[selection.vertices[1]].y -
            activeLayer.vertices[selection.vertices[0]].y) **
            2,
      )
    : 0;

  return (
    <footer className="statusbar">
      <div className="status-item">
        <Ruler size={12} className="status-icon" />
        <span style={{ color: "var(--accent)" }}>
          Units: {unit.toUpperCase()}
        </span>
      </div>

      {selection && (
        <>
          <div className="status-sep">|</div>
          <div className="status-item">
            <Square size={12} className="status-icon" />
            <span>Length: {formatDimension(wallLen, unit)}</span>
          </div>
        </>
      )}

      <div className="status-sep">|</div>
      {/* <div className="status-item">
                <ShieldCheck size={12} className="status-icon success" />
                <span>Production Mode</span>
            </div> */}

      <div className="status-sep">|</div>

      <div className="status-item">
        <Activity size={12} className="status-icon" />
        <span>{viewMode.toUpperCase()} Engine Active</span>
        <div className="status-sep"> - </div>

        {viewMode === "3d" && (
          <span>{interactionMode3D.toUpperCase()} Mode</span>
        )}
        {viewMode === "2d" && <span>{editor2DMode.toUpperCase()} Mode</span>}
      </div>

      <div className="status-sep">|</div>

      <div className="status-item">
        <Database size={12} className="status-icon" />
        <span>Layer: {activeLayer.name}</span>
      </div>

      <div className="status-sep">|</div>

      <div className="status-item">
        <TotalAreaDisplay labelOnly />
      </div>

      <div className="status-sep">|</div>
      <div className="status-item">
        <div>
          Camera Pos: {formatDimension(Math.round(camPos[0] * 1000), unit)},{" "}
          {formatDimension(Math.round(camPos[1] * 1000), unit)}, {formatDimension(Math.round(camPos[2] * 1000), unit)}
        </div>
        ,{" "}
        <div>
          Camera Trg: {formatDimension(Math.round(camTarget[0] * 1000), unit)},{" "}
          {formatDimension(Math.round(camTarget[1] * 1000), unit)}, {formatDimension(Math.round(camTarget[2] * 1000), unit)}
        </div>
      </div>

      <div style={{ marginLeft: "auto" }} className="status-item">
        <span>V : {EDITORAPPVERSION}</span>
      </div>
    </footer>
  );
};
