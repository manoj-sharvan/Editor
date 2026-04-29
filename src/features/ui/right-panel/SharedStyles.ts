import type { ThemeTokens } from './theme';
import React from 'react';

export const getSharedStyles = (t: ThemeTokens) => {
    const rowStyle: React.CSSProperties = {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px',
        marginBottom: '10px'
    };

    const labelStyle: React.CSSProperties = {
        fontSize: '12px',
        color: t.labelColor,
        minWidth: '55px',
        fontWeight: 600
    };

    const inputWrapperStyle: React.CSSProperties = {
        flex: 1,
        minWidth: 0,
        display: 'flex',
        alignItems: 'center',
        background: t.inputBg,
        borderRadius: '8px',
        padding: '6px 10px',
        border: `1px solid ${t.inputBorder}`,
        overflow: 'hidden'
    };

    const rangeInputStyle: React.CSSProperties = {
        flex: 1,
        minWidth: 0,
        accentColor: t.accent,
        height: '4px',
        width: '100%'
    };

    const valStyle: React.CSSProperties = {
        fontSize: '11.5px',
        color: t.accent,
        fontWeight: 700,
        width: '60px',
        flexShrink: 0,
        textAlign: 'right',
        whiteSpace: 'nowrap',
    };

    const valInputStyle: React.CSSProperties = {
        fontSize: '11.5px',
        color: t.accent,
        fontWeight: 700,
        width: '60px',
        flexShrink: 0,
        textAlign: 'right',
        whiteSpace: 'nowrap',
        background: t.inputBg,
        border: `1px solid ${t.inputBorder}`,
        borderRadius: '4px',
        padding: '2px 4px',
        outline: 'none',
        boxSizing: 'border-box',
    };

    const unitLabelStyle: React.CSSProperties = {
        fontSize: '10px',
        color: t.labelColor,
        fontWeight: 600,
        flexShrink: 0,
        minWidth: '18px',
    };

    return { rowStyle, labelStyle, inputWrapperStyle, rangeInputStyle, valStyle, valInputStyle, unitLabelStyle };
};
