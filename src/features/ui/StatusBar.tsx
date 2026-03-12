import React from 'react';
import { useUIStore } from '../../store/uiStore';
import { useSceneStore } from '../../store/sceneStore';
import { Activity, Database, Ruler, Square } from 'lucide-react';
import { formatDimension } from '../../core/utils/units';

export const StatusBar: React.FC = () => {
    const { viewMode, unit, selectedId } = useUIStore();
    const activeFloor = useSceneStore((s) => s.activeFloor);

    const selection = selectedId ? activeFloor.walls[selectedId] : null;
    const wallLen = selection ? Math.sqrt(
        (activeFloor.vertices[selection.vertices[1]].x - activeFloor.vertices[selection.vertices[0]].x) ** 2 +
        (activeFloor.vertices[selection.vertices[1]].y - activeFloor.vertices[selection.vertices[0]].y) ** 2
    ) : 0;

    return (
        <footer className="statusbar">
            <div className="status-item">
                <Ruler size={12} className="status-icon" />
                <span style={{ color: 'var(--accent)' }}>Units: {unit.toUpperCase()}</span>
            </div>

            {selection && (
                <>
                    <div className="status-sep">|</div>
                    <div className="status-item">
                        <Square size={12} className="status-icon" />
                        <span>Length: {formatDimension(wallLen, unit)}</span>
                    </div>
                </>
            )}

            <div className="status-sep">|</div>
            {/* <div className="status-item">
                <ShieldCheck size={12} className="status-icon success" />
                <span>Production Mode</span>
            </div> */}

            <div className="status-sep">|</div>

            <div className="status-item">
                <Activity size={12} className="status-icon" />
                <span>{viewMode.toUpperCase()} Engine Active</span>
            </div>

            <div className="status-sep">|</div>

            <div className="status-item">
                <Database size={12} className="status-icon" />
                <span>Floor: {activeFloor.name}</span>
            </div>

            <div style={{ marginLeft: 'auto' }} className="status-item">
                <span>API: v1.0.4-stable</span>
            </div>
        </footer>
    );
};
