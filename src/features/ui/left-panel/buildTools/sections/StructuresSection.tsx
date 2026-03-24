import React, { useState } from 'react';
import { useUIStore } from '../../../../../store/uiStore';
import { PopoverSection } from '../../PopoverSection';
import { PopoverGrid } from '../components/PopoverGrid';
import { PopoverItem } from '../components/PopoverItem';
import { 
    StructureColumnIcon, StructureBeamIcon, 
    StairsIcon, StructureIcon, StructureBoxOpeningIcon 
} from '../../../../../assets/icons/ZlendoIcons';

interface StructuresSectionProps {
    onClose: () => void;
}

export const StructuresSection: React.FC<StructuresSectionProps> = ({ onClose }) => {
    const setTool = useUIStore((s) => s.setTool);
    const select = useUIStore((s) => s.select);
    const [expanded, setExpanded] = useState(true);

    const handleStructureClick = (assetId: string) => {
        // structural components effectively map to interactive float-items
        setTool('item');
        select('item', assetId);
        onClose();
    };

    return (
        <PopoverSection
            title="Add structures"
            expanded={expanded}
            onToggle={() => setExpanded(!expanded)}
        >
            <PopoverGrid columns={3}>
                <PopoverItem icon={<StructureColumnIcon />} label="Column" onClick={() => handleStructureClick('squarecolumn')} />
                <PopoverItem icon={<StructureColumnIcon />} label="Circle Column" onClick={() => handleStructureClick('circlecolumn')} />
                <PopoverItem icon={<StructureBeamIcon />} label="Beam" onClick={() => handleStructureClick('beam')} />
                <PopoverItem icon={<StairsIcon />} label="Straight Staircase" onClick={() => handleStructureClick('straight_staircase')} />
                <PopoverItem icon={<StairsIcon />} label="L Staircase" onClick={() => handleStructureClick('l_shaped_staircase')} />
                <PopoverItem icon={<StairsIcon />} label="U Staircase" onClick={() => handleStructureClick('u_shaped_staircase')} />
                <PopoverItem icon={<StructureIcon />} label="Steps" onClick={() => handleStructureClick('step')} />
                <PopoverItem icon={<StructureIcon />} label="False Ceiling" onClick={() => handleStructureClick('falseceiling')} />
                <PopoverItem icon={<StructureBoxOpeningIcon />} label="Layer opening" onClick={() => handleStructureClick('flooropening')} />
            </PopoverGrid>
        </PopoverSection>
    );
};
