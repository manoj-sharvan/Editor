import React, { useState } from 'react';
import { useUIStore } from '../../../../../store/uiStore';
import { PopoverSection } from '../../PopoverSection';
import { PopoverGrid } from '../components/PopoverGrid';
import { PopoverItem } from '../components/PopoverItem';
import {
    DrawWallIcon,
    // RoomSquareIcon 
} from '../../../../../assets/icons/ZlendoIcons';

interface DrawWallsSectionProps {
    onClose: () => void;
}

export const DrawWallsSection: React.FC<DrawWallsSectionProps> = ({ onClose }) => {
    const setTool = useUIStore((s) => s.setTool);
    const [expanded, setExpanded] = useState(true);

    return (
        <PopoverSection
            title="Draw Walls"
            expanded={expanded}
            onToggle={() => setExpanded(!expanded)}
        >
            <PopoverGrid>
                <PopoverItem
                    icon={<DrawWallIcon />}
                    label="Straight Line"
                    onClick={() => { setTool('wall'); onClose(); }}
                />
                {/* <PopoverItem
                    icon={<RoomSquareIcon />}
                    label="Square Room"
                    onClick={() => { setTool('area'); onClose(); }}
                /> */}
                <PopoverItem
                    icon={<DrawWallIcon />}
                    label="Draw External Area"
                    onClick={() => { setTool('external_area'); onClose(); }}
                />
            </PopoverGrid>
        </PopoverSection>
    );
};
