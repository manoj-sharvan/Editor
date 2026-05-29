import React from 'react';
import { TextureOutlined, ImageOutlined } from '@mui/icons-material';

export type WallLeftMenu = 'textures' | 'wall_decor';

interface WallEditorLeftRailProps {
    active: WallLeftMenu;
    onChange: (menu: WallLeftMenu) => void;
}

export const WallEditorLeftRail: React.FC<WallEditorLeftRailProps> = React.memo(({ active, onChange }) => {
    return (
        <div style={railStyle}>
            <RailButton
                active={active === 'textures'}
                label="Textures"
                icon={<TextureOutlined style={{ fontSize: 22 }} />}
                onClick={() => onChange('textures')}
            />
            <RailButton
                active={active === 'wall_decor'}
                label="Wall Decor"
                icon={<ImageOutlined style={{ fontSize: 22 }} />}
                onClick={() => onChange('wall_decor')}
            />
        </div>
    );
});
WallEditorLeftRail.displayName = 'WallEditorLeftRail';

const RailButton: React.FC<{ active: boolean; label: string; icon: React.ReactNode; onClick: () => void }> = ({
    active, label, icon, onClick,
}) => (
    <button
        onClick={onClick}
        style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            padding: '12px 4px',
            width: '100%',
            background: active ? '#E6F7F4' : 'transparent',
            border: 'none',
            borderLeft: active ? '3px solid #29B0A1' : '3px solid transparent',
            color: active ? '#29B0A1' : '#64748B',
            cursor: 'pointer',
            fontFamily: "'Nunito', sans-serif",
            fontSize: 10,
            fontWeight: 700,
            transition: 'all 0.15s',
        }}
    >
        {icon}
        <span style={{ textAlign: 'center', lineHeight: 1.1 }}>{label}</span>
    </button>
);

const railStyle: React.CSSProperties = {
    width: 64,
    height: '100%',
    background: '#FFFFFF',
    display: 'flex',
    flexDirection: 'column',
    flexShrink: 0,
    paddingTop: 8,
    borderRight: '1px solid #E5E7EB',
    boxShadow: '4px 0 16px -12px rgba(0,0,0,0.08)',
};
