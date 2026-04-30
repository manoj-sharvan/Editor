import React from 'react';
import { 
    Box, 
    Typography, 
    alpha, 
    Grid, 
    Chip, 
    IconButton, 
    LinearProgress, 
    Tabs, 
    Tab,
    type BoxProps
} from '@mui/material';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import DownloadIcon from '@mui/icons-material/Download';
import type { 
    VastuReportData, 
    RoomData
} from './vastuUtils';
import {
    ELEMENT_COLORS,
    getStatusStyle,
    getDirectionRotation
} from './vastuUtils';
import CommonTable from '../../components/CommonTable';
import type { ITableColumn } from '../../components/CommonTable';
import Label from '../../components/CommonLabel';
import SubLabel from '../../components/CommonSubLabel';
import SubTitle from '../../components/CommonSubTitle';
import CommonButton from '../../components/CommonButton';

/**
 * VastuRow: A reusable row for label-value pairs.
 */
export const VastuRow = ({ label, value, valueColor }: { label: string, value: string | number, valueColor?: string }) => (
    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', py: 1 }}>
        <SubLabel sublabel={label} />
        <Label label={String(value)} sx={{ color: valueColor, fontWeight: 900 }} />
    </Box>
);

/**
 * VastuSection: A reusable section wrapper with a title and a dot indicator.
 */
export const VastuSection = ({ id, title, label, dotColor = '#f97316', children }: { id?: string, title?: string, label?: string, dotColor?: string, children: React.ReactNode }) => (
    <Box id={id} sx={{ mb: 10, scrollMarginTop: '100px' }}>
        {title && (
            <Box sx={{ mb: 4.5 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', mb: 1.2, gap: 2 }}>
                    <Box sx={{ 
                        width: 10, height: 10, borderRadius: '50%', bgcolor: dotColor,
                        boxShadow: `0 0 12px ${alpha(dotColor, 0.4)}`
                    }} />
                    <SubTitle subtitle={title} sx={{ fontSize: '22px', mb: 0 }} />
                    {label && (
                        <Box sx={{ 
                            height: 22, fontSize: '10px', fontWeight: 900, bgcolor: alpha(dotColor, 0.08), color: dotColor, 
                            border: `1.2px solid ${alpha(dotColor, 0.2)}`, px: 1, borderRadius: '4px', display: 'flex', alignItems: 'center' 
                        }}>{label}</Box>
                    )}
                </Box>
            </Box>
        )}
        <Box sx={{ width: '100%' }}>{children}</Box>
    </Box>
);

/**
 * VastuCard: Standardized card leveraging common components.
 */
export const VastuCard = ({ children, sx = {}, ...props }: { children: React.ReactNode, sx?: any } & BoxProps) => (
    <Box sx={{ 
        bgcolor: 'white', borderRadius: 2, border: '1px solid #e2e8f0', p: 4, position: 'relative',
        boxShadow: '0 4px 12px rgba(0,0,0,0.03)', ...sx 
    }} {...props}>
        {children}
    </Box>
);

// --- COMPOSITE COMPONENTS ---

/**
 * Project Header Card (Image 1 top card)
 */
export const ModernReportHeader = ({ data }: { data: VastuReportData }) => (
    <VastuCard sx={{ p: 6, mb: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Box>
            <SubTitle subtitle={data?.input_summary?.project_name || 'Vastu Analysis'} sx={{ mb: 1, fontWeight: 900, fontSize: '2rem' }} />
            <SubLabel sublabel={data?.input_summary?.project_location || 'Address Not Registered'} sx={{ mb: 4, display: 'block' }} />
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
        <Box sx={{ textAlign: 'center', p: 5, px: 7, bgcolor: '#fbfcfd', borderRadius: '16px', border: '1px solid #f1f5f9', minWidth: 220 }}>
            <SubLabel sublabel="VASTU SCORE" sx={{ letterSpacing: '1px', textTransform: 'uppercase', display: 'block', mb: 1 }} />
            <Label label={String(data?.vastu_scores?.final_score || 0)} sx={{ fontSize: '3rem', color: '#f43f5e', lineHeight: 1 }} />
            <SubLabel sublabel="/ 100" sx={{ mt: 1, display: 'block' }} />
        </Box>
    </VastuCard>
);

/**
 * VastuStatCard: A premium card for analytical metrics matching Image 4.
 */
const VastuStatCard = ({ label, value, status, color }: { label: string, value: string | number, status: string, color: string }) => (
    <Box sx={{ 
        bgcolor: 'white', border: '1px solid #f1f5f9', borderRadius: 4, px: 4, py: 3,
        position: 'relative', overflow: 'hidden', minHeight: 140, display: 'flex', flexDirection: 'column', justifyContent: 'center',
        boxShadow: '0 2px 8px rgba(0,0,0,0.02)', transition: '0.3s', '&:hover': { transform: 'translateY(-4px)', boxShadow: '0 8px 24px rgba(0,0,0,0.05)' }
    }}>
        <Box sx={{ position: 'absolute', top: 20, right: 20, width: 8, height: 8, borderRadius: '50%', bgcolor: color, boxShadow: `0 0 8px ${alpha(color, 0.4)}` }} />
        <Typography sx={{ color: 'text.secondary', fontSize: '10px', fontWeight: 900, letterSpacing: '1px', mb: 1.5, textTransform: 'uppercase' }}>
            {label}
        </Typography>
        <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 2 }}>
            <Typography sx={{ fontSize: '2rem', fontWeight: 900, color: 'text.primary', lineHeight: 1 }}>
                {value}
            </Typography>
            <Chip 
                label={status} 
                size="small" 
                sx={{ 
                    height: 20, fontSize: '9px', fontWeight: 900, 
                    bgcolor: alpha(color, 0.08), color: color, 
                    border: `1px solid ${alpha(color, 0.1)}`, borderRadius: 1 
                }} 
            />
        </Box>
    </Box>
);

/**
 * Executive Overview Cards (Matching Image 4)
 */
export const ExecutiveOverview = ({ data }: { data: VastuReportData }) => {
    const rooms = data?.rooms_analysis || [];
    const stats = [
        { label: 'TOTAL ISSUES', value: rooms.filter(r => r.placement_status === 'Avoid').length, status: 'Requires Attention', color: '#ef4444' },
        { label: 'GOOD ROOMS', value: rooms.filter(r => r.placement_status === 'Ideal' || r.placement_status === 'Good').length, status: 'Optimized', color: '#10b981' },
        { label: 'NEUTRAL', value: rooms.filter(r => r.placement_status === 'Neutral').length, status: 'Functional', color: '#64748b' },
    ];

    return (
        <Grid container spacing={4} sx={{ mb: 6 }}>
            {stats.map(s => (
                <Grid key={s.label} size={{ xs: 12, sm: 4, md: 4 }}>
                    <VastuStatCard {...s} />
                </Grid>
            ))}
        </Grid>
    );
};

/**
 * Score Breakdown Cards (Image 2 top)
 */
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
                    <VastuCard>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 3.5 }}>
                            <Box>
                                <SubTitle subtitle={m.label} sx={{ mb: 0 }} />
                                <SubLabel sublabel={m.desc} sx={{ display: 'block', mt: 0.5 }} />
                            </Box>
                            <Label label={`${m.value} /100`} sx={{ color: '#f43f5e', fontWeight: 900, whiteSpace: 'nowrap' }} />
                        </Box>
                        <LinearProgress variant="determinate" value={m.value} sx={{ height: 12, borderRadius: 6, bgcolor: '#f1f5f9', '& .MuiLinearProgress-bar': { bgcolor: m.value > 70 ? '#10b981' : (m.value > 40 ? '#f59e0b' : '#f43f5e') } }} />
                    </VastuCard>
                </Grid>
            ))}
        </Grid>
    );
};

