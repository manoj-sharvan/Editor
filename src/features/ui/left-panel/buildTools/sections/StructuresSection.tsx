import React, { useState } from 'react';
import { useUIStore } from '../../../../../store/uiStore';
import { PopoverSection } from '../../PopoverSection';
import { PopoverGrid } from '../components/PopoverGrid';
import { PopoverItem } from '../components/PopoverItem';
import {
    StructureColumnIcon, CircleColumnIcon, StructureBeamIcon, SunShadeIcon,
    StraightStaircaseIcon, LStaircaseIcon, UStaircaseIcon, WinderStaircaseIcon,
    StepsIcon, FlueIcon, RampIcon, FalseCeilingIcon, FloorOpeningIcon,
    StairsIcon
} from '../../../../../assets/icons/ZlendoIcons';

interface StructuresSectionProps {
    onClose: () => void;
}

export const StructuresSection: React.FC<StructuresSectionProps> = ({ onClose }) => {
    const setPreviewStructureAndTool = useUIStore((s) => s.setPreviewStructureAndTool);
    const [expanded, setExpanded] = useState(true);

    const handleStructureClick = (structureType: string, stairSubtype?: string) => {
        setPreviewStructureAndTool(structureType, stairSubtype);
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
                <PopoverItem icon={<CircleColumnIcon />} label="Circle Column" onClick={() => handleStructureClick('circlecolumn')} />
                <PopoverItem icon={<StructureBeamIcon />} label="Beam" onClick={() => handleStructureClick('beam')} />
                <PopoverItem icon={<SunShadeIcon />} label="Sun Shade" onClick={() => handleStructureClick('sunshade')} />
                <PopoverItem icon={<StraightStaircaseIcon />} label="Straight Staircase" onClick={() => handleStructureClick('staircase', 'straight')} />
                <PopoverItem icon={<LStaircaseIcon />} label="L Staircase" onClick={() => handleStructureClick('staircase', 'l_shaped')} />
                <PopoverItem icon={<UStaircaseIcon />} label="U Staircase" onClick={() => handleStructureClick('staircase', 'u_shaped')} />
                <PopoverItem icon={<WinderStaircaseIcon />} label="Winder Staircase" onClick={() => handleStructureClick('staircase', 'winder')} />
                <PopoverItem icon={<StairsIcon />} label="Custom Stair" onClick={() => handleStructureClick('staircase', 'custom')} />
                <PopoverItem icon={<StepsIcon />} label="Steps" onClick={() => handleStructureClick('step')} />
                <PopoverItem icon={<FlueIcon />} label="Flue" onClick={() => handleStructureClick('flue')} />
                <PopoverItem icon={<RampIcon />} label="Ramp" onClick={() => handleStructureClick('ramp')} />
                <PopoverItem icon={<FalseCeilingIcon />} label="False Ceiling" onClick={() => handleStructureClick('falseceiling')} />
                <PopoverItem icon={<FloorOpeningIcon />} label="Floor Opening" onClick={() => handleStructureClick('flooropening')} />
            </PopoverGrid>
        </PopoverSection>
    );
};
