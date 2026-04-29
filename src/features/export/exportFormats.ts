import { jsPDF } from 'jspdf';
import { lt } from '../ui/right-panel/theme';

export type ExportImageFormat = 'png' | 'jpeg' | 'gif';
export interface ExportOptions {
    svgData: string;
    format: ExportImageFormat;
    resolution: number;
    backgroundColor: string;
    fileName: string;
    // Professional Metadata
    projectName?: string;
    floorName?: string;
    totalSqft?: number;
    direction?: number | string;
    floorAreaStats?: { name: string; sqft: number }[];
}

const PAPER_FORMATS: Record<string, { w: number, h: number }> = {
    'A0': { w: 841, h: 1189 },
    'A1': { w: 594, h: 841 },
    'A2': { w: 420, h: 594 },
    'A3': { w: 297, h: 420 },
    'A4': { w: 210, h: 297 },
    'A5': { w: 148, h: 210 },
};

const MAX_CANVAS_DIM = 16384;  // Increased from 8192 for ultra-high resolution
const EXPORT_DPI = 600;         // Increased from 300 for professional print quality
const PX_PER_MM = EXPORT_DPI / 25.4;

const getExportCanvasDimensions = (paperW_mm: number, paperH_mm: number) => {
    let targetW = Math.round(paperW_mm * PX_PER_MM);
    let targetH = Math.round(paperH_mm * PX_PER_MM);
    if (targetW > MAX_CANVAS_DIM) {
        targetH = Math.floor(targetH * (MAX_CANVAS_DIM / targetW));
        targetW = MAX_CANVAS_DIM;
    }
    if (targetH > MAX_CANVAS_DIM) {
        targetW = Math.floor(targetW * (MAX_CANVAS_DIM / targetH));
        targetH = MAX_CANVAS_DIM;
    }
    return { targetW, targetH };
};

//Direction code or angle → rotation degrees
const directionToDeg = (direction?: string | number): number => {
    if (typeof direction === 'number') return direction;
    switch ((direction || 'n').toLowerCase()) {
        case 's': return 180;
        case 'e': return 90;
        case 'w': return 270;
        default: return 0;
    }
};

