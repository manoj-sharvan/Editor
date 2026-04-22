import React from 'react';
import {
  Box,
  Typography,
  Paper,
  LinearProgress,
  Slide,
  Chip
} from "@mui/material";
import Label from '../../components/CommonLabel';
import SubLabel from '../../components/CommonSubLabel';
import SubTitle from '../../components/CommonSubTitle';
import CommonButton from '../../components/CommonButton';
import type { TransitionProps } from "@mui/material/transitions";
import LocationOnIcon from "@mui/icons-material/LocationOn";
import UpdateIcon from "@mui/icons-material/Update";
import EngineeringIcon from "@mui/icons-material/Engineering";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import TrendingUpIcon from "@mui/icons-material/TrendingUp";
import TrendingDownIcon from "@mui/icons-material/TrendingDown";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { Checkbox, CircularProgress } from '@mui/material';
import CommonChip from '../../components/CommonChip';
import CommonTooltipWrapper from '../../components/CommonTooltipWrapper';
import CommonIconButton from '../../components/CommonIconButton';
import { MdDelete } from 'react-icons/md';
import { formatToTwoDecimalswithcomma } from './FullCostEditUtils';


interface BudgetProgressProps {
  max: number;
  value: number;
  isDynamicLoading?: boolean;
}

export const BudgetProgress: React.FC<BudgetProgressProps> = ({ max, value, isDynamicLoading = false }) => {
  const percentage = max > 0 ? (value / max) * 100 : 0;
  const progress = Math.min(percentage, 100);
  const isExceeded = percentage > 100;

  return (
    <Paper
      elevation={0}
      sx={{
        p: 3,
        borderRadius: 0,
        border: "1px solid #e0e0e0",
        boxShadow: "none",
        transition: 'all 0.3s ease',
        animation: isDynamicLoading ? 'budgetPulse 2s infinite ease-in-out' : 'none',
        '@keyframes budgetPulse': {
          '0%': { opacity: 1 },
          '50%': { opacity: 0.7 },
          '100%': { opacity: 1 }
        }
      }}
    >
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
        <Label label="Project Budget" sx={{ fontWeight: 600, color: 'text.primary', textTransform: 'uppercase', letterSpacing: 0.5 }} />
        <SubLabel sublabel={`${percentage.toFixed(0)}% Used`} sx={{ color: isExceeded ? "error.main" : "text.secondary", fontWeight: 600 }} />
      </Box>

      <LinearProgress
        variant="determinate"
        value={progress}
        sx={{
          height: 4,
          borderRadius: 0,
          backgroundColor: "#f5f5f5",
          "& .MuiLinearProgress-bar": {
            backgroundColor: isExceeded ? "#e53935" : "#29B0A1",
            borderRadius: 0,
          },
        }}
      />
    </Paper>
  );
};

export const Transition = React.forwardRef(function Transition(
  props: TransitionProps & { children: React.ReactElement<unknown> },
  ref: React.Ref<unknown>
) {
  return <Slide direction="up" ref={ref} {...props} />;
});

interface AIInsightCardProps {
  insights: string[];
  aiSavings?: number;
  location?: string;
  rccGrade?: string;
}

