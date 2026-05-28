import React, { Suspense, lazy } from 'react';
import { useUIStore } from '../../store/uiStore';

const MaterialEditor = lazy(() =>
    import('../editors/material-editor/MaterialEditor').then(m => ({ default: m.MaterialEditor }))
);

const ItemMaterialEditor = lazy(() =>
    import('../editors/material-editor-3d/ItemMaterialEditorOverlay').then(m => ({ default: m.ItemMaterialEditorOverlay }))
);

const MirrorPopup = lazy(() =>
    import('./MirrorPopup').then(m => ({ default: m.MirrorPopup }))
);

const dialogTitles: Record<string, string> = {
    wall_editor: 'Wall Editor',
    floor_editor: 'Floor Editor',
    ceiling_editor: 'Ceiling Editor',
    material_editor: 'Material Editor',
    structure_editor: 'Structure Editor',
    external_area_editor: 'Site Area Editor',
};

export const EditorDialogPlaceholder: React.FC = React.memo(() => {
    const dialogType = useUIStore(s => s.editorDialog.type);
    const entityId = useUIStore(s => s.editorDialog.entityId);
    const dialogSide = useUIStore(s => s.editorDialog.side);
    const close = useUIStore(s => s.closeEditorDialog);

    if (!dialogType) return null;

    let content: React.ReactNode = null;

    if (dialogType === 'wall_editor' && entityId) {
        content = <MaterialEditor elementId={entityId} side={dialogSide} onClose={close} editorMode="wall" />;
    } else if (dialogType === 'floor_editor' && entityId) {
        content = <MaterialEditor elementId={entityId} side={null} onClose={close} editorMode="floor" />;
    } else if (dialogType === 'ceiling_editor' && entityId) {
        content = <MaterialEditor elementId={entityId} side={null} onClose={close} editorMode="ceiling" />;
    } else if (dialogType === 'external_area_editor' && entityId) {
        content = <MaterialEditor elementId={entityId} side={null} onClose={close} editorMode="external_area" />;
    } else if (dialogType === 'material_editor' && entityId) {
        content = <ItemMaterialEditor entityId={entityId} onClose={close} />;
    } else if (dialogType === 'structure_editor' && entityId) {
        content = <ItemMaterialEditor entityId={entityId} onClose={close} entityType="structure" />;
    } else if (dialogType === 'mirror_popup' && entityId) {
        content = <MirrorPopup entityId={entityId} onClose={close} />;
    }

    if (content) {
        return (
            <Suspense fallback={<EditorLoadingFallback />}>
                {content}
            </Suspense>
        );
    }

    // Placeholder for editors not yet implemented
    const title = dialogTitles[dialogType] ?? dialogType;

    return (
        <div
            style={{
                position: 'fixed',
                inset: 0,
                zIndex: 20000,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: 'rgba(0, 0, 0, 0.6)',
                backdropFilter: 'blur(4px)',
            }}
            onClick={close}
        >
            <div
                style={{
                    backgroundColor: '#2e3238',
                    borderRadius: '12px',
                    padding: '32px 48px',
                    color: 'white',
                    textAlign: 'center',
                    boxShadow: '0 16px 48px rgba(0, 0, 0, 0.4)',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    maxWidth: '400px',
                }}
                onClick={(e) => e.stopPropagation()}
            >
                <h2 style={{ margin: '0 0 12px', fontSize: '1.25rem', fontWeight: 600 }}>
                    {title}
                </h2>
                <p style={{ margin: '0 0 24px', color: 'rgba(255, 255, 255, 0.6)', fontSize: '0.9rem' }}>
                    This editor will be available soon.
                </p>
                <p style={{ margin: '0 0 24px', color: 'rgba(255, 255, 255, 0.4)', fontSize: '0.8rem' }}>
                    Entity ID: {entityId}
                </p>
                <button
                    onClick={close}
                    style={{
                        background: 'rgba(255, 255, 255, 0.1)',
                        border: '1px solid rgba(255, 255, 255, 0.2)',
                        borderRadius: '6px',
                        color: 'white',
                        padding: '8px 24px',
                        cursor: 'pointer',
                        fontSize: '0.9rem',
                        transition: 'background 0.2s',
                    }}
                    onMouseEnter={(e) => {
                        (e.currentTarget as HTMLElement).style.background = 'rgba(255, 255, 255, 0.2)';
                    }}
                    onMouseLeave={(e) => {
                        (e.currentTarget as HTMLElement).style.background = 'rgba(255, 255, 255, 0.1)';
                    }}
                >
                    Close
                </button>
            </div>
        </div>
    );
});

EditorDialogPlaceholder.displayName = 'EditorDialogPlaceholder';

export const EditorLoadingFallback: React.FC = () => {
    const isDark = useUIStore(s => s.theme) === 'dark';
    const dialogType = useUIStore(s => s.editorDialog.type);

    if (dialogType === 'mirror_popup') {
        return (
            <div style={{
                position: 'fixed',
                inset: 0,
                zIndex: 20000,
                backgroundColor: 'transparent',
            }} />
        );
    }

    return (
        <div style={{
            position: 'fixed',
            inset: 0,
            zIndex: 20000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: isDark ? 'rgba(10,16,25,0.55)' : 'rgba(255,255,255,0.55)',
            backdropFilter: 'blur(6px)',
        }}>
            <div style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 16,
            }}>
                <div style={{
                    width: 32,
                    height: 32,
                    border: `3px solid ${isDark ? 'rgba(0,229,255,0.15)' : 'rgba(0,0,0,0.08)'}`,
                    borderTopColor: isDark ? '#00e5ff' : '#1E8C7F',
                    borderRadius: '50%',
                    animation: 'editor-spin 0.8s linear infinite',
                }} />
                <span style={{
                    fontSize: 13,
                    fontWeight: 600,
                    color: isDark ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.4)',
                    fontFamily: "'Nunito', sans-serif",
                }}>
                    Loading editor…
                </span>
                <style>{`@keyframes editor-spin { to { transform: rotate(360deg) } }`}</style>
            </div>
        </div>
    );
};
