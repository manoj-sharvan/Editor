import React from 'react';
import { useUIStore } from '../../../store/uiStore';
import { EditorTopBar } from './EditorTopBar';
import { WalkTopBar } from './WalkTopBar';
import { RenderTopBar } from './RenderTopBar';

/**
 * TopPanel.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * Central dispatcher for the application header.
 * 
 * Switches between three specialized top bars based on the current 
 * 3D interaction mode:
 * 1. EDIT Mode   → EditorTopBar (Standard 2D/3D editor tools)
 * 2. WALK Mode   → WalkTopBar   (360 Realistic Walkthrough experience)
 * 3. RENDER Mode → RenderTopBar (Render Studio configuration)
 */
export const TopPanel: React.FC = () => {
    const { viewMode, interactionMode3D } = useUIStore();

    // The logic is: 
    // - In 2D view, always show EditorTopBar.
    // - In 3D view, check the specific interaction mode.
    
    if (viewMode === '3d') {
        if (interactionMode3D === 'RENDER') return <RenderTopBar />;
        if (interactionMode3D === 'WALK') return <WalkTopBar />;
    }

    // Default to the standard EditorTopBar (handles 2D and 3D 'EDIT' mode)
    return <EditorTopBar />;
};
