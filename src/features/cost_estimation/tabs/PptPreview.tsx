import React from 'react';
import { Box } from '@mui/material';

interface PptPreviewProps {
  [key: string]: any;
}

/**
 * PptPreview – Stub component for PowerPoint preview.
 * Will be replaced with the full implementation.
 */
const PptPreview: React.FC<PptPreviewProps> = () => (
  <Box sx={{ p: 4, textAlign: 'center', color: 'text.secondary' }}>
    PPT Preview not available in this build.
  </Box>
);

export default PptPreview;
