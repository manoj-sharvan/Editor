import React, { useState, useEffect, useMemo } from 'react';
import {
    Box,
    Typography,
    Divider,
    styled
} from '@mui/material';
import { CloudUpload, Collections, CameraAlt } from '@mui/icons-material';
import CommonButton from '../../../components/CommonButton';
import CommonDialog from '../../../components/CommonDialog';
import CommonTextField from '../../../components/CommonTextField';
import CommonSelect from '../../../components/CommonSelect';
import CommonDescription from '../../../components/CommonDescription';
import CommonLabel from '../../../components/CommonLabel';
import CommonSubTitle from '../../../components/CommonSubTitle';
import { useInspirationStore } from '../../../store/inspirationStore';
import { useAuthStore } from '../../../store/authStore';
import { extractRoomJson } from '../../../utils/saveasinspiration/roomJsonExtractor';
import { useSceneStore } from '../../../store/sceneStore';
import { useUIStore } from '../../../store/uiStore';
import { useNotificationStore } from '../../../store/notificationStore';
import api from '../../../api/axiosConfig';
import { API_ENDPOINTS } from '../../../api/endpoints';
import GalleryPickerDialog from '../gallerypickerDialog/GalleryPickerDialog';
import { getFullImageUrl } from '../../../core/utils/imageUtils';

interface SaveAsInspirationDialogProps {
    open: boolean;
    onClose: () => void;
    areaId: string | null;
    capturedThumbnail?: string | null;
}

const ThumbnailPreview = styled(Box)(({ theme }) => ({
    position: 'relative',
    width: '100%',
    height: 180,
    marginBottom: theme.spacing(2),
    borderRadius: '12px',
    overflow: 'hidden',
    border: '1px solid #E2E8F0',
    background: '#F8FAFC',
}));

const ActionBox = styled(Box)(({ theme }) => ({
    display: 'flex',
    flexWrap: 'wrap',
    gap: theme.spacing(1),
    marginBottom: theme.spacing(2),
}));

const RangeBox = styled(Box)(({ theme }) => ({
    marginTop: theme.spacing(2),
    padding: theme.spacing(2),
    backgroundColor: '#F0FDFA',
    borderRadius: '12px',
    border: '1px solid #CCFBF1',
}));

