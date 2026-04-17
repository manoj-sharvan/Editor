
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Box, alpha, Grid, Typography } from '@mui/material';
import {
    getBoundingBox,
    getStatusStyle,
    getEnrichedRooms
} from './vastuUtils';
import { VastuCard } from './VastuReportComponents';

// --- TYPES & INTERFACES ---

export type VastuMode = 'FLOOR_PLAN' | 'VASTU_LAYOUT' | 'DIRECTION_ANALYSIS';

interface PlotData {
    width: number;
    height: number;
}

interface EntranceData {
    x: number;
    y: number;
    direction: string;
}

interface VastuCanvasOverlayProps {
    mode: VastuMode;
    plot?: PlotData;
    entrance?: EntranceData;
    northAngle?: number;
    sunPath?: string;
    rooms?: any[];
    layoutTransform?: { x: number; y: number; scale: number };
    onRoomClick?: (roomId: string) => void;
    onRoomHover?: (roomId: string | null) => void;
    selectedRoomId?: string | null;
    highlightedRoomNames?: string[];
}

// --- SUB-COMPONENTS ---

const StatusLegendItem = ({ label, status }: { label: string, status: string }) => {
    const style = getStatusStyle(status);
    return (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: style.color }} />
            <Typography sx={{ fontSize: '11px', color: 'text.secondary', fontWeight: 600 }}>{label}</Typography>
        </Box>
    );
};

/**
 * VastuCanvasOverlay: The professional drawing layer for Vastu Analysis using HTML5 Canvas.
 */
