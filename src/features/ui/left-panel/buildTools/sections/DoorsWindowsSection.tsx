import React, { useState } from 'react';
import { useUIStore } from '../../../../../store/uiStore';
import { PopoverSection } from '../../PopoverSection';
import { PopoverGrid } from '../components/PopoverGrid';
import { PopoverItem } from '../components/PopoverItem';
import { DoorSingleIcon, StructureBoxOpeningIcon } from '../../../../../assets/icons/ZlendoIcons';

interface DoorsWindowsSectionProps {
    onClose: () => void;
}

export const DoorsWindowsSection: React.FC<DoorsWindowsSectionProps> = ({ onClose }) => {
    const setTool = useUIStore((s) => s.setTool);
    const select = useUIStore((s) => s.select);
    const [expanded, setExpanded] = useState(true);

    const handleOpeningClick = () => {
        // Map Opening to a window hole-punch with a generic identifier
        setTool('window');
        select('item', 'box-opening-asset-id');
        onClose();
    };

    return (
        <PopoverSection
            title="Doors & Windows"
            expanded={expanded}
            onToggle={() => setExpanded(!expanded)}
        >
            <PopoverGrid>
                <PopoverItem
                    icon={<DoorSingleIcon />}
                    label="Door"
                    onClick={() => { setTool('door'); onClose(); }}
                />
                <PopoverItem
                    icon={<DoorSingleIcon />} // In actual ZRealty it uses window asset, let's substitute
                    label="Window"
                    onClick={() => { setTool('window'); onClose(); }}
                />
                <PopoverItem
                    icon={<StructureBoxOpeningIcon />}
                    label="Opening"
                    onClick={handleOpeningClick}
                />
            </PopoverGrid>
        </PopoverSection>
    );
};