/** Draws a high-fidelity architectural title-block footer onto a canvas context. */
const drawArchitecturalFooter = (
    ctx: CanvasRenderingContext2D,
    targetH: number,
    footerH: number,
    fontScale: number,
    opts: {
        projectName: string;
        floorName: string;
        direction?: any;
        totalSqft: number;
        floorAreaStats?: { name: string; sqft: number }[];
        logoImg?: HTMLImageElement;
        footerX: number;
        footerW: number;
    }
) => {
    const { projectName, floorName, direction, totalSqft, floorAreaStats: stats, footerX, footerW, logoImg } = opts;
    const footerTop = targetH - footerH - (20 * fontScale);
    const pad = 12 * fontScale;
    const dateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
    const halfH = footerH / 2;

    // --- Outer border ---
    ctx.save();
    ctx.strokeStyle = lt.floorItemText;
    ctx.lineWidth = 1 * fontScale;
    ctx.strokeRect(footerX, footerTop, footerW, footerH);

    const colWidths = [0.14, 0.16, 0.18, 0.24, 0.20, 0.08].map(p => p * footerW);
    const colX: number[] = [];
    colWidths.reduce((acc, w, i) => { colX[i] = acc; return acc + w; }, footerX);

    ctx.strokeStyle = lt.floorItemText;
    ctx.lineWidth = 0.8 * fontScale;
    let xAccum = footerX;
    for (let i = 0; i < colWidths.length - 1; i++) {
        xAccum += colWidths[i];
        ctx.beginPath(); ctx.moveTo(xAccum, footerTop); ctx.lineTo(xAccum, footerTop + footerH); ctx.stroke();
    }

    // --- COL 1: PROJECT ---
    const c1x = colX[0] + pad;
    ctx.fillStyle = lt.labelColor; ctx.font = `600 ${8.5 * fontScale}px Inter, sans-serif`;
    ctx.textBaseline = 'top'; ctx.textAlign = 'left'; ctx.fillText('PROJECT :', c1x, footerTop + pad);
    ctx.fillStyle = lt.floorItemText; ctx.font = `700 ${10.5 * fontScale}px Inter, sans-serif`;
    ctx.fillText((projectName || 'ZLENDO').toUpperCase(), c1x, footerTop + pad + 14 * fontScale);

    if (logoImg) {
        const lh = 25 * fontScale; const lw = lh * (logoImg.width / logoImg.height);
        ctx.drawImage(logoImg, c1x, footerTop + footerH - lh - pad, lw, lh);
    }

    // --- COL 2: DRAWING ---
    const c2x = colX[1] + pad;
    ctx.fillStyle = lt.labelColor; ctx.font = `600 ${8.5 * fontScale}px Inter, sans-serif`;
    ctx.fillText('DRAWING TITLE :', c2x, footerTop + pad);
    ctx.fillStyle = lt.floorItemText; ctx.font = `700 ${11 * fontScale}px Inter, sans-serif`;
    ctx.fillText('FLOOR PLAN', c2x, footerTop + pad + 14 * fontScale);
    ctx.beginPath(); ctx.strokeStyle = lt.border; ctx.lineWidth = 0.6 * fontScale; ctx.moveTo(colX[1] + 2, footerTop + halfH); ctx.lineTo(colX[1] + colWidths[1] - 2, footerTop + halfH); ctx.stroke();
    ctx.fillStyle = lt.labelColor; ctx.fillText('FLOOR NAME :', c2x, footerTop + halfH + pad - 4 * fontScale);
    ctx.fillStyle = '#000000'; ctx.font = `700 ${12 * fontScale}px Inter, sans-serif`;
    ctx.fillText((floorName || 'FLOOR 1').toUpperCase(), c2x, footerTop + halfH + pad + 10 * fontScale);

    // --- COL 3: AREA ---
    const c3x = colX[2] + pad;
    ctx.fillStyle = lt.labelColor; ctx.font = `600 ${8.5 * fontScale}px Inter, sans-serif`;
    ctx.fillText('AREA STATEMENT :', c3x, footerTop + pad);
    ctx.fillStyle = lt.floorItemText; ctx.font = `600 ${9.5 * fontScale}px Inter, sans-serif`;
    if (stats && stats.length > 0) {
        stats.slice(0, 2).forEach((f, i) => { ctx.fillText(`${f.name}: ${f.sqft.toLocaleString()} Sqft`, c3x, footerTop + pad + 13 * fontScale + (i * 13 * fontScale)); });
    } else {
        ctx.fillText(`Total : ${totalSqft.toLocaleString()} Sqft`, c3x, footerTop + pad + 13 * fontScale);
        ctx.fillText(`${(totalSqft * 0.0929).toFixed(2)} Sqm`, c3x, footerTop + pad + 25 * fontScale);
    }
    ctx.beginPath(); ctx.strokeStyle = lt.border; ctx.lineWidth = 0.6 * fontScale; ctx.moveTo(colX[2] + 2, footerTop + halfH); ctx.lineTo(colX[2] + colWidths[2] - 2, footerTop + halfH); ctx.stroke();
    ctx.fillStyle = '#000000'; ctx.font = `700 ${13 * fontScale}px Inter, sans-serif`;
    ctx.fillText('RESIDENTIAL HOUSE', c3x, footerTop + halfH + pad);

    // --- COL 4: NOTES ---
    const c4x = colX[3] + pad; const noteMaxW = colWidths[3] - 2 * pad;
    const notesStr = 'This drawing has been generated using ZLENDO REALTY and is intended for design and visualization purposes only. It is not intended for construction or structural use. All dimensions should be verified on-site before implementation.';
    ctx.fillStyle = lt.floorItemText; ctx.font = `500 ${9.2 * fontScale}px Inter, sans-serif`;
    const wrdsArr = notesStr.split(' '); const lnsArr: string[] = []; let curL = '';
    for (const w of wrdsArr) { if (ctx.measureText(curL ? curL + ' ' + w : w).width > noteMaxW) { lnsArr.push(curL); curL = w; } else { curL = curL ? curL + ' ' + w : w; } }
    lnsArr.push(curL); const nlH = 13 * fontScale; let tryY = footerTop + (footerH - lnsArr.length * nlH) / 2 + 2 * fontScale;
    lnsArr.forEach((l, i) => {
        if (i === lnsArr.length - 1) { ctx.fillText(l, c4x, tryY); } else {
            const wr = l.split(' '); const wrW = wr.reduce((s, w) => s + ctx.measureText(w).width, 0); const sp = wr.length > 1 ? (noteMaxW - wrW) / (wr.length - 1) : 0;
            let nx = c4x; wr.forEach(w => { ctx.fillText(w, nx, tryY); nx += ctx.measureText(w).width + sp; });
        }
        tryY += nlH;
    });

    // --- COL 5: META ---
    const c5x = colX[4] + pad; const rH = footerH / 6;
    const mRows = [{ l: 'DATE', v: dateStr }, { l: 'SCALE', v: 'NTS' }, { l: 'DRAWN BY', v: '—' }, { l: 'REV. NO.', v: '—' }, { l: 'CHK BY', v: '—' }, { l: 'REV BY', v: '—' }];
    ctx.strokeStyle = lt.border; ctx.lineWidth = 0.5 * fontScale;
    for (let r = 1; r < 6; r++) { ctx.beginPath(); ctx.moveTo(colX[4], footerTop + r * rH); ctx.lineTo(colX[4] + colWidths[4], footerTop + r * rH); ctx.stroke(); }
    mRows.forEach((row, r) => {
        const ry = footerTop + r * rH; ctx.fillStyle = lt.labelColor; ctx.font = `600 ${7.5 * fontScale}px Inter, sans-serif`;
        ctx.fillText(row.l, c5x, ry + 3 * fontScale); ctx.fillStyle = lt.floorItemText; ctx.font = `700 ${8.5 * fontScale}px Inter, sans-serif`;
        ctx.fillText(row.v, c5x + 50 * fontScale, ry + 3 * fontScale);
    });

    // --- COL 6: COMPASS ---
    const aCX = colX[5] + colWidths[5] / 2;
    const aCY = footerTop + (footerH / 2) + 6 * fontScale;
    const aR = 14 * fontScale;
    const rRad = (directionToDeg(direction) * Math.PI) / 180;

    // Header "DIRECTION :"
    ctx.fillStyle = lt.labelColor;
    ctx.font = `800 ${8 * fontScale}px Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('DIRECTION :', aCX, footerTop + pad);

    ctx.save();
    ctx.translate(aCX, aCY);
    ctx.rotate(rRad);

    // Main Circle
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 0.8 * fontScale;
    ctx.beginPath(); ctx.arc(0, 0, aR, 0, Math.PI * 2); ctx.stroke();

    // Crosshairs
    ctx.beginPath();
    ctx.moveTo(-aR, 0); ctx.lineTo(aR, 0);
    ctx.moveTo(0, -aR); ctx.lineTo(0, aR);
    ctx.lineWidth = 0.5 * fontScale;
    ctx.stroke();

    // The Needle (Pointing towards North/Right in the image's coordinate system)
    // Actually, in the code logic, North is usually 0 degrees (Up).
    // The image shows N at 3 o'clock (90 degrees). 
    // We'll stick to our logic but style the needle as requested.
    
    const drawStyledNeedle = (angle: number) => {
        ctx.save();
        ctx.rotate(angle);
        const nLen = aR * 0.9;
        const nWid = aR * 0.45;

        // Hatched outer triangle
        ctx.beginPath();
        ctx.moveTo(nLen, 0);
        ctx.lineTo(0, -nWid / 2);
        ctx.lineTo(0, nWid / 2);
        ctx.closePath();
        ctx.save();
        ctx.clip();
        ctx.strokeStyle = '#333';
        ctx.lineWidth = 0.3 * fontScale;
        for (let i = -nLen; i < nLen * 2; i += 2 * fontScale) {
            ctx.beginPath(); ctx.moveTo(i, -nWid); ctx.lineTo(i - nWid, nWid); ctx.stroke();
        }
        ctx.restore();
        ctx.stroke();

        // Inner solid triangle
        ctx.beginPath();
        ctx.moveTo(nLen * 0.7, 0);
        ctx.lineTo(0, -nWid * 0.25);
        ctx.lineTo(0, nWid * 0.25);
        ctx.closePath();
        ctx.fillStyle = '#bbb';
        ctx.fill();
        ctx.stroke();

        ctx.restore();
    };

    // Draw needle pointing to North (Up in local coords)
    // The image shows a needle pointing to N.
    drawStyledNeedle(-Math.PI / 2);

    // Labels
    const labelDist = aR + 8 * fontScale;
    const labels = [
        { l: 'N', x: 0, y: -labelDist },
        { l: 'E', x: labelDist, y: 0 },
        { l: 'S', x: 0, y: labelDist },
        { l: 'W', x: -labelDist, y: 0 }
    ];

    labels.forEach(d => {
        ctx.save();
        ctx.translate(d.x, d.y);
        ctx.rotate(-rRad);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (d.l === 'N') {
            ctx.fillStyle = '#FF510E'; // Zlendo Orange
            ctx.font = `italic 900 ${14 * fontScale}px "Times New Roman", serif`;
        } else {
            ctx.fillStyle = '#000';
            ctx.font = `bold ${11 * fontScale}px "Times New Roman", serif`;
        }
        ctx.fillText(d.l, 0, 0);
        ctx.restore();
    });

    ctx.restore();
};

/** Shared helper: Inline SVG <image> tags by converting them to DataURIs. */
async function inlineSvgImages(svgStr: string): Promise<string> {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgStr, 'image/svg+xml');
    const images = doc.querySelectorAll('image');
    for (const img of Array.from(images)) {
        const href = img.getAttribute('href') || img.getAttribute('xlink:href');
        if (href && !href.startsWith('data:')) {
            try {
                const resp = await fetch(href, { mode: 'cors' });
                const blob = await resp.blob();
                const dataUrl = await new Promise<string>((res) => { const reader = new FileReader(); reader.onloadend = () => res(reader.result as string); reader.readAsDataURL(blob); });
                img.setAttribute('href', dataUrl);
            } catch (e) { console.error("SVG Asset Fetch Failed:", e); }
        }
    }
    return new XMLSerializer().serializeToString(doc);
}

/** Generates a high-resolution architectural floorplan blob for saving to server. */
export async function generateExportBlob(options: Omit<ExportOptions, 'fileName' | 'format' | 'resolution'>): Promise<Blob | null> {
    const { svgData, projectName, floorName, totalSqft, direction, floorAreaStats, backgroundColor } = options;
    try {
        const vbMatch = svgData.match(/viewBox="([^"]+)"/);
        const parts = vbMatch ? vbMatch[1].split(' ').map(Number) : [0, 0, 800, 600];

        // Use A3 as a base for high-res save
        const { targetW, targetH } = getExportCanvasDimensions(parts[2] >= parts[3] ? 420 : 297, parts[2] >= parts[3] ? 297 : 420);
        const fontScale = targetW / 1500;
        const headerH = 140 * fontScale;
        const footerH = 115 * fontScale;
        const availH = targetH - headerH - footerH - (60 * fontScale);
        const drawScale = Math.min((targetW * 0.85) / parts[2], availH / parts[3]);
        const drawW = parts[2] * drawScale;
        const drawH = parts[3] * drawScale;
        const dX = (targetW - drawW) / 2;
        const dY = headerH + (availH - drawH) / 2 + 20 * fontScale;

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d')!;

        ctx.fillStyle = backgroundColor || lt.inputBg;
        ctx.fillRect(0, 0, targetW, targetH);

        ctx.fillStyle = '#FF510E';
        ctx.font = `bold ${56 * fontScale}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Zlendo Realty', targetW / 2, 70 * fontScale);

        const hbW = ctx.measureText('Zlendo Realty').width;
        ctx.beginPath();
        ctx.moveTo(targetW / 2 - hbW / 2, 70 * fontScale + 35 * fontScale);
        ctx.lineTo(targetW / 2 + hbW / 2, 70 * fontScale + 35 * fontScale);
        ctx.strokeStyle = '#FF510E';
        ctx.lineWidth = 2 * fontScale;
        ctx.stroke();

        const inS = await inlineSvgImages(svgData);
        const img = new Image();
        const logo = new Image();
        logo.crossOrigin = "anonymous";

        await Promise.all([
            new Promise(res => { img.onload = res; img.src = `data:image/svg+xml;base64,${window.btoa(unescape(encodeURIComponent(inS)))}`; }),
            new Promise(res => { logo.onload = res; logo.onerror = res; logo.src = 'https://zlendorealty.com/wp-content/uploads/2023/10/Zlendo-Realty-Logo.png'; })
        ]);

        const fX = dX - 40 * fontScale;
        const fW = drawW + 80 * fontScale;
        ctx.drawImage(img, dX, dY, drawW, drawH);

        drawArchitecturalFooter(ctx, targetH, footerH, fontScale, {
            projectName: projectName || 'ZLENDO',
            floorName: floorName || 'FLOOR PLAN',
            direction: direction || 0,
            totalSqft: totalSqft || 0,
            floorAreaStats,
            logoImg: logo.complete && logo.naturalWidth > 0 ? logo : undefined,
            footerX: fX,
            footerW: fW
        });

        return new Promise((resolve) => {
            canvas.toBlob((blob) => resolve(blob), 'image/png', 1.0);  // Maximum quality (lossless PNG)
        });
    } catch (err) {
        console.error('Blob generation failed:', err);
        return null;
    }
}

