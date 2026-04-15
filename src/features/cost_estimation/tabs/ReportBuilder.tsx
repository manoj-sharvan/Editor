import React, { useState, useMemo } from 'react';
import {
    Box, Paper, Divider, CircularProgress,
    Stack, Checkbox, TextField, Button
} from '@mui/material';
import CommonButton from '../../../components/CommonButton';
import CommonTab from '../../../components/CommonTab';
import CommonAccordion from '../../../components/CommonAccordion';
import Label from '../../../components/CommonLabel';
import SubLabel from '../../../components/CommonSubLabel';
import SubTitle from '../../../components/CommonSubTitle';
import CommonTextField from '../../../components/CommonTextField';
import CommonDialog from '../../../components/CommonDialog';
import CommonTooltipWrapper from '../../../components/CommonTooltipWrapper';
import CommonChip from '../../../components/CommonChip';
import CommonIconButton from '../../../components/CommonIconButton';
import {
    MdZoomIn, MdZoomOut, MdCenterFocusStrong, MdCheckCircle,
    MdShare, MdEmail, MdMap, MdViewInAr,
    MdDragIndicator, MdEdit, MdDelete, MdLanguage, MdCheck,
    MdFormatBold, MdFormatItalic, MdFormatAlignLeft, MdFormatAlignCenter, MdFormatAlignRight, MdFormatColorFill,
    MdDashboard, MdPresentToAll,
    MdAdd, MdAssignment, MdLayers, MdBuild
} from 'react-icons/md';
import { FaFilePdf, FaWhatsapp } from 'react-icons/fa';
import { DndContext, closestCenter, useSensor, useSensors, PointerSensor, KeyboardSensor } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy, useSortable, arrayMove } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

// Internal/Asset Imports
import PdfPreview from './PdfPreview';
import PptPreview from './PptPreview';
import { uploadImageToBlob } from '../../../services/costEstimationService';
import CostLayout from '../CostLayout';
import CommonSelect from '../../../components/CommonSelect';
import CommonGalleryGrid from '../../../components/CommonGalleryGrid';

interface SortableItemProps {
    id: string;
    children: (props: { attributes: any; listeners: any; ref: (node: HTMLElement | null) => void; style: any }) => React.ReactElement;
}

const SortableItem: React.FC<SortableItemProps> = ({ id, children }) => {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 2 : 1,
        position: 'relative' as const,
        touchAction: 'none'
    };
    return children({ attributes, listeners, ref: setNodeRef, style });
};

