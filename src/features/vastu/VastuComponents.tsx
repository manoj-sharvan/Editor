import React, { useRef, useEffect, useMemo, useState } from 'react';
import { 
    Box, 
    Typography, 
    Paper, 
    alpha, 
    Grid, 
    LinearProgress
} from '@mui/material';
import {
    ArrowForward as ArrowForwardIcon,
    Download as DownloadIcon,
    CheckCircle as CheckCircleIcon,
    Warning as WarningIcon,
    North
} from '@mui/icons-material';

import CommonButton from '../../components/CommonButton';
import CommonIconButton from '../../components/CommonIconButton';
import CommonChip from '../../components/CommonChip';
import CommonTab from '../../components/CommonTab';
import CommonTable, { type ITableColumn } from '../../components/CommonTable';
import Label from '../../components/CommonLabel';
import SubLabel from '../../components/CommonSubLabel';
import SubTitle from '../../components/CommonSubTitle';

import type { 
    VastuReportData, 
    RoomData
} from './vastuUtils';
import { 
    ELEMENT_COLORS,
    getStatusStyle,
    VASTU_THEME as THEME,
    getDirectionRotation,
    getBoundingBox
} from './vastuUtils';

// --- Shared Section Wrapper ---
export const ReportSection = ({ 
    id, title, subtitle, label, description, showDot = true, dotColor = '#f97316', children 
}: { 
    id?: string, title?: string, subtitle?: string, label?: string, description?: string, showDot?: boolean, dotColor?: string, children: React.ReactNode 
}) => (
    <Box id={id} sx={{ mb: 10, scrollMarginTop: '100px' }}>
        {title && (
            <Box sx={{ mb: 4.5 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', mb: 1.2, gap: 2 }}>
                    {showDot && (
                        <Box sx={{ 
                            width: 10, height: 10, borderRadius: '50%', bgcolor: dotColor,
                            boxShadow: `0 0 12px ${alpha(dotColor, 0.4)}`
                        }} />
                    )}
                    <Typography sx={{ fontSize: '22px', fontWeight: 900, color: '#1e293b', letterSpacing: '-0.5px' }}>{title}</Typography>
                    {label && (
                        <CommonChip label={label} size="small" sx={{ 
                            height: 22, fontSize: '10px', fontWeight: 900, bgcolor: alpha(dotColor, 0.08), color: dotColor, 
                            border: `1.2px solid ${alpha(dotColor, 0.2)}`, px: 0.5 
                        }} />
                    )}
                </Box>
                <Box sx={{ pl: showDot ? 3.5 : 0 }}>
                    {subtitle && <Typography sx={{ fontSize: '14px', fontWeight: 800, color: '#64748b', mb: 0.5 }}>{subtitle}</Typography>}
                    {description && <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#94a3b8', opacity: 0.8, lineHeight: 1.6 }}>{description}</Typography>}
                </Box>
            </Box>
        )}
        <Box sx={{ width: '100%' }}>{children}</Box>
    </Box>
);

// --- Status Chip ---
export const VastuStatusChip = ({ status, sx = {} }: { status: string, sx?: any }) => {
    const s = getStatusStyle(status);
    return (
        <CommonChip 
            label={status} 
            size="small" 
            sx={{ fontWeight: 900, bgcolor: s.bg, color: s.color, border: `1.2px solid ${alpha(s.color, 0.2)}`, borderRadius: '8px', px: 1, ...sx }} 
        />
    );
};

// --- Modern Header ---
export const ModernReportHeader = ({ data }: { data: VastuReportData }) => (
    <Paper elevation={0} sx={{ 
        p: 6, borderRadius: 2, border: '1px solid #e0e0e0', mb: 6,
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        bgcolor: 'white'
    }}>
        <Box>
            <SubTitle subtitle={data?.input_summary?.project_name || 'Project Analysis'} sx={{ mb: 1, fontWeight: 900, fontSize: '2rem' }} />
            <SubLabel sublabel={data?.input_summary?.project_location || 'Location Not Specified'} sx={{ mb: 4, display: 'block' }} />
            
            <Box sx={{ display: 'flex', gap: 6 }}>
                {[
                    { l: 'SITE AREA', v: `${data?.input_summary?.total_area_sqm || 0} m²` },
                    { l: 'FLOORS', v: data?.input_summary?.floors || 1 },
                    { l: 'TOTAL ROOMS', v: data?.input_summary?.total_rooms || 0 },
                ].map(s => (
                    <Box key={s.l}>
                        <SubLabel sublabel={s.l} sx={{ letterSpacing: '0.5px', mb: 0.5, display: 'block' }} />
                        <Label label={String(s.v)} sx={{ fontWeight: 900 }} />
                    </Box>
                ))}
            </Box>
        </Box>

        <Box sx={{ 
            textAlign: 'center', p: 5, px: 7, bgcolor: '#fbfcfd', borderRadius: '16px', border: '1px solid #f1f5f9', minWidth: 220
        }}>
            <SubLabel sublabel="VASTU SCORE" sx={{ letterSpacing: '1px', textTransform: 'uppercase', display: 'block', mb: 1 }} />
            <Typography variant="h2" fontWeight={900} color="#f43f5e" sx={{ lineHeight: 1 }}>{data?.vastu_scores?.final_score || 0}</Typography>
            <Typography variant="h6" fontWeight={800} color="#94a3b8" sx={{ mt: 1, opacity: 0.8 }}>/ 100</Typography>
        </Box>
    </Paper>
);

// --- Overview Row ---
export const ExecutiveOverview = ({ data }: { data: VastuReportData }) => {
    const rooms = data?.rooms_analysis || [];
    const stats = [
        { label: 'TOTAL ISSUES', value: rooms.filter(r => r.placement_status === 'Avoid').length, status: 'Requires Attention', color: '#ef4444' },
        { label: 'GOOD ROOMS', value: rooms.filter(r => r.placement_status === 'Ideal').length, status: 'Optimized', color: '#10b981' },
        { label: 'NEUTRAL', value: rooms.filter(r => r.placement_status === 'Neutral').length, status: 'Functional', color: '#64748b' },
        { label: 'MAIN ENTRY', value: 'Analyzed', status: 'Status', color: '#10b981' },
    ];

    return (
        <Grid container spacing={4} sx={{ mb: 6 }}>
            {stats.map(s => (
                <Grid key={s.label} size={{ xs: 12, sm: 6, md: 3 }}>
                    <Paper elevation={0} sx={{ 
                        p: 4.5, px: 5, borderRadius: 2, border: '1px solid #e0e0e0', position: 'relative', bgcolor: 'white',
                        transition: '0.3s', '&:hover': { transform: 'translateY(-4px)', boxShadow: '0 12px 30px rgba(0,0,0,0.04)' }
                    }}>
                        <Box sx={{ position: 'absolute', top: 35, right: 35, width: 10, height: 10, borderRadius: '50%', bgcolor: s.color }} />
                        <Typography variant="caption" fontWeight={900} color="#94a3b8" sx={{ letterSpacing: '0.8px', textTransform: 'uppercase' }}>{s.label}</Typography>
                        <Box sx={{ mt: 2.5, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                            <Typography variant="h4" fontWeight={900} color="#1e293b">{s.value}</Typography>
                            <CommonChip label={s.status} size="small" sx={{ height: 24, fontSize: '0.7rem', fontWeight: 900, bgcolor: alpha(s.color, 0.05), color: s.color, border: `1.2px solid ${alpha(s.color, 0.1)}`, px: 1 }} />
                        </Box>
                    </Paper>
                </Grid>
            ))}
        </Grid>
    );
};

// --- Score Metrics ---
export const ModernScoreBreakdown = ({ scores }: { scores: any }) => {
    const s = scores || {};
    const metrics = [
        { label: "Overall Placement", value: s.placement_score || 0, desc: "Positions of rooms relative to directions" },
        { label: "Entrance Energy", value: s.entrance_score || 0, desc: "Flow of energy from main entry" },
        { label: "Elemental Balance", value: s.element_score || 0, desc: "Harmony of Fire, Water, Earth, Air, Space" },
    ];

    return (
        <Grid container spacing={4} sx={{ mb: 6 }}>
            {metrics.map(m => (
                <Grid size={{ xs: 12, md: 4 }} key={m.label}>
                    <Paper elevation={0} sx={{ p: 5, px: 6, borderRadius: 2, border: '1px solid #e0e0e0', bgcolor: 'white' }}>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 3.5 }}>
                            <Box>
                                <Typography variant="subtitle1" fontWeight={900} color="#1e293b">{m.label}</Typography>
                                <Typography variant="caption" fontWeight={600} color="#94a3b8" sx={{ display: 'block', mt: 0.5 }}>{m.desc}</Typography>
                            </Box>
                            <Typography variant="h4" fontWeight={900} color="#f43f5e" sx={{ whiteSpace: 'nowrap' }}>
                                {m.value} <Typography component="span" variant="caption" fontWeight={700} color="#94a3b8">/100</Typography>
                            </Typography>
                        </Box>
                        <LinearProgress variant="determinate" value={m.value} sx={{ height: 12, borderRadius: 6, bgcolor: '#f1f5f9', '& .MuiLinearProgress-bar': { bgcolor: m.value > 70 ? '#10b981' : (m.value > 40 ? '#f59e0b' : '#f43f5e') } }} />
                    </Paper>
                </Grid>
            ))}
        </Grid>
    );
};

// --- Entrance Analysis ---
export const MainEntranceAnalysis = ({ details, score }: { details: any, score: number }) => (
    <Paper elevation={0} sx={{ borderRadius: 2, border: '1px solid #e0e0e0', overflow: 'hidden', bgcolor: 'white', mb: 6 }}>
        <Box sx={{ p: 4.5, bgcolor: '#fff1f2', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Box>
                <Typography variant="subtitle2" fontWeight={800} color="#9f1239">Main Entrance Analysis</Typography>
                <Typography variant="caption" fontWeight={700} color="#f43f5e">Calculated Score: {score}/100</Typography>
            </Box>
            <Typography variant="h5">{score >= 70 ? '✅' : '⚠️'}</Typography>
        </Box>
        <Box sx={{ p: 5, pb: 2 }}>
            <Grid container spacing={4}>
                <Grid size={{ xs: 6 }}>
                    <Typography variant="caption" fontWeight={900} color="#94a3b8" sx={{ letterSpacing: '1px', display: 'block', mb: 2 }}>DIRECTION</Typography>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2.5 }}>
                        <Box sx={{ width: 56, height: 56, borderRadius: '50%', border: `2px solid ${score >= 70 ? '#22c55e' : '#f43f5e'}`, color: score >= 70 ? '#22c55e' : '#f43f5e', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <North sx={{ transform: `rotate(${getDirectionRotation(details?.direction)}deg)`, fontSize: 28 }} />
                        </Box>
                        <Typography variant="h4" fontWeight={900} color="#1e293b">{details?.direction || 'Unknown'}</Typography>
                    </Box>
                </Grid>
                <Grid size={{ xs: 6 }}>
                    <Typography variant="caption" fontWeight={900} color="#94a3b8" sx={{ letterSpacing: '1px', display: 'block', mb: 2 }}>STATUS</Typography>
                    <CommonChip label={score >= 70 ? "Optimal Position" : "Needs Remediation"} sx={{ bgcolor: score >= 70 ? '#22c55e' : '#fb7185', color: 'white', fontWeight: 900, px: 2, height: 32 }} />
                </Grid>
            </Grid>
        </Box>
        <Box sx={{ p: 5, pt: 0 }}>
             <Box sx={{ p: 4, borderRadius: 5, border: `2px dashed ${score >= 70 ? '#22c55e' : '#fb7185'}`, bgcolor: alpha(score >= 70 ? '#22c55e' : '#fb7185', 0.05) }}>
                 <Typography variant="caption" fontWeight={900} color={score >= 70 ? '#22c55e' : '#f43f5e'} sx={{ display: 'block', mb: 1, textTransform: 'uppercase' }}>Expert Insight</Typography>
                 <Typography variant="body1" sx={{ color: score >= 70 ? '#166534' : '#9f1239', fontWeight: 700, lineHeight: 1.6 }}>{details?.corrective_action || "The entrance energy flow analysis suggests careful alignment of the main portal."}</Typography>
             </Box>
        </Box>
    </Paper>
);

// --- Rooms Table ---
export const ModernRoomsTable = ({ rooms, onSelectRoom }: { rooms: RoomData[], onSelectRoom?: (room: RoomData) => void }) => {
    const [tab, setTab] = React.useState(0);
    const filter = ['All', 'Ideal', 'Good', 'Avoid', 'Neutral'][tab];
    const filteredRooms = filter === 'All' ? rooms : rooms.filter(r => r.placement_status === filter);

    const tabsList = ['All', 'Ideal', 'Good', 'Avoid', 'Neutral'].map(l => ({ value: l, label: l }));

    const columns: ITableColumn[] = [
        {
            Field: 'name', DisplayName: 'ROOM NAME', width: '40%',
            render: (room: RoomData) => (
                <Box sx={{ py: 2 }}>
                    <Typography variant="subtitle2" fontWeight={800} color="#1e293b">{room.name}</Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ opacity: 0.7, fontWeight: 700 }}>{room.type} • {room.area_sqm} M²</Typography>
                </Box>
            )
        },
        { Field: 'true_direction', DisplayName: 'DIRECTION', width: '25%', render: (r: RoomData) => <Typography variant="body2" fontWeight={800} color="#1e293b">{r.true_direction}</Typography> },
        { Field: 'status', DisplayName: 'STATUS', width: '25%', render: (r: RoomData) => <VastuStatusChip status={r.placement_status} /> },
        {
            Field: 'action', DisplayName: 'ACTION', align: 'right', width: '10%',
            render: (r: RoomData) => (
                <CommonIconButton size="medium" sx={{ color: '#10b981', bgcolor: alpha('#10b981', 0.05) }} onClick={() => onSelectRoom?.(r)}>
                    <ArrowForwardIcon fontSize="small" />
                </CommonIconButton>
            )
        }
    ];

    return (
        <Paper elevation={0} sx={{ border: `1px solid #e0e0e0`, borderRadius: 2, overflow: 'hidden', bgcolor: 'white' }}>
            <Box sx={{ px: 4, pt: 2, borderBottom: '1.5px solid #f1f5f9' }}>
                <CommonTab 
                    tabs={tabsList} 
                    value={filter} 
                    onChange={(_, v) => setTab(['All', 'Ideal', 'Good', 'Avoid', 'Neutral'].indexOf(v))} 
                    showDivider={false} 
                    tabSx={{ minWidth: 80 }}
                />
            </Box>
            
            <Box sx={{ px: 2, mt: 3, pb: 3 }}>
                <CommonTable rowData={filteredRooms} columns={columns} height={400} stickyHeader={true} />
            </Box>
        </Paper>
    );
};

// --- Elemental Balance ---
export const ModernElementalBalance = ({ elements }: { elements: any }) => {
    const details = elements.element_details || {};
    const mainElements = ['Earth', 'Water', 'Fire', 'Air'];
    const spaceElement = details['Space'];

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 5, mb: 6 }}>
            <Grid container spacing={4}>
                {mainElements.map(name => {
                    const info = details[name] || { actual_percentage: 0, ideal_percentage: 25 };
                    const letter = name.charAt(0);
                    return (
                        <Grid size={{ xs: 12, sm: 6, md: 3 }} key={name}>
                            <Paper elevation={0} sx={{ p: 5, textAlign: 'center', borderRadius: 2, border: `1px solid #e0e0e0`, bgcolor: 'white' }}>
                                <Box sx={{ 
                                    width: 72, height: 72, borderRadius: '50%', bgcolor: alpha(ELEMENT_COLORS[name] || '#000', 0.05), color: ELEMENT_COLORS[name] || '#000', 
                                    display: 'flex', alignItems: 'center', justifyContent: 'center', mx: 'auto', mb: 3.5, fontSize: '2rem', fontWeight: 900,
                                    border: `2px solid ${alpha(ELEMENT_COLORS[name] || '#000', 0.2)}`
                                }}>
                                    {letter}
                                </Box>
                                <Typography variant="h6" fontWeight={900} color="#1e293b">{name}</Typography>
                                <Typography variant="caption" fontWeight={800} color="#94a3b8" display="block" sx={{ mb: 4.5 }}>Target: {info.ideal_percentage}%</Typography>
                                <Box sx={{ px: 2 }}>
                                    <LinearProgress variant="determinate" value={info.actual_percentage} sx={{ height: 10, borderRadius: 5, bgcolor: '#f1f5f9', '& .MuiLinearProgress-bar': { bgcolor: ELEMENT_COLORS[name] || '#000' } }} />
                                    <Typography variant="h5" fontWeight={900} color={ELEMENT_COLORS[name] || '#000'} sx={{ mt: 3 }}>{info.actual_percentage.toFixed(1)}%</Typography>
                                </Box>
                            </Paper>
                        </Grid>
                    );
                })}
            </Grid>
            {spaceElement && (
                <Paper elevation={0} sx={{ p: 6, px: 8, borderRadius: 2, border: `1px solid #e0e0e0`, bgcolor: 'white', textAlign: 'center' }}>
                    <Box sx={{ 
                        width: 80, height: 80, borderRadius: '50%', bgcolor: alpha('#8b5cf6', 0.05), color: '#8b5cf6', 
                        display: 'flex', alignItems: 'center', justifyContent: 'center', mx: 'auto', mb: 3, fontSize: '2.5rem', fontWeight: 900,
                        border: `2.5px solid ${alpha('#8b5cf6', 0.2)}`
                    }}>S</Box>
                    <Typography variant="h5" fontWeight={900} color="#1e293b">Space</Typography>
                    <Typography variant="caption" fontWeight={800} color="#94a3b8" display="block" sx={{ mb: 5 }}>Target: {spaceElement.ideal_percentage}%</Typography>
                    <Box sx={{ maxWidth: 900, mx: 'auto', px: 2 }}>
                        <LinearProgress variant="determinate" value={spaceElement.actual_percentage} sx={{ height: 14, borderRadius: 7, bgcolor: '#f1f5f9', '& .MuiLinearProgress-bar': { bgcolor: '#8b5cf6' } }} />
                        <Typography variant="h4" fontWeight={900} color="#8b5cf6" sx={{ mt: 3 }}>{spaceElement.actual_percentage.toFixed(1)}%</Typography>
                    </Box>
                </Paper>
            )}
        </Box>
    );
};

