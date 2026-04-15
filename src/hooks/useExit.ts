import { useState } from 'react';
import { useUIStore } from '../store/uiStore';
import { useAuthStore } from '../store/authStore';
import { useSceneStore } from '../store/sceneStore';
import { ProjectService } from '../services/projectService';

export const useExit = () => {
    const [showExitConfirm, setShowExitConfirm] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    
    const auth = useAuthStore();
    const { saveStatus, setSaveStatus } = useUIStore();
    const project = useSceneStore(s => s.project);

    const performExit = () => {
        let url = (import.meta as any).env.VITE_APPLICATION_URL;
        if (url) {
            // Ensure proper slash joining
            const baseUrl = url.endsWith('/') ? url.slice(0, -1) : url;
            window.location.href = `${baseUrl}/dashboard`;
        } else {
            // Fallback for dev or if env is missing
            window.location.href = '/dashboard';
        }
    };

    const handleExitClick = () => {
        if (saveStatus === 'DIRTY') {
            setShowExitConfirm(true);
        } else {
            performExit();
        }
    };

    const handleSaveAndExit = async () => {
        setIsSaving(true);
        try {
            const payload = {
                activity: "ManualSave",
                buildingLayoutJson: JSON.stringify(project),
                moduleName: "FloorPlanModule",
                projectId: auth.projectBasicDetails?.projectId
            };
            await ProjectService.saveProject(payload);
            setSaveStatus('SAVED');
            performExit();
        } catch (error) {
            console.error('Save failed on exit:', error);
            setIsSaving(false);
        }
    };

    return {
        showExitConfirm,
        setShowExitConfirm,
        isSaving,
        handleExitClick,
        handleSaveAndExit,
        performExit
    };
};
