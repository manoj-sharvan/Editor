import { Texture, Matrix } from 'pixi.js';

const textureCache = new Map<string, Texture>();

// Create a tileable canvas for a hatch pattern
function createHatchCanvas(materialType: string, hatchMode: 'plan' | 'section'): HTMLCanvasElement | OffscreenCanvas | null {
    if (materialType === 'earth' && hatchMode === 'plan') {
        return null;
    }

    const S = 64; // Size of the tile
    const canvas = typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(S, S)
        : document.createElement('canvas');
    
    canvas.width = S;
    canvas.height = S;
    const ctx = canvas.getContext('2d') as any;
    
    // Transparent background so the wall/area base fill color shows through!
    ctx.clearRect(0, 0, S, S);
    
    // Set styles
    ctx.strokeStyle = '#555555';
    ctx.fillStyle = '#555555';
    ctx.lineWidth = 1;
    
    switch (materialType) {
        case 'brickwork':
            ctx.lineWidth = 0.8;
            for (let i = -S; i < S * 2; i += 8) {
                ctx.beginPath();
                ctx.moveTo(i, 0);
                ctx.lineTo(i + S, S);
                ctx.stroke();
            }
            break;
            
        case 'pcc':
            // PCC: dots and crosses
            // Dots
            const pccDots = [
                { x: 10, y: 15 }, { x: 30, y: 45 }, { x: 50, y: 20 },
                { x: 40, y: 10 }, { x: 15, y: 55 }, { x: 55, y: 50 }
            ];
            pccDots.forEach(p => {
                ctx.beginPath();
                ctx.arc(p.x, p.y, 1, 0, Math.PI * 2);
                ctx.fill();
            });
            // Crosses
            const pccCrosses = [
                { x: 20, y: 30 }, { x: 45, y: 35 }, { x: 10, y: 5 }
            ];
            pccCrosses.forEach(c => {
                ctx.beginPath();
                ctx.moveTo(c.x - 2, c.y); ctx.lineTo(c.x + 2, c.y);
                ctx.moveTo(c.x, c.y - 2); ctx.lineTo(c.x, c.y + 2);
                ctx.stroke();
            });
            break;
            
        case 'rcc':
        case 'hcc':
            // RCC: PCC plus small triangle outlines
            const rccDots = [
                { x: 10, y: 15 }, { x: 30, y: 45 }, { x: 50, y: 20 },
                { x: 40, y: 10 }, { x: 15, y: 55 }, { x: 55, y: 50 }
            ];
            rccDots.forEach(p => {
                ctx.beginPath();
                ctx.arc(p.x, p.y, 1, 0, Math.PI * 2);
                ctx.fill();
            });
            const rccCrosses = [
                { x: 20, y: 30 }, { x: 45, y: 35 }, { x: 10, y: 5 }
            ];
            rccCrosses.forEach(c => {
                ctx.beginPath();
                ctx.moveTo(c.x - 2, c.y); ctx.lineTo(c.x + 2, c.y);
                ctx.moveTo(c.x, c.y - 2); ctx.lineTo(c.x, c.y + 2);
                ctx.stroke();
            });
            // Triangles:
            const triangles = [
                { x: 25, y: 15 }, { x: 50, y: 40 }, { x: 12, y: 48 }
            ];
            triangles.forEach(t => {
                ctx.beginPath();
                ctx.moveTo(t.x, t.y - 3);
                ctx.lineTo(t.x + 3, t.y + 3);
                ctx.lineTo(t.x - 3, t.y + 3);
                ctx.closePath();
                ctx.stroke();
            });
            break;
            
        case 'gravel':
            // Small packed circles/pebbles
            const circles = [
                { x: 16, y: 16, r: 6 }, { x: 48, y: 16, r: 5 }, { x: 16, y: 48, r: 7 }, { x: 48, y: 48, r: 6 },
                { x: 32, y: 32, r: 8 }, { x: 32, y: 8, r: 5 }, { x: 32, y: 56, r: 6 }, { x: 8, y: 32, r: 5 },
                { x: 56, y: 32, r: 5 }
            ];
            circles.forEach(c => {
                ctx.beginPath();
                ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
                ctx.stroke();
                
                // Wrap borders
                const wrapX = [0];
                const wrapY = [0];
                if (c.x - c.r < 0) wrapX.push(S);
                if (c.x + c.r > S) wrapX.push(-S);
                if (c.y - c.r < 0) wrapY.push(S);
                if (c.y + c.r > S) wrapY.push(-S);
                
                for (const dx of wrapX) {
                    for (const dy of wrapY) {
                        if (dx === 0 && dy === 0) continue;
                        ctx.beginPath();
                        ctx.arc(c.x + dx, c.y + dy, c.r, 0, Math.PI * 2);
                        ctx.stroke();
                    }
                }
            });
            break;
            
        case 'earth':
            // Weave pattern is only active for Earth in Section view
            if (hatchMode === 'section') {
                const h = S / 2;
                const drawHGroup = (ox: number, oy: number) => {
                    const steps = [8, 16, 24];
                    steps.forEach(y => {
                        ctx.beginPath();
                        ctx.moveTo(ox + 4, oy + y);
                        ctx.lineTo(ox + h - 4, oy + y);
                        ctx.stroke();
                    });
                };
                const drawVGroup = (ox: number, oy: number) => {
                    const steps = [8, 16, 24];
                    steps.forEach(x => {
                        ctx.beginPath();
                        ctx.moveTo(ox + x, oy + 4);
                        ctx.lineTo(ox + x, oy + h - 4);
                        ctx.stroke();
                    });
                };
                drawHGroup(0, 0);
                drawVGroup(h, 0);
                drawVGroup(0, h);
                drawHGroup(h, h);
            }
            break;
            
        case 'glass':
            // Thin horizontal parallel lines
            const glassSpacing = 8;
            for (let y = 0; y < S; y += glassSpacing) {
                ctx.beginPath();
                ctx.moveTo(0, y);
                ctx.lineTo(S, y);
                ctx.stroke();
            }
            break;
            
        case 'stone':
            // Alternating dashed diagonal lines
            ctx.setLineDash([4, 4]);
            for (let i = -S; i < S * 2; i += 16) {
                ctx.beginPath();
                ctx.moveTo(i, 0);
                ctx.lineTo(i + S, S);
                ctx.stroke();
            }
            ctx.setLineDash([]);
            break;
            
        case 'insulation':
            // Loop/wavy pattern
            const spacingX = 16;
            const rows = [S / 4, 3 * S / 4];
            for (const y of rows) {
                for (let x = -16; x < S + 16; x += spacingX) {
                    ctx.beginPath();
                    ctx.arc(x, y, 10, -Math.PI / 4, 5 * Math.PI / 4);
                    ctx.stroke();
                }
            }
            break;
            
        case 'rigid_insulation':
            // Grid lines
            const gridSpacing = 16;
            for (let x = 0; x < S; x += gridSpacing) {
                ctx.beginPath();
                ctx.moveTo(x, 0); ctx.lineTo(x, S);
                ctx.stroke();
            }
            for (let y = 0; y < S; y += gridSpacing) {
                ctx.beginPath();
                ctx.moveTo(0, y); ctx.lineTo(S, y);
                ctx.stroke();
            }
            break;
            
        case 'wood':
            ctx.lineWidth = 0.8;
            for (let offsetY = 4; offsetY < S; offsetY += 5) {
                ctx.beginPath();
                for (let x = 0; x <= S; x += 2) {
                    const y = offsetY + Math.sin(x * 0.12) * 3 + Math.cos(x * 0.08) * 2;
                    if (x === 0) {
                        ctx.moveTo(x, y);
                    } else {
                        ctx.lineTo(x, y);
                    }
                }
                ctx.stroke();
            }
            break;
            
        case 'ply_engineered_wood':
            // Zig-zag / double diagonal lines
            const plyW = 16;
            for (let y = -S; y < S * 2; y += plyW) {
                ctx.beginPath();
                ctx.moveTo(0, y);
                ctx.lineTo(S / 2, y + plyW / 2);
                ctx.lineTo(S, y);
                ctx.stroke();
                
                ctx.beginPath();
                ctx.moveTo(0, y + plyW / 2);
                ctx.lineTo(S / 2, y + plyW);
                ctx.lineTo(S, y + plyW / 2);
                ctx.stroke();
            }
            break;
            
        case 'sand':
            // Fine dense dot pattern with consistent seed
            let seed = 42;
            const pseudoRandom = () => {
                const x = Math.sin(seed++) * 10000;
                return x - Math.floor(x);
            };
            for (let i = 0; i < 200; i++) {
                const x = pseudoRandom() * S;
                const y = pseudoRandom() * S;
                ctx.fillRect(x, y, 1, 1);
            }
            break;
            
        default:
            break;
    }
    
    return canvas;
}