export const AIInsightCard: React.FC<AIInsightCardProps> = ({
  insights,
  aiSavings,
}) => {
  const getIconForInsight = (text: string) => {
    const lowerText = text.toLowerCase();
    if (lowerText.includes('location') || lowerText.includes('region')) return <LocationOnIcon sx={{ fontSize: 16 }} />;
    if (lowerText.includes('updated') || lowerText.includes('freshness')) return <UpdateIcon sx={{ fontSize: 16 }} />;
    if (lowerText.includes('standard') || lowerText.includes('rcc')) return <EngineeringIcon sx={{ fontSize: 16 }} />;
    return <AutoAwesomeIcon sx={{ fontSize: 16 }} />;
  };

  return (
    <Paper
      elevation={0}
      sx={{
        p: 3,
        borderRadius: 0,
        border: "1px solid #29B0A1",
        background: "#fafafa",
        boxShadow: "none",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        position: "relative",
        overflow: "hidden"
      }}
    >
      <Box sx={{ position: "absolute", top: 0, left: 0, width: "4px", height: "100%", backgroundColor: "#29B0A1" }} />

      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 3, pl: 1 }}>
        <AutoAwesomeIcon sx={{ fontSize: 20, color: "#29B0A1" }} />
        <SubTitle subtitle="AI Cost Intelligence" sx={{ fontWeight: 700, color: "#1a1a1a", letterSpacing: "-0.5px", m: 0 }} />
      </Box>

      <Box sx={{ display: "flex", flexDirection: "column", gap: 2, flex: 1, pl: 1 }}>
        {insights.map((insight, index) => (
          <Box key={index} sx={{ display: "flex", alignItems: "flex-start", gap: 1.5 }}>
            <Box
              sx={{
                mt: 0.25,
                p: 0.5,
                border: "1px solid rgba(41, 176, 161, 0.3)",
                color: "#29B0A1",
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
              }}
            >
              {getIconForInsight(insight)}
            </Box>
            <SubLabel sublabel={insight} sx={{ lineHeight: 1.5, fontWeight: 500, color: 'text.secondary' }} />
          </Box>
        ))}
        {aiSavings && aiSavings > 0 && (
          <Box sx={{ mt: 'auto', pt: 2, borderTop: "1px solid rgba(0,0,0,0.06)" }}>
            <SubLabel sublabel="Potential AI Optimization" sx={{ textTransform: "uppercase", color: "text.secondary" }} />
            <SubTitle subtitle={`₹${formatToTwoDecimalswithcomma(aiSavings)} vs your original budget`} sx={{ fontWeight: 700, color: "#29B0A1", fontSize: '1.25rem', m: 0 }} />
          </Box>
        )}
      </Box>
    </Paper>
  );
};


interface DataItem {
  name: string;
  quantity?: string | number;
  cost?: number;
  isTotal?: boolean;
  subItems?: DataItem[]; // Support for nested material/cost details
}

interface ReusableDataListProps {
  items: DataItem[];
  activeTab: string;
  totalCost?: number;
  showDividers?: boolean;
  highlightColor?: string;
}

/**
 * A highly reusable list renderer for material breakdowns and cost summaries.
 * Standardizes the layout across Layout (quantity only) and Price (quantity + cost) tabs.
 */
