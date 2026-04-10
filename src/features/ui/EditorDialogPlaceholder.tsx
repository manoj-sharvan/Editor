import React, { Suspense, lazy } from 'react';
import { useUIStore } from '../../store/uiStore';

const MaterialEditor = lazy(() =>
    import('../editors/material-editor/MaterialEditor').then(m => ({ default: m.MaterialEditor }))
);

const ItemMaterialEditor = lazy(() =>
    import('../editors/material-editor-3d/ItemMaterialEditor').then(m => ({ default: m.ItemMaterialEditor }))
);

const dialogTitles: Record<string, string> = {
    wall_editor: 'Wall Editor',
    floor_editor: 'Floor Editor',
    ceiling_editor: 'Ceiling Editor',
    material_editor: 'Material Editor',
    replace_model: 'Replace Model',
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
    } else if (dialogType === 'material_editor' && entityId) {
        content = <ItemMaterialEditor entityId={entityId} onClose={close} />;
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

const EditorLoadingFallback: React.FC = () => (
    <div style={{
        position: 'fixed',
        inset: 0,
        zIndex: 20000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        backdropFilter: 'blur(2px)',
    }}>
        <div style={{
            background: '#fff',
            borderRadius: 12,
            padding: '24px 40px',
            fontSize: 14,
            color: '#374151',
            boxShadow: '0 8px 24px rgba(0,0,0,0.15)',
        }}>
            Loading editor...
        </div>
    </div>
);
