import React from 'react';
import { Box } from '@mui/material';

interface PopoverGridProps {
    children: React.ReactNode;
    columns?: number;
}

export const PopoverGrid: React.FC<PopoverGridProps> = ({ children, columns = 3 }) => (
    <Box
        sx={{
            display: "grid",
            gridTemplateColumns: `repeat(${columns}, 1fr)`,
            gap: 1,
        }}
    >
        {children}
    </Box>
);
