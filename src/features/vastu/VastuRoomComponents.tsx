import { Box, Paper, Chip, IconButton, alpha, Grid } from '@mui/material';
import { 
    CheckCircle as CheckCircleIcon,
    Warning as WarningIcon,
    ArrowForward as ArrowForwardIcon,
    North
} from '@mui/icons-material';
import { 
    VASTU_THEME as THEME, 
    getDirectionRotation 
} from './vastuUtils';
import type { RoomData } from './vastuUtils';
import { VastuCard } from './VastuReportComponents';
import Label from '../../components/CommonLabel';
import SubLabel from '../../components/CommonSubLabel';
import SubTitle from '../../components/CommonSubTitle';
import CommonButton from '../../components/CommonButton';

/**
 * A standard chip for displaying Vastu status (Ideal, Good, Neutral, Avoid).
 */
export const VastuStatusChip = ({ status, sx = {} }: { status: string, sx?: any }) => {
    const style = {
        'Ideal': { bg: '#d1fae5', color: '#10b981', label: 'Ideal' },
        'Good': { bg: '#eff6ff', color: '#3b82f6', label: 'Good' },
        'Neutral': { bg: '#f1f5f9', color: '#94a3b8', label: 'Neutral' },
        'Avoid': { bg: '#fee2e2', color: '#ef4444', label: 'Avoid' }
    }[status as 'Ideal' | 'Good' | 'Neutral' | 'Avoid'] || { bg: '#f1f5f9', color: '#94a3b8', label: status };

    return (
        <Chip
            label={style.label}
            size="small"
            sx={{
                bgcolor: style.bg,
                color: style.color,
                fontWeight: 800,
                fontSize: '0.75rem',
                border: `1px solid ${alpha(style.color, 0.3)}`,
                ...sx
            }}
        />
    );
};

export const EntranceCard = ({ details, score }: { details: any, score?: number }) => {
    if (!details) return null;
    const isGood = (score || 0) >= 70;
    const color = isGood ? THEME.success : THEME.error;

    return (
        <VastuCard sx={{ p: 4, borderRadius: 5, border: `1px solid ${alpha(color, 0.2)}`, bgcolor: alpha(color, 0.02), display: 'flex', alignItems: 'center', gap: 4 }}>
            <Box sx={{ width: 64, height: 64, borderRadius: 3, bgcolor: alpha(color, 0.1), display: 'flex', alignItems: 'center', justifyContent: 'center', color: color }}>
                <North sx={{ fontSize: 32, transform: `rotate(${getDirectionRotation(details.true_direction)}deg)` }} />
            </Box>
            <Box sx={{ flex: 1 }}>
                <SubTitle subtitle={`${details.true_direction || 'Northeast'} Entrance`} sx={{ mb: 0 }} />
                <SubLabel sublabel={`Zonal energy flow calculated as ${isGood ? 'Optimal' : 'Sub-optimal'}.`} />
            </Box>
            {score && (
                <Box textAlign="right">
                    <SubLabel sublabel="Efficiency" sx={{ letterSpacing: '1px' }} />
                    <Label label={`${score}%`} sx={{ fontSize: '2rem', color: color }} />
                </Box>
            )}
        </VastuCard>
    );
};

