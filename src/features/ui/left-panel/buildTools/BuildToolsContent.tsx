import React from 'react';
import { Box } from '@mui/material';
import { DrawWallsSection } from './sections/DrawWallsSection';
import { DoorsWindowsSection } from './sections/DoorsWindowsSection';
import { StructuresSection } from './sections/StructuresSection';

export interface BuildToolsContentProps {
    onClose: () => void;
}

export const BuildToolsContent: React.FC<BuildToolsContentProps> = ({ onClose }) => {
    return (
        <Box sx={{ maxHeight: "calc(75vh - 56px)", overflowY: "auto" }}>
            <DrawWallsSection onClose={onClose} />
            <DoorsWindowsSection onClose={onClose} />
            <StructuresSection onClose={onClose} />
        </Box>
    );
};
