/**
 * Module-level singleton to share the 2D editor worker reference
 * between Editor2D (which creates the worker) and CameraStudioOverlay
 * (which needs to post DOM_EVENT messages for pan/zoom).
 */
let _worker: Worker | null = null;

export function setEditor2DWorker(w: Worker | null) { _worker = w; }
export function getEditor2DWorker(): Worker | null { return _worker; }
