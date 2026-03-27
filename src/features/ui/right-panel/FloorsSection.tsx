import React, { memo } from 'react';
import { Layers } from 'lucide-react';
import { CollapsibleSection } from './CollapsibleSection';
import { FloorPlanManager } from '../floor-panel';
import type { ThemeTokens } from './theme';

interface FloorsSectionProps {
    t: ThemeTokens;
}

export const FloorsSection: React.FC<FloorsSectionProps> = memo(({ t }) => {
    return (
        <CollapsibleSection title="FLOORS" icon={<Layers size={14} />} defaultOpen={true} t={t}>
            <FloorPlanManager variant="compact" theme={t} />
        </CollapsibleSection>
    );
});