// Retrieve or build the hatch texture
export function getHatchTexture(materialType: string, hatchMode: 'plan' | 'section'): Texture | null {
    if (materialType === 'solid_hatch') return null; // Use standard solid fill color
    if (materialType === 'earth' && hatchMode === 'plan') return null; // Earth has no plan hatch
    
    const cacheKey = `${materialType}_${hatchMode}`;
    const cached = textureCache.get(cacheKey);
    if (cached) return cached;
    
    const canvas = createHatchCanvas(materialType, hatchMode);
    if (!canvas) return null;
    
    // Safety check for Web Workers vs Main Thread to convert Canvas to ImageBitmap
    const texture = ('transferToImageBitmap' in canvas)
        ? Texture.from((canvas as OffscreenCanvas).transferToImageBitmap())
        : Texture.from(canvas as HTMLCanvasElement);
        
    textureCache.set(cacheKey, texture);
    return texture;
}

// Resolve repeating hatch matrix for PixiJS fill
export function getHatchMatrix(materialType: string, hatchMode: 'plan' | 'section'): Matrix {
    const matrix = new Matrix();
    if (hatchMode) {
        // intentionally empty to satisfy compiler unused parameter check
    }

    switch (materialType) {
        case 'brickwork':
            matrix.scale(0.15, 0.15);
            break;
        case 'glass':
            matrix.scale(0.12, 0.12);
            break;
        case 'stone':
            matrix.scale(0.15, 0.15);
            break;
        case 'insulation':
            matrix.scale(0.18, 0.18);
            break;
        case 'rigid_insulation':
            matrix.scale(0.12, 0.12);
            break;
        case 'wood':
            matrix.scale(0.08, 0.08);
            break;
        case 'ply_engineered_wood':
            matrix.scale(0.10, 0.10);
            break;
        case 'sand':
            matrix.scale(0.08, 0.08);
            break;
        case 'earth':
            matrix.scale(0.12, 0.12);
            break;
        default:
            matrix.scale(0.15, 0.15);
    }

    return matrix;
}