// --- Recommendations ---
export const ModernRecommendations = ({ items = [], onDownload, isDownloading }: { items?: string[], onDownload: () => void, isDownloading?: boolean }) => (
    <Box sx={{ mb: 10 }}>
        <Paper elevation={0} sx={{ p: 5, px: 8, borderRadius: 2, border: '1px solid #e0e0e0', bgcolor: 'white', display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 4 }}>
            <Box>
                <Typography variant="h5" fontWeight={900} color="#1e293b">Expert Recommendations</Typography>
                <Typography variant="body1" fontWeight={600} color="#94a3b8">Comprehensive steps to harmonize your Vastu project</Typography>
            </Box>
            <CommonButton 
                variant="contained" 
                startIcon={<DownloadIcon />} 
                onClick={onDownload}
                disabled={isDownloading}
                loading={isDownloading}
                name={isDownloading ? 'Generating...' : 'Download PDF Report'}
                sx={{ borderRadius: 2, px: 6, py: 1.5, fontWeight: 900 }}
            />
        </Paper>

        <Grid container spacing={4}>
            {items.map((rec, i) => (
                <Grid size={{ xs: 12, md: 6 }} key={i}>
                    <Paper elevation={0} sx={{ 
                        p: 4.5, borderRadius: 2, border: '1.2px solid #CCFBF1', bgcolor: alpha('#CCFBF1', 0.1),
                        display: 'flex', gap: 4, alignItems: 'center'
                    }}>
                        <Box sx={{ 
                            width: 52, height: 52, borderRadius: '50%', bgcolor: '#00A99D', color: 'white', 
                            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                            fontWeight: 900, fontSize: '1.2rem', boxShadow: '0 4px 12px rgba(0, 169, 157, 0.15)'
                        }}>{i+1}</Box>
                        <Typography variant="body1" fontWeight={700} color="#134e4a" sx={{ lineHeight: 1.6 }}>{rec}</Typography>
                    </Paper>
                </Grid>
            ))}
        </Grid>
    </Box>
);

