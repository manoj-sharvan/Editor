import React, { useMemo } from 'react';
import { Box, CircularProgress, Paper } from '@mui/material';
import SubLabel from '../../../components/CommonSubLabel';

export interface PdfPreviewProps {
    html?: string;
    isLoading?: boolean;
    zoomLevel?: number;
    mode?: 'full' | 'theme-preview';
    visibleSections?: string[];
    branding?: any;
    content?: any;
    images?: any;
    pageOrder?: string[];

    // Technical / Builder props (Legacy compatibility)
    theme?: any;
    pageIndex?: number;
    slideId?: string;
    data?: any;
    totals?: any;
    milestones?: any[];
    config?: any;
    boqData?: any;
    pageOverrides?: any;
    pageDefaultValues?: any;
    onEditField?: (slideKey: string, field: string, value: string, style: any) => void;
    focusedField?: string | null;
    onReportFields?: (fields: Record<string, string>) => void;
    isEditable?: boolean;
    onElementClick?: (data: { text: string; selector: string; pageId: string; styles: any }) => void;
}

/**
 * PREPROCESSOR: Fixes poor backend HTML formatting before PDF rendering
 */
export function preprocessReportHTML(htmlString: string): string {
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlString, 'text/html');

    // 1. Section Cleaning - Removed aggressive filtering to preserve all report sections
    // const sections = Array.from(doc.querySelectorAll('.page, section, .report-section, .pdf-page'));
    // sections.forEach(sec => { ... }); // Removed as per requirements


    // 2. Fix image paths (add fallback)
    const images = Array.from(doc.querySelectorAll('img'));
    images.forEach(img => {
        const src = img.getAttribute('src');
        if (!src || src === 'null' || src === 'undefined' || src === '') {
            // Add a transparent 1x1 fallback pixel to prevent browser broken image icon
            img.src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
            img.style.opacity = '0';
        }
        // Force cross-origin for PDF headless crawler compatibility
        if (img.src && typeof img.crossOrigin !== 'undefined') {
            img.crossOrigin = 'anonymous';
        }
    });

    // 3. Fix invalid CSS & 4. Replace conic-gradient with SVG
    const gradientElements = Array.from(doc.querySelectorAll('[style*="conic-gradient"]'));
    gradientElements.forEach(el => {
        const htmlEl = el as HTMLElement;
        const style = htmlEl.getAttribute('style') || '';
        if (style.includes('conic-gradient')) {
            // Many PDF engines (wkhtmltopdf) drop conic-gradient. Replace with simple SVG radial background.
            const svgFallbackURI = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="%2329B0A1"/></svg>`;
            const safedStyle = style.replace(/conic-gradient\([^)]+\)/g, `url('${svgFallbackURI}')`);
            htmlEl.setAttribute('style', safedStyle);
            htmlEl.style.backgroundSize = 'cover';
        }
    });

    // 5. Sanitize Layout-Breaking Styles (Essential for PDF)
    // Removed 'overflow: visible' — we WANT overflow visible for content to flow
    const badStyles = ['width:\\s*100vw', 'position:\\s*fixed', 'flex-grow:\\s*1'];
    const styledElements = Array.from(doc.querySelectorAll('[style]'));
    styledElements.forEach(el => {
        let currentStyle = el.getAttribute('style') || '';
        badStyles.forEach(pattern => {
            const regex = new RegExp(pattern + ';?', 'gi');
            currentStyle = currentStyle.replace(regex, '');
        });
        el.setAttribute('style', currentStyle);
    });

    // 6. Light print-color fix (layout is handled per-iframe below)
    const cssFixNode = doc.createElement('style');
    cssFixNode.innerHTML = `
        /* Universal Print Color Fix */
        * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
            word-wrap: break-word !important;
            overflow-wrap: break-word !important;
        }

        /* Responsive media - prevent overflow */
        img, video, canvas, svg {
            max-width: 100% !important;
            max-height: 100% !important;
            height: auto !important;
            object-fit: contain !important;
        }

        /* Tables - prevent horizontal overflow */
        table {
            max-width: 100% !important;
            table-layout: fixed !important;
            word-break: break-word !important;
        }

        td, th {
            word-break: break-word !important;
            overflow-wrap: break-word !important;
        }

        /* Remove scrollbars */
        ::-webkit-scrollbar { display: none !important; }
    `;
    doc.head.appendChild(cssFixNode);

    // Deal with repeating / overlapping blocks by enforcing block rendering on floating divs
    const floats = Array.from(doc.querySelectorAll('.float-left, .float-right, [style*="float"]'));
    floats.forEach(f => {
        (f as HTMLElement).style.float = 'none';
        (f as HTMLElement).style.display = 'inline-block';
    });

    return doc.documentElement.outerHTML;
}

/**
 * PdfPreview Component
 * 
 * High-fidelity report previewer that performs local DOM manipulation 
 * on backend-provided HTML to enable fast, "dirty" previews without API calls.
 */
const PdfPreview: React.FC<PdfPreviewProps> = ({
    html,
    isLoading,
    zoomLevel = 100,
    mode = 'full',
    visibleSections,
    branding,
    content,
    images,
    pageOrder,
    pageOverrides,
    isEditable,
    onElementClick,
    milestones
}) => {
    const scale = zoomLevel / 100;

    const pages = useMemo(() => {
        if (!html) return [];

        // Preprocess before local injections
        const cleanedHtml = preprocessReportHTML(html);

        // Parse once for the current batch of updates
        const parser = new DOMParser();
        const doc = parser.parseFromString(cleanedHtml, 'text/html');

        // 1. LOCAL DOM INJECTIONS

        // Inject Branding: Background
        const bgImg = branding?.backgroundImage === 'blueprint' ? 'url("https://vabsit.com/blueprint-vabsit.png")' : (branding?.backgroundImage || 'none');
        if (bgImg !== 'none') {
            const bgStyle = doc.createElement('style');
            bgStyle.textContent = `
                body, .page, .section-wrapper, .pdf-page { 
                    background-image: ${bgImg.startsWith('url') ? bgImg : `url(${bgImg})`} !important; 
                    background-size: ${branding?.backgroundSize || 'cover'} !important;
                    background-repeat: ${branding?.backgroundRepeat || 'no-repeat'} !important;
                    background-position: center center !important;
                    -webkit-print-color-adjust: exact !important;
                }
            `;
            doc.head.appendChild(bgStyle);
        }

        // Inject Content Variables
        if (content) {
            const fieldMap: Record<string, any> = {
                companyName: content.name || content.companyName,
                clientName: content.clientName,
                projectName: content.projectName || content.title,
                date: content.date || new Date().toLocaleDateString(),
                quotationNote: content.terms || content.quotationNote || content.costProposalNote,
                phone: content.phone,
                email: content.email,
                location: content.location,
                address: content.address,
                gst: content.gst,
                signatory: content.signatory,
                designation: content.designation,
                website: content.website,
                projectRef: content.projectRef || content.number,
                validUntil: content.validUntil,
                specialNotes: content.specialNotes
            };

            Object.keys(fieldMap).forEach(field => {
                const elements = doc.querySelectorAll(`[data-field="${field}"], .field-${field}`);
                elements.forEach(el => {
                    const value = fieldMap[field];
                    if (value) {
                        if (el.tagName.toLowerCase() === 'img') (el as HTMLImageElement).src = value;
                        else (el as HTMLElement).innerText = value;
                    }
                });
            });

            // Handle Company Logo
            if (content.logo) {
                const logos = doc.querySelectorAll('[data-field="companyLogo"], .company-logo, img[src="logo.png"]');
                logos.forEach(logo => {
                    if (logo.tagName.toLowerCase() === 'img') (logo as HTMLImageElement).src = content.logo;
                    else (logo as HTMLElement).style.backgroundImage = `url(${content.logo})`;
                });
            }
        }

        // Inject Milestones
        if (milestones && milestones.length > 0) {
            const milestoneContainer = doc.querySelector('.milestone-container, [data-section="milestone"] .items, .milestone-list');
            if (milestoneContainer) {
                milestoneContainer.innerHTML = milestones.map((m: any, idx: number) => `
                    <div class="milestone-item" style="display: flex; align-items: start; gap: 20px; margin-bottom: 25px; padding-bottom: 15px; border-bottom: 1px dashed #e2e8f0;">
                        <div class="m-index" style="background: ${branding?.primaryColor || '#29B0A1'}; color: white; width: 35px; height: 35px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 900; flex-shrink: 0;">${idx + 1}</div>
                        <div class="m-content" style="flex: 1;">
                            <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
                                <div style="font-weight: 800; color: #1e293b; font-size: 16px;">${m.title}</div>
                                <div style="font-weight: 900; color: ${branding?.primaryColor || '#29B0A1'}; font-size: 18px;">${m.percent}%</div>
                            </div>
                            <div style="font-size: 13px; color: #64748b; margin-bottom: 10px;">${m.description || ''}</div>
                            <div style="display: flex; gap: 30px; font-size: 11px; font-weight: 700; color: #94a3b8; text-transform: uppercase;">
                                <span>Due: ${m.dueDate || 'TBD'}</span>
                                <span>Status: ${m.status}</span>
                                <span>Amount: ₹ ${m.amount?.toLocaleString('en-IN') || '0'}</span>
                            </div>
                        </div>
                    </div>
                `).join('');
            }
        }

        // Inject Images
        if (branding?.coverImage) {
            const coverImgs = doc.querySelectorAll('.cover-image, img[data-field="coverImage"], img[src="cover_hero.png"], .cover-hero');
            coverImgs.forEach(img => {
                const htmlEl = img as HTMLElement;
                if (htmlEl.tagName.toLowerCase() === 'img') {
                    (htmlEl as HTMLImageElement).src = branding.coverImage;
                    htmlEl.style.objectFit = 'cover';
                    htmlEl.style.objectPosition = branding.coverImagePosition || 'center';
                } else {
                    htmlEl.style.backgroundImage = `url(${branding.coverImage})`;
                    htmlEl.style.backgroundSize = 'cover';
                    htmlEl.style.backgroundPosition = branding.coverImagePosition || 'center';
                }
            });
        }

        // Fix any remaining relative paths that might be hardcoded in backend HTML
        const allImgs = doc.querySelectorAll('img[src="blueprint.png"], img[src="cover_hero.png"]');
        allImgs.forEach(img => {
            const i = img as HTMLImageElement;
            if (i.src.includes('blueprint.png')) i.src = "https://vabsit.com/blueprint-vabsit.png";
            if (i.src.includes('cover_hero.png') && branding?.coverImage) i.src = branding.coverImage;
        });

        // Also fix background-images in style attributes
        const bgEls = doc.querySelectorAll('[style*="blueprint.png"], [style*="cover_hero.png"]');
        bgEls.forEach(el => {
            const htmlEl = el as HTMLElement;
            let style = htmlEl.getAttribute('style') || '';
            style = style.replace(/url\(["']?blueprint\.png["']?\)/g, `url("https://vabsit.com/blueprint-vabsit.png")`);
            if (branding?.coverImage) {
                style = style.replace(/url\(["']?cover_hero\.png["']?\)/g, `url("${branding.coverImage}")`);
            }
            htmlEl.setAttribute('style', style);
        });

        // Apply User Overrides
        if (pageOverrides) {
            Object.keys(pageOverrides).forEach(pageId => {
                const overrides = pageOverrides[pageId];
                Object.keys(overrides).forEach(selector => {
                    const data = overrides[selector];
                    const elements = doc.querySelectorAll(selector);
                    elements.forEach(el => {
                        const htmlEl = el as HTMLElement;
                        if (data.text !== undefined) htmlEl.innerText = data.text;
                        if (data.styles) {
                            Object.keys(data.styles).forEach(prop => {
                                htmlEl.style[prop as any] = data.styles[prop];
                            });
                        }
                    });
                });
            });
        }

        // 1. EXTRACTION & FILTERING
        let pagesHtml: string[] = [];

        // Look for ALL possible section markers
        const allMatches = Array.from(doc.querySelectorAll('.page, .report-section, [data-section-type], [data-section], [id^="section_"], .section-wrapper, .cover-page, .final-page, [id^="page"]'));

        // FILTER: Only keep top-level markers (prevent nested duplicates)
        const foundPages = allMatches.filter(el => {
            let parent = el.parentElement;
            while (parent) {
                if (allMatches.includes(parent)) return false;
                parent = parent.parentElement;
            }
            return true;
        });

        if (foundPages.length > 0) {
            foundPages.forEach(p => {
                // Keep everything, don't filter based on content length
                pagesHtml.push(p.outerHTML);
            });
        } else {
            // Fallback: check children of report-container
            const rootContainer = doc.querySelector('body > .report-container');
            if (rootContainer && rootContainer.children.length > 0) {
                Array.from(rootContainer.children).forEach(child => {
                    if (child.tagName.toLowerCase() === 'div' && child.innerHTML.trim().length > 10) {
                        pagesHtml.push(child.outerHTML);
                    }
                });
            } else {
                // Final fallback: any div with content directly in body
                Array.from(doc.body.children).forEach(child => {
                    if (child.tagName.toLowerCase() === 'div' && child.innerHTML.trim().length > 10) {
                        pagesHtml.push(child.outerHTML);
                    }
                });
            }
        }

        // 2. VISIBILITY & ORDERING LOGIC
        let processedPages: string[] = [];
        const usedIndices = new Set<number>();

        // ID Mapping for mismatched frontend/backend naming
        const ID_MAPS: Record<string, string[]> = {
            'executiveSummary': ['qualityTier', 'executive_summary', 'executiveSummary'],
            'managementSummary': ['management', 'management_summary', 'managementSummary'],
            'budgetAnalysis': ['comparison', 'budget_analysis', 'budgetAnalysis'],
            'brandVision': ['proposal', 'brand_vision', 'brandVision'],
            'final': ['final_page', 'appendix', 'final']
        };

        const getMatchVariants = (id: string) => {
            return [id, `section_${id}`, ...(ID_MAPS[id] || [])];
        };

        // STEP A: Apply custom ordering if pageOrder is provided
        if (pageOrder && pageOrder.length > 0) {
            pageOrder.forEach(sectionId => {
                const variants = getMatchVariants(sectionId);
                const matchIdx = pagesHtml.findIndex((pHtml, idx) => {
                    if (usedIndices.has(idx)) return false;

                    return variants.some(v =>
                        pHtml.includes(`id="${v}"`) ||
                        pHtml.includes(`data-section-type="${v}"`) ||
                        pHtml.includes(`data-section="${v}"`) ||
                        pHtml.includes(`class="${v}-page"`)
                    );
                });

                if (matchIdx !== -1) {
                    processedPages.push(pagesHtml[matchIdx]);
                    usedIndices.add(matchIdx);
                }
            });
        }

        // STEP B: Add remaining pages that were NOT in the custom order (fallback to document order)
        pagesHtml.forEach((pHtml, idx) => {
            if (!usedIndices.has(idx)) {
                processedPages.push(pHtml);
            }
        });

        // STEP C: Apply visibility filtering based on visibleSections
        let orderedPages = processedPages;
        if (visibleSections && visibleSections.length > 0) {
            orderedPages = processedPages.filter(pHtml => {
                return visibleSections.some(secId => {
                    const variants = getMatchVariants(secId);
                    return variants.some(v =>
                        pHtml.includes(`id="${v}"`) ||
                        pHtml.includes(`data-section-type="${v}"`) ||
                        pHtml.includes(`data-section="${v}"`)
                    );
                });
            });
        }
        // No else block - keeping original order from HTML by default

        // STEP D: Automatic Floor Plan Page Insertion
        const allFloorPlans = [...(content?.selectedFloorPlans || [])];
        if (branding?.planUrl && !allFloorPlans.includes(branding.planUrl)) {
            allFloorPlans.unshift(branding.planUrl);
        }

        if (allFloorPlans.length > 0) {
            const floorPlanPage = `
                <div class="floor-plan-page" data-section="floorPlans" style="width: 210mm; min-height: 297mm; padding: 20mm; background: white; box-sizing: border-box; display: flex; flex-direction: column;">
                    <div style="margin-bottom: 40px; display: flex; justify-content: space-between; align-items: flex-end;">
                        <div>
                             <h1 style="margin: 0; font-family: ${branding?.font || 'Helvetica'}; color: ${branding?.primaryColor || '#1e293b'}; font-weight: 900; font-size: 32px; letter-spacing: -1px; text-transform: uppercase;">2D FLOOR PLAN</h1>
                             <p style="margin: 5px 0 0 0; font-family: ${branding?.font || 'Helvetica'}; color: #64748b; font-weight: 700; font-size: 14px;">Detailed Architectural Layout for ${content.projectName || 'Project'}</p>
                        </div>
                        <div style="background: ${branding?.primaryColor || '#29B0A1'}; height: 4px; width: 80px;"></div>
                    </div>
                    
                    <div style="flex: 1; display: flex; flex-direction: column; gap: 30px; justify-content: center;">
                        ${allFloorPlans.map((rawUrl: string, idx: number) => {
                const getUrlResult = (path: string) => {
                    if (!path) return '';
                    const blobBase = (import.meta.env.VITE_COST_ESTIMATION_BLOB_CONTAINER_URL || '').replace(/"/g, '').trim();
                    const sasToken = (import.meta.env.VITE_BLOB_KEY || '').replace(/"/g, '').trim();

                    if (path.startsWith('http') || path.startsWith('data:') || path.startsWith('blob:')) {
                        if (blobBase && path.startsWith(blobBase) && !path.includes('sig=') && sasToken) {
                            const sep = path.includes('?') ? '&' : '?';
                            return `${path}${sep}${sasToken}`;
                        }
                        return path;
                    }
                    const separator = path.includes('?') ? '&' : '?';
                    return `${blobBase}${path}${separator}${sasToken}`;
                };
                const displayUrl = content.imageBlobs?.[rawUrl] || getUrlResult(rawUrl);

                return `
                                <div style="width: 100%; border: 1.5px solid #f1f5f9; border-radius: 12px; overflow: hidden; background: #fafafa; padding: 15px; box-shadow: 0 4px 15px rgba(0,0,0,0.03);">
                                    <img src="${displayUrl}" style="width: 100%; height: auto; object-fit: contain; max-height: 700px; display: block;" />
                                    <div style="margin-top: 15px; text-align: center; font-family: ${branding?.font || 'Helvetica'}; font-weight: 800; font-size: 12px; color: #475569; text-transform: uppercase; letter-spacing: 1px;">
                                        Layout View ${idx + 1}
                                    </div>
                                </div>
                            `;
            }).join('')}
                    </div>
                    
                    <div style="margin-top: 40px; padding-top: 20px; border-top: 1.5px solid #f1f5f9; display: flex; justify-content: space-between;">
                         <span style="font-family: ${branding?.font || 'Helvetica'}; font-size: 10px; color: #94a3b8; font-weight: 700;">CONFIDENTIAL • ${content.companyName || 'Company'}</span>
                         <span style="font-family: ${branding?.font || 'Helvetica'}; font-size: 10px; color: #94a3b8; font-weight: 700;">PLAN VIEW</span>
                    </div>
                </div>
            `;
            if (orderedPages.length > 0) orderedPages.splice(1, 0, floorPlanPage);
            else orderedPages.push(floorPlanPage);
        }

        // STEP E: Automatic Render Gallery Page Insertion
        const allRenders = [...(content?.selectedRenders || [])];
        if (branding?.renderUrl && !allRenders.includes(branding.renderUrl)) {
            allRenders.unshift(branding.renderUrl);
        }

        if (allRenders.length > 0) {
            const renderPage = `
                <div class="render-gallery-page" data-section="renderGallery" style="width: 210mm; min-height: 297mm; padding: 20mm; background: white; box-sizing: border-box; display: flex; flex-direction: column;">
                    <div style="margin-bottom: 40px; display: flex; justify-content: space-between; align-items: flex-end;">
                        <div>
                             <h1 style="margin: 0; font-family: ${branding?.font || 'Helvetica'}; color: ${branding?.primaryColor || '#1e293b'}; font-weight: 900; font-size: 32px; letter-spacing: -1px; text-transform: uppercase;">3D VISUALIZATIONS</h1>
                             <p style="margin: 5px 0 0 0; font-family: ${branding?.font || 'Helvetica'}; color: #64748b; font-weight: 700; font-size: 14px;">High-Fidelity Renders for ${content.projectName || 'Project'}</p>
                        </div>
                        <div style="background: ${branding?.primaryColor || '#29B0A1'}; height: 4px; width: 80px;"></div>
                    </div>
                    
                    <div style="flex: 1; display: grid; grid-template-columns: 1fr 1fr; gap: 20px; align-content: start;">
                        ${allRenders.map((rawUrl: string, idx: number) => {
                const getUrlResult = (path: string) => {
                    if (!path) return '';
                    const blobBase = (import.meta.env.VITE_COST_ESTIMATION_BLOB_CONTAINER_URL || '').replace(/"/g, '').trim();
                    const sasToken = (import.meta.env.VITE_BLOB_KEY || '').replace(/"/g, '').trim();

                    if (path.startsWith('http') || path.startsWith('data:') || path.startsWith('blob:')) {
                        if (blobBase && path.startsWith(blobBase) && !path.includes('sig=') && sasToken) {
                            const sep = path.includes('?') ? '&' : '?';
                            return `${path}${sep}${sasToken}`;
                        }
                        return path;
                    }
                    const separator = path.includes('?') ? '&' : '?';
                    return `${blobBase}${path}${separator}${sasToken}`;
                };
                const displayUrl = content.imageBlobs?.[rawUrl] || getUrlResult(rawUrl);

                return `
                                <div style="width: 100%; border: 1.5px solid #f1f5f9; border-radius: 12px; overflow: hidden; background: #fafafa; padding: 10px; box-shadow: 0 4px 15px rgba(0,0,0,0.03);">
                                    <img src="${displayUrl}" style="width: 100%; height: 180px; object-fit: cover; border-radius: 8px; display: block;" />
                                    <div style="margin-top: 10px; text-align: center; font-family: ${branding?.font || 'Helvetica'}; font-weight: 800; font-size: 10px; color: #475569; text-transform: uppercase;">
                                        Visual Perspective ${idx + 1}
                                    </div>
                                </div>
                            `;
            }).join('')}
                    </div>
                    
                    <div style="margin-top: 40px; padding-top: 20px; border-top: 1.5px solid #f1f5f9; display: flex; justify-content: space-between;">
                         <span style="font-family: ${branding?.font || 'Helvetica'}; font-size: 10px; color: #94a3b8; font-weight: 700;">CONFIDENTIAL • ${content.companyName || 'Company'}</span>
                         <span style="font-family: ${branding?.font || 'Helvetica'}; font-size: 10px; color: #94a3b8; font-weight: 700;">GALLERY VIEW</span>
                    </div>
                </div>
            `;
            // Insert after floor plan if exists, otherwise at index 1 or 2
            const insertIdx = orderedPages.findIndex(p => p.includes('floor-plan-page'));
            if (insertIdx !== -1) orderedPages.splice(insertIdx + 1, 0, renderPage);
            else if (orderedPages.length > 1) orderedPages.splice(2, 0, renderPage);
            else orderedPages.push(renderPage);
        }


        // 4. FINAL HTML GENERATION
        // Extract global styles and head from original HTML
        const safeHtml = html || '';
        const styleMatch = safeHtml.match(/<style[^>]*>([\s\S]*?)<\/style>/gi);
        const styles = styleMatch ? styleMatch.join('\n') : '';
        const headMatch = safeHtml.match(/<head[^>]*>([\s\S]*?)<\/head>/i);
        const headContent = headMatch ? headMatch[1]?.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '') || '' : '';
        const customStyle = doc.head.querySelector('style')?.outerHTML || '';

        return (orderedPages || []).map(pageContent => `
            <!DOCTYPE html>
            <html>
                <head>
                    ${headContent}
                    ${styles}
                    ${customStyle}
                    <style>
                        /* ── A4 Iframe Reset ─────────────────────────────── */
                        html {
                            margin: 0;
                            padding: 0;
                            width: 210mm;
                            height: auto;
                        }

                        body {
                            margin: 0;
                            padding: 0;
                            width: 210mm;
                            min-height: 297mm;
                            height: auto;
                            overflow: visible;
                            background: white;
                            box-sizing: border-box;
                            display: block;
                        }

                        /* ── Section Containers ──────────────────────────── */
                        /* Do NOT force margin/padding to 0 — the backend HTML */
                        /* sets its own gutters (left/right/top/bottom spacing) */
                        .report-container,
                        .page,
                        .report-section,
                        .section-wrapper,
                        .cover-page,
                        .final-page,
                        [data-section],
                        [data-section-type] {
                            width: 210mm !important;
                            min-height: 297mm !important;
                            height: auto !important;
                            margin: 0 auto !important;
                            padding: 20mm; /* Simulates PDF page margins (gutters) */
                            box-sizing: border-box !important;
                            position: relative !important;
                            overflow: visible !important;
                            background-color: white !important;
                            box-shadow: none !important;
                        }

                        /* ── Universal Box-Sizing ────────────────────────── */
                        * {
                            box-sizing: border-box;
                            max-width: 100%;
                        }

                        /* ── Responsive Media ────────────────────────────── */
                        img {
                            max-width: 100% !important;
                            height: auto !important;
                            display: block;
                        }

                        /* ── Responsive Tables ───────────────────────────── */
                        table {
                            width: 100% !important;
                            max-width: 100% !important;
                            table-layout: fixed !important;
                            border-collapse: collapse !important;
                            word-break: break-word !important;
                        }

                        td, th {
                            word-break: break-word !important;
                            overflow-wrap: break-word !important;
                            max-width: 100% !important;
                        }

                        /* ── Fix Escaped Fixed/Absolute Positioning ──────── */
                        /* These commonly break page layout in preview */
                        [style*="position: fixed"],
                        [style*="position:fixed"] {
                            position: relative !important;
                        }

                        /* ── Width Constraints ───────────────────────────── */
                        /* Prevent any element from escaping A4 bounds */
                        .container, .wrapper, .content, .inner {
                            max-width: 100% !important;
                            overflow: visible !important;
                        }

                        ${isEditable ? `
                            * { transition: outline 0.1s ease; }
                            *:hover { outline: 2px dashed #29B0A1 !important; cursor: pointer !important; outline-offset: 4px; z-index: 1000; position: relative; }
                        ` : ''}
                    </style>
                    ${isEditable ? `
                    <script>
                        function getCssPath(el) {
                            if (!(el instanceof Element)) return;
                            var path = [];
                            while (el.nodeType === Node.ELEMENT_NODE) {
                                var selector = el.nodeName.toLowerCase();
                                if (el.id) {
                                    selector += '#' + el.id;
                                    path.unshift(selector);
                                    break;
                                } else if (el.getAttribute('data-field')) {
                                    selector += '[data-field="' + el.getAttribute('data-field') + '"]';
                                    path.unshift(selector);
                                    break;
                                } else if (el.getAttribute('data-section')) {
                                    selector += '[data-section="' + el.getAttribute('data-section') + '"]';
                                    path.unshift(selector);
                                    break;
                                } else {
                                    var sib = el, nth = 1;
                                    while (sib = sib.previousElementSibling) {
                                        if (sib.nodeName.toLowerCase() == selector) nth++;
                                    }
                                    if (nth != 1) selector += ":nth-of-type("+nth+")";
                                }
                                path.unshift(selector);
                                el = el.parentNode;
                            }
                            return path.join(" > ");
                        }

                        document.addEventListener('click', (e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            
                            const el = e.target;
                            console.log('PDF Element Clicked:', el);
                            
                            const selector = getCssPath(el);
                            const computed = window.getComputedStyle(el);
                            
                            const pageEl = document.querySelector('.page, .section-wrapper, [data-section], .cover-page, .final-page');
                            const pageId = pageEl ? (pageEl.id || pageEl.getAttribute('data-section') || 'unknown') : 'unknown';
                            
                            window.parent.postMessage({ 
                                type: 'report-element-click', 
                                text: el.innerText || el.textContent || '', 
                                selector: selector,
                                pageId: pageId,
                                styles: {
                                    fontSize: computed.fontSize,
                                    fontWeight: computed.fontWeight,
                                    fontStyle: computed.fontStyle,
                                    textAlign: computed.textAlign,
                                    color: computed.color,
                                    lineHeight: computed.lineHeight
                                }
                            }, '*');
                        });
                    </script>` : ''}
                </head>
                <body>${pageContent}</body>
            </html>
        `);
    }, [html, mode, visibleSections, branding, content, images, pageOrder, pageOverrides, isEditable, milestones]);

    React.useEffect(() => {
        const handleMessage = (event: MessageEvent) => {
            if (event.data?.type === 'report-element-click' && isEditable) {
                console.log('Parent received click event:', event.data);
                if (onElementClick) {
                    onElementClick(event.data);
                }
            }
        };
        window.addEventListener('message', handleMessage);
        return () => window.removeEventListener('message', handleMessage);
    }, [isEditable, onElementClick]);

    if (isLoading) {
        return (
            <Box className="flex flex-col items-center justify-center p-20 min-h-[400px] w-full bg-slate-50">
                <CircularProgress size={40} sx={{ color: '#29B0A1', mb: 2 }} />
                <SubLabel sublabel={mode === 'theme-preview' ? 'Generating Theme Preview...' : 'Rendering Project Estimate...'} sx={{ className: "text-slate-500 font-semibold" }} />
            </Box>
        );
    }

    if (!html || pages.length === 0) {
        return (
            <Box className="flex flex-col items-center justify-center p-20 min-h-[400px] w-full bg-slate-50 border-2 border-dashed border-slate-200 rounded-xl">
                <SubLabel sublabel="Awaiting report data for preview." sx={{ className: "text-slate-400" }} />
            </Box>
        );
    }

    return (
        <Box
            className="pdf-preview-stage"
            sx={{
                width: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 2,
                py: mode === 'theme-preview' ? 1 : 2,
                bgcolor: '#f1f5f9'
            }}
        >
            {pages.map((pageHtml, index) => (
                <Box
                    key={index}
                    sx={{
                        width: 'fit-content',
                        transform: `scale(${scale})`,
                        transformOrigin: 'top center',
                        mb: `${(scale - 1) * 297}mm`,
                        transition: 'transform 0.3s ease'
                    }}
                >
                    <Paper
                        elevation={10}
                        className="a4-page"
                        sx={{
                            width: '210mm',
                            minHeight: '297mm',
                            height: 'auto',
                            bgcolor: 'white',
                            overflow: 'visible',
                            borderRadius: '1px',
                            boxShadow: '0 4px 20px rgba(0,0,0,0.1)',
                            margin: '8px auto'
                        }}
                    >
                        <iframe
                            title={`Report Page ${index + 1}`}
                            srcDoc={pageHtml}
                            style={{
                                width: '100%',
                                height: '1122px', /* 297mm ≈ 1122px at 96dpi — initial value before auto-resize */
                                border: 'none',
                                display: 'block',
                                overflow: 'hidden'
                            }}
                            onLoad={(e) => {
                                // Auto-resize iframe to its full content height (no clipping)
                                try {
                                    const iframe = e.target as HTMLIFrameElement;
                                    const iDoc = iframe.contentWindow?.document;
                                    if (iDoc) {
                                        const body = iDoc.body;
                                        const root = iDoc.documentElement;
                                        // Use scrollHeight to capture all content, min 1 A4 page
                                        const contentHeight = Math.max(
                                            body.scrollHeight,
                                            body.offsetHeight,
                                            root.scrollHeight,
                                            root.offsetHeight,
                                            1122 // fallback: 297mm @ 96dpi
                                        );
                                        iframe.style.height = `${contentHeight}px`;
                                    }
                                } catch (err) {
                                    console.warn('Could not auto-resize iframe:', err);
                                }
                            }}
                            sandbox="allow-same-origin allow-scripts"
                        />
                    </Paper>
                </Box>
            ))}
        </Box>
    );
};

export default PdfPreview;
