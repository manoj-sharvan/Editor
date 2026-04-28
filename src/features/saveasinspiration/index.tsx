import React from 'react';
import { useSaveInspirationStore } from './saveInspirationStore';
import SaveAsInspirationDialog from './saveAsInspirationDialog/SaveAsInspirationDialog';

export const SaveAsInspirationFeature: React.FC = () => {
    const isSaveInspirationOpen = useSaveInspirationStore(s => s.isSaveInspirationOpen);
    const saveInspirationAreaId = useSaveInspirationStore(s => s.saveInspirationAreaId);
    const closeSaveInspiration = useSaveInspirationStore(s => s.closeSaveInspiration);

    return (
        <SaveAsInspirationDialog
            open={isSaveInspirationOpen}
            onClose={closeSaveInspiration}
            areaId={saveInspirationAreaId}
        />
    );
};