const VastuCanvasOverlay: React.FC<VastuCanvasOverlayProps> = ({
    mode,
    plot = { width: 600, height: 600 },
    entrance = { x: 550, y: 300, direction: "East" },
    northAngle = 0,
    sunPath = "East-West",
    rooms = [],
    layoutTransform = { x: 0, y: 0, scale: 1 },
    onRoomClick,
    onRoomHover,
    selectedRoomId,
    highlightedRoomNames = []
}) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);

    // Hit Testing Helper: Point in Polygon
    const isInsidePolygon = (x: number, y: number, points: number[]) => {
        let inside = false;
        for (let i = 0, j = points.length - 2; i < points.length; i += 2) {
            const xi = points[i], yi = points[i + 1];
            const xj = points[j], yj = points[j + 1];
            const intersect = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
            if (intersect) inside = !inside;
            j = i;
        }
        return inside;
    };

    const getRoomAtCoords = (clientX: number, clientY: number) => {
        const canvas = canvasRef.current;
        if (!canvas) return null;
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        const tx = ((clientX - rect.left) * scaleX - layoutTransform.x) / layoutTransform.scale;
        const ty = ((clientY - rect.top) * scaleY - layoutTransform.y) / layoutTransform.scale;

        for (const room of rooms) {
            const pStr = room.geometry?.points || "0,0 100,0 100,100 0,100";
            const points = pStr.trim().split(/[\s,]+/).map(Number);
            if (isInsidePolygon(tx, ty, points)) return room.id;
        }
        return null;
    };

    const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
        if (!onRoomClick || mode !== 'VASTU_LAYOUT') return;
        const roomId = getRoomAtCoords(e.clientX, e.clientY);
        if (roomId) onRoomClick(roomId);
    };

    const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
        if (!onRoomHover || mode !== 'VASTU_LAYOUT') return;
        const roomId = getRoomAtCoords(e.clientX, e.clientY);
        onRoomHover(roomId);
    };

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = plot.width;
        canvas.height = plot.height;
        const w = plot.width;
        const h = plot.height;
        const centerX = w / 2;
        const centerY = h / 2;
        const outerRadius = Math.min(w, h) / 2 - 40;

        ctx.clearRect(0, 0, w, h);

        if (mode === 'FLOOR_PLAN') return;

        if (mode === 'VASTU_LAYOUT') {
            // 1. Background Ring
            ctx.strokeStyle = '#e2e8f0';
            ctx.lineWidth = 15;
            ctx.beginPath(); ctx.arc(centerX, centerY, outerRadius + 15, 0, Math.PI * 2); ctx.stroke();

            // 2. Compass Circle
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.arc(centerX, centerY, outerRadius + 30, 0, Math.PI * 2); ctx.stroke();

            // 3. Cardinal Labels
            ctx.font = 'bold 16px Inter';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
            dirs.forEach((d, i) => {
                const angle = (i * 45 - 90 + northAngle) * Math.PI / 180;
                const lx = centerX + (outerRadius + 30) * Math.cos(angle);
                const ly = centerY + (outerRadius + 30) * Math.sin(angle);
                ctx.fillStyle = d === 'N' ? '#ef4444' : '#64748b';
                ctx.fillText(d, lx, ly);
            });

            // 4. Draw Rooms (Clipped to circle)
            ctx.save();
            ctx.beginPath();
            ctx.arc(centerX, centerY, outerRadius - 10, 0, Math.PI * 2);
            ctx.clip();

            ctx.save();
            ctx.translate(layoutTransform.x, layoutTransform.y);
            ctx.scale(layoutTransform.scale, layoutTransform.scale);

            rooms.forEach(room => {
                const pointsStr = room.geometry?.points || "0,0 100,0 100,100 0,100";
                const points = pointsStr.trim().split(/[\s,]+/).map(Number);
                const cx = room.geometry?.cx || 50;
                const cy = room.geometry?.cy || 50;
                const isSelected = room.id === selectedRoomId;
                const isHighlighted = highlightedRoomNames.some(name => room.name?.toLowerCase().includes(name.toLowerCase()));

                const colors: Record<string, string> = {
                    'Ideal': 'rgba(16, 185, 129, 0.15)',
                    'Good': 'rgba(59, 130, 246, 0.15)',
                    'Neutral': 'rgba(148, 163, 184, 0.1)',
                    'Avoid': 'rgba(239, 68, 68, 0.15)'
                };
                const strokes: Record<string, string> = {
                    'Ideal': '#10b981', 'Good': '#3b82f6', 'Neutral': '#94a3b8', 'Avoid': '#ef4444'
                };

                ctx.fillStyle = isHighlighted ? 'rgba(0, 169, 157, 0.4)' : (colors[room.placement_status] || colors.Neutral);
                ctx.strokeStyle = (isSelected || isHighlighted) ? '#00A99D' : (strokes[room.placement_status] || strokes.Neutral);
                ctx.lineWidth = (isSelected || isHighlighted) ? (4 / layoutTransform.scale) : (1.5 / layoutTransform.scale);
                
                ctx.beginPath();
                ctx.moveTo(points[0], points[1]);
                for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i+1]);
                ctx.closePath();
                ctx.fill();
                ctx.stroke();

                ctx.fillStyle = (isSelected || isHighlighted) ? '#0f172a' : '#475569';
                ctx.textAlign = 'center';
                ctx.font = `${(isSelected || isHighlighted) ? '800' : '600'} ${10 / layoutTransform.scale}px Inter`;
                ctx.fillText(room.name, cx, cy);
            });
            ctx.restore();
            ctx.restore();

            // 5. Brahmasthan (Center)
            ctx.strokeStyle = 'rgba(100, 116, 139, 0.4)';
            ctx.beginPath(); ctx.arc(centerX, centerY, 20, 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(centerX - 12, centerY); ctx.lineTo(centerX + 12, centerY); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(centerX, centerY - 12); ctx.lineTo(centerX, centerY + 12); ctx.stroke();
            
            // 6. Sun Path Arc
            ctx.strokeStyle = '#fbbf24';
            ctx.lineWidth = 2;
            ctx.setLineDash([8, 6]);
            ctx.save();
            ctx.translate(centerX, centerY);
            ctx.rotate((northAngle * Math.PI) / 180);
            ctx.beginPath();
            ctx.ellipse(0, 0, outerRadius - 30, outerRadius / 2.5, 0, 0, Math.PI, true);
            ctx.stroke();
            ctx.restore();
            ctx.setLineDash([]);
            
            const sunAngle = (-90 + 90 + northAngle) * Math.PI / 180;
            ctx.font = '28px sans-serif';
            ctx.fillText('☀️', centerX + (outerRadius - 40) * Math.cos(sunAngle), centerY + (outerRadius - 40) * Math.sin(sunAngle));

            // 7. North Indicator Needle
            ctx.save();
            ctx.translate(w - 70, 70);
            ctx.rotate((northAngle * Math.PI) / 180);
            ctx.strokeStyle = '#e2e8f0';
            ctx.beginPath(); ctx.arc(0, 0, 30, 0, Math.PI * 2); ctx.stroke();
            ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.moveTo(0, -25); ctx.lineTo(8, 0); ctx.lineTo(-8, 0); ctx.fill();
            ctx.fillStyle = '#94a3b8'; ctx.beginPath(); ctx.moveTo(0, 25); ctx.lineTo(8, 0); ctx.lineTo(-8, 0); ctx.fill();
            ctx.restore();
        }
    }, [plot, entrance, northAngle, sunPath, mode, rooms, layoutTransform, selectedRoomId, highlightedRoomNames]);

    return (
        <Box sx={{ position: 'relative', width: '100%', height: '100%', display: 'flex', justifyContent: 'center', alignItems: 'center', bgcolor: 'white' }}>
            <canvas 
                ref={canvasRef} 
                onClick={handleCanvasClick} 
                onMouseMove={handleMouseMove} 
                style={{ maxWidth: '100%', maxHeight: '100%', cursor: 'pointer' }} 
            />
        </Box>
    );
};

