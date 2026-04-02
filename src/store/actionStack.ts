/**
 * Unified Action Stack — tracks the order of scene vs overlay (grid/dimension) actions
 * so that a single Undo/Redo button always undoes/redoes the most recent action,
 * regardless of whether it was a scene mutation or an overlay tool mutation.
 */

export type ActionType = 'scene' | 'overlay';

const undoStack: ActionType[] = [];
const redoStack: ActionType[] = [];
const MAX_STACK = 100;

/**
 * Guard flag — suppresses only 'scene' pushes while an undo/redo is in progress
 * so that the scene store subscription doesn't accidentally re-push 'scene'
 * when redo() increases past.length. Overlay pushes are never suppressed.
 */
let suppressScene = false;

/** Record a new action. Clears the redo stack. */
export function pushAction(type: ActionType) {
    // Only suppress scene pushes during undo/redo, never overlay
    if (type === 'scene' && suppressScene) return;
    undoStack.push(type);
    if (undoStack.length > MAX_STACK) undoStack.shift();
    redoStack.length = 0;
}

/** Pop the most recent action for undo. Returns which stack to undo, or null if empty. */
export function popUndo(): ActionType | null {
    const action = undoStack.pop();
    if (action) redoStack.push(action);
    return action ?? null;
}

/** Pop the most recent undone action for redo. Returns which stack to redo, or null if empty. */
export function popRedo(): ActionType | null {
    const action = redoStack.pop();
    if (action) undoStack.push(action);
    return action ?? null;
}

/** Suppress scene pushAction calls (use during undo/redo execution) */
export function suppressScenePush() { suppressScene = true; }

/** Resume scene pushAction calls */
export function unsuppressScenePush() { suppressScene = false; }
