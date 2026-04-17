/**
 * useInteractionHandlers.ts
 * ---------------------------------------------------------------------------
 * Handles camera-path authoring interactions on the 2D canvas.
 *
 * The hook owns a small draft state machine (refs, not React state, to avoid
 * re-renders during rapid mouse moves):
 *
 *   STRAIGHT: click1 -> start, click2 -> end -> commit lens
 *   CURVED:   click1 -> start, click2 -> end, click3 -> control point -> commit
 *   VERTICAL: single click -> commit vertical lens at point
 *   null:     select mode — clicking on an existing handle/path selects it
 *
 * After a lens is committed it is added via useLensManagement.addLens() so
 * the uiStore stays in sync.
 */

import { useRef, useCallback } from 'react';
import { useUIStore } from '../../../store/uiStore';
import { RenderWorkerManager } from '../../../renderer/3d/core/RenderWorkerManager';
import type {
  Point2D,
  Lens,
  StraightLens,
  CurvedLens,
  VerticalLens,
} from '../types/cameraTypes';
import {
  DEFAULT_FOV,
  EYE_HEIGHT,
  DEFAULT_LENS_DURATION,
  CANVAS_TO_WORLD_SCALE,
} from '../utils/cameraConstants';
import { generateCurvedControlPoint, isPointInsideAnyRoom } from '../utils/cameraPathUtils';
import { useSceneStore } from '../../../store/sceneStore';
import { useNotificationStore } from '../../../store/notificationStore';
import type { LensManagementActions } from './useLensManagement';

// ── Draft state (local, not in store) ─────────────────────────────────────

interface DraftState {
  stage: number; // 0 = awaiting first click, 1 = awaiting second, 2 = awaiting third
  start: Point2D | null;
  end: Point2D | null;
  midPoint: Point2D | null; // control point for curved, or preview
}

const INITIAL_DRAFT: DraftState = {
  stage: 0,
  start: null,
  end: null,
  midPoint: null,
};

// ── ID generator ──────────────────────────────────────────────────────────

let _nextLensId = 1;
function generateLensId(): string {
  return `lens_${Date.now()}_${_nextLensId++}`;
}

// ── Hook ────────────────────────────────────────────────────────────────────

export interface InteractionHandlerActions {
  handleCanvasClick: (worldX: number, worldY: number) => void;
  handleCanvasHover: (worldX: number, worldY: number) => void;
  handleCancel: () => void;
}