const ReportBuilder: React.FC<any> = (props) => {
    // --- 1. CORE STATE ---
    const [currentStep, setCurrentStep] = useState(0);
    const [zoomLevel, setZoomLevel] = useState(100);
    const [expandedSection, setExpandedSection] = useState<string | null>('company');

    // Dialog States
    const [openFloorPlanDialog, setOpenFloorPlanDialog] = useState(false);
    const [openRendersDialog, setOpenRendersDialog] = useState(false);
    const [shareModalOpen, setShareModalOpen] = useState(false);

    // Sensors for DND
    const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor));

    // Text Editor States
    const [editingElement, setEditingElement] = useState<any>(null);
    const [editorText, setEditorText] = useState('');
    const [editorStyles, setEditorStyles] = useState<any>({});
    const [applyToAll, setApplyToAll] = useState(false);

    // --- 2. DATA PREPARATION ---
    const branding = useMemo(() => ({
        backgroundImage: props.branding.backgroundImage || 'blueprint',
        coverImage: props.branding.coverImage,
        primaryColor: props.branding.primaryColor || '#009688',
        accentColor: props.branding.accentColor || '#FF5722',
        font: props.branding.font || 'Helvetica',
        theme: props.branding.theme || 'client_presentation',
    }), [props.branding]);

    const content = useMemo(() => ({
        companyName: props.companyDetails?.name || "",
        clientName: props.clientDetails?.name || "",
        projectName: props.companyDetails?.projectName || "",
        phone: props.companyDetails?.phone || "",
        email: props.companyDetails?.email || "",
        location: props.clientDetails?.location || "",
        date: props.quotationDetails?.date || new Date().toLocaleDateString(),
        quotationNote: props.quotationDetails?.terms || "",
        totalArea: props.totalAreaSqft,
        grandTotal: props.totals?.grandTotal || 0,
        selectedRenders: props.selectedRenders,
        selectedFloorPlans: props.selected2DLayouts,
        imageBlobs: props.imageBlobs
    }), [props.companyDetails, props.clientDetails, props.quotationDetails, props.totals, props.totalAreaSqft, props.selectedRenders, props.selected2DLayouts, props.imageBlobs]);

    const visibleSections = useMemo(() => {
        return Object.keys(props.selectedReports).filter(key => props.selectedReports[key]);
    }, [props.selectedReports]);

    const getDisplayUrl = (rawUrl: string) => {
        if (!rawUrl) return null;
        if (props.imageBlobs?.[rawUrl]) return props.imageBlobs[rawUrl];
        if (rawUrl.startsWith('http') || rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) return rawUrl;
        const baseUrl = (import.meta.env.VITE_COST_ESTIMATION_BLOB_CONTAINER_URL || '').replace(/"/g, '').trim() || 'https://zrealtystoragedev.blob.core.windows.net/';
        const key = (import.meta.env.VITE_BLOB_KEY || '').replace(/"/g, '').trim();
        const separator = rawUrl.includes('?') ? '&' : '?';
        return `${baseUrl}${rawUrl}${separator}${key}`;
    };

    // --- 3. SIDEBAR RENDERER ---

    const renderSidebar = (): React.ReactNode => {
        switch (currentStep) {
            case 0: // BUILDER MODE & THEME
                const themeMatrix = [
                    { type: 'boq', recommendedTheme: 'Corporate Blue' },
                    { type: 'quotation', recommendedTheme: 'Clean White' },
                    { type: 'agrement', recommendedTheme: 'Classic Navy' }
                ];
                const THEMES = [
                    { id: 'client_presentation', title: 'Client Presentation', desc: 'Modern teal & orange with metric cards.' },
                    { id: 'executive_premium', title: 'Executive Premium', desc: 'Luxury navy with gold accents.' },
                    { id: 'professional_classic', title: 'Professional Classic', desc: 'Corporate serif style with heavy grids.' },
                    { id: 'modern_minimal', title: 'Modern Minimal', desc: 'Clean, light design with focus on typography.' }
                ];

                return (
                    <Box sx={{ p: 2.5 }}>
                        <CostLayout title="BUILDER SETTINGS" icon={<MdBuild size={20} />}>
                            <Box sx={{ mb: 3 }}>
                                <Label label="REPORT TYPE" sx={{ fontSize: '10px', fontWeight: 900, mb: 1, color: '#94a3b8' }} />
                                <CommonSelect
                                    value={props.reportMode}
                                    onChange={(e: any) => props.setReportMode(e.target.value)}
                                    options={[
                                        { value: 'full', label: 'Full Project (Comprehensive)', key: 'full' },
                                        { value: 'single', label: 'Single Report (Targeted)', key: 'single' },
                                        { value: 'ppt', label: 'PPT (Presentation)', key: 'ppt' }
                                    ]}
                                    sx={{ '& .MuiSelect-select': { py: 1 } }}
                                />
                            </Box>

                            <Divider sx={{ mb: 3 }} />

                            {props.reportMode === 'ppt' ? (
                                <Box>
                                    <SubLabel sublabel="Presentation Types" sx={{ fontSize: '10px', fontWeight: 900, color: '#94a3b8', mb: 2, display: 'block', textTransform: 'uppercase' }} />
                                    {[
                                        { id: 'client_full_ppt', title: 'Full Presentation', desc: 'Comprehensive client presentation.' },
                                        { id: 'client_short_ppt', title: 'Short Presentation', desc: 'Condensed executive version.' },
                                        { id: 'management_detail_ppt', title: 'Management Deck', desc: 'Detailed technical slides.' },
                                        { id: 'company_approval_ppt', title: 'Approval Deck', desc: 'Internal project approval slides.' }
                                    ].map(t => (
                                        <Paper
                                            key={t.id}
                                            onClick={() => props.setPptReportType(t.id)}
                                            elevation={0}
                                            sx={{
                                                p: 2, mb: 1.5, cursor: 'pointer', borderRadius: 3,
                                                border: `2px solid ${props.pptReportType === t.id ? '#29B0A1' : '#f8fafc'}`,
                                                bgcolor: props.pptReportType === t.id ? '#29B0A108' : 'white',
                                                '&:hover': { bgcolor: '#f8fafc' },
                                                display: 'flex',
                                                flexDirection: 'column'
                                            }}
                                        >
                                            <Label label={t.title} sx={{ fontWeight: 800, fontSize: '13px', color: props.pptReportType === t.id ? '#29B0A1' : '#1e293b' }} />
                                            <SubLabel sublabel={t.desc} sx={{ fontSize: '10px', color: '#64748b' }} />
                                        </Paper>
                                    ))}
                                </Box>
                            ) : props.reportMode === 'single' ? (
                                <Box>
                                    <SubLabel sublabel="Report Components" sx={{ fontSize: '10px', fontWeight: 900, color: '#94a3b8', mb: 2, display: 'block', textTransform: 'uppercase' }} />
                                    {[
                                        { id: 'boq', title: 'BOQ (Detailed)', desc: 'Full Bill of Quantities.' },
                                        { id: 'quotation', title: 'Quotation', desc: 'Commercial project proposal.' },
                                        { id: 'agrement', title: 'Agreement', desc: 'Legal contract document.' }
                                    ].map(t => (
                                        <Paper
                                            key={t.id}
                                            onClick={() => {
                                                const rec = themeMatrix.find(tm => tm.type === t.id)?.recommendedTheme || 'Corporate Blue';
                                                props.setSingleReportConfig({ ...props.singleReportConfig, type: t.id, theme: rec, template: 1 });
                                            }}
                                            elevation={0}
                                            sx={{
                                                p: 2, mb: 1.5, cursor: 'pointer', borderRadius: 3,
                                                border: `2px solid ${props.singleReportConfig.type === t.id ? '#29B0A1' : '#f8fafc'}`,
                                                bgcolor: props.singleReportConfig.type === t.id ? '#29B0A108' : 'white',
                                                '&:hover': { bgcolor: '#f8fafc' },
                                                display: 'flex',
                                                flexDirection: 'column'
                                            }}
                                        >
                                            <Label label={t.title} sx={{ fontWeight: 800, fontSize: '13px', color: props.singleReportConfig.type === t.id ? '#29B0A1' : '#1e293b' }} />
                                            <SubLabel sublabel={t.desc} sx={{ fontSize: '10px', color: '#64748b' }} />
                                        </Paper>
                                    ))}
                                </Box>
                            ) : (
                                <Box>
                                    <SubLabel sublabel="Available Project Themes" sx={{ fontSize: '10px', fontWeight: 900, color: '#94a3b8', mb: 2, display: 'block', textTransform: 'uppercase' }} />
                                    {THEMES.map(t => (
                                        <Paper key={t.id} onClick={() => props.setBranding({ ...props.branding, theme: t.id })} elevation={0} sx={{ p: 2, mb: 1.5, cursor: 'pointer', borderRadius: 3, border: `2px solid ${props.branding.theme === t.id ? '#29B0A1' : '#f8fafc'}`, bgcolor: props.branding.theme === t.id ? '#29B0A108' : 'white', '&:hover': { bgcolor: '#f8fafc' }, display: 'flex', flexDirection: 'column' }}>
                                            <Label label={t.title} sx={{ fontWeight: 800, fontSize: '13px' }} />
                                            <SubLabel sublabel={t.desc} sx={{ fontSize: '10px', color: '#64748b' }} />
                                        </Paper>
                                    ))}
                                </Box>
                            )}
                        </CostLayout>
                    </Box>
                );

            case 1: // SELECTION (PAGES or TEMPLATES)
                const templateMatrix = [
                    { type: 'boq', templates: [1, 2, 3] },
                    { type: 'quotation', templates: [1, 2] },
                    { type: 'agrement', templates: [1] }
                ];

                return (
                    <Box sx={{ p: 2 }}>
                        <CostLayout
                            title={props.reportMode === 'full' ? 'PAGE SELECTION' : 'TEMPLATE LIST'}
                            icon={<MdDashboard size={20} />}
                        >
                            {props.reportMode === 'single' ? (
                                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                    {(templateMatrix.find(m => m.type === props.singleReportConfig.type)?.templates || []).map(tid => (
                                        <Paper
                                            key={tid}
                                            onClick={() => props.setSingleReportConfig({ ...props.singleReportConfig, template: tid })}
                                            elevation={0}
                                            sx={{
                                                p: 1.5, cursor: 'pointer', borderRadius: 3,
                                                border: `2px solid ${props.singleReportConfig.template === tid ? '#29B0A1' : '#f1f5f9'}`,
                                                bgcolor: props.singleReportConfig.template === tid ? '#f0fdf4' : 'white',
                                                display: 'flex', alignItems: 'center', gap: 2
                                            }}
                                        >
                                            <Box sx={{ width: 32, height: 32, borderRadius: 1.5, bgcolor: props.singleReportConfig.template === tid ? '#29B0A1' : '#f1f5f9', color: props.singleReportConfig.template === tid ? 'white' : '#94a3b8', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: '12px' }}>
                                                {tid}
                                            </Box>
                                            <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                                                <Label label={`Template 0${tid}`} sx={{ fontWeight: 800, fontSize: '13px' }} />
                                                <SubLabel sublabel="Custom dynamic layout" sx={{ fontSize: '10px', color: '#64748b' }} />
                                            </Box>
                                            {props.singleReportConfig.template === tid && <MdCheckCircle color="#29B0A1" style={{ marginLeft: 'auto' }} size={16} />}
                                        </Paper>
                                    ))}
                                </Box>
                            ) : (
                                <Box>
                                    {(() => {
                                        const allSelected = props.reportTypesOrder.every((id: string) => !!props.selectedReports[id]);
                                        const someSelected = props.reportTypesOrder.some((id: string) => !!props.selectedReports[id]);
                                        const isIndeterminate = someSelected && !allSelected;

                                        const handleSelectAll = (checked: boolean) => {
                                            const next = { ...props.selectedReports };
                                            props.reportTypesOrder.forEach((id: string) => {
                                                next[id] = checked;
                                            });
                                            props.setSelectedReports(next);
                                        };

                                        return (
                                            <Box sx={{ display: 'flex', alignItems: 'center', mb: 2, px: 1.5, bgcolor: '#f8fafc', py: 1, borderRadius: 2, border: '1px solid #f1f5f9' }}>
                                                <Checkbox
                                                    size="small"
                                                    checked={allSelected}
                                                    indeterminate={isIndeterminate}
                                                    onChange={(e) => handleSelectAll(e.target.checked)}
                                                    sx={{ color: '#29B0A1', '&.Mui-checked': { color: '#29B0A1' }, '&.MuiCheckbox-indeterminate': { color: '#29B0A1' }, p: 0, mr: 1.5 }}
                                                />
                                                <SubLabel sublabel="Select All Pages" sx={{ fontWeight: 800, fontSize: '11px', color: '#64748b', textTransform: 'uppercase' }} />
                                            </Box>
                                        );
                                    })()}

                                    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e) => {
                                        const { active, over } = e;
                                        if (over && active.id !== over.id) {
                                            const oldIdx = props.reportTypesOrder.indexOf(active.id);
                                            const newIdx = props.reportTypesOrder.indexOf(over.id);
                                            props.setReportTypesOrder(arrayMove(props.reportTypesOrder, oldIdx, newIdx));
                                        }
                                    }}>
                                        <SortableContext items={props.reportTypesOrder.filter((id: string) => !['floorPlans', 'renderGallery'].includes(id))} strategy={verticalListSortingStrategy}>
                                            {props.reportTypesOrder.filter((id: string) => !['floorPlans', 'renderGallery'].includes(id)).map((id: string) => (
                                                <SortableItem key={id} id={id}>
                                                    {({ attributes, listeners, ref, style }) => (
                                                        <Paper
                                                            ref={ref}
                                                            style={style}
                                                            elevation={0}
                                                            sx={{
                                                                p: 1.2, mb: 1, borderRadius: 2,
                                                                border: `1.5px solid ${props.selectedReports[id] ? '#29B0A1' : '#f8fafc'}`,
                                                                display: 'flex', alignItems: 'center', gap: 1.5,
                                                                bgcolor: props.selectedReports[id] ? '#29B0A102' : 'white',
                                                                '&:hover': { borderColor: '#e2e8f0' }
                                                            }}
                                                        >
                                                            <Checkbox
                                                                size="small"
                                                                checked={!!props.selectedReports[id]}
                                                                onChange={() => props.setSelectedReports({ ...props.selectedReports, [id]: !props.selectedReports[id] })}
                                                                sx={{ color: '#29B0A1', '&.Mui-checked': { color: '#29B0A1' }, p: 0 }}
                                                            />
                                                            <Label label={id.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ').trim().toUpperCase()} sx={{ flex: 1, fontWeight: 700, fontSize: '12px', color: props.selectedReports[id] ? '#1e293b' : '#94a3b8' }} />
                                                            <Box {...attributes} {...listeners} sx={{ cursor: 'grab', display: 'flex', alignItems: 'center' }}>
                                                                <MdDragIndicator color="#cbd5e1" />
                                                            </Box>
                                                        </Paper>
                                                    )}
                                                </SortableItem>
                                            ))}
                                        </SortableContext>
                                    </DndContext>
                                </Box>
                            )}
                        </CostLayout>
                    </Box>
                );

            case 2: // VISUALS
                return (
                    <Box sx={{ p: 2 }}>
                        <CostLayout title="PROJECT VISUALS" icon={<MdLayers size={20} />}>
                            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2, mb: 3 }}>
                                <VisualSourceCard
                                    title="Floor Plans"
                                    count={props.selected2DLayouts?.length || 0}
                                    icon={<MdMap size={24} />}
                                    selected={!!props.selectedReports['floorPlans']}
                                    previewImage={getDisplayUrl(props.selected2DLayouts?.[0])}
                                    onSelectChange={(checked) => props.setSelectedReports({ ...props.selectedReports, 'floorPlans': checked })}
                                    onClick={() => { props.onRefreshBlueprints?.(); setOpenFloorPlanDialog(true); }}
                                />
                                <VisualSourceCard
                                    title="3D Renders"
                                    count={props.selectedRenders?.length || 0}
                                    icon={<MdViewInAr size={24} />}
                                    selected={!!props.selectedReports['renderGallery']}
                                    previewImage={getDisplayUrl(props.selectedRenders?.[0])}
                                    onSelectChange={(checked) => props.setSelectedReports({ ...props.selectedReports, 'renderGallery': checked })}
                                    onClick={() => setOpenRendersDialog(true)}
                                />
                            </Box>

                            <Divider sx={{ my: 2 }} />

                            <SubLabel sublabel="Branding Assets" sx={{ fontWeight: 900, color: '#64748b', mb: 2, display: 'block', textTransform: 'uppercase' }} />

                            <ImageSelector
                                label="Cover Image"
                                value={props.branding.coverImage}
                                onUpload={async (f) => props.setBranding({ ...props.branding, coverImage: await uploadImageToBlob(f) })}
                                onRemove={() => props.setBranding({ ...props.branding, coverImage: null })}
                            />

                            {props.branding.coverImage && (
                                <Box sx={{ mb: 3, p: 2, bgcolor: '#f8fafc', borderRadius: 2, border: '1px solid #e2e8f0' }}>
                                    <CommonSelect
                                        label="Cover Image Position"
                                        value={props.branding.coverImagePosition || 'center'}
                                        onChange={(e: any) => props.setBranding({ ...props.branding, coverImagePosition: e.target.value })}
                                        options={[
                                            { value: 'top', label: 'Top', key: 'top' },
                                            { value: 'center', label: 'Center', key: 'center' },
                                            { value: 'bottom', label: 'Bottom', key: 'bottom' }
                                        ]}
                                    />
                                </Box>
                            )}

                            <ImageSelector
                                label="Background Pattern"
                                value={props.branding.backgroundImage === 'blueprint' ? null : props.branding.backgroundImage}
                                onUpload={async (f) => props.setBranding({ ...props.branding, backgroundImage: await uploadImageToBlob(f) })}
                                onRemove={() => props.setBranding({ ...props.branding, backgroundImage: 'blueprint' })}
                            />

                            <Divider sx={{ my: 3 }} />
                            <SubLabel sublabel="Additional Assets" sx={{ fontWeight: 900, color: '#64748b', mb: 2, display: 'block', textTransform: 'uppercase' }} />
                            
                            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
                                <ImageSelector
                                    label="Direct Plan Image"
                                    value={props.branding.planUrl}
                                    onUpload={async (f) => props.setBranding({ ...props.branding, planUrl: await uploadImageToBlob(f) })}
                                    onRemove={() => props.setBranding({ ...props.branding, planUrl: null })}
                                />
                                <ImageSelector
                                    label="Direct Render Image"
                                    value={props.branding.renderUrl}
                                    onUpload={async (f) => props.setBranding({ ...props.branding, renderUrl: await uploadImageToBlob(f) })}
                                    onRemove={() => props.setBranding({ ...props.branding, renderUrl: null })}
                                />
                            </Box>
                        </CostLayout>
                    </Box>
                );

            case 3: // CONTENT
                return (
                    <Box sx={{ p: 2 }}>
                        <CommonDialog
                            show={!!editingElement}
                            onHide={() => setEditingElement(null)}
                            header="Edit Report Content"
                            maxWidth="sm"
                            contentNode={
                                <Box sx={{ p: 2 }}>
                                    <Stack spacing={3}>
                                        <Box sx={{ fontWeight: 900, fontSize: '14px', color: '#29B0A1', display: 'flex', alignItems: 'center', gap: 1 }}>
                                            <MdEdit /> <SubLabel sublabel="EDITING MODE" sx={{ m: 0, fontWeight: 900, fontSize: '14px', color: '#29B0A1' }} />
                                        </Box>

                                        <Paper variant="outlined" sx={{ p: 1, bgcolor: '#f8fafc', display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                                            <CommonIconButton size="medium" onClick={() => setEditorStyles({ ...editorStyles, fontWeight: editorStyles.fontWeight === 'bold' ? 'normal' : 'bold' })} sx={{ bgcolor: editorStyles.fontWeight === 'bold' ? '#29B0A120' : 'transparent', color: editorStyles.fontWeight === 'bold' ? '#29B0A1' : 'inherit' }}><MdFormatBold /></CommonIconButton>
                                            <CommonIconButton size="medium" onClick={() => setEditorStyles({ ...editorStyles, fontStyle: editorStyles.fontStyle === 'italic' ? 'normal' : 'italic' })} sx={{ bgcolor: editorStyles.fontStyle === 'italic' ? '#29B0A120' : 'transparent', color: editorStyles.fontStyle === 'italic' ? '#29B0A1' : 'inherit' }}><MdFormatItalic /></CommonIconButton>
                                            <Divider orientation="vertical" flexItem sx={{ mx: 0.5 }} />
                                            <CommonIconButton size="medium" onClick={() => setEditorStyles({ ...editorStyles, textAlign: 'left' })} sx={{ color: editorStyles.textAlign === 'left' ? '#29B0A1' : 'inherit' }}><MdFormatAlignLeft /></CommonIconButton>
                                            <CommonIconButton size="medium" onClick={() => setEditorStyles({ ...editorStyles, textAlign: 'center' })} sx={{ color: editorStyles.textAlign === 'center' ? '#29B0A1' : 'inherit' }}><MdFormatAlignCenter /></CommonIconButton>
                                            <CommonIconButton size="medium" onClick={() => setEditorStyles({ ...editorStyles, textAlign: 'right' })} sx={{ color: editorStyles.textAlign === 'right' ? '#29B0A1' : 'inherit' }}><MdFormatAlignRight /></CommonIconButton>

                                            <Box sx={{ position: 'relative', display: 'flex', alignItems: 'center', ml: 'auto', gap: 1 }}>
                                                <input
                                                    type="color"
                                                    value={editorStyles.color?.startsWith('rgb') ? '#000000' : (editorStyles.color || '#000000')}
                                                    onChange={(e) => setEditorStyles({ ...editorStyles, color: e.target.value })}
                                                    style={{ position: 'absolute', opacity: 0, width: '100%', height: '100%', cursor: 'pointer' }}
                                                />
                                                <CommonIconButton size="medium"><MdFormatColorFill style={{ color: editorStyles.color }} size={24} /></CommonIconButton>

                                                <Divider orientation="vertical" flexItem sx={{ mx: 0.5 }} />

                                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, px: 1, height: 32, bgcolor: '#f1f5f9', borderRadius: 1.5 }}>
                                                    <SubLabel sublabel="SIZE" sx={{ fontSize: '10px', fontWeight: 900, color: '#64748b' }} />
                                                    <input
                                                        type="number"
                                                        value={parseInt(editorStyles.fontSize) || 16}
                                                        onChange={(e) => setEditorStyles({ ...editorStyles, fontSize: e.target.value + 'px' })}
                                                        style={{ width: '45px', border: 'none', background: 'transparent', fontSize: '12px', fontWeight: 900, color: '#1e293b', outline: 'none' }}
                                                    />
                                                </Box>
                                            </Box>
                                        </Paper>

                                        <TextField
                                            label="OUR PDF TEXT"
                                            fullWidth multiline rows={6}
                                            value={editorText}
                                            onChange={(e: any) => setEditorText(e.target.value)}
                                            variant="outlined"
                                            sx={{
                                                bgcolor: 'white',
                                                '& .MuiInputBase-root': {
                                                    fontSize: '15px',
                                                    lineHeight: 1.6,
                                                    minHeight: '200px'
                                                },
                                                '& .MuiOutlinedInput-root': {
                                                    '& fieldset': { borderColor: '#e2e8f0' },
                                                    '&:hover fieldset': { borderColor: '#29B0A1' },
                                                    '&.Mui-focused fieldset': { borderColor: '#29B0A1' },
                                                },
                                                '& .MuiInputLabel-root': { color: '#64748b' },
                                                '& .MuiInputLabel-root.Mui-focused': { color: '#29B0A1' }
                                            }}
                                        />

                                        <Box sx={{ display: 'flex', alignItems: 'center', px: 0.5 }}>
                                            <Checkbox
                                                size="medium"
                                                checked={applyToAll}
                                                onChange={(e) => setApplyToAll(e.target.checked)}
                                                sx={{ color: '#29B0A1', '&.Mui-checked': { color: '#29B0A1' }, mr: 1.5 }}
                                            />
                                            <SubLabel sublabel="Apply these changes globally to the entire report" sx={{ fontSize: '13px', fontWeight: 600, color: '#475569' }} />
                                        </Box>

                                        <Box sx={{ display: 'flex', gap: 2, pt: 1 }}>
                                            <CommonButton name="Cancel" fullWidth size="large" onClick={() => setEditingElement(null)} />
                                            <CommonButton
                                                name="Save Changes"
                                                fullWidth variant="contained" size="large"
                                                onClick={() => {
                                                    props.handleSaveTextOverride(editingElement.pageId, editingElement.selector, { text: editorText, styles: editorStyles }, applyToAll);
                                                    setEditingElement(null);
                                                }}
                                                sx={{ bgcolor: '#29B0A1', color: 'white', fontWeight: 900 }}
                                            />
                                        </Box>
                                    </Stack>
                                </Box>
                            }
                        />

                        <CostLayout title="PROJECT INFO" icon={<MdAssignment size={20} />}>
                            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                                <CommonAccordion
                                    title="Company Information"
                                    expanded={expandedSection === 'company'}
                                    onChange={() => setExpandedSection(expandedSection === 'company' ? null : 'company')}
                                >
                                    <Box sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
                                        <ImageSelector
                                            label="Company Logo"
                                            value={props.companyDetails.logo}
                                            onUpload={async (f) => props.setCompanyDetails({ ...props.companyDetails, logo: await uploadImageToBlob(f) })}
                                            onRemove={() => props.setCompanyDetails({ ...props.companyDetails, logo: null })}
                                        />
                                        <CommonTextField label="Company Name" fullWidth value={props.companyDetails.name} onChange={(e: any) => props.setCompanyDetails({ ...props.companyDetails, name: e.target.value })} />
                                        <CommonTextField label="Email Address" fullWidth value={props.companyDetails.email} onChange={(e: any) => props.setCompanyDetails({ ...props.companyDetails, email: e.target.value })} />
                                        <CommonTextField label="Phone Number" fullWidth value={props.companyDetails.phone} onChange={(e: any) => props.setCompanyDetails({ ...props.companyDetails, phone: e.target.value })} />
                                        <CommonTextField label="Company Address" fullWidth multiline rows={2} value={props.companyDetails.address} onChange={(e: any) => props.setCompanyDetails({ ...props.companyDetails, address: e.target.value })} />
                                        <CommonTextField label="GST/PAN Number" fullWidth value={props.companyDetails.gst || ''} onChange={(e: any) => props.setCompanyDetails({ ...props.companyDetails, gst: e.target.value })} />
                                    </Box>
                                </CommonAccordion>

                                <CommonAccordion
                                    title="Client Information"
                                    expanded={expandedSection === 'client'}
                                    onChange={() => setExpandedSection(expandedSection === 'client' ? null : 'client')}
                                >
                                    <Box sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
                                        <CommonTextField label="Client Name" fullWidth value={props.clientDetails.name} onChange={(e: any) => props.setClientDetails({ ...props.clientDetails, name: e.target.value })} />
                                        <CommonTextField label="Project Name" fullWidth value={props.clientDetails.projectName || ''} onChange={(e: any) => props.setClientDetails({ ...props.clientDetails, projectName: e.target.value })} />
                                        <CommonTextField label="Project Location" fullWidth multiline rows={2} value={props.clientDetails.location} onChange={(e: any) => props.setClientDetails({ ...props.clientDetails, location: e.target.value })} />
                                        <CommonTextField label="Client Email" fullWidth value={props.clientDetails.email || ''} onChange={(e: any) => props.setClientDetails({ ...props.clientDetails, email: e.target.value })} />
                                        <CommonTextField label="Client Phone" fullWidth value={props.clientDetails.phone || ''} onChange={(e: any) => props.setClientDetails({ ...props.clientDetails, phone: e.target.value })} />
                                    </Box>
                                </CommonAccordion>

                                <CommonAccordion
                                    title="Quotation Details"
                                    expanded={expandedSection === 'quote'}
                                    onChange={() => setExpandedSection(expandedSection === 'quote' ? null : 'quote')}
                                >
                                    <Box sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
                                        <CommonTextField label="Reference Number" fullWidth value={props.quotationDetails.number} onChange={(e: any) => props.setQuotationDetails({ ...props.quotationDetails, number: e.target.value })} />
                                        <Box sx={{ display: 'flex', gap: 2 }}>
                                            <Box sx={{ flex: 1 }}>
                                                <Label label="DATE" sx={{ fontSize: '10px', fontWeight: 900, mb: 0.5, display: 'block' }} />
                                                <input
                                                    type="date"
                                                    value={props.quotationDetails.date}
                                                    onChange={(e) => props.setQuotationDetails({ ...props.quotationDetails, date: e.target.value })}
                                                    style={{ width: '100%', padding: '8px', borderRadius: '4px', border: '1px solid #cbd5e1' }}
                                                />
                                            </Box>
                                            <Box sx={{ flex: 1 }}>
                                                <Label label="VALID UNTIL" sx={{ fontSize: '10px', fontWeight: 900, mb: 0.5, display: 'block' }} />
                                                <input
                                                    type="date"
                                                    value={props.quotationDetails.validUntil || ''}
                                                    onChange={(e) => props.setQuotationDetails({ ...props.quotationDetails, validUntil: e.target.value })}
                                                    style={{ width: '100%', padding: '8px', borderRadius: '4px', border: '1px solid #cbd5e1' }}
                                                />
                                            </Box>
                                        </Box>
                                        <CommonTextField label="Payment Terms" fullWidth multiline rows={3} value={props.quotationDetails.terms} onChange={(e: any) => props.setQuotationDetails({ ...props.quotationDetails, terms: e.target.value })} />
                                        <CommonTextField label="Special Notes" fullWidth multiline rows={3} value={props.quotationDetails.specialNotes || ''} onChange={(e: any) => props.setQuotationDetails({ ...props.quotationDetails, specialNotes: e.target.value })} />
                                    </Box>
                                </CommonAccordion>

                                {props.selectedReports['milestone'] && (
                                    <CommonAccordion
                                        title="Project Milestones"
                                        expanded={expandedSection === 'milestones'}
                                        onChange={() => setExpandedSection(expandedSection === 'milestones' ? null : 'milestones')}
                                    >
                                        <Box sx={{ p: 2 }}>
                                            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e) => {
                                                const { active, over } = e;
                                                if (over && active.id !== over.id) {
                                                    const ids = props.milestones.map((m: any) => m.id);
                                                    const oldIdx = ids.indexOf(active.id);
                                                    const newIdx = ids.indexOf(over.id);
                                                    props.setMilestones(arrayMove(props.milestones, oldIdx, newIdx));
                                                }
                                            }}>
                                                <SortableContext items={props.milestones.map((m: any) => m.id)} strategy={verticalListSortingStrategy}>
                                                    {props.milestones.map((m: any, idx: number) => (
                                                        <SortableItem key={m.id} id={m.id}>
                                                            {({ attributes, listeners, ref, style }) => (
                                                                <Paper
                                                                    ref={ref}
                                                                    style={style}
                                                                    elevation={0}
                                                                    sx={{ p: 1.5, mb: 2, borderRadius: 2, border: '1px solid #e2e8f0', bgcolor: '#f8fafc' }}
                                                                >
                                                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                                                                        <Box {...attributes} {...listeners} sx={{ cursor: 'grab', display: 'flex', alignItems: 'center' }}>
                                                                            <MdDragIndicator color="#94a3b8" />
                                                                        </Box>
                                                                        <Label label={`MILESTONE 0${idx + 1}`} sx={{ fontWeight: 900, fontSize: '11px', color: '#64748b' }} />
                                                                        <CommonIconButton size="small" color="error" sx={{ ml: 'auto' }} onClick={() => props.setMilestones(props.milestones.filter((item: any) => item.id !== m.id))}>
                                                                            <MdDelete />
                                                                        </CommonIconButton>
                                                                    </Box>
                                                                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                                                                        <CommonTextField
                                                                            size="small" fullWidth placeholder="Milestone Title"
                                                                            value={m.title}
                                                                            onChange={(e: any) => {
                                                                                const next = [...props.milestones];
                                                                                next[idx] = { ...next[idx], title: e.target.value };
                                                                                props.setMilestones(next);
                                                                            }}
                                                                        />
                                                                        <CommonTextField
                                                                            size="small" fullWidth placeholder="Description" multiline rows={2}
                                                                            value={m.description}
                                                                            onChange={(e: any) => {
                                                                                const next = [...props.milestones];
                                                                                next[idx] = { ...next[idx], description: e.target.value };
                                                                                props.setMilestones(next);
                                                                            }}
                                                                        />
                                                                        <Box sx={{ display: 'flex', gap: 1.5 }}>
                                                                            <Box sx={{ flex: 1 }}>
                                                                                <Label label="PERCENT %" sx={{ fontSize: '9px', fontWeight: 900, mb: 0.5, display: 'block' }} />
                                                                                <CommonTextField
                                                                                    size="small" type="number" fullWidth
                                                                                    value={m.percent}
                                                                                    onChange={(e: any) => {
                                                                                        const next = [...props.milestones];
                                                                                        next[idx] = { ...next[idx], percent: Number(e.target.value) };
                                                                                        props.setMilestones(next);
                                                                                    }}
                                                                                />
                                                                            </Box>
                                                                            <Box sx={{ flex: 1 }}>
                                                                                <Label label="AMOUNT (â‚¹)" sx={{ fontSize: '9px', fontWeight: 900, mb: 0.5, display: 'block' }} />
                                                                                <CommonTextField
                                                                                    size="small" type="number" fullWidth
                                                                                    value={m.amount}
                                                                                    onChange={(e: any) => {
                                                                                        const next = [...props.milestones];
                                                                                        next[idx] = { ...next[idx], amount: Number(e.target.value) };
                                                                                        props.setMilestones(next);
                                                                                    }}
                                                                                />
                                                                            </Box>
                                                                        </Box>
                                                                        <Box sx={{ display: 'flex', gap: 1.5 }}>
                                                                            <Box sx={{ flex: 1 }}>
                                                                                <Label label="DUE DATE" sx={{ fontSize: '9px', fontWeight: 900, mb: 0.5, display: 'block' }} />
                                                                                <input
                                                                                    type="date"
                                                                                    value={m.dueDate}
                                                                                    onChange={(e) => {
                                                                                        const next = [...props.milestones];
                                                                                        next[idx] = { ...next[idx], dueDate: e.target.value };
                                                                                        props.setMilestones(next);
                                                                                    }}
                                                                                    style={{ width: '100%', padding: '8px', borderRadius: '4px', border: '1px solid #cbd5e1' }}
                                                                                />
                                                                            </Box>
                                                                            <Box sx={{ flex: 1 }}>
                                                                                <Label label="STATUS" sx={{ fontSize: '9px', fontWeight: 900, mb: 0.5, display: 'block' }} />
                                                                                <select
                                                                                    value={m.status}
                                                                                    onChange={(e) => {
                                                                                        const next = [...props.milestones];
                                                                                        next[idx] = { ...next[idx], status: e.target.value };
                                                                                        props.setMilestones(next);
                                                                                    }}
                                                                                    style={{ width: '100%', padding: '8px', borderRadius: '4px', border: '1px solid #cbd5e1', background: 'white' }}
                                                                                >
                                                                                    <option value="Not Started">Not Started</option>
                                                                                    <option value="In Progress">In Progress</option>
                                                                                    <option value="Completed">Completed</option>
                                                                                </select>
                                                                            </Box>
                                                                        </Box>
                                                                    </Box>
                                                                </Paper>
                                                            )}
                                                        </SortableItem>
                                                    ))}
                                                </SortableContext>
                                            </DndContext>
                                            <CommonButton
                                                name="Add Milestone"
                                                fullWidth variant="outlined" startIcon={<MdAdd />}
                                                onClick={() => props.setMilestones([...props.milestones, { id: `m-${Date.now()}`, title: '', description: '', percent: 0, dueDate: '', status: 'Not Started', amount: 0 }])}
                                            />
                                        </Box>
                                    </CommonAccordion>
                                )}
                            </Box>
                        </CostLayout>
                    </Box>
                );

            case 4: // EXPORT
                const isGenerating = props.generateReportLoading || (props.reportPollingStatus && !['idle', 'completed'].includes(props.reportPollingStatus));
                return (
                    <Box sx={{ p: 3 }}>
                        <Box sx={{ fontWeight: 800, mb: 2, display: 'flex', alignItems: 'center', gap: 1.5, fontSize: '1.25rem' }}>
                            <MdLanguage size={24} color="#29B0A1" /> <SubTitle subtitle="SELECT LANGUAGE" sx={{ m: 0, fontWeight: 800 }} />
                        </Box>
                        <Box sx={{ mb: 4 }}>
                            <select
                                value={props.branding.language}
                                onChange={(e) => props.setBranding({ ...props.branding, language: e.target.value })}
                                style={{
                                    width: '100%',
                                    padding: '12px 16px',
                                    borderRadius: '8px',
                                    border: '2px solid #e2e8f0',
                                    backgroundColor: 'white',
                                    fontSize: '14px',
                                    fontWeight: 800,
                                    color: '#1e293b',
                                    outline: 'none',
                                    cursor: 'pointer'
                                }}
                            >
                                <option value="English">English</option>
                                <option value="Hindi">Hindi</option>
                            </select>
                        </Box>

                        <Divider sx={{ my: 3 }} />

                        {props.reportPollingStatus && props.reportPollingStatus !== 'idle' && (
                            <Paper elevation={0} sx={{
                                p: 2, mb: 3, borderRadius: 3,
                                bgcolor: props.reportPollingStatus === 'completed' ? '#f0fdf4' : '#f1f5f9',
                                border: `1px solid ${props.reportPollingStatus === 'completed' ? '#bbf7d0' : '#e2e8f0'}`
                            }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 0.5 }}>
                                    {props.reportPollingStatus === 'completed'
                                        ? <MdCheckCircle color="#16a34a" size={20} />
                                        : <CircularProgress size={16} sx={{ color: '#29B0A1' }} />}
                                    <Label
                                        label={props.reportPollingStatus === 'processing' ? 'Processing Report...' :
                                            props.reportPollingStatus === 'completed' ? 'âœ… Report Ready!' : 'Initializing Generation...'}
                                        sx={{ fontSize: '13px', fontWeight: 800, color: props.reportPollingStatus === 'completed' ? '#16a34a' : '#1e293b' }}
                                    />
                                </Box>
                                <SubLabel
                                    sublabel={props.reportPollingStatus === 'completed' ? 'Your professional report is ready for download.' : 'Hang tight! Building your high-fidelity reportâ€¦'}
                                />
                            </Paper>
                        )}

                        <Divider sx={{ my: 3 }} />

                        <Stack spacing={2}>
                            <CommonButton
                                name={(isGenerating || props.isDownloadingPdf) ? 'BUILDING...' : props.reportMode === 'ppt' ? 'GENERATE & DOWNLOAD PPT' : 'GENERATE & DOWNLOAD PDF'}
                                fullWidth variant="contained" size="large"
                                startIcon={(isGenerating || props.isDownloadingPdf) ? <CircularProgress size={20} color="inherit" /> : props.reportMode === 'ppt' ? <MdPresentToAll /> : <FaFilePdf />}
                                onClick={() => props.handleTriggerGeneration()}
                                disabled={!!(isGenerating || props.isDownloadingPdf)}
                                rounded={false}
                                width="100%"
                                sx={{ 
                                    py: 2, 
                                    bgcolor: '#29B0A1', 
                                    fontWeight: 900, 
                                    color: 'white', 
                                    '&:hover': { bgcolor: '#1E8C7F' },
                                    boxShadow: '0 4px 12px rgba(41, 176, 161, 0.2)'
                                }}
                            />

                            <CommonButton
                                name="SHARE LINK"
                                fullWidth variant="outlined" size="large"
                                startIcon={<MdShare />}
                                onClick={() => setShareModalOpen(true)}
                                rounded={false}
                                width="100%"
                                sx={{ 
                                    py: 1.5, 
                                    color: '#29B0A1', 
                                    borderColor: '#29B0A1', 
                                    fontWeight: 900,
                                    borderWidth: '2px',
                                    '&:hover': { borderWidth: '2px', bgcolor: '#29B0A108' }
                                }}
                            />

                            <Button 
                                fullWidth 
                                size="small" 
                                onClick={props.handleCopyPayload}
                                sx={{ color: '#64748b', fontSize: '10px', mt: 1, fontWeight: 700, letterSpacing: '0.5px' }}
                            >
                                DEBUG: COPY PAYLOAD JSON
                            </Button>
                        </Stack>
                    </Box>
                );
            default: return null;
        }
    };

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', bgcolor: '#f8fafc', overflow: 'hidden' }}>
        <Box sx={{ bgcolor: 'transparent', py: 0.5 }}>
                <CommonTab
        value={currentStep}
        onChange={(_: any, newValue: any) => setCurrentStep(newValue)}
        showDivider={false}
        tabs={[
            { value: 0, label: "THEME" },
            { value: 1, label: (props.reportMode === 'full' || props.reportMode === 'ppt') ? "PAGES" : "SELECTION" },
            { value: 2, label: (props.reportMode === 'full' || props.reportMode === 'ppt') ? "VISUALS" : "DESIGN" },
            { value: 3, label: "CONTENT" },
            { value: 4, label: "FINALIZE" }
        ]}
        tabsSx={{
            minHeight: 32,
            display: 'flex',
            justifyContent: 'center',
            '& .MuiTabs-flexContainer': {
                justifyContent: 'center',
                gap: { xs: 1, md: 4 }
            },
            '& .MuiTab-root': {
                fontSize: '11px',
                fontWeight: 900,
                minHeight: 32,
                py: 0,
                px: 1.5,  // Reduce this to control text padding
                minWidth: 'auto',  // IMPORTANT: Prevents full width
                width: 'auto',      // IMPORTANT: Takes only text width
                transition: 'all 0.2s',
                flexShrink: 0,     // Prevents stretching
            },
            '& .MuiTabs-indicator': {
                height: 2,
                display: 'block',
                bgcolor: '#29B0A1'
            }
        }}
        activeColor="#29B0A1"
    />
            </Box>

            <Box sx={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
                <Box sx={{ flex: 1, bgcolor: '#f1f5f9', p: 2, overflow: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}>
                    <Box sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: 'rgba(255,255,255,0.95)', backdropFilter: 'blur(10px)', px: 2, py: 0.75, borderRadius: 10, mb: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 3, border: '1px solid #e2e8f0', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <CommonIconButton size="small" onClick={() => setZoomLevel(v => Math.max(20, v - 10))}><MdZoomOut /></CommonIconButton>
                            <Label label={`${zoomLevel}%`} sx={{ fontSize: '11px', fontWeight: 900, minWidth: 35, textAlign: 'center' }} />
                            <CommonIconButton size="small" onClick={() => setZoomLevel(v => Math.min(150, v + 10))}><MdZoomIn /></CommonIconButton>
                        </Box>
                        
                        <Divider orientation="vertical" flexItem />
                        <CommonIconButton size="small" onClick={() => setZoomLevel(100)}><MdCenterFocusStrong /></CommonIconButton>
                    </Box>

                    {props.previewMode === 'ppt' ? (
                        <PptPreview
                            html={props.previewHtml || props.generatedData?.html}
                            branding={branding}
                            content={content}
                            zoomLevel={zoomLevel}
                            isLoading={props.isPreviewLoading || props.generateReportLoading}
                            pageOverrides={props.userOverridesMapping[props.reportMode] || {}}
                            isEditable={currentStep === 3}
                            onElementClick={(data: any) => {
                                setEditingElement(data);
                                setEditorText(data.text);
                                setEditorStyles(data.styles);
                            }}
                        />
                    ) : (
                        <PdfPreview
                            html={props.previewHtml || props.generatedData?.html}
                            branding={branding}
                            content={content}
                            visibleSections={visibleSections}
                            pageOrder={props.reportTypesOrder}
                            zoomLevel={zoomLevel}
                            isLoading={props.isPreviewLoading || props.generateReportLoading}
                            mode={currentStep === 4 ? 'full' : 'theme-preview'}
                            pageOverrides={props.userOverridesMapping[props.reportMode] || {}}
                            isEditable={currentStep === 3}
                            onElementClick={(data) => {
                                setEditingElement(data);
                                setEditorText(data.text);
                                setEditorStyles(data.styles);
                            }}
                            milestones={props.milestones}
                        />
                    )}
                </Box>

                <Paper square elevation={0} sx={{ width: 420, borderLeft: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column' }}>
                    <Box sx={{ flex: 1, overflowY: 'auto' }}>{renderSidebar()}</Box>
                    {currentStep < 4 && (
                        <Box sx={{ p: 3, borderTop: '1px solid #f1f5f9', bgcolor: '#f8fafc' }}>
                            <CommonButton
                                name={currentStep === 1 && props.reportMode === 'single' && !props.singleReportConfig.template ? 'Select Template' : 'Continue'}
                                variant="contained"
                                fullWidth size="large"
                                onClick={() => setCurrentStep(v => Math.min(4, v + 1))}
                                disabled={props.reportMode === 'single' && currentStep === 1 && !props.singleReportConfig.template}
                                rounded={false}
                                width="100%"
                                sx={{
                                    bgcolor: '#29B0A1',
                                    py: 1.5,
                                    fontWeight: 900,
                                    '&.Mui-disabled': { bgcolor: '#e2e8f0', color: '#94a3b8' }
                                }}
                            />
                        </Box>
                    )}
                </Paper>
            </Box>



            {/* --- DIALOGS FOR VISUALS SELECTION --- */}

            {/* 2D Floor Plans Dialog */}
            <CommonDialog
                show={openFloorPlanDialog}
                onHide={() => setOpenFloorPlanDialog(false)}
                maxWidth="lg"
                header="Select Floor Plans"
                contentNode={
                    <Box sx={{ flex: 1, overflowY: 'auto', p: 3, minHeight: '70vh', maxHeight: '85vh', bgcolor: '#f1f5f9' }}>
                        <CommonGalleryGrid gap={4}>
                            {props.floorPlanBluePrints?.map((bp: any, i: number) => {
                                const rawUrl = bp.imageUrl || bp.url || bp.fileUrl || bp.floorPlanBluePrintUrl;
                                if (!rawUrl) return null;
                                const isSelected = props.selected2DLayouts?.includes(rawUrl);

                                const getUrl = (path: string) => {
                                    if (!path) return '';
                                    if (path.startsWith('http') || path.startsWith('data:') || path.startsWith('blob:')) return path;
                                    const baseUrl = (import.meta.env.VITE_COST_ESTIMATION_BLOB_CONTAINER_URL || '').replace(/"/g, '').trim();
                                    const key = (import.meta.env.VITE_BLOB_KEY || '').replace(/"/g, '').trim();
                                    const separator = path.includes('?') ? '&' : '?';
                                    return `${baseUrl}${path}${separator}${key}`;
                                };
                                const displayUrl = props.imageBlobs?.[rawUrl] || getUrl(rawUrl);

                                return (
                                    <Box key={i}>
                                        <Paper
                                            onClick={() => {
                                                const next = isSelected ? props.selected2DLayouts.filter((u: any) => u !== rawUrl) : [...(props.selected2DLayouts || []), rawUrl];
                                                props.setSelected2DLayouts(next);
                                            }}
                                            elevation={isSelected ? 4 : 0}
                                            sx={{
                                                p: 2,
                                                borderRadius: 4,
                                                cursor: 'pointer',
                                                border: `3px solid ${isSelected ? '#29B0A1' : 'transparent'}`,
                                                position: 'relative',
                                                overflow: 'hidden',
                                                bgcolor: 'white',
                                                transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                                                '&:hover': { transform: 'translateY(-4px)', boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1)' }
                                            }}
                                        >
                                            <Box sx={{ height: 320, width: '100%', mb: 2, bgcolor: '#f8fafc', borderRadius: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', border: '1px solid #e2e8f0' }}>
                                                <img
                                                    src={displayUrl}
                                                    alt={bp.bluePrintName || "Blueprint"}
                                                    style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                                                />
                                            </Box>
                                            {isSelected && (
                                                <Box sx={{ position: 'absolute', top: 16, right: 16, bgcolor: '#29B0A1', color: 'white', borderRadius: '50%', p: 0.75, display: 'flex', zIndex: 2, boxShadow: '0 4px 10px rgba(38,166,154,0.3)' }}>
                                                    <MdCheck size={20} />
                                                </Box>
                                            )}
                                            <CommonTextField
                                                size="small"
                                                fullWidth
                                                placeholder="Enter layout title..."
                                                value={props.layoutTitles?.[rawUrl] || bp.bluePrintName || `Floor Plan ${i + 1}`}
                                                onClick={(e: any) => e.stopPropagation()}
                                                onChange={(e: any) => props.setLayoutTitles({ ...props.layoutTitles, [rawUrl]: e.target.value })}
                                                sx={{ '& .MuiInputBase-root': { borderRadius: 2, bgcolor: '#f8fafc', fontWeight: 800 } }}
                                            />
                                        </Paper>
                                    </Box>
                                );
                            })}
                        </CommonGalleryGrid>
                    </Box>
                }
                actionNode={
                    <Box sx={{ width: '100%', display: 'flex', justifyContent: 'center', pb: 2 }}>
                        <CommonButton name="Done" variant="contained" onClick={() => setOpenFloorPlanDialog(false)} rounded={false} width="220px" sx={{ bgcolor: '#29B0A1', height: 48, fontWeight: 900, fontSize: '16px' }} />
                    </Box>
                }
            />

            {/* 3D Renders Dialog */}
            <CommonDialog
                show={openRendersDialog}
                onHide={() => setOpenRendersDialog(false)}
                maxWidth="lg"
                header="Select Project Renders"
                contentNode={
                    <Box sx={{ flex: 1, overflowY: 'auto', p: 3, minHeight: '70vh', maxHeight: '85vh', bgcolor: '#f1f5f9' }}>
                        <CommonGalleryGrid gap={4}>
                            {props.displayImages?.map((imgStr: string, i: number) => {
                                const img = typeof imgStr === 'object' ? (imgStr as any).url || (imgStr as any).imageUrl : imgStr;
                                if (!img) return null;
                                const isSelected = props.selectedRenders?.includes(img);

                                const getUrl = (path: string) => {
                                    if (!path) return '';
                                    if (path.startsWith('http') || path.startsWith('data:') || path.startsWith('blob:')) return path;
                                    const baseUrl = (import.meta.env.VITE_COST_ESTIMATION_BLOB_CONTAINER_URL || '').replace(/"/g, '').trim();
                                    const key = (import.meta.env.VITE_BLOB_KEY || '').replace(/"/g, '').trim();
                                    const separator = path.includes('?') ? '&' : '?';
                                    return `${baseUrl}${path}${separator}${key}`;
                                };
                                const displayUrl = props.imageBlobs?.[img] || getUrl(img);

                                return (
                                    <Box key={i}>
                                        <Paper
                                            onClick={() => {
                                                const next = isSelected ? props.selectedRenders.filter((u: any) => u !== img) : [...(props.selectedRenders || []), img];
                                                props.setSelectedRenders(next);
                                            }}
                                            elevation={isSelected ? 4 : 0}
                                            sx={{
                                                p: 1.5,
                                                borderRadius: 4,
                                                cursor: 'pointer',
                                                border: `3px solid ${isSelected ? '#29B0A1' : 'transparent'}`,
                                                position: 'relative',
                                                bgcolor: 'white',
                                                transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                                                '&:hover': { transform: 'translateY(-4px)', boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1)' }
                                            }}
                                        >
                                            <Box sx={{ width: '100%', height: 240, borderRadius: 3, overflow: 'hidden', bgcolor: '#f8fafc' }}>
                                                <img src={displayUrl} style={{ width: '100%', height: '100%', objectFit: 'cover' }} alt={`Render ${i}`} />
                                            </Box>
                                            {isSelected && (
                                                <Box sx={{ position: 'absolute', top: 20, right: 20, bgcolor: '#29B0A1', color: 'white', borderRadius: '50%', p: 0.75, display: 'flex', zIndex: 2, boxShadow: '0 4px 10px rgba(38,166,154,0.3)' }}>
                                                    <MdCheck size={20} />
                                                </Box>
                                            )}
                                        </Paper>
                                    </Box>
                                );
                            })}
                        </CommonGalleryGrid>
                    </Box>
                }
                actionNode={
                    <Box sx={{ width: '100%', display: 'flex', justifyContent: 'center', pb: 2 }}>
                        <CommonButton name="Done" variant="contained" onClick={() => setOpenRendersDialog(false)} rounded={false} width="220px" sx={{ bgcolor: '#29B0A1', height: 48, fontWeight: 900, fontSize: '16px' }} />
                    </Box>
                }
            />

            {/* Share Dialog */}
            <CommonDialog
                show={shareModalOpen}
                onHide={() => setShareModalOpen(false)}
                maxWidth="xs"
                header="Share Project"
                contentNode={
                    <Box sx={{ p: 2, textAlign: 'center' }}>
                        <SubLabel sublabel="Share this report via" sx={{ color: '#64748b', mb: 3, fontSize: '13px' }} />
                        <Box sx={{ display: 'flex', gap: 2, justifyContent: 'center' }}>
                            <CommonIconButton sx={{ bgcolor: '#25D366', color: 'white' }} tooltip="WhatsApp"><FaWhatsapp /></CommonIconButton>
                            <CommonIconButton sx={{ bgcolor: '#29B0A1', color: 'white' }} tooltip="PDF Link"><FaFilePdf /></CommonIconButton>
                            <CommonIconButton sx={{ bgcolor: '#EA4335', color: 'white' }} tooltip="Email"><MdEmail /></CommonIconButton>
                        </Box>
                    </Box>
                }
            />
        </Box>
    );
};

export default ReportBuilder;

// --- Local Renderers & Components (Moved from FullCostEditRenderers) ---



interface VisualSourceCardProps {
    title: string;
    count: number;
    icon: React.ReactNode;
    selected: boolean;
    onSelectChange: (selected: boolean) => void;
    previewImage?: string | null;
    onClick: () => void;
    onUpload?: (file: File) => Promise<void>;
}

const VisualSourceCard: React.FC<VisualSourceCardProps> = ({
    title,
    count,
    icon,
    selected,
    onSelectChange,
    previewImage,
    onClick,
    onUpload
}) => (
    <Paper
        elevation={0}
        sx={{
            p: 2,
            borderRadius: 3,
            border: `2px solid ${selected ? '#29B0A1' : '#f1f5f9'}`,
            bgcolor: selected ? 'white' : '#f8fafc',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 1,
            transition: 'all 0.2s',
            position: 'relative',
            overflow: 'hidden',
            '&:hover': { borderColor: '#29B0A1', transform: 'translateY(-2px)' }
        }}
    >
        <Box sx={{ position: 'absolute', top: 4, left: 4 }}>
            <Checkbox
                size="small"
                checked={selected}
                onChange={(e) => onSelectChange(e.target.checked)}
                sx={{ color: '#29B0A1', '&.Mui-checked': { color: '#29B0A1' }, p: 0.5 }}
            />
        </Box>

        <Box sx={{ width: '100%', mt: 1, cursor: 'pointer' }} onClick={onClick}>
            {previewImage ? (
                <Box sx={{ width: '100%', height: 60, borderRadius: 1.5, overflow: 'hidden', mb: 0.5 }}>
                    <img src={previewImage} alt={title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </Box>
            ) : (
                <Box sx={{ display: 'flex', justifyContent: 'center', mb: 1 }}>
                    <Box sx={{ p: 1, bgcolor: selected ? '#29B0A115' : '#e2e8f0', borderRadius: '50%', color: selected ? '#29B0A1' : '#94a3b8' }}>
                        {icon}
                    </Box>
                </Box>
            )}
            <Label label={title} sx={{ textAlign: 'center', fontWeight: 800, fontSize: '12px', color: selected ? '#1e293b' : '#64748b' }} />
            <Box sx={{ display: 'flex', justifyContent: 'center', mt: 0.5 }}>
                <CommonChip
                    size="small"
                    label={`${count} Selected`}
                    sx={{
                        fontSize: '9px',
                        height: 18,
                        fontWeight: 700,
                        bgcolor: count > 0 ? '#29B0A115' : '#f1f5f9',
                        color: count > 0 ? '#29B0A1' : '#94a3b8'
                    }}
                />
            </Box>
        </Box>

        {onUpload && (
            <Button
                component="label"
                variant="text"
                size="small"
                sx={{ fontSize: '10px', textTransform: 'none', mt: 0.5, color: '#29B0A1', p: 0 }}
            >
                + Upload New
                <input
                    type="file"
                    hidden
                    accept="image/*"
                    onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) onUpload(file);
                    }}
                />
            </Button>
        )}
    </Paper>
);

interface ImageSelectorProps {
    label: string;
    value: string | null;
    onUpload: (file: File) => Promise<void>;
    onRemove: () => void;
    isUploading?: boolean;
}

const ImageSelector: React.FC<ImageSelectorProps> = ({
    label,
    value,
    onUpload,
    onRemove,
    isUploading = false
}) => (
    <Box sx={{ mb: 3 }}>
        <Label label={label} sx={{ fontWeight: 800, fontSize: '11px', color: '#64748b', mb: 1.5, textTransform: 'uppercase' }} />
        <Paper
            elevation={0}
            sx={{
                p: 1.5,
                borderRadius: 3,
                border: '2px dashed #cbd5e1',
                bgcolor: '#f8fafc',
                display: 'flex',
                alignItems: 'center',
                flexDirection: 'column',
                gap: 1.5,
                transition: 'all 0.2s',
                '&:hover': { bgcolor: '#f1f5f9' }
            }}
        >
            {(isUploading || value) ? (
                <Box sx={{
                    width: '100%',
                    height: 120,
                    borderRadius: 2,
                    bgcolor: '#e2e8f0',
                    overflow: 'hidden',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    border: '1px solid #e2e8f0'
                }}>
                    {isUploading ? (
                        <CircularProgress size={24} sx={{ color: '#29B0A1' }} />
                    ) : (
                        <img src={value as string} alt={label} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    )}
                </Box>
            ) : null}

            <Box sx={{ display: 'flex', gap: 1, width: '100%', justifyContent: 'center' }}>
                <Button
                    component="label"
                    variant="contained"
                    size="small"
                    startIcon={<MdEdit />}
                    disabled={isUploading}
                    sx={{
                        width: '180px',
                        height: '33px',
                        bgcolor: '#29B0A1',
                        color: 'white',
                        fontWeight: 700,
                        fontSize: '11px',
                        textTransform: 'none',
                        borderRadius: 1.5,
                        '&:hover': { bgcolor: '#00897b' }
                    }}
                >
                    {value ? 'Change' : 'Upload Image'}
                    <input
                        type="file"
                        hidden
                        accept="image/*"
                        onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) onUpload(file);
                        }}
                    />
                </Button>

                {value && (
                    <CommonTooltipWrapper title="Remove Image">
                        <CommonIconButton
                            onClick={onRemove}
                            size="small"
                            sx={{
                                color: '#ef4444',
                                bgcolor: '#fee2e2',
                                borderRadius: 1.5,
                                '&:hover': { bgcolor: '#fecaca' }
                            }}
                        >
                            <MdDelete size={18} />
                        </CommonIconButton>
                    </CommonTooltipWrapper>
                )}
            </Box>
        </Paper>
    </Box>
);