/** Exports as a professional high-resolution image with architectural footer. */
export async function exportAsImage(options: ExportOptions): Promise<void> {
    const { svgData, format, fileName, projectName, floorName, totalSqft, direction, floorAreaStats } = options;
    try {
        const vbMatch = svgData.match(/viewBox="([^"]+)"/);
        const parts = vbMatch ? vbMatch[1].split(' ').map(Number) : [0, 0, 800, 600];
        const { targetW, targetH } = getExportCanvasDimensions(parts[2] >= parts[3] ? 420 : 297, parts[2] >= parts[3] ? 297 : 420);
        const fontScale = targetW / 1500; const headerH = 140 * fontScale; const footerH = 115 * fontScale;
        const availH = targetH - headerH - footerH - (60 * fontScale);
        const drawScale = Math.min((targetW * 0.85) / parts[2], availH / parts[3]);
        const drawW = parts[2] * drawScale; const drawH = parts[3] * drawScale;
        const dX = (targetW - drawW) / 2; const dY = headerH + (availH - drawH) / 2 + 20 * fontScale;

        const canvas = document.createElement('canvas'); canvas.width = targetW; canvas.height = targetH;
        const ctx = canvas.getContext('2d')!;

        ctx.fillStyle = lt.inputBg; ctx.fillRect(0, 0, targetW, targetH);
        ctx.fillStyle = '#FF510E'; ctx.font = `bold ${56 * fontScale}px Inter, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('Zlendo Realty', targetW / 2, 70 * fontScale);
        const hbW = ctx.measureText('Zlendo Realty').width;
        ctx.beginPath(); ctx.moveTo(targetW / 2 - hbW / 2, 70 * fontScale + 35 * fontScale); ctx.lineTo(targetW / 2 + hbW / 2, 70 * fontScale + 35 * fontScale);
        ctx.strokeStyle = '#FF510E'; ctx.lineWidth = 2 * fontScale; ctx.stroke();

        const inS = await inlineSvgImages(svgData); const img = new Image(); const logo = new Image(); logo.crossOrigin = "anonymous";
        await Promise.all([
            new Promise(res => { img.onload = res; img.src = `data:image/svg+xml;base64,${window.btoa(unescape(encodeURIComponent(inS)))}`; }),
            new Promise(res => { logo.onload = res; logo.onerror = res; logo.src = 'https://zlendorealty.com/wp-content/uploads/2023/10/Zlendo-Realty-Logo.png'; })
        ]);
        const fX = dX - 40 * fontScale; const fW = drawW + 80 * fontScale;
        ctx.drawImage(img, dX, dY, drawW, drawH);
        drawArchitecturalFooter(ctx, targetH, footerH, fontScale, {
            projectName: projectName || 'ZLENDO', floorName: floorName || 'FLOOR PLAN',
            direction: direction || 0, totalSqft: totalSqft || 0, floorAreaStats,
            logoImg: logo.complete && logo.naturalWidth > 0 ? logo : undefined, footerX: fX, footerW: fW
        });
        const url = canvas.toDataURL(format === 'jpeg' ? 'image/jpeg' : format === 'gif' ? 'image/gif' : 'image/png', 1.0);  // Maximum quality for export
        const l = document.createElement('a'); l.href = url; l.download = `${fileName}.${format}`; l.click();
    } catch (err) { console.error('Image export failed:', err); }
}

/** Exports as a professional PDF report with architectural footer. */
export async function exportAsPDF(options: Omit<ExportOptions, 'format' | 'resolution'> & { pageSize: string }): Promise<void> {
    const { svgData, fileName, pageSize, projectName, floorName, totalSqft, direction, floorAreaStats } = options;
    try {
        const dim = PAPER_FORMATS[pageSize] || PAPER_FORMATS['A4'];
        const vbMatch = svgData.match(/viewBox="([^"]+)"/);
        const pts = vbMatch ? vbMatch[1].split(' ').map(Number) : [0, 0, 800, 600];
        const isL = pts[2] >= pts[3];
        const { targetW, targetH } = getExportCanvasDimensions(isL ? Math.max(dim.w, dim.h) : Math.min(dim.w, dim.h), isL ? Math.min(dim.w, dim.h) : Math.max(dim.w, dim.h));
        const fs = targetW / 1500; const hH = 140 * fs; const fH = 115 * fs;
        const avH = targetH - hH - fH - (60 * fs);
        const sc = Math.min((targetW * 0.85) / pts[2], avH / pts[3]);
        const drawW = pts[2] * sc; const drawH = pts[3] * sc;
        const dX = (targetW - drawW) / 2; const dY = hH + (avH - drawH) / 2 + 20 * fs;

        const canvas = document.createElement('canvas'); canvas.width = targetW; canvas.height = targetH;
        const ctx = canvas.getContext('2d')!; ctx.fillStyle = lt.inputBg; ctx.fillRect(0, 0, targetW, targetH);
        ctx.fillStyle = '#FF510E'; ctx.font = `bold ${56 * fs}px Inter, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Zlendo Realty', targetW / 2, 70 * fs);
        const txW = ctx.measureText('Zlendo Realty').width; ctx.beginPath(); ctx.moveTo(targetW / 2 - txW / 2, 70 * fs + 35 * fs); ctx.lineTo(targetW / 2 + txW / 2, 70 * fs + 35 * fs);
        ctx.strokeStyle = '#FF510E'; ctx.lineWidth = 2 * fs; ctx.stroke();

        const inS = await inlineSvgImages(svgData); const img = new Image(); const logo = new Image(); logo.crossOrigin = "anonymous";
        await Promise.all([
            new Promise(res => { img.onload = res; img.src = `data:image/svg+xml;base64,${window.btoa(unescape(encodeURIComponent(inS)))}`; }),
            new Promise(res => { logo.onload = res; logo.onerror = res; logo.src = 'https://zlendorealty.com/wp-content/uploads/2023/10/Zlendo-Realty-Logo.png'; })
        ]);
        const fx = dX - 40 * fs; const fw = drawW + 80 * fs;
        ctx.drawImage(img, dX, dY, drawW, drawH);
        drawArchitecturalFooter(ctx, targetH, fH, fs, {
            projectName: projectName || 'ZLENDO', floorName: floorName || 'FLOOR PLAN',
            direction: direction || 0, totalSqft: totalSqft || 0, floorAreaStats,
            logoImg: logo.complete && logo.naturalWidth > 0 ? logo : undefined, footerX: fx, footerW: fw
        });
        const doc = new jsPDF({ orientation: isL ? 'l' : 'p', unit: 'mm', format: [isL ? Math.max(dim.w, dim.h) : Math.min(dim.w, dim.h), isL ? Math.min(dim.w, dim.h) : Math.max(dim.w, dim.h)] });
        const imgData = canvas.toDataURL('image/jpeg', 1.0); doc.addImage(imgData, 'JPEG', 0, 0, isL ? Math.max(dim.w, dim.h) : Math.min(dim.w, dim.h), isL ? Math.min(dim.w, dim.h) : Math.max(dim.w, dim.h), undefined, 'SLOW');  // Use SLOW mode for better compression quality
        doc.save(`${fileName}.pdf`);
    } catch (err) { console.error('PDF export failed:', err); }
}
