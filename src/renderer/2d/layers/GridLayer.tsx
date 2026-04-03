import { Graphics } from 'pixi.js';

interface GridOptions {
    width: number;
    height: number;
    gridSize: number;
    panX: number;
    panY: number;
    zoom: number;
    theme: 'dark' | 'light';
}

/**
 * Draws the background grid onto a PixiJS Graphics object.
 * Call this imperatively whenever pan/zoom/size/theme changes.
 */
export function drawGrid(gfx: Graphics, opts: GridOptions): void {
    const { width, height, gridSize, panX, panY, zoom, theme } = opts;
    gfx.clear();

    const startX = Math.floor(-panX / zoom / gridSize) * gridSize;
    const startY = Math.floor(-panY / zoom / gridSize) * gridSize;
    const endX = startX + width / zoom + gridSize;
    const endY = startY + height / zoom + gridSize;

    const majorAlpha = theme === 'dark' ? 0.10 : 0.50;   // adjust light theme alpha
    const minorAlpha = theme === 'dark' ? 0.04 : 0.35;   // adjust light theme alpha
    const majorColor = theme === 'dark' ? 0x00d4ff : 0xffffff; // change hex for light theme
    const minorColor = theme === 'dark' ? 0x00d4ff : 0xffffff; // change hex for light theme

    const majW = 0.8 / zoom;
    const minW = 0.5 / zoom;

    for (let x = startX; x <= endX; x += gridSize) {
        const major = x % (gridSize * 5) === 0;
        gfx
            .moveTo(x, startY)
            .lineTo(x, endY)
            .stroke({
                color: major ? majorColor : minorColor,
                alpha: major ? majorAlpha : minorAlpha,
                width: major ? majW : minW,
            });
    }

    for (let y = startY; y <= endY; y += gridSize) {
        const major = y % (gridSize * 5) === 0;
        gfx
            .moveTo(startX, y)
            .lineTo(endX, y)
            .stroke({
                color: major ? majorColor : minorColor,
                alpha: major ? majorAlpha : minorAlpha,
                width: major ? majW : minW,
            });
    }
}