// --- MAIN ENGINE COMPONENT ---

export const VastuVisualEngine = ({ data, _floorPlanData, highlightedRoomNames = [], forceSelectRoomName }: { data: any, _floorPlanData?: any, highlightedRoomNames?: string[], forceSelectRoomName?: string }) => {
    const [viewMode] = useState<VastuMode>('VASTU_LAYOUT');
    const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
    const roomsSource = data.rooms_analysis || [];

    const rooms = useMemo(() => getEnrichedRooms(roomsSource, _floorPlanData), [roomsSource, _floorPlanData]);
    const selectedRoom = useMemo(() => rooms.find((r: any) => r.id === selectedRoomId), [rooms, selectedRoomId]);

    const layoutTransform = useMemo(() => {
        if (rooms.length === 0) return { x: 0, y: 0, scale: 1 };
        const box = getBoundingBox(rooms);
        const canvasSize = 600;
        const targetInnerSize = 380;
        const scale = Math.min(targetInnerSize / (box.w || 1), targetInnerSize / (box.h || 1));

        return {
            x: -box.cx * scale + canvasSize / 2,
            y: -box.cy * scale + canvasSize / 2,
            scale
        };
    }, [rooms]);

    useEffect(() => {
        if (forceSelectRoomName) {
            const room = rooms.find((r: any) => r.name?.toLowerCase().includes(forceSelectRoomName.toLowerCase()));
            if (room) setSelectedRoomId(room.id);
        }
    }, [forceSelectRoomName, rooms]);

    return (
        <Box sx={{ width: '100%' }}>
            <Grid container spacing={4}>
                <Grid size={{ xs: 12, md: 7 }}>
                    <VastuCard sx={{ p: 1, overflow: 'hidden', aspectRatio: '1' }}>
                        <VastuCanvasOverlay
                            rooms={rooms} 
                            mode={viewMode} 
                            selectedRoomId={selectedRoomId}
                            onRoomClick={(id: string) => setSelectedRoomId(id === selectedRoomId ? null : id)}
                            onRoomHover={(id: string | null) => setSelectedRoomId(id)}
                            northAngle={data.input_summary?.directionangle || 0}
                            highlightedRoomNames={highlightedRoomNames}
                            layoutTransform={layoutTransform}
                        />
                        <Box sx={{ position: 'absolute', bottom: 30, left: 30, pointerEvents: 'none' }}>
                            <Box sx={{ p: 2, bgcolor: 'rgba(255,255,255,0.8)', backdropFilter: 'blur(8px)', borderRadius: '24px', border: '1px solid #e2e8f0', display: 'flex', gap: 3 }}>
                                <StatusLegendItem label="Ideal" status="Ideal" />
                                <StatusLegendItem label="Warning" status="Good" />
                                <StatusLegendItem label="Avoid" status="Avoid" />
                            </Box>
                        </Box>
                    </VastuCard>
                </Grid>

                <Grid size={{ xs: 12, md: 5 }}>
                    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 3 }}>
                        
                        {/* Orientation Analysis Card matching Image 2 */}
                        <Box sx={{ 
                            p: 4, borderRadius: 4, bgcolor: alpha('#fb923c', 0.04), border: '1px solid #fed7aa',
                            position: 'relative', overflow: 'hidden', minHeight: 380, display: 'flex', flexDirection: 'column'
                        }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 3, mb: 4 }}>
                                <Box sx={{ 
                                    width: 64, height: 64, borderRadius: '50%', bgcolor: 'white', 
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    boxShadow: '0 4px 12px rgba(0,0,0,0.05)', border: '1px solid #f1f5f9'
                                }}>
                                    <Box sx={{ color: '#fb923c', transform: `rotate(${selectedRoom ? data.input_summary?.directionangle || 0 : 45}deg)`, transition: '0.5s' }}>
                                        <Typography sx={{ fontSize: '24px' }}>📍</Typography>
                                    </Box>
                                </Box>
                                <Box>
                                    <Typography sx={{ color: '#fb923c', fontWeight: 900, fontSize: '0.85rem', letterSpacing: '1px', textTransform: 'uppercase' }}>
                                        Orientation
                                    </Typography>
                                    <Typography sx={{ fontWeight: 800, color: '#1e293b', fontSize: '1.2rem' }}>
                                        {selectedRoom?.name || 'Select a room'}
                                    </Typography>
                                </Box>
                                {selectedRoom && (
                                    <Typography sx={{ ml: 'auto', fontWeight: 900, color: '#fb923c', fontSize: '2rem' }}>
                                        {(selectedRoom as any).placement_score || '0'}
                                    </Typography>
                                )}
                            </Box>

                            <Box sx={{ display: 'flex', gap: 4, mb: 4, px: 1 }}>
                                <Box>
                                    <Typography sx={{ color: '#94a3b8', fontSize: '10px', fontWeight: 800, letterSpacing: '1px' }}>DIRECTION</Typography>
                                    <Typography sx={{ fontWeight: 800, fontSize: '14px', color: '#1e293b' }}>{selectedRoom?.true_direction || '—'}</Typography>
                                </Box>
                                <Box>
                                    <Typography sx={{ color: '#94a3b8', fontSize: '10px', fontWeight: 800, letterSpacing: '1px' }}>STATUS</Typography>
                                    <Typography sx={{ fontWeight: 800, fontSize: '14px', color: selectedRoom ? getStatusStyle(selectedRoom.placement_status).color : '#94a3b8' }}>
                                        {selectedRoom ? getStatusStyle(selectedRoom.placement_status).label : '—'}
                                    </Typography>
                                </Box>
                            </Box>

                            <Box sx={{ 
                                mt: 'auto', p: 4, bgcolor: 'white', borderRadius: '32px', border: '1px solid #f1f5f9',
                                boxShadow: '0 4px 20px rgba(0,0,0,0.02)'
                            }}>
                                <Typography sx={{ color: '#fb923c', fontWeight: 900, fontSize: '11px', letterSpacing: '1px', mb: 2 }}>
                                    VASTU ADVICE
                                </Typography>
                                <Typography sx={{ fontSize: '14px', color: '#475569', lineHeight: 1.7, fontWeight: 500 }}>
                                    {selectedRoom ? (
                                        selectedRoom.placement_status === 'Ideal'
                                            ? `This ${selectedRoom.name} is in an ideal placement, ensuring positive energy and functional harmony according to solar principles.`
                                            : (selectedRoom.recommendations?.[0] || 'Remedial measures suggested for this orientation.')
                                    ) : 'Select a room in the layout to view specific orientation analysis and engineering remedies.'}
                                </Typography>
                            </Box>
                        </Box>

                    </Box>
                </Grid>
            </Grid>
        </Box>
    );
};