// --- Brahmasthan ---
export const BrahmasthanCard = ({ data }: { data: any }) => {
    const isCompliant = data?.compliance?.includes("Compliant") || data?.is_compliant || false;
    return (
        <Paper elevation={0} sx={{ p: 4, borderRadius: 5, border: `1px solid ${THEME.border}`, background: 'linear-gradient(to right, #fdfbf7, #ffffff)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Box sx={{ display: 'flex', gap: 3, alignItems: 'center' }}>
                <Box sx={{ fontSize: '2rem' }}>☸️</Box>
                <Box>
                    <Typography variant="h6" fontWeight={900}>Brahmasthan Center</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 500 }}>{data?.recommendation || "Ensure the geometric center remains unobstructed for balanced energy."}</Typography>
                </Box>
            </Box>
            <VastuStatusChip status={isCompliant ? 'Ideal' : 'Avoid'} sx={{ height: 32, px: 2, fontSize: '0.85rem' }} />
        </Paper>
    );
};

// --- Room Side Modal ---
export const RoomDetailModal = ({ room, onClose }: { room: RoomData, onClose: () => void }) => {
    if (!room) return null;

    return (
        <Box onClick={onClose} sx={{ position: 'fixed', inset: 0, bgcolor: 'rgba(15, 23, 42, 0.4)', backdropFilter: 'blur(10px)', zIndex: 1400, display: 'flex', justifyContent: 'flex-end', alignItems: 'stretch' }}>
            <Paper onClick={(e) => e.stopPropagation()} sx={{ width: { xs: '100%', md: 540 }, height: '100%', bgcolor: 'white', display: 'flex', flexDirection: 'column' }}>
                <Box sx={{ p: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'center', bgcolor: THEME.background, borderBottom: `1px solid ${THEME.border}` }}>
                    <Box>
                        <VastuStatusChip status={room.placement_status} sx={{ mb: 1 }} />
                        <Typography variant="h4" fontWeight={900}>{room.name}</Typography>
                        <Typography variant="body2" color="text.secondary">{room.type} • {room.true_direction} Area</Typography>
                    </Box>
                    <CommonIconButton onClick={onClose} sx={{ color: THEME.text }}><ArrowForwardIcon sx={{ transform: 'rotate(180deg)' }} /></CommonIconButton>
                </Box>
                <Box sx={{ p: 4, flex: 1, overflowY: 'auto' }}>
                    <Box sx={{ mb: 4 }}>
                        <Typography variant="caption" fontWeight={900} color="text.disabled" sx={{ textTransform: 'uppercase', letterSpacing: '1px', display: 'block', mb: 2 }}>Zonal Analysis</Typography>
                        <Grid container spacing={2}>
                            {Object.entries(room.vastu_compliance || {}).map(([key, val]) => {
                                if (key === 'overall') return null;
                                const isPos = val === true || val === 'Ideal' || val === 'Good';
                                return (
                                    <Grid size={{ xs: 12 }} key={key}>
                                        <Box sx={{ p: 2, border: `1px solid ${THEME.border}`, borderRadius: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center', bgcolor: isPos ? 'white' : alpha(THEME.error, 0.02) }}>
                                            <Typography variant="body2" fontWeight={800} color={THEME.text} sx={{ textTransform: 'capitalize' }}>{key.replace(/_/g, ' ')}</Typography>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                {isPos ? <CheckCircleIcon sx={{ color: THEME.success, fontSize: 18 }} /> : <WarningIcon sx={{ color: THEME.error, fontSize: 18 }} />}
                                                <Typography variant="caption" fontWeight={900} color={isPos ? THEME.success : THEME.error}>{String(val)}</Typography>
                                            </Box>
                                        </Box>
                                    </Grid>
                                );
                            })}
                        </Grid>
                    </Box>
                    {room.recommendations && room.recommendations.length > 0 && (
                        <Box>
                            <Typography variant="caption" fontWeight={900} color="text.disabled" sx={{ textTransform: 'uppercase', letterSpacing: '1px' , display: 'block', mb: 2 }}>Corrective Steps</Typography>
                            {room.recommendations.map((rec, i) => (
                                <Box key={i} sx={{ p: 2, bgcolor: alpha(THEME.primary, 0.05), border: `1px dashed ${alpha(THEME.primary, 0.3)}`, borderRadius: 2, mb: 1.5 }}>
                                    <Typography variant="body2" color="#0f766e" sx={{ lineHeight: 1.6 }}>{rec}</Typography>
                                </Box>
                            ))}
                        </Box>
                    )}
                </Box>
            </Paper>
        </Box>
    );
};

// ============================================
// VASTU CANVAS OVERLAY & VISUAL ENGINE
// ============================================

export type VastuMode = 'FLOOR_PLAN' | 'VASTU_LAYOUT' | 'DIRECTION_ANALYSIS';

export const VastuCanvasOverlay: React.FC<{
    mode: VastuMode;
    northAngle?: number;
    rooms?: any[];
    layoutTransform?: { x: number; y: number; scale: number };
    onRoomClick?: (roomId: string) => void;
    onRoomHover?: (roomId: string | null) => void;
    selectedRoomId?: string | null;
    highlightedRoomNames?: string[];
}> = ({
    mode,
    northAngle = 0,
    rooms = [],
    layoutTransform = { x: 0, y: 0, scale: 1 },
    onRoomClick,
    onRoomHover,
    selectedRoomId,
    highlightedRoomNames = []
}) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);

    const isInsidePolygon = (x: number, y: number, points: number[]) => {
        let inside = false;
        for (let i = 0, j = points.length - 2; i < points.length; i += 2) {
            const xi = points[i], yi = points[i+1];
            const xj = points[j], yj = points[j+1];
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
            const points = (room.geometry?.points || "").trim().split(/[\s,]+/).map(Number);
            if (points.length >= 6 && isInsidePolygon(tx, ty, points)) return room.id;
        }
        return null;
    };

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        canvas.width = 600;
        canvas.height = 600;
        const w = 600, h = 600;
        const centerX = 300, centerY = 300, outerRadius = 220;
        ctx.clearRect(0, 0, w, h);

        if (mode === 'VASTU_LAYOUT') {
            ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 15;
            ctx.beginPath(); ctx.arc(centerX, centerY, outerRadius + 15, 0, Math.PI * 2); ctx.stroke();
            const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
            dirs.forEach((d, i) => {
                const angle = (i * 45 - 90 + northAngle) * Math.PI / 180;
                const lx = centerX + (outerRadius + 30) * Math.cos(angle), ly = centerY + (outerRadius + 30) * Math.sin(angle);
                ctx.fillStyle = d === 'N' ? '#ef4444' : '#64748b'; ctx.font = 'bold 16px Inter'; ctx.textAlign = 'center'; ctx.fillText(d, lx, ly);
            });
            ctx.save(); ctx.beginPath(); ctx.arc(centerX, centerY, outerRadius - 10, 0, Math.PI * 2); ctx.clip();
            ctx.save(); ctx.translate(layoutTransform.x, layoutTransform.y); ctx.scale(layoutTransform.scale, layoutTransform.scale);
            rooms.forEach(room => {
                const points = (room.geometry?.points || "").trim().split(/[\s,]+/).map(Number);
                if (points.length < 6) return;
                const isSelected = room.id === selectedRoomId;
                const isHighlighted = highlightedRoomNames.some(name => room.name?.toLowerCase().includes(name.toLowerCase()));
                const statusColor = getStatusStyle(room.placement_status).color;
                ctx.fillStyle = isHighlighted ? alpha('#00A99D', 0.4) : alpha(statusColor, 0.15);
                ctx.strokeStyle = (isSelected || isHighlighted) ? '#00A99D' : statusColor;
                ctx.lineWidth = (isSelected || isHighlighted) ? (4 / layoutTransform.scale) : (1.5 / layoutTransform.scale);
                ctx.beginPath(); ctx.moveTo(points[0], points[1]);
                for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i+1]);
                ctx.closePath(); ctx.fill(); ctx.stroke();
                ctx.fillStyle = (isSelected || isHighlighted) ? '#0f172a' : '#475569';
                ctx.font = `600 ${10 / layoutTransform.scale}px Inter`; ctx.fillText(room.name, room.geometry.cx, room.geometry.cy);
            });
            ctx.restore(); ctx.restore();
            ctx.save(); ctx.translate(centerX, centerY); ctx.rotate((northAngle * Math.PI) / 180);
            ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
            ctx.beginPath(); ctx.ellipse(0, 0, outerRadius - 30, outerRadius/2.5, 0, 0, Math.PI, true); ctx.stroke();
            ctx.restore();
        }
    }, [northAngle, mode, rooms, layoutTransform, selectedRoomId]);

    return (
        <Box sx={{ width: '100%', height: '100%', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
            <canvas ref={canvasRef} onMouseMove={(e) => { const id = getRoomAtCoords(e.clientX, e.clientY); onRoomHover?.(id); }} onClick={(e) => { const id = getRoomAtCoords(e.clientX, e.clientY); if(id) onRoomClick?.(id); }} style={{ maxWidth: '100%', maxHeight: '100%', cursor: 'pointer' }} />
        </Box>
    );
};

export const VastuVisualEngine = ({ data, _floorPlanData, highlightedRoomNames = [] }: { data: any, _floorPlanData?: any, highlightedRoomNames?: string[] }) => {
    const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
    const roomsSource = data.rooms_analysis || [];

    const rooms = useMemo(() => {
        if (!_floorPlanData) return roomsSource;
        const layer = _floorPlanData.layers ? _floorPlanData.layers[_floorPlanData.selectedLayer] : _floorPlanData;
        if (!layer || !layer.areas) return roomsSource;
        const areas = Object.values(layer.areas) as any[];
        return areas.map((area: any) => {
            const analyticalRoom = roomsSource.find((r: any) => (r.id === area.id) || (r.name?.toLowerCase() === area.name?.toLowerCase()));
            const vIds = area.vertices || [];
            const points = vIds.map((vId: string) => { 
                const v = layer.vertices?.[vId]; 
                return v ? `${v.x},${v.y}` : null; 
            }).filter(Boolean).join(' ');
            
            let sx = 0, sy = 0, c = 0; 
            vIds.forEach((vId: string) => { 
                const v = layer.vertices?.[vId]; 
                if(v){sx+=v.x; sy+=v.y; c++;}
            });
            return { 
                ...analyticalRoom, 
                id: area.id, 
                name: area.name || analyticalRoom?.name || 'Area', 
                geometry: { 
                    points: points || "0,0", 
                    cx: c > 0 ? sx/c : 0, 
                    cy: c > 0 ? sy/c : 0 
                } 
            };
        });
    }, [roomsSource, _floorPlanData]);

    const selectedRoom = useMemo(() => rooms.find((r: any) => r.id === selectedRoomId), [rooms, selectedRoomId]);

    const lt = useMemo(() => {
        if (rooms.length === 0) return { x: 0, y: 0, scale: 1 };
        const box = getBoundingBox(rooms);
        const scale = Math.min(380 / (box.w || 1), 380 / (box.h || 1));
        return { x: -box.cx * scale + 300, y: -box.cy * scale + 300, scale };
    }, [rooms]);

    return (
        <Box sx={{ width: '100%' }}>
            <Grid container spacing={4}>
                <Grid size={{ xs: 12, md: 7 }}>
                    <Paper elevation={0} sx={{ p: 1, borderRadius: 2, border: '1px solid #e0e0e0', aspectRatio: '1', position: 'relative', bgcolor: 'white' }}>
                        <VastuCanvasOverlay rooms={rooms} mode="VASTU_LAYOUT" selectedRoomId={selectedRoomId} onRoomClick={setSelectedRoomId} onRoomHover={setSelectedRoomId} northAngle={data.input_summary?.directionangle || 0} highlightedRoomNames={highlightedRoomNames} layoutTransform={lt} />
                    </Paper>
                </Grid>
                <Grid size={{ xs: 12, md: 5 }}>
                    <Paper elevation={0} sx={{ p: 4, borderRadius: 2, bgcolor: alpha('#fb923c', 0.05), border: '1.5px solid #fed7aa', display: 'flex', flexDirection: 'column', gap: 4 }}>
                         <Box sx={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <Box sx={{ width: 80, height: 80, borderRadius: '50%', border: '6px solid white', display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: 'white', transform: `rotate(${getDirectionRotation(selectedRoom?.true_direction || 'Southwest')}deg)`, transition: 'transform 0.6s' }}>
                                <Box sx={{ width: 6, height: 50, bgcolor: '#fb923c', borderRadius: 3 }} />
                            </Box>
                             <Box>
                                 <Typography variant="subtitle2" fontWeight={900} color="#fb923c">{selectedRoom?.true_direction || 'Orientation'}</Typography>
                                 <Typography variant="h6" fontWeight={800}>{selectedRoom?.name || 'Select Area'}</Typography>
                             </Box>
                         </Box>
                         <Box sx={{ p: 3, bgcolor: 'white', borderRadius: 4, border: '1px solid #e2e8f0' }}>
                             <Typography variant="body2" sx={{ fontWeight: 700 }}>{selectedRoom ? (selectedRoom.recommendations?.[0] || 'Vastu safe zone.') : 'Select a room in the layout to view analysis.'}</Typography>
                         </Box>
                    </Paper>
                </Grid>
            </Grid>
        </Box>
    );
};