/**
 * Main Entrance Analysis (Image 2 bottom)
 */
export const MainEntranceAnalysis = ({ details, score }: { details: any, score: number }) => {
    const direction = details?.true_direction || details?.direction || 'North';
    const rotation = getDirectionRotation(direction) - 90;

    return (
        <VastuCard sx={{ overflow: 'hidden', p: 0, mb: 6 }}>
            <Box sx={{ p: 4.5, bgcolor: '#fff1f2', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Box>
                    <SubTitle subtitle="Main Entrance Analysis" sx={{ mb: 0, fontSize: '14px', color: '#9f1239' }} />
                    <SubLabel sublabel={`Calculated Score: ${score}/100`} sx={{ color: '#f43f5e' }} />
                </Box>
                <Typography variant="h5">⚠️</Typography>
            </Box>
            <Box sx={{ p: 5, pb: 2 }}>
                <Grid container spacing={4}>
                    <Grid size={{ xs: 6 }}>
                        <SubLabel sublabel="DIRECTION" sx={{ letterSpacing: '1px', display: 'block', mb: 2 }} />
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2.5 }}>
                            <Box sx={{ width: 56, height: 56, borderRadius: '50%', border: '2px solid #22c55e', color: '#22c55e', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <ArrowForwardIcon sx={{ transform: `rotate(${rotation}deg)`, fontSize: 28, transition: '0.3s' }} />
                            </Box>
                            <Label label={direction} sx={{ fontSize: '2rem' }} />
                        </Box>
                    </Grid>
                    <Grid size={{ xs: 6 }}>
                        <SubLabel sublabel="STATUS" sx={{ letterSpacing: '1px', display: 'block', mb: 2 }} />
                        <Chip label="Needs Remediation" sx={{ bgcolor: '#fb7185', color: 'white', fontWeight: 900, px: 2, height: 32 }} />
                    </Grid>
                </Grid>
            </Box>
            <Box sx={{ p: 5, pt: 0 }}>
                <Box sx={{ p: 4, borderRadius: 5, border: '2px dashed #fb7185', bgcolor: alpha('#fb7185', 0.05), display: 'flex', flexDirection: 'column', gap: 1 }}>
                    <SubLabel sublabel="Corrective Action Required" sx={{ color: '#f43f5e', mb: 0 }} />
                    <Label label={details?.corrective_action || "The entrance placement is not optimal. Consider remediation cures or relocation if possible."} sx={{ color: '#9f1239', lineHeight: 1.6 }} />
                </Box>
            </Box>
        </VastuCard>
    );
};

/**
 * Modern Rooms Table with Tabs (Image 3)
 */
export const ModernRoomsTable = ({ rooms, onSelectRoom }: { rooms: RoomData[], onSelectRoom?: (room: RoomData) => void }) => {
    const [tab, setTab] = React.useState(0);
    const filter = ['All', 'Ideal', 'Good', 'Avoid', 'Neutral'][tab];
    const filteredRooms = filter === 'All' ? rooms : rooms.filter(r => r.placement_status === filter);

    const columns: ITableColumn[] = [
        {
            Field: 'name', DisplayName: 'ROOM NAME', width: '40%',
            render: (room: RoomData) => (
                <Box sx={{ py: 2 }}>
                    <SubTitle subtitle={room.name} sx={{ mb: 0 }} />
                    <SubLabel sublabel={`${room.type} • ${room.area_sqm} M²`} sx={{ fontWeight: 700 }} />
                </Box>
            )
        },
        { Field: 'true_direction', DisplayName: 'DIRECTION', width: '25%', render: (r: RoomData) => <Label label={r.true_direction} sx={{ fontSize: '14px', fontWeight: 800 }} /> },
        { Field: 'status', DisplayName: 'STATUS', width: '25%', render: (r: RoomData) => <VastuStatusChip status={r.placement_status} /> },
        {
            Field: 'action', DisplayName: 'ACTION', align: 'right', width: '10%',
            render: (r: RoomData) => (
                <IconButton size="medium" sx={{ color: '#10b981', bgcolor: alpha('#10b981', 0.05) }} onClick={() => onSelectRoom?.(r)}>
                    <ArrowForwardIcon fontSize="small" />
                </IconButton>
            )
        }
    ];

    return (
        <VastuCard sx={{ border: `1px solid #e0e0e0`, borderRadius: 2, overflow: 'hidden', bgcolor: 'white', p: 0 }}>
            <Box sx={{ px: 4, pt: 3.5, borderBottom: '1.5px solid #f1f5f9' }}>
                <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ 
                    minHeight: 56,
                    '& .MuiTabs-indicator': { bgcolor: '#334155', height: 0 },
                    '& .MuiTab-root': { 
                        textTransform: 'none', fontWeight: 800, px: 4, minWidth: 'auto',
                        color: '#64748b', transition: '0.2s', mr: 2, borderRadius: '40px', py: 0.8, minHeight: 44,
                        '&.Mui-selected': { color: 'white', bgcolor: '#334155' }
                    }
                }}>
                    {['All', 'Ideal', 'Good', 'Avoid', 'Neutral'].map(l => <Tab key={l} label={l} />)}
                </Tabs>
            </Box>
            
            <Box sx={{ 
                px: 2, mt: 3, pb: 3,
                '& .MuiTableContainer-root': {
                    maxHeight: 600,
                    overflowY: 'auto',
                    '&::-webkit-scrollbar': { width: '8px' },
                    '&::-webkit-scrollbar-track': { bgcolor: 'transparent' },
                    '&::-webkit-scrollbar-thumb': { bgcolor: '#e2e8f0', borderRadius: '4px' }
                }
            }}>
                <CommonTable rowData={filteredRooms} columns={columns} height="600px" stickyHeader={true} />
            </Box>
        </VastuCard>
    );
};