export const ReusableDataList: React.FC<ReusableDataListProps> = ({ 
  items, 
  activeTab, 
  totalCost,
  showDividers = true,
  highlightColor
}) => {
  const hasCosts = items.some(it => it.cost !== undefined || (it.subItems && it.subItems.some(sub => sub.cost !== undefined)));
  const showPrice = activeTab === 'layoutPrice' || activeTab === 'final' || (activeTab === 'layout' && hasCosts);

  const renderItem = (item: DataItem, index: number, isSubItem: boolean = false) => (
    <React.Fragment key={`${item.name}-${index}`}>
      <Box 
        sx={{ 
          display: "grid", 
          gridTemplateColumns: showPrice ? "1.5fr 1fr 1fr" : "1.5fr 1fr",
          alignItems: "center",
          py: isSubItem ? 0.4 : 0.6, 
          pl: isSubItem ? 2.5 : 0, // Indent sub-items
          borderBottom: !isSubItem && showDividers && index < items.length - 1 && !item.subItems ? "1px solid rgba(0,0,0,0.06)" : "none",
          ...(item.isTotal && {
            borderTop: "1px solid rgba(0,0,0,0.12)",
            mt: 0.5,
            pt: 1,
            borderBottom: "none"
          })
        }}
      >
        <Label 
          label={item.name}
          sx={{ 
            color: item.isTotal ? "text.primary" : isSubItem ? "text.secondary" : "text.primary", 
            fontWeight: item.isTotal ? 700 : isSubItem ? 400 : 500,
            fontSize: isSubItem ? '0.75rem' : '0.8125rem',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap'
          }}
        />
        
        <Box sx={{ display: 'flex', justifyContent: showPrice ? 'center' : 'flex-end', alignItems: 'center' }}>
          {item.quantity !== undefined && (
            <Label 
              label={String(item.quantity)} 
              sx={{ 
                fontWeight: isSubItem ? 400 : 600, 
                fontSize: isSubItem ? '0.75rem' : '0.8125rem',
                color: "text.primary", 
                textAlign: showPrice ? 'center' : 'right' 
              }} 
            />
          )}
        </Box>
        
        {showPrice && item.cost !== undefined ? (
          <Label 
            label={`₹ ${formatToTwoDecimalswithcomma(item.cost)}`}
            sx={{ 
              fontWeight: item.isTotal ? 700 : (isSubItem ? 500 : 600), 
              fontSize: isSubItem ? '0.75rem' : '0.8125rem',
              color: isSubItem ? "text.secondary" : (highlightColor || "text.primary"), 
              textAlign: 'right' 
            }}
          />
        ) : <Box />}
      </Box>
      {item.subItems && item.subItems.map((sub, subIdx) => renderItem(sub, subIdx, true))}
      {!isSubItem && showDividers && item.subItems && index < items.length - 1 && (
         <Box sx={{ borderBottom: "1px solid rgba(0,0,0,0.06)", my: 0.5 }} />
      )}
    </React.Fragment>
  );

  return (
    <Box>
      {items.map((item, i) => renderItem(item, i))}

      {showPrice && totalCost !== undefined && !items.some(it => it.isTotal) && (
        <Box 
          sx={{ 
            display: "flex", 
            justifyContent: "space-between", 
            alignItems: "center", 
            py: 0.6, 
            borderTop: "1px solid rgba(0,0,0,0.12)", 
            mt: 0.5, 
            pt: 1 
          }}
        >
          <Label label="Total Cost" sx={{ color: "#1a1a1a", fontWeight: 700 }} />
          <Label label={`₹${formatToTwoDecimalswithcomma(totalCost)}`} sx={{ fontWeight: 700, color: highlightColor || "#29B0A1" }} />
        </Box>
      )}
    </Box>
  );
};

export const GlassCard = ({ children, sx, onClick, active }: any) => (
  <Paper
      elevation={0}
      onClick={onClick}
      sx={{
          p: 3,
          borderRadius: 1.5,
          backgroundImage: 'linear-gradient(135deg, rgba(255, 255, 255, 0.9) 0%, rgba(255, 255, 255, 0.4) 100%)',
          backdropFilter: 'blur(20px)',
          border: '1px solid rgba(255, 255, 255, 0.6)',
          boxShadow: '0 8px 32px rgba(0,0,0,0.04)',
          transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
          cursor: onClick ? 'pointer' : 'default',
          position: 'relative',
          ...(active && {
              transform: 'translateY(-4px)',
              boxShadow: '0 12px 30px rgba(0,0,0,0.08)',
              border: '1px solid rgba(13, 148, 136, 0.3)'
          }),
          '&:hover': {
              transform: onClick ? 'translateY(-4px)' : 'none',
              boxShadow: '0 12px 30px rgba(0,0,0,0.08)'
          },
          ...sx
      }}
  >
      {children}
  </Paper>
);

export const CommonKPICard = ({ title, value, subtext, trend, icon, color, onClick, sx, active }: any) => (
  <GlassCard sx={{ position: 'relative', overflow: 'hidden', ...sx }} onClick={onClick} active={active || !!onClick}>
      <Box sx={{ position: 'absolute', top: -10, right: -10, opacity: 0.1, transform: 'rotate(15deg)' }}>
          <Box sx={{ fontSize: 100, color: color }}>{icon}</Box>
      </Box>
      <Box sx={{ position: 'relative', zIndex: 1 }}>
          <Typography variant="overline" sx={{ fontWeight: 700, color: '#64748b', letterSpacing: 1 }}>
              {title}
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'baseline', mt: 1, mb: 1 }}>
              <Typography variant="h4" sx={{ fontWeight: 800, color: '#1e293b' }}>
                  {value}
              </Typography>
          </Box>
          {subtext && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  {trend === 'up' && <TrendingUpIcon sx={{ color: "#ef4444", fontSize: 18 }} />}
                  {trend === 'down' && <TrendingDownIcon sx={{ color: "#10b981", fontSize: 18 }} />}
                  <Typography variant="body2" sx={{ fontWeight: 600, color: trend === 'down' ? '#10b981' : (trend === 'up' ? '#ef4444' : '#64748b') }}>
                      {subtext}
                  </Typography>
              </Box>
          )}
      </Box>
  </GlassCard>
);

