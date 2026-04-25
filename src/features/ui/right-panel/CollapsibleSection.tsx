import React, { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ThemeTokens } from './theme';

interface CollapsibleSectionProps {
    title: string;
    icon?: ReactNode;
    defaultOpen?: boolean;
    children: ReactNode;
    t: ThemeTokens;
    headerRight?: ReactNode;
}

export const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({
    title, icon, defaultOpen = false, children, t, headerRight
}) => {
    const [isOpen, setIsOpen] = useState(defaultOpen);

    return (
        <section
            style={{
                border: t.sectionBorder,
                borderRadius: '14px',
                background: t.sectionBg,
                marginBottom: 12,
                overflow: 'visible',
                boxShadow: t.sectionBoxShadow,
                transition: 'all 0.3s cubic-bezier(0.23, 1, 0.32, 1)',
                position: 'relative'
            }}
        >
           <div
                role="button"
                tabIndex={0}
                onClick={(e) => { e.stopPropagation(); setIsOpen(!isOpen); }}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setIsOpen(!isOpen);
                    }
                }}
                style={{
                    width: '100%',
                    background: 'transparent',
                    border: 'none',
                    padding: '14px 16px',
                    fontWeight: 700,
                    fontSize: '11.5px',
                    textAlign: 'left',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    color: t.headerColor,
                    fontFamily: 'Nunito, "Segoe UI", Tahoma, Geneva, Verdana, sans-serif',
                    textTransform: 'uppercase',
                    letterSpacing: '0.6px'
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1 }}>
                    {icon}
                    <span>{title}</span>
                    {headerRight && (
                        <div
                            onClick={(e) => e.stopPropagation()}
                            style={{ marginLeft: 'auto', marginRight: '8px', display: 'flex' }}
                        >
                            {headerRight}
                        </div>
                    )}
                </div>
                {isOpen ? (
                    <ChevronDown
                        size={16}
                        style={{ color: t.accent, transition: 'transform 0.3s' }}
                    />
                ) : (
                    <ChevronDown
                        size={16}
                        style={{
                            color: t.labelColor,
                            transform: 'rotate(-90deg)',
                            transition: 'transform 0.3s'
                        }}
                    />
                )}
            </div>
            {isOpen && (
                <div
                    style={{
                        borderTop: `1px solid ${t.sectionContentBorder}`,
                        padding: '14px 16px',
                        background: t.sectionContentBg,
                        display: 'flex',
                        flexDirection: 'column',
                        width: '100%',
                        boxSizing: 'border-box'
                    }}
                >
                    {children}
                </div>
            )}
        </section>
    );
};