export const BrahmasthanCard = ({ data }: { data: any }) => {
    const isCompliant = data?.compliance?.includes("Compliant") || data?.is_compliant;
    return (
        <VastuCard sx={{ p: 4, borderRadius: 5, border: `1px solid ${THEME.border}`, background: 'linear-gradient(to right, #fdfbf7, #ffffff)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Box sx={{ display: 'flex', gap: 3, alignItems: 'center' }}>
                <Box sx={{ fontSize: '2rem' }}>☸️</Box>
                <Box>
                    <SubTitle subtitle="Brahmasthan Center" sx={{ mb: 0.5 }} />
                    <SubLabel sublabel={data?.recommendation || "Ensure the geometric center remains unobstructed for balanced energy."} />
                </Box>
            </Box>
            <VastuStatusChip status={isCompliant ? 'Ideal' : 'Avoid'} sx={{ height: 32, px: 2, fontSize: '0.85rem' }} />
        </VastuCard>
    );
};

export const RoomDetailModal = ({ room, onClose }: { room: RoomData, onClose: () => void }) => {
    if (!room) return null;

    return (
        <Box onClick={onClose} sx={{ position: 'fixed', inset: 0, bgcolor: 'rgba(15, 23, 42, 0.4)', backdropFilter: 'blur(10px)', zIndex: 1400, display: 'flex', justifyContent: 'flex-end', alignItems: 'stretch' }}>
            <Paper onClick={(e) => e.stopPropagation()} sx={{ width: { xs: '100%', md: 540 }, height: '100%', bgcolor: 'white', display: 'flex', flexDirection: 'column' }}>
                <Box sx={{ p: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'center', bgcolor: THEME.background, borderBottom: `1px solid ${THEME.border}` }}>
                    <Box>
                        <VastuStatusChip status={room.placement_status} sx={{ mb: 1 }} />
                        <SubTitle subtitle={room.name} sx={{ fontSize: '2rem', mb: 0 }} />
                        <SubLabel sublabel={`${room.type} • ${room.true_direction} Area`} />
                    </Box>
                    <IconButton onClick={onClose} sx={{ color: THEME.text }}><ArrowForwardIcon sx={{ transform: 'rotate(180deg)' }} /></IconButton>
                </Box>
                <Box sx={{ p: 4, flex: 1, overflowY: 'auto' }}>
                    <Box sx={{ mb: 4 }}>
                        <SubLabel sublabel="Zonal Analysis" sx={{ letterSpacing: '1px', display: 'block', mb: 2 }} />
                        <Grid container spacing={2}>
                            {Object.entries(room.vastu_compliance || {}).map(([key, val]) => {
                                if (key === 'overall') return null;
                                const isPos = val === true || val === 'Ideal' || val === 'Good';
                                return (
                                    <Grid size={{ xs: 12 }} key={key}>
                                        <Box sx={{ p: 2, border: `1px solid ${THEME.border}`, borderRadius: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center', bgcolor: isPos ? 'white' : alpha(THEME.error, 0.02) }}>
                                            <Label label={key.replace(/_/g, ' ')} sx={{ fontSize: '14px', textTransform: 'capitalize' }} />
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                {isPos ? <CheckCircleIcon sx={{ color: THEME.success, fontSize: 18 }} /> : <WarningIcon sx={{ color: THEME.error, fontSize: 18 }} />}
                                                <Label label={String(val)} sx={{ color: isPos ? THEME.success : THEME.error, fontSize: '13px' }} />
                                            </Box>
                                        </Box>
                                    </Grid>
                                );
                            })}
                        </Grid>
                    </Box>
                    {room.recommendations && room.recommendations.length > 0 && (
                        <Box>
                            <SubLabel sublabel="Corrective Steps" sx={{ letterSpacing: '1px' , display: 'block', mb: 2 }} />
                            {room.recommendations.map((rec: string, i: number) => (
                                <Box key={i} sx={{ p: 2, bgcolor: alpha(THEME.primary, 0.05), border: `1px dashed ${alpha(THEME.primary, 0.3)}`, borderRadius: 2, mb: 1.5 }}>
                                    <SubLabel sublabel={rec} sx={{ color: '#0f766e', lineHeight: 1.6 }} />
                                </Box>
                            ))}
                        </Box>
                    )}
                </Box>
            </Paper>
        </Box>
    );
};

export const ImprovementPanel = ({ improvements, onApply, onHover, currentAction }: { improvements: any[], onApply: (imp: any) => void, onHover?: (imp: any | null) => void, currentAction: string }) => (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {improvements.map((imp, i) => (
                <VastuCard 
                    key={i} 
                    onMouseEnter={() => onHover?.(imp)} 
                    onMouseLeave={() => onHover?.(null)} 
                    sx={{ 
                        p: 3, borderRadius: 4, border: `1px solid ${currentAction === imp.action ? THEME.primary : THEME.border}`, 
                        bgcolor: currentAction === imp.action ? alpha(THEME.primary, 0.03) : 'white', 
                        cursor: 'pointer', transition: 'all 0.2s', '&:hover': { transform: 'translateX(4px)', borderColor: THEME.primary } 
                    }}
                >
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                        <SubTitle subtitle={imp.action} sx={{ mb: 0, fontSize: '0.9rem' }} />
                        <Label label={`+${imp.improvement}%`} sx={{ color: THEME.success, fontSize: '13px' }} />
                    </Box>
                    <SubLabel sublabel={imp.description} sx={{ mb: 2, display: 'block' }} />
                    <CommonButton fullWidth size="small" variant={currentAction === imp.action ? "contained" : "outlined"} onClick={() => onApply(imp)} name={currentAction === imp.action ? "Applied" : "Apply Suggestion"} sx={{ borderRadius: 2 }} />
                </VastuCard>
        ))}
    </Box>
);