export const CommonRecommendationCard = ({ category, title, description, color, icon, savedAmount, actionText, onAction }: any) => (
  <GlassCard sx={{ borderLeft: `4px solid ${color || '#0d9488'}`, p: 2.5 }}>
      <Box sx={{ display: 'flex', justifyContent: savedAmount ? 'space-between' : 'flex-start', alignItems: 'flex-start', gap: savedAmount ? 0 : 2 }}>
          {savedAmount ? (
              <Box>
                  {category && <Chip label={category} size="small" sx={{ mb: 1, bgcolor: `${color}15`, color: color, fontWeight: 700, borderRadius: 1 }} />}
                  <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#1e293b' }}>{title}</Typography>
                  <Typography variant="body2" sx={{ color: '#64748b', mt: 0.5, lineHeight: 1.4 }}>{description}</Typography>
              </Box>
          ) : (
              <>
                  <Box sx={{ color: color }}>{icon}</Box>
                  <Box>
                      <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#1e293b', mb: 0.5 }}>
                          {title}
                      </Typography>
                      <Typography variant="body2" sx={{ color: '#64748b', lineHeight: 1.4 }}>
                          {description}
                      </Typography>
                  </Box>
              </>
          )}

          {savedAmount && (
              <Box sx={{ textAlign: 'right' }}>
                  <Typography variant="caption" sx={{ fontWeight: 600, color: '#94a3b8' }}>SAVING</Typography>
                  <Typography variant="h6" sx={{ fontWeight: 800, color: color }}>
                      {savedAmount}
                  </Typography>
              </Box>
          )}
      </Box>
      {actionText && onAction && (
          <CommonButton
              name={actionText}
              size="small"
              variant="text"
              sx={{ mt: 2, textTransform: 'none', color: color, fontWeight: 600 }}
              endIcon={<ChevronRightIcon />}
              onClick={onAction}
          />
      )}
  </GlassCard>
);

// --- Branding & Visual Selection Components ---

export interface VisualSourceCardProps {
    title: string;
    count: number;
    icon: React.ReactNode;
    selected: boolean;
    onSelectChange: (selected: boolean) => void;
    previewImage?: string | null;
    onClick: () => void;
    onUpload?: (file: File) => Promise<void>;
    emptyMessage?: string;
}

