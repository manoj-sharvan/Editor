import React from 'react';
import { Box, Paper, Divider } from '@mui/material';
import type { SxProps, Theme } from '@mui/material';
import Label from './CommonLabel';
import SubLabel from './CommonSubLabel';
import SubTitle from './CommonSubTitle';

// ─────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────

/** A single label ↔ value row inside a CostLayout card. */
export interface CostLayoutRow {
  /** Left-side label text */
  label: string;
  /** Right-side value text */
  value: React.ReactNode;
  /** If true, render a <Divider /> before this row */
  dividerBefore?: boolean;
  /** If true, highlight the value in teal (#29B0A1) */
  highlightValue?: boolean;
  /** Bold the label */
  boldLabel?: boolean;
}

/** A section rendered inside a CostLayout card. */
export interface CostLayoutSection {
  /** Optional section heading (rendered in teal uppercase) */
  title?: string;
  /** Rows to render in this section */
  rows: CostLayoutRow[];
}

export interface CostLayoutProps {
  /** Card heading */
  title?: string;
  /** Optional icon rendered beside the title */
  icon?: React.ReactNode;
  /** One or more row sections */
  sections?: CostLayoutSection[];
  /** Any children rendered below all sections (e.g. images, custom components) */
  children?: React.ReactNode;
  /** Override the outer Paper sx */
  sx?: SxProps<Theme>;
  /** Accent colour – defaults to '#29B0A1' (teal) */
  accentColor?: string;
  /** Optional top-right badge/chip element */
  badge?: React.ReactNode;
  /** Whether to show a colored dot in the header */
  showDot?: boolean;
  /** The color of the dot */
  dotColor?: string;
  /** Remove the border radius (sharp corners) */
  sharp?: boolean;
}

// ─────────────────────────────────────────────
// Component
// ─────────────────────────────────────────────

/**
 * CostLayout – Reusable card used across all cost-estimation tabs.
 *
 * Tabs that use this card:
 *  - Layout
 *  - Layout Price Summary
 *  - Interior Summary
 *  - Final Analysis
 */
const CostLayout: React.FC<CostLayoutProps> = ({
  title,
  icon,
  sections = [],
  children,
  sx,
  accentColor = '#29B0A1',
  badge,
  showDot = false,
  dotColor,
  sharp = false,
}) => {
  const activeDotColor = dotColor || accentColor;
  return (
    <Paper
      elevation={0}
      sx={{
        borderRadius: sharp ? 0 : 2,
        border: '1px solid #e0e0e0',
        overflow: 'hidden',
        backgroundColor: 'white',
        boxShadow: 'none',
        ...sx,
      }}
    >
      {/* ── Card Header ── */}
      {(title || badge) && (
        <Box
          sx={{
            px: 2.5,
            py: 1.8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid #f0f0f0',
          }}
        >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, position: 'relative' }}>
              {icon && (
                <Box sx={{ color: accentColor, display: 'flex', alignItems: 'center' }}>
                  {icon}
                </Box>
              )}
              {title && (
                <SubTitle
                  subtitle={title}
                  sx={{ color: '#1a1a1a', letterSpacing: '-0.2px', fontWeight: 700, m: 0 }}
                />
              )}
              {showDot && (
                <Box 
                   sx={{ 
                    position: 'absolute', top: -4, right: -12, width: 8, height: 8, bgcolor: activeDotColor, 
                    borderRadius: '50%', border: '2px solid white', boxShadow: `0 0 8px ${activeDotColor}` 
                  }} 
                />
              )}
            </Box>
          {badge && <Box>{badge}</Box>}
        </Box>
      )}

      {/* ── Sections ── */}
      {sections.length > 0 && (
        <Box sx={{ px: 2.5, py: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
          {sections.map((section, sIdx) => (
            <Box key={sIdx}>
              {/* Section sub-title */}
              {section.title && (
                <SubLabel
                  sublabel={section.title}
                  sx={{
                    display: 'block',
                    color: accentColor,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.8px',
                    fontSize: '0.68rem',
                    mb: 1.2,
                  }}
                />
              )}

              {/* Rows */}
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                {section.rows.map((row, rIdx) => (
                  <React.Fragment key={rIdx}>
                    {row.dividerBefore && (
                      <Divider sx={{ my: 1, borderColor: 'rgba(0,0,0,0.06)' }} />
                    )}
                    <Box
                      sx={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        py: 0.9,
                        borderBottom:
                          rIdx < section.rows.length - 1 && !section.rows[rIdx + 1]?.dividerBefore
                            ? '1px solid rgba(0,0,0,0.04)'
                            : 'none',
                      }}
                    >
                      <Label
                        label={row.label}
                        sx={{ color: row.boldLabel ? 'text.primary' : 'text.secondary', fontWeight: row.boldLabel ? 600 : 400 }}
                      />
                      <Label
                        label={String(row.value)}
                        sx={{
                          fontWeight: row.highlightValue ? 700 : 600,
                          color: row.highlightValue ? accentColor : '#1a1a1a',
                          textAlign: 'right',
                        }}
                      />
                    </Box>
                  </React.Fragment>
                ))}
              </Box>
            </Box>
          ))}
        </Box>
      )}

      {/* ── Children (with smart top padding) ── */}
      {children && (
        <Box sx={{ px: 2.5, pb: 2.5, pt: sections.length === 0 ? 2 : 0 }}>
          {children}
        </Box>
      )}
    </Paper>
  );
};

export default CostLayout;