export const VastuStatusChip = ({ status }: { status: string }) => {
    const s = getStatusStyle(status);
    return (
        <Chip 
            label={status} 
            size="small" 
            sx={{ fontWeight: 900, bgcolor: alpha(s.color, 0.05), color: s.color, border: `1.2px solid ${alpha(s.color, 0.1)}`, borderRadius: '8px', px: 1 }} 
        />
    );
};

/**
 * Elemental Balance Panel (Image 4)
 */
export const ModernElementalBalance = ({ elements }: { elements: any }) => {
    const details = elements?.element_details || {};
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
                            <VastuCard sx={{ textAlign: 'center' }}>
                                <Box sx={{ 
                                    width: 72, height: 72, borderRadius: '50%', bgcolor: alpha(ELEMENT_COLORS[name] || '#000', 0.05), color: ELEMENT_COLORS[name], 
                                    display: 'flex', alignItems: 'center', justifyContent: 'center', mx: 'auto', mb: 3.5, fontSize: '2rem', fontWeight: 900,
                                    border: `2px solid ${alpha(ELEMENT_COLORS[name] || '#000', 0.2)}`
                                }}>
                                    {letter}
                                </Box>
                                <SubTitle subtitle={name} sx={{ fontSize: '1.25rem' }} />
                                <SubLabel sublabel={`Target: ${info.ideal_percentage}%`} sx={{ mb: 4.5, display: 'block' }} />
                                <Box sx={{ px: 2 }}>
                                    <LinearProgress variant="determinate" value={info.actual_percentage || 0} sx={{ height: 10, borderRadius: 5, bgcolor: '#f1f5f9', '& .MuiLinearProgress-bar': { bgcolor: ELEMENT_COLORS[name] } }} />
                                    <SubTitle subtitle={`${(info.actual_percentage || 0).toFixed(1)}%`} sx={{ mt: 3, color: ELEMENT_COLORS[name], fontSize: '1.5rem' }} />
                                </Box>
                            </VastuCard>
                        </Grid>
                    );
                })}
            </Grid>
            {spaceElement && (
                <VastuCard sx={{ textAlign: 'center', px: 8 }}>
                    <Box sx={{ 
                        width: 80, height: 80, borderRadius: '50%', bgcolor: alpha(ELEMENT_COLORS['Space'] || '#000', 0.05), color: ELEMENT_COLORS['Space'], 
                        display: 'flex', alignItems: 'center', justifyContent: 'center', mx: 'auto', mb: 3, fontSize: '2.5rem', fontWeight: 900,
                        border: `2.5px solid ${alpha(ELEMENT_COLORS['Space'] || '#000', 0.2)}`
                    }}>S</Box>
                    <SubTitle subtitle="Space" sx={{ fontSize: '1.5rem' }} />
                    <SubLabel sublabel={`Target: ${spaceElement.ideal_percentage}%`} sx={{ mb: 5, display: 'block' }} />
                    <Box sx={{ maxWidth: 900, mx: 'auto', px: 2 }}>
                        <LinearProgress variant="determinate" value={spaceElement.actual_percentage || 0} sx={{ height: 14, borderRadius: 7, bgcolor: '#f1f5f9', '& .MuiLinearProgress-bar': { bgcolor: ELEMENT_COLORS['Space'] } }} />
                        <SubTitle subtitle={`${(spaceElement.actual_percentage || 0).toFixed(1)}%`} sx={{ mt: 3, color: ELEMENT_COLORS['Space'], fontSize: '2.1rem' }} />
                    </Box>
                </VastuCard>
            )}
        </Box>
    );
};