export function useInteractionHandlers(
  lensManagement: LensManagementActions,
): InteractionHandlerActions {
  const draftRef = useRef<DraftState>({ ...INITIAL_DRAFT });

  // ── Reset draft ───────────────────────────────────────────────────────

  const resetDraft = useCallback(() => {
    draftRef.current = { ...INITIAL_DRAFT };
  }, []);

  // ── Notify the 2D worker about path preview changes ───────────────────
  // Writes draft state to uiStore. The Editor2D sync subscription picks it
  // up and forwards it to the 2D worker as part of CAMERA_PATH_UPDATE.
  // Also sends camera state to the 3D worker for the live preview.

  const sendDraftToCanvas = useCallback(
    (draft: DraftState, authoringMode: string | null) => {
      const points: Point2D[] = [];
      if (draft.start) points.push(draft.start);
      if (draft.end) points.push(draft.end);
      if (draft.midPoint) points.push(draft.midPoint);

      useUIStore.getState().setCameraStudioDraft(
        points,
        authoringMode as any,
      );

      // Drive the 3D live preview when the camera position is known
      if (draft.start) {
        const camX = draft.start.x * CANVAS_TO_WORLD_SCALE;
        const camZ = draft.start.y * CANVAS_TO_WORLD_SCALE;
        const camY = EYE_HEIGHT;

        // Look direction: toward the hover/end point, or forward if no target yet
        let lookX = camX;
        let lookZ = camZ + 1; // default: look forward
        const target = draft.end || draft.midPoint;
        if (target) {
          lookX = target.x * CANVAS_TO_WORLD_SCALE;
          lookZ = target.y * CANVAS_TO_WORLD_SCALE;
        }

        RenderWorkerManager.updateCameraStudioState({
          position: [camX, camY, camZ],
          lookAt: [lookX, camY, lookZ],
          fov: DEFAULT_FOV,
        });
      }
    },
    [],
  );

  // ── Commit a finished lens ────────────────────────────────────────────

  const commitStraightLens = useCallback(
    (start: Point2D, end: Point2D) => {
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const rotation = (Math.atan2(dy, dx) * 180) / Math.PI;

      const lens: StraightLens = {
        type: 'STRAIGHT',
        id: generateLensId(),
        path: { start, end },
        duration: DEFAULT_LENS_DURATION,
        fov: DEFAULT_FOV,
        startHeight: EYE_HEIGHT,
        endHeight: EYE_HEIGHT,
        rotation,
        pitch: 0,
      };
      lensManagement.addLens(lens); // auto-selects the new lens
      resetDraft();

      // Clear authoring mode so user enters Select mode after drawing
      useUIStore.getState().setCameraStudioAuthoringMode(null);

      // Clear draft from 2D worker
      useUIStore.getState().setCameraStudioDraft([], null);

      // Drive 3D preview to the start of the newly committed lens
      const camX = start.x * CANVAS_TO_WORLD_SCALE;
      const camZ = start.y * CANVAS_TO_WORLD_SCALE;
      const rad = (rotation * Math.PI) / 180;
      RenderWorkerManager.updateCameraStudioState({
        position: [camX, EYE_HEIGHT, camZ],
        lookAt: [camX + Math.cos(rad), EYE_HEIGHT, camZ + Math.sin(rad)],
        fov: DEFAULT_FOV,
      });
    },
    [lensManagement, resetDraft],
  );

  const commitCurvedLens = useCallback(
    (start: Point2D, end: Point2D, control: Point2D) => {
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const rotation = (Math.atan2(dy, dx) * 180) / Math.PI;

      const lens: CurvedLens = {
        type: 'CURVED',
        id: generateLensId(),
        path: { start, control, end },
        duration: DEFAULT_LENS_DURATION,
        fov: DEFAULT_FOV,
        startHeight: EYE_HEIGHT,
        endHeight: EYE_HEIGHT,
        rotation,
        pitch: 0,
      };
      lensManagement.addLens(lens);
      resetDraft();

      useUIStore.getState().setCameraStudioAuthoringMode(null);
      useUIStore.getState().setCameraStudioDraft([], null);

      const camX = start.x * CANVAS_TO_WORLD_SCALE;
      const camZ = start.y * CANVAS_TO_WORLD_SCALE;
      const rad = (rotation * Math.PI) / 180;
      RenderWorkerManager.updateCameraStudioState({
        position: [camX, EYE_HEIGHT, camZ],
        lookAt: [camX + Math.cos(rad), EYE_HEIGHT, camZ + Math.sin(rad)],
        fov: DEFAULT_FOV,
      });
    },
    [lensManagement, resetDraft],
  );

  const commitVerticalLens = useCallback(
    (point: Point2D) => {
      const lens: VerticalLens = {
        type: 'VERTICAL',
        id: generateLensId(),
        path: {
          start: point,
          startHeight: EYE_HEIGHT,
          endHeight: EYE_HEIGHT * 3,
        },
        duration: DEFAULT_LENS_DURATION,
        fov: DEFAULT_FOV,
      };
      lensManagement.addLens(lens);
      resetDraft();

      useUIStore.getState().setCameraStudioAuthoringMode(null);
      useUIStore.getState().setCameraStudioDraft([], null);

      const camX = point.x * CANVAS_TO_WORLD_SCALE;
      const camZ = point.y * CANVAS_TO_WORLD_SCALE;
      RenderWorkerManager.updateCameraStudioState({
        position: [camX, EYE_HEIGHT, camZ],
        lookAt: [camX, EYE_HEIGHT, camZ + 1],
        fov: DEFAULT_FOV,
      });
    },
    [lensManagement, resetDraft],
  );

  // ── Hit-test helpers for select mode ──────────────────────────────────

  const hitTestLenses = useCallback(
    (worldX: number, worldY: number): string | null => {
      const { lenses } = useUIStore.getState().cameraStudio;
      const { zoom } = useUIStore.getState();
      const HIT_RADIUS = 20 / zoom; // scale hit radius with zoom

      // Point-to-line-segment distance helper
      const distToSegment = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
        const dx = bx - ax, dy = by - ay;
        const lenSq = dx * dx + dy * dy;
        if (lenSq === 0) return Math.sqrt((px - ax) ** 2 + (py - ay) ** 2);
        let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
        t = Math.max(0, Math.min(1, t));
        const projX = ax + t * dx, projY = ay + t * dy;
        return Math.sqrt((px - projX) ** 2 + (py - projY) ** 2);
      };

      for (const lens of lenses) {
        // Check start handle
        const startPt = lens.path.start;
        if (Math.abs(startPt.x - worldX) < HIT_RADIUS && Math.abs(startPt.y - worldY) < HIT_RADIUS) {
          return lens.id;
        }

        // Check end handle (straight / curved only)
        if (lens.type === 'STRAIGHT' || lens.type === 'CURVED') {
          const endPt = lens.path.end;
          if (Math.abs(endPt.x - worldX) < HIT_RADIUS && Math.abs(endPt.y - worldY) < HIT_RADIUS) {
            return lens.id;
          }
        }

        // Check control handle (curved only)
        if (lens.type === 'CURVED') {
          const ctrlPt = lens.path.control;
          if (Math.abs(ctrlPt.x - worldX) < HIT_RADIUS && Math.abs(ctrlPt.y - worldY) < HIT_RADIUS) {
            return lens.id;
          }
        }

        // Check path line body (not just endpoints)
        if (lens.type === 'STRAIGHT') {
          const d = distToSegment(worldX, worldY, lens.path.start.x, lens.path.start.y, lens.path.end.x, lens.path.end.y);
          if (d < HIT_RADIUS) return lens.id;
        }

        if (lens.type === 'CURVED') {
          // Sample the bezier curve and check distance to each segment
          const { start, control, end } = lens.path;
          const SAMPLES = 20;
          let prevX = start.x, prevY = start.y;
          let hit = false;
          for (let i = 1; i <= SAMPLES; i++) {
            const t = i / SAMPLES;
            const mt = 1 - t;
            const cx = mt * mt * start.x + 2 * mt * t * control.x + t * t * end.x;
            const cy = mt * mt * start.y + 2 * mt * t * control.y + t * t * end.y;
            const d = distToSegment(worldX, worldY, prevX, prevY, cx, cy);
            if (d < HIT_RADIUS) { hit = true; break; }
            prevX = cx; prevY = cy;
          }
          if (hit) return lens.id;
        }

        // Vertical lens: check single point with larger radius
        if (lens.type === 'VERTICAL') {
          const dist = Math.sqrt((startPt.x - worldX) ** 2 + (startPt.y - worldY) ** 2);
          if (dist < HIT_RADIUS * 1.5) return lens.id;
        }
      }

      return null;
    },
    [],
  );

  // ── Main click handler ────────────────────────────────────────────────

  const handleCanvasClick = useCallback(
    (worldX: number, worldY: number) => {
      const { authoringMode } = useUIStore.getState().cameraStudio;
      const point: Point2D = { x: worldX, y: worldY };
      const draft = draftRef.current;

      // ── Room boundary check for authoring modes ──
      // Skip the check for CURVED stage 2 (control point placement) — the
      // control point only shapes the curve and doesn't represent a camera
      // position, so it's fine outside rooms.
      if (authoringMode) {
        const isCurvedControlStage = authoringMode === 'CURVED' && draft.stage === 2;
        if (!isCurvedControlStage) {
          const activeLayer = useSceneStore.getState().activeLayer;
          if (activeLayer) {
            const isInside = isPointInsideAnyRoom(
              point,
              activeLayer.areas as any,
              activeLayer.vertices as any,
            );
            if (!isInside) {
              useNotificationStore.getState().showNotification(
                'You cannot draw outside the room area. Please click within the floor plan.',
                'error',
              );
              return;
            }
          }
        }
      }

      switch (authoringMode) {
        // ── STRAIGHT: two clicks ──────────────────────────────────────
        case 'STRAIGHT': {
          if (draft.stage === 0) {
            draftRef.current = { ...draft, stage: 1, start: point, end: point };
            sendDraftToCanvas(draftRef.current, authoringMode);
          } else if (draft.stage === 1 && draft.start) {
            commitStraightLens(draft.start, point);
          }
          break;
        }

        // ── CURVED: three clicks ──────────────────────────────────────
        case 'CURVED': {
          if (draft.stage === 0) {
            draftRef.current = { ...draft, stage: 1, start: point };
            sendDraftToCanvas(draftRef.current, authoringMode);
          } else if (draft.stage === 1 && draft.start) {
            // Auto-generate a default control point (user can adjust in
            // stage 2 or accept the generated one).
            const autoControl = generateCurvedControlPoint(draft.start, point);
            draftRef.current = {
              ...draft,
              stage: 2,
              end: point,
              midPoint: autoControl,
            };
            sendDraftToCanvas(draftRef.current, authoringMode);
          } else if (draft.stage === 2 && draft.start && draft.end) {
            commitCurvedLens(draft.start, draft.end, point);
          }
          break;
        }

        // ── VERTICAL: single click ────────────────────────────────────
        case 'VERTICAL': {
          commitVerticalLens(point);
          break;
        }

        // ── SELECT mode (null) ────────────────────────────────────────
        default: {
          const hitId = hitTestLenses(worldX, worldY);
          useUIStore.getState().setCameraStudioSelectedLens(hitId);

          // Drive 3D preview to the selected lens's start position
          if (hitId) {
            const { lenses } = useUIStore.getState().cameraStudio;
            const lens = lenses.find((l: Lens) => l.id === hitId);
            if (lens) {
              const startPt = lens.path.start;
              const camX = startPt.x * CANVAS_TO_WORLD_SCALE;
              const camZ = startPt.y * CANVAS_TO_WORLD_SCALE;
              const height = lens.type === 'VERTICAL'
                ? lens.path.startHeight ?? EYE_HEIGHT
                : lens.startHeight ?? EYE_HEIGHT;
              const rotation = ('rotation' in lens && lens.rotation != null)
                ? (lens.rotation * Math.PI) / 180
                : 0;
              RenderWorkerManager.updateCameraStudioState({
                position: [camX, height, camZ],
                lookAt: [camX + Math.cos(rotation), height, camZ + Math.sin(rotation)],
                fov: lens.fov ?? DEFAULT_FOV,
              });
            }
          }
          break;
        }
      }
    },
    [
      commitStraightLens,
      commitCurvedLens,
      commitVerticalLens,
      hitTestLenses,
      sendDraftToCanvas,
    ],
  );

  // ── Hover handler (live preview of draft path) ────────────────────────

  const handleCanvasHover = useCallback(
    (worldX: number, worldY: number) => {
      const { authoringMode } = useUIStore.getState().cameraStudio;
      if (!authoringMode) return; // nothing to preview in select mode

      const draft = draftRef.current;

      // Only update the preview after the first click (start is placed)
      if (draft.stage === 0 || !draft.start) return;

      // Update the end/preview point following the mouse
      if (authoringMode === 'STRAIGHT' || (authoringMode === 'CURVED' && draft.stage === 1)) {
        draftRef.current = {
          ...draft,
          end: { x: worldX, y: worldY },
        };
      } else if (authoringMode === 'CURVED' && draft.stage === 2) {
        draftRef.current = {
          ...draft,
          midPoint: { x: worldX, y: worldY },
        };
      }

      sendDraftToCanvas(draftRef.current, authoringMode);
    },
    [sendDraftToCanvas],
  );

  // ── Cancel current authoring operation ────────────────────────────────

  const handleCancel = useCallback(() => {
    const { authoringMode } = useUIStore.getState().cameraStudio;
    resetDraft();
    sendDraftToCanvas({ ...INITIAL_DRAFT }, authoringMode);
  }, [resetDraft, sendDraftToCanvas]);

  return { handleCanvasClick, handleCanvasHover, handleCancel };
}
