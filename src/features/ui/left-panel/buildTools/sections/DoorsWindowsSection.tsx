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
    const setPreviewHole = useUIStore((s) => s.setPreviewHole);
    const [expanded, setExpanded] = useState(true);

    const handleDoorClick = () => {
        setTool('door');
        setPreviewHole({
            wallId: null,
            offset: 0,
            valid: false,
            type: 'door',
            width: 813,
            height: 2032,
            thickness: 228.6,
            angle: 0,
            wallLen: 0,
            assetId: '6',
            name: 'Single Door',
            asset_urls: {
                SVG_URL: 'https://zrealtystoragedev.blob.core.windows.net/asset-library/Doors/Door/Svg_Door.svg',
                GLB_File_URL: 'glb-assets/Door/Default_Door/Closed_Door/DoorClosed_LP.glb',
                thumbnail_url: 'https://zrealtystoragedev.blob.core.windows.net/asset-library/Doors/Door/Thumbnail_Door.webp',
            },
        });
        onClose();
    };

    const handleWindowClick = () => {
        setTool('window');
        setPreviewHole({
            wallId: null,
            offset: 0,
            valid: false,
            type: 'window',
            width: 1120,
            height: 1800,
            thickness: 228.6,
            angle: 0,
            wallLen: 0,
            assetId: '106',
            name: 'Bedroom Window',
            asset_urls: {
                SVG_URL: 'https://zrealtystoragedev.blob.core.windows.net/asset-library/Windows/Bedroom_Window/BedroomWindow.svg',
                GLB_File_URL: 'glb-assets/Window/Windows/BedroomWindow_LP.glb',
                thumbnail_url: null,
            },
        });
        onClose();
    };

    const handleOpeningClick = () => {
        setTool('door');
        setPreviewHole({
            wallId: null,
            offset: 0,
            valid: false,
            type: 'opening',
            width: 1530,
            height: 2360,
            thickness: 228.6,
            angle: 0,
            wallLen: 0,
            assetId: '168',
            name: 'Opening',
            asset_urls: {
                SVG_URL: 'https://zrealtystoragedev.blob.core.windows.net/asset-library/Opening/OpeningWall/Svg_Opening%20door.svg',
                GLB_File_URL: 'glb-assets/Door/Default_Opening/Opening/Opening_LP.glb',
                thumbnail_url: 'https://zrealtystoragedev.blob.core.windows.net/asset-library/Opening/OpeningWall/Thumbnail_Opening.webp',
            },
        });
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
                    onClick={handleDoorClick}
                />
                <PopoverItem
                    icon={<DoorSingleIcon />}
                    label="Window"
                    onClick={handleWindowClick}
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