const SaveAsInspirationDialog: React.FC<SaveAsInspirationDialogProps> = ({
    open,
    onClose,
    areaId,
    capturedThumbnail
}) => {
    const { roomTypes, loadRoomTypes, loadInspirations } = useInspirationStore();
    const { user, accessToken, projectBasicDetails } = useAuthStore();
    const project = useSceneStore(state => state.project);
    const activeLayer = useSceneStore(state => state.activeLayer);
    const showNotification = useNotificationStore(state => state.showNotification);

    const [isSaving, setIsSaving] = useState(false);

    // Resolve area details from ID
    const areaDetails = useMemo(() => {
        if (!areaId) return null;

        // Find the layer containing this area
        let targetLayer = activeLayer;
        let area = targetLayer?.areas?.[areaId];

        if (!area) {
            const foundLayerId = Object.keys(project.layers).find(id => project.layers[id].areas?.[areaId]);
            if (foundLayerId) {
                targetLayer = project.layers[foundLayerId];
                area = targetLayer.areas[areaId];
            }
        }

        if (!area || !targetLayer) return null;

        const name = area.properties.label || 'Unnamed Room';

        // Calculate Sqm
        const pts: { x: number; y: number }[] = [];
        for (const vid of area.vertices) {
            const v = targetLayer.vertices[vid];
            if (v) pts.push({ x: v.x, y: v.y });
        }
        let areaSqm = 0;
        if (pts.length >= 3) {
            let sum = 0;
            for (let i = 0; i < pts.length; i++) {
                const j = (i + 1) % pts.length;
                sum += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
            }
            areaSqm = (Math.abs(sum) / 2) / (1000 * 1000); // mm2 -> m2
        }

        return { name, areaSqm };
    }, [areaId, activeLayer, project.layers]);

    const [styleName, setStyleName] = useState('');
    const [roomType, setRoomType] = useState<string>('');
    const [thumbnail, setThumbnail] = useState<string | null>(capturedThumbnail || null);
    const [isGalleryOpen, setIsGalleryOpen] = useState(false);

    useEffect(() => {
        if (capturedThumbnail) {
            setThumbnail(capturedThumbnail);
        }
    }, [capturedThumbnail]);

    useEffect(() => {
        if (open && roomTypes.length === 0) {
            loadRoomTypes();
        }
    }, [open, roomTypes.length, loadRoomTypes]);

    const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            const reader = new FileReader();
            reader.onloadend = () => {
                setThumbnail(reader.result as string);
            };
            reader.readAsDataURL(file);
        }
    };

    const handleSelectFromGallery = async (url: string) => {
        const fullUrl = getFullImageUrl(url);
        try {
            setIsGalleryOpen(false); // Close gallery immediately for better UX

            const response = await fetch(fullUrl);
            const blob = await response.blob();

            const reader = new FileReader();
            reader.onloadend = () => {
                setThumbnail(reader.result as string);
            };
            reader.readAsDataURL(blob);
        } catch (error) {
            console.error('Failed to convert gallery image to base64', error);
            // Fallback to URL if fetch fails
            setThumbnail(fullUrl);
        }
    };

    const { setViewMode, setInteractionMode3D } = useUIStore();
    const handleAIRender = () => {
        setViewMode('3d');
        setInteractionMode3D('RENDER');
        onClose();
    };

    const handleSave = async () => {
        if (!areaId || !areaDetails || !styleName.trim() || !roomType.trim() || !thumbnail) return;

        setIsSaving(true);
        try {
            const roomJsonStr = extractRoomJson(project, areaId);
            let roomJson = {};
            try {
                roomJson = JSON.parse(roomJsonStr);
            } catch (e) {
                console.error('Failed to parse room JSON', e);
            }

            const selectedRoomTypeObj = roomTypes.find((rt) => rt.roomTypeName === roomType);
            const roomTypeId = selectedRoomTypeObj?.roomTypeId || 0;
            const userId = user?.userId || 0;
            const regionId = user?.regionId || 0;

            const { areaSqm } = areaDetails;
            const minArea = Math.max(0, areaSqm - 20);
            const maxArea = areaSqm + 20;

            const payload = {
                style_Name: styleName,
                room_Type_Name: roomType,
                room_Type_Id: roomTypeId,
                user_Id: userId,
                min_Area_Metre_Square: minArea,
                max_Area_Metre_Square: maxArea,
                room_Json: roomJson,
                thumbnail: thumbnail,
                accessToken: accessToken || "",
                regionId: regionId
            };

            await api.post(API_ENDPOINTS.INSPIRATIONS.CREATE_STYLE_BY_USER, payload);

            showNotification('Inspiration saved successfully!', 'success');
            loadInspirations(); // Refresh list
            onClose();
            setStyleName('');
        } catch (error: any) {
            console.error('Failed to save inspiration:', error);
            let errorMessage = 'An unexpected error occurred, please try again later.';
            const rawMessage = error.response?.data?.detail || error.response?.data?.message || error.message || '';

            if (rawMessage.toLowerCase().includes('already exists')) {
                errorMessage = 'This style name already exists. Please try another style name.';
            }

            showNotification(errorMessage, 'error');
        } finally {
            setIsSaving(false);
        }
    };

    if (!open || !areaId || !areaDetails) return null;

    const { name, areaSqm } = areaDetails;

    return (
        <CommonDialog
            show={open}
            onHide={onClose}
            header="Save as Inspiration"
            maxWidth="sm"
            contentNode={
                <Box sx={{ py: 1 }}>
                    <CommonDescription
                        description={`Saving configuration for ${name} (${areaSqm.toFixed(2)} m²)`}
                        variant="body2"
                        sx={{ mb: 3 }}
                    />

                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, mb: 3 }}>
                        <CommonTextField
                            fullWidth
                            label="Style Name"
                            placeholder="e.g. Modern Minimalist"
                            value={styleName}
                            onChange={(e) => setStyleName(e.target.value)}
                            required
                            margin="none"
                            sx={{
                                '& .MuiOutlinedInput-root': {
                                    borderRadius: '12px',
                                    height: '56px', // Standard height to match Select
                                }
                            }}
                        />

                        <CommonSelect
                            fullWidth
                            label="Room Type"
                            required
                            value={roomType}
                            onChange={(e) => setRoomType(e.target.value as string)}
                            options={roomTypes.map((rt) => ({
                                value: rt.roomTypeName,
                                label: rt.roomTypeName,
                                key: rt.roomTypeId.toString()
                            }))}
                            sx={{
                                '& .MuiOutlinedInput-root': {
                                    borderRadius: '12px',
                                    height: '56px',
                                }
                            }}
                        />
                    </Box>

                    <RangeBox boxShadow={0}>
                        <CommonLabel label="Calculated Area Range:" sx={{ display: 'block', mb: 0.5, fontWeight: 700 }} />
                        <Typography variant="body2" sx={{ color: '#0F766E', fontWeight: 600 }}>
                            {`Min: ${Math.max(0, areaSqm - 10).toFixed(2)} m² | Max: ${(areaSqm + 20).toFixed(2)} m²`}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                            {`(Based on current area: ${areaSqm.toFixed(2)} m²)`}
                        </Typography>
                    </RangeBox>

                    <Divider sx={{ my: 3 }} />

                    <Box>
                        <CommonSubTitle subtitle="Room Style Thumbnail *" sx={{ mb: 1.5, fontWeight: 700 }} />

                        {thumbnail ? (
                            <ThumbnailPreview>
                                <img src={thumbnail} alt="Thumbnail Preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                <CommonButton
                                    name="✕"
                                    onClick={() => setThumbnail(null)}
                                    sx={{
                                        position: 'absolute',
                                        top: 8,
                                        right: 8,
                                        minWidth: '32px',
                                        width: '32px',
                                        height: '32px',
                                        borderRadius: '50%',
                                        bgcolor: 'rgba(255,255,255,0.9)',
                                        color: '#1E293B',
                                        '&:hover': { bgcolor: '#FFF' }
                                    }}
                                />
                            </ThumbnailPreview>
                        ) : (
                            <ActionBox>
                                <CommonButton
                                    variant="outlined"
                                    startIcon={<CloudUpload />}
                                    name="Upload"
                                    onClick={() => document.getElementById('save-inspiration-file-input')?.click()}
                                    sx={{ flex: 1, textTransform: 'none', borderRadius: '8px' }}
                                />
                                <input
                                    id="save-inspiration-file-input"
                                    type="file"
                                    hidden
                                    accept="image/*"
                                    onChange={handleFileUpload}
                                />

                                <CommonButton
                                    variant="outlined"
                                    startIcon={<Collections />}
                                    name="From Gallery"
                                    onClick={() => setIsGalleryOpen(true)}
                                    sx={{ flex: 1, textTransform: 'none', borderRadius: '8px' }}
                                />

                                <CommonButton
                                    variant="contained"
                                    startIcon={<CameraAlt />}
                                    name="AI Render"
                                    onClick={handleAIRender}
                                    sx={{ flex: 1, textTransform: 'none', borderRadius: '8px', bgcolor: '#1E8F82' }}
                                />
                            </ActionBox>
                        )}
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontStyle: 'italic' }}>
                            Select how you want to provide a thumbnail for this style.
                        </Typography>
                    </Box>

                    <GalleryPickerDialog
                        open={isGalleryOpen}
                        onClose={() => setIsGalleryOpen(false)}
                        onSelect={handleSelectFromGallery}
                        projectId={projectBasicDetails?.projectId}
                    />
                </Box>
            }
            actionNode={
                <Box sx={{ display: 'flex', gap: 2, width: '100%', justifyContent: 'flex-end', p: 1 }}>
                    <CommonButton
                        onClick={onClose}
                        variant="outlined"
                        name="Cancel"
                        sx={{ width: '120px', borderRadius: '8px', color: '#64748B', borderColor: '#E2E8F0' }}
                    />
                    <CommonButton
                        onClick={handleSave}
                        variant="contained"
                        loading={isSaving}
                        disabled={!styleName.trim() || !roomType.trim() || !thumbnail}
                        name="Save Inspiration"
                        sx={{ width: '200px', borderRadius: '8px', bgcolor: '#1E8F82', '&:hover': { bgcolor: '#178072' } }}
                    />
                </Box>
            }
        />
    );
};

export default SaveAsInspirationDialog;