export const VisualSourceCard: React.FC<VisualSourceCardProps> = ({
    title,
    count,
    icon,
    selected,
    onSelectChange,
    previewImage,
    onClick,
    onUpload,
    emptyMessage
}) => (
    <Paper
        elevation={0}
        sx={{
            p: 2,
            borderRadius: 3,
            border: `2px solid ${selected ? '#29B0A1' : '#f1f5f9'}`,
            bgcolor: selected ? 'white' : '#f8fafc',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 1,
            transition: 'all 0.2s',
            position: 'relative',
            overflow: 'hidden',
            '&:hover': { borderColor: '#29B0A1', transform: 'translateY(-2px)' }
        }}
    >
        <Box sx={{ position: 'absolute', top: 4, left: 4 }}>
            <Checkbox
                size="small"
                checked={selected}
                onChange={(e) => onSelectChange(e.target.checked)}
                sx={{ color: '#29B0A1', '&.Mui-checked': { color: '#29B0A1' }, p: 0.5 }}
            />
        </Box>

        <Box sx={{ width: '100%', mt: 1, cursor: 'pointer' }} onClick={onClick}>
            {previewImage ? (
                <Box sx={{ width: '100%', height: 100, borderRadius: 1.5, overflow: 'hidden', mb: 1, border: '1px solid #e2e8f0' }}>
                    <img src={previewImage} alt={title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </Box>
            ) : (
                <Box sx={{ display: 'flex', justifyContent: 'center', mb: 1.5 }}>
                    <Box sx={{ p: 2, bgcolor: selected ? '#29B0A115' : '#f1f5f9', borderRadius: '50%', color: selected ? '#29B0A1' : '#cbd5e1' }}>
                        {icon}
                    </Box>
                </Box>
            )}
            <Label label={title} sx={{ textAlign: 'center', fontWeight: 800, fontSize: '12px', color: selected ? '#1e293b' : '#64748b' }} />
            <Box sx={{ display: 'flex', justifyContent: 'center', mt: 0.5 }}>
                <CommonChip
                    size="small"
                    label={`${count} Selected`}
                    sx={{
                        fontSize: '9px',
                        height: 18,
                        fontWeight: 700,
                        bgcolor: count > 0 ? '#29B0A115' : '#f1f5f9',
                        color: count > 0 ? '#29B0A1' : '#94a3b8'
                    }}
                />
            </Box>
            {count === 0 && emptyMessage && (
                <Typography sx={{ fontSize: '9px', color: '#94a3b8', mt: 1, textAlign: 'center', px: 1, fontStyle: 'italic', fontWeight: 600 }}>
                    {emptyMessage}
                </Typography>
            )}
        </Box>

        {onUpload && (
            <Box sx={{ mt: 0.5 }}>
                <CommonButton
                    name="+ Upload New"
                    variant="text"
                    onClick={() => document.getElementById(`upload-new-${title}`)?.click()} 
                    sx={{ "& .MuiButton-root": { fontSize: '10px', textTransform: 'none', color: '#29B0A1', p: 0, fontWeight: 700 } }}
                />
                <input
                    id={`upload-new-${title}`}
                    type="file"
                    hidden
                    accept="image/*"
                    onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) onUpload(file);
                    }}
                />
            </Box>
        )}
    </Paper>
);

export interface ImageSelectorProps {
    label: string;
    value: string | null;
    onUpload: (file: File) => Promise<void>;
    onRemove: () => void;
    isUploading?: boolean;
}

export const ImageSelector: React.FC<ImageSelectorProps> = ({
    label,
    value,
    onUpload,
    onRemove,
    isUploading = false
}) => (
    <Box sx={{ mb: 3 }}>
        <Label label={label} sx={{ fontWeight: 800, fontSize: '11px', color: '#64748b', mb: 1.5, textTransform: 'uppercase' }} />
        <Paper
            elevation={0}
            sx={{
                p: 1.5,
                borderRadius: 3,
                border: '2px dashed #cbd5e1',
                bgcolor: '#f8fafc',
                display: 'flex',
                alignItems: 'center',
                flexDirection: 'column',
                gap: 1.5,
                transition: 'all 0.2s',
                '&:hover': { bgcolor: '#f1f5f9' }
            }}
        >
            {(isUploading || value) ? (
                <Box sx={{
                    width: '100%',
                    height: 120,
                    borderRadius: 2,
                    bgcolor: '#e2e8f0',
                    overflow: 'hidden',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    border: '1px solid #e2e8f0'
                }}>
                    {isUploading ? (
                        <CircularProgress size={24} sx={{ color: '#29B0A1' }} />
                    ) : (
                        <img src={value as string} alt={label} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    )}
                </Box>
            ) : null}

            <Box sx={{ display: 'flex', gap: 1, width: '100%', justifyContent: 'center' }}>
                <CommonButton
                    name={value ? 'Change' : 'Upload Image'}
                    variant="contained"
                    disabled={isUploading}
                    onClick={() => { document.getElementById(`selector-upload-${label}`)?.click(); }}
                />
                <input
                    id={`selector-upload-${label}`}
                    type="file"
                    hidden
                    accept="image/*"
                    onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) onUpload(file);
                    }}
                />

                {value && (
                    <CommonTooltipWrapper title="Remove Image">
                        <CommonIconButton
                            onClick={onRemove}
                            size="small"
                            sx={{
                                color: '#ef4444',
                                bgcolor: '#fee2e2',
                                borderRadius: 1.5,
                                '&:hover': { bgcolor: '#fecaca' }
                            }}
                        >
                            <MdDelete size={18} />
                        </CommonIconButton>
                    </CommonTooltipWrapper>
                )}
            </Box>
        </Paper>
    </Box>
);