export const ModernRecommendations = ({ items = [], onDownload, isDownloading }: { items?: string[], onDownload: () => void, isDownloading?: boolean }) => (
    <Box sx={{ mb: 10 }}>
        <VastuCard sx={{ px: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 4 }}>
            <Box>
                <SubTitle subtitle="Expert Recommendations" sx={{ mb: 0 }} />
                <SubLabel sublabel="Comprehensive steps to harmonize your Vastu project" />
            </Box>
            <CommonButton 
                variant="contained" 
                startIcon={<DownloadIcon />} 
                onClick={onDownload}
                disabled={isDownloading}
                loading={isDownloading}
                name={isDownloading ? 'Generating...' : 'Download PDF Report'}
                sx={{ borderRadius: 2, px: 6, py: 1.5, fontWeight: 900, textTransform: 'none' }}
            />
        </VastuCard>

        <Grid container spacing={4}>
            {items.map((rec, i) => (
                <Grid size={{ xs: 12, md: 6 }} key={rec}>
                    <VastuCard sx={{ border: '1.2px solid #CCFBF1', bgcolor: alpha('#CCFBF1', 0.1), display: 'flex', gap: 4, alignItems: 'center' }}>
                        <Box sx={{ 
                            width: 52, height: 52, borderRadius: '50%', bgcolor: '#00A99D', color: 'white', 
                            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                            fontWeight: 900, fontSize: '1.2rem', boxShadow: '0 4px 12px rgba(0, 169, 157, 0.15)'
                        }}>
                            {i+1}
                        </Box>
                        <Label label={rec} sx={{ color: '#134e4a', lineHeight: 1.6, fontWeight: 700 }} />
                    </VastuCard>
                </Grid>
            ))}
        </Grid>
    </Box>
);
