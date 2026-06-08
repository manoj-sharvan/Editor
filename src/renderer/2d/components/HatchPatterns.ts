import { Texture, Matrix } from 'pixi.js';

const textureCache = new Map<string, Texture>();
const RESOLUTION_FACTOR = 4;

// Create a tileable canvas for a hatch pattern
function createHatchCanvas(materialType: string, hatchMode: 'plan' | 'section'): HTMLCanvasElement | OffscreenCanvas | null {
    if (materialType === 'earth' && hatchMode === 'plan') {
        return null;
    }

    const S = 64; // Size of the tile
    const canvas = typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(S * RESOLUTION_FACTOR, S * RESOLUTION_FACTOR)
        : document.createElement('canvas');
    
    canvas.width = S * RESOLUTION_FACTOR;
    canvas.height = S * RESOLUTION_FACTOR;
    const ctx = canvas.getContext('2d') as any;
    
    // Transparent background so the wall/area base fill color shows through!
    ctx.clearRect(0, 0, S * RESOLUTION_FACTOR, S * RESOLUTION_FACTOR);
    ctx.scale(RESOLUTION_FACTOR, RESOLUTION_FACTOR);
    
    // Set styles
    ctx.strokeStyle = '#555555';
    ctx.fillStyle = '#555555';
    ctx.lineWidth = 1;
    
    switch (materialType) {
        case 'brickwork':
            ctx.lineWidth = 0.8;
            for (let i = -S; i < S * 2; i += 16) {
                ctx.beginPath();
                ctx.moveTo(i, S);
                ctx.lineTo(i + S, 0);
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(i + 4, S);
                ctx.lineTo(i + 4 + S, 0);
                ctx.stroke();
            }
            break;
            
        case 'pcc':
            // PCC: clusters of dots (no crosses)
            const centers = [
                { x: 16, y: 16 },
                { x: 48, y: 16 },
                { x: 32, y: 32 },
                { x: 16, y: 48 },
                { x: 48, y: 48 }
            ];
            const offsets = [
                { dx: 0, dy: 0 },
                { dx: -3, dy: -2 },
                { dx: 3, dy: -1 },
                { dx: -1, dy: 3 },
                { dx: 2, dy: 2 }
            ];
            centers.forEach(c => {
                offsets.forEach(o => {
                    ctx.beginPath();
                    ctx.arc(c.x + o.dx, c.y + o.dy, 0.8, 0, Math.PI * 2);
                    ctx.fill();
                });
            });
            const singleDots = [
                { x: 32, y: 8 },
                { x: 8, y: 32 },
                { x: 56, y: 32 },
                { x: 32, y: 56 }
            ];
            singleDots.forEach(p => {
                ctx.beginPath();
                ctx.arc(p.x, p.y, 0.8, 0, Math.PI * 2);
                ctx.fill();
            });
            break;
            
        case 'rcc':
        case 'hcc':
            // RCC/HCC: Only triangle shapes (no dots)
            const triangles = [
                [ { x: 28, y: 9 }, { x: 31, y: 15 }, { x: 25, y: 15 } ],
                [ { x: 12, y: 31 }, { x: 15, y: 25 }, { x: 9, y: 25 } ],
                [ { x: 50, y: 23 }, { x: 47, y: 17 }, { x: 53, y: 19 } ],
                [ { x: 17, y: 51 }, { x: 23, y: 47 }, { x: 21, y: 53 } ],
                [ { x: 48, y: 43 }, { x: 42, y: 46 }, { x: 44, y: 40 } ]
            ];
            triangles.forEach(t => {
                ctx.beginPath();
                ctx.moveTo(t[0].x, t[0].y);
                ctx.lineTo(t[1].x, t[1].y);
                ctx.lineTo(t[2].x, t[2].y);
                ctx.closePath();
                ctx.stroke();
            });
            break;
            
        case 'gravel': {
            // Small packed irregular pebbles
            const pebbles = [
                { x: 8, y: 12, rx: 7, ry: 5, rot: 0.3 },
                { x: 22, y: 10, rx: 5, ry: 4, rot: -0.2 },
                { x: 36, y: 15, rx: 8, ry: 5, rot: 0.8 },
                { x: 52, y: 11, rx: 6, ry: 4, rot: -0.6 },
                { x: 14, y: 26, rx: 7, ry: 6, rot: 1.2 },
                { x: 30, y: 28, rx: 8, ry: 6, rot: -0.4 },
                { x: 48, y: 25, rx: 9, ry: 5, rot: 0.2 },
                { x: 60, y: 22, rx: 5, ry: 4, rot: 1.0 },
                { x: 10, y: 42, rx: 6, ry: 4, rot: -0.9 },
                { x: 24, y: 45, rx: 8, ry: 5, rot: 0.5 },
                { x: 40, y: 42, rx: 7, ry: 6, rot: -1.1 },
                { x: 56, y: 40, rx: 6, ry: 4, rot: 0.4 },
                { x: 16, y: 56, rx: 7, ry: 5, rot: -0.3 },
                { x: 34, y: 58, rx: 8, ry: 6, rot: 0.9 },
                { x: 48, y: 55, rx: 6, ry: 5, rot: -0.8 },
                { x: 62, y: 54, rx: 5, ry: 4, rot: 0.1 },
                // Fill-in small pebbles for denser gravel texture:
                { x: 28, y: 18, rx: 3.5, ry: 2.5, rot: -0.5 },
                { x: 44, y: 8, rx: 3, ry: 2, rot: 0.4 },
                { x: 18, y: 6, rx: 3, ry: 2, rot: 1.1 },
                { x: 4, y: 20, rx: 3.5, ry: 2.5, rot: -1.0 },
                { x: 6, y: 50, rx: 3, ry: 2, rot: 0.2 },
                { x: 20, y: 36, rx: 3, ry: 2, rot: -0.7 },
                { x: 40, y: 32, rx: 3.5, ry: 2.5, rot: 0.6 },
                { x: 54, y: 52, rx: 3, ry: 2, rot: 1.4 },
                { x: 44, y: 48, rx: 3.5, ry: 2.5, rot: -0.3 },
                { x: 2, y: 60, rx: 3, ry: 2, rot: 0.8 },
                { x: 58, y: 60, rx: 3, ry: 2, rot: -0.4 }
            ];
            
            pebbles.forEach(p => {
                const drawPath = (ox: number, oy: number) => {
                    ctx.beginPath();
                    ctx.ellipse(p.x + ox, p.y + oy, p.rx, p.ry, p.rot, 0, Math.PI * 2);
                    ctx.stroke();
                };

                drawPath(0, 0);

                // Wrap borders
                const maxR = Math.max(p.rx, p.ry);
                const wrapX = [0];
                const wrapY = [0];
                if (p.x - maxR < 0) wrapX.push(S);
                if (p.x + maxR > S) wrapX.push(-S);
                if (p.y - maxR < 0) wrapY.push(S);
                if (p.y + maxR > S) wrapY.push(-S);

                for (const dx of wrapX) {
                    for (const dy of wrapY) {
                        if (dx === 0 && dy === 0) continue;
                        drawPath(dx, dy);
                    }
                }
            });
            break;
        }
            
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
            // Alternating solid and dashed diagonal lines
            for (let i = -S; i < S * 2; i += 16) {
                // Solid line
                ctx.beginPath();
                ctx.moveTo(i, S);
                ctx.lineTo(i + S, 0);
                ctx.stroke();

                // Dashed line
                ctx.setLineDash([4, 4]);
                ctx.beginPath();
                ctx.moveTo(i + 8, S);
                ctx.lineTo(i + 8 + S, 0);
                ctx.stroke();
                ctx.setLineDash([]);
            }
            break;
            
        case 'insulation': {
            // Traditional AutoCAD Batt Insulation: Tall, vertically dominant loops with teardrop bulbs
            ctx.lineWidth = 1.2;
            
            const N = 3; // 3 loops per row for narrow, vertical appearance
            const v = S / (N * Math.PI * 2); // Horizontal advance per radian
            const A = v * 3.8; // High overlap ratio to make loops touch horizontally
            const yAmp = S / 2; // Loop height = S (spans full height, eliminating top/bottom gaps)
            const centerY = S / 2;
            
            const drawInsulationPath = (offsetX: number) => {
                ctx.beginPath();
                // Use extended range to ensure seamless horizontal tiling of the loops
                for (let t = -Math.PI * 2; t <= (N * Math.PI * 2) + Math.PI * 2; t += 0.02) {
                    const x = (v * t) - A * Math.sin(2 * t) + offsetX;
                    const y = centerY - yAmp * Math.cos(t);
                    if (t === -Math.PI * 2) {
                        ctx.moveTo(x, y);
                    } else {
                        ctx.lineTo(x, y);
                    }
                }
                ctx.stroke();
            };

            // Single centered row per tile leaves clean gaps between vertical repeats when tiled
            drawInsulationPath(0);
            drawInsulationPath(-S);
            drawInsulationPath(S);
            
            break;
        }
            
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
            
        
     case 'wood': {
            const W = S * RESOLUTION_FACTOR;
            const H = S * RESOLUTION_FACTOR;
            // ImageData is transparent by default
            const imgData = ctx.createImageData(W, H);
            const data = imgData.data;

            // Parameters for the wood grain knot
            const u0 = 0.35;
            const v0 = 0.95;
            const alpha = -0.35; // Strength of the knot bump
            const beta = 14.0;   // Tightness of the knot bump
            const gamma = 4.0;   // Horizontal elongation factor

            // Non-uniformly spaced contour levels to vary line spacing by 10-30%
            const levels = [0.08, 0.22, 0.35, 0.47, 0.60, 0.73, 0.85, 0.95];

            const G = (u: number, v: number): number => {
                const uWrapped = ((u % 1) + 1) % 1;
                const vWrapped = ((v % 1) + 1) % 1;
                
                // Bump (knot)
                const du = uWrapped - u0;
                const dv = vWrapped - v0;
                
                // Periodic distance on torus
                const sin_u = Math.sin(Math.PI * du);
                const sin_v = Math.sin(Math.PI * dv);
                const d2 = sin_u * sin_u + gamma * sin_v * sin_v;
                const bump = Math.exp(-beta * d2);
                
                // Horizontal wave
                const wave = 0.08 * Math.sin(Math.PI * 2 * uWrapped + 1.5);
                
                // Noise components
                const noise = 0.04 * Math.sin(Math.PI * 2 * uWrapped + 0.5) +
                              0.03 * Math.sin(Math.PI * 2 * (vWrapped - uWrapped) + 1.2) +
                              0.015 * Math.sin(Math.PI * 4 * uWrapped - Math.PI * 2 * vWrapped + 0.8);
                              
                return v + alpha * bump + wave + noise;
            };

            const R0 = 0.6;
            const R1 = 1.3;

            for (let py = 0; py < H; py++) {
                for (let px = 0; px < W; px++) {
                    const u = px / W;
                    const v = py / H;
                    
                    const g = G(u, v);
                    
                    // Gradient calculation using forward differences
                    const u_next = (px + 1) / W;
                    const v_next = (py + 1) / H;
                    
                    const g_x = G(u_next, v);
                    const g_y = G(u, v_next);
                    
                    const dx = g_x - g;
                    let dy = g_y - g;
                    if (py === H - 1) {
                        dy = (G(u, 0) + 1) - g;
                    }
                    
                    const grad = Math.sqrt(dx * dx + dy * dy);
                    
                    let min_d = Infinity;
                    for (let i = 0; i < levels.length; i++) {
                        const C_k = levels[i];
                        const diff = Math.abs(((g - C_k + 0.5) % 1 + 1) % 1 - 0.5);
                        const d = grad > 0.0001 ? diff / grad : Infinity;
                        if (d < min_d) {
                            min_d = d;
                        }
                    }
                    
                    let opacity = 0;
                    if (min_d <= R0) {
                        opacity = 1.0;
                    } else if (min_d < R1) {
                        opacity = 1.0 - (min_d - R0) / (R1 - R0);
                    }
                    
                    if (opacity > 0) {
                        const index = (py * W + px) * 4;
                        data[index] = 85;     // R (#555555)
                        data[index+1] = 85;   // G
                        data[index+2] = 85;   // B
                        data[index+3] = Math.round(opacity * 255); // Alpha
                    }
                }
            }
            
            ctx.putImageData(imgData, 0, 0);
            break;
        }
        case 'ply_engineered_wood': {
            // Plywood / Engineered Wood section pattern: alternating diagonal bands divided by horizontal lines
            ctx.lineWidth = 0.8;
            const layerH = 16;
            const stepX = 8;
            
            // 1. Draw horizontal dividers
            ctx.beginPath();
            for (let y = 0; y <= S; y += layerH) {
                ctx.moveTo(0, y);
                ctx.lineTo(S, y);
            }
            ctx.stroke();

            // 2. Draw alternating diagonals in each layer
            ctx.beginPath();
            for (let layer = 0; layer < 4; layer++) {
                const yStart = layer * layerH;
                const yEnd = yStart + layerH;
                const rightSlant = (layer % 2 === 0); // Alternate direction

                for (let x = -layerH; x < S + layerH; x += stepX) {
                    if (rightSlant) {
                        ctx.moveTo(x, yStart);
                        ctx.lineTo(x + layerH, yEnd);
                    } else {
                        ctx.moveTo(x + layerH, yStart);
                        ctx.lineTo(x, yEnd);
                    }
                }
            }
            ctx.stroke();
            break;
        }
            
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

// Resolve repeating hatch matrix for PixiJS fill (zoom-aware)
export function getHatchMatrix(materialType: string, hatchMode: 'plan' | 'section', zoom?: number): Matrix {
    const matrix = new Matrix();
    if (hatchMode) {
        // intentionally empty to satisfy compiler unused parameter check
    }

    let baseScale: number;
    switch (materialType) {
        case 'brickwork':
            baseScale = 0.15;
            break;
        case 'glass':
            baseScale = 0.12;
            break;
        case 'stone':
            baseScale = 0.15;
            break;
        case 'insulation':
            baseScale = 0.06;
            break;
        case 'rigid_insulation':
            baseScale = 0.12;
            break;
        case 'wood':
            baseScale = 0.08;
            break;
        case 'ply_engineered_wood':
            baseScale = 0.10;
            break;
        case 'sand':
            baseScale = 0.08;
            break;
        case 'earth':
            baseScale = 0.12;
            break;
        default:
            baseScale = 0.15;
    }

    // Zoom compensation: scale pattern inversely with zoom so it keeps
    // a consistent screen-space density.  Clamp to avoid extreme blow-up
    // (zoomed way out) or microscopic tiling (zoomed way in).
    const MIN_ZOOM = 0.01;
    const MAX_ZOOM = 2.0;
    const REF_ZOOM = 0.08;  // reference zoom where baseScale looks ideal
    const effectiveZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom ?? REF_ZOOM));
    const zoomScale = REF_ZOOM / effectiveZoom;

    matrix.scale(baseScale * zoomScale, baseScale * zoomScale);
    matrix.scale(1 / RESOLUTION_FACTOR, 1 / RESOLUTION_FACTOR);
    return matrix;
}
