import React, { memo } from 'react';
import { Package, Plus } from 'lucide-react';
import { CollapsibleSection } from './CollapsibleSection';
import { useSceneStore } from '../../../store/sceneStore';
import type { ThemeTokens } from './theme';

const TEST_ASSETS = [
    {
        id: 'EUCurtains',
        name: 'Curtains',
        url: '/src/TestRoom/TestRoom/EUCurtains_LP.glb',
        size: { width: 2000, height: 2500, depth: 50, altitude: 0 }
    },
    {
        id: 'EUFrame',
        name: 'Frame',
        url: '/src/TestRoom/TestRoom/EUFrame_LP.glb',
        size: { width: 800, height: 600, depth: 50, altitude: 1500 }
    },
    {
        id: 'EUOttoman',
        name: 'Ottoman',
        url: '/src/TestRoom/TestRoom/EUOttoman_LP.glb',
        size: { width: 600, height: 400, depth: 600, altitude: 0 }
    },
    {
        id: 'EURug',
        name: 'Rug',
        url: '/src/TestRoom/TestRoom/EURug_LP.glb',
        size: { width: 2000, height: 10, depth: 1500, altitude: 0 }
    },
    {
        id: 'EUSideTable',
        name: 'Side Table light',
        url: '/src/TestRoom/TestRoom/EUSideTable_LP.glb',
        size: { width: 500, height: 500, depth: 500, altitude: 0 }
    },
    {
        id: 'EUSofa',
        name: 'Sofa',
        url: '/src/TestRoom/TestRoom/EUSofa_LP.glb',
        size: { width: 2200, height: 900, depth: 900, altitude: 0 }
    },
    {
        id: 'EUTvTable',
        name: 'TV Table',
        url: '/src/TestRoom/TestRoom/EUTvTable_LP.glb',
        size: { width: 1600, height: 500, depth: 400, altitude: 0 }
    },
    {
        id: 'EUTv',
        name: 'TV',
        url: '/src/TestRoom/TestRoom/EUTv_LP.glb',
        size: { width: 1200, height: 700, depth: 80, altitude: 1200 }
    },
    {
        id: 'EUWallPannel',
        name: 'Wall Panel',
        url: '/src/TestRoom/TestRoom/EUWallPannel_LP.glb',
        size: { width: 2400, height: 2600, depth: 100, altitude: 0 }
    },
    {
        id: 'EUWindow',
        name: 'Window',
        url: '/src/TestRoom/TestRoom/EUWindow_LP.glb',
        size: { width: 1500, height: 1200, depth: 200, altitude: 900 }
    },
     {
        id: 'blueottoman',
        name: 'blue Ottoman',
        url: '/src/TestRoom/metaasset/meta_ottoman_blue.glb',
        size: { width: 1500, height: 1200, depth: 200, altitude: 0 }
    },
{
        id: 'redottoman',
        name: 'Red Ottoman',
        url: '/src/TestRoom/metaasset/meta_ottoman_red.glb',
        size: { width: 1500, height: 1200, depth: 200, altitude: 0 }
    },
{
        id: 'white1sofa',
        name: 'Sofa White',
        url: '/src/TestRoom/metaasset/meta_whitesofa.glb',
        size: { width: 1500, height: 3500, depth: 1500, altitude: 0 }
    },
    
// meta_ottoman_red
// meta_whitesofa
// meta_sofa3seat_red
// meta_bed
// meta_2seatsofa_white
// meta_cupboard
] as const;

interface TestAssetsSectionProps {
    t: ThemeTokens;
}

export const TestAssetsSection: React.FC<TestAssetsSectionProps> = memo(({ t }) => {
    const addItem = useSceneStore((state) => state.addItem);

    const handleAddItem = (asset: typeof TEST_ASSETS[number]) => {
        addItem({
            type: 'item',
            prototype: 'items',
            visible: true,
            selected: false,

            // Position
            x: 0,
            y: 0,

            // Transform
            rotation: 0,
            flipX: false,
            flipZ: false,

            assetId: asset.id,

            // ✅ Real-world dimensions in mm
            properties: {
                width: { length: asset.size.width },
                height: { length: asset.size.height },
                depth: { length: asset.size.depth },
                altitude: { length: asset.size.altitude },
            },

            asset_urls: {
                GLB_File_URL: asset.url
            }
        });
    };

    return (
        <CollapsibleSection
            title="TEST ASSETS"
            icon={<Package size={14} />}
            defaultOpen={true}
            t={t}
        >
            <div
                style={{
                    padding: '8px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px'
                }}
            >
                {TEST_ASSETS.map((asset) => (
                    <div
                        key={asset.id}
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '8px',
                            background: t.panelBg,
                            border: `1px solid ${t.sectionBorder}`,
                            borderRadius: '4px',
                        }}
                    >
                        <span
                            style={{
                                color: t.labelColor,
                                fontSize: '12px',
                                fontWeight: 500
                            }}
                        >
                            {asset.name}
                        </span>

                        <button
                            onClick={() => handleAddItem(asset)}
                            onMouseOver={(e) =>
                                (e.currentTarget.style.filter = 'brightness(1.1)')
                            }
                            onMouseOut={(e) =>
                                (e.currentTarget.style.filter = 'none')
                            }
                            style={{
                                background: t.accent,
                                color: '#fff',
                                border: 'none',
                                borderRadius: '4px',
                                padding: '4px 8px',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '4px',
                                transition: 'filter 0.2s',
                            }}
                        >
                            <Plus size={12} />
                            <span style={{ fontSize: '10px', fontWeight: 600 }}>
                                Add
                            </span>
                        </button>
                    </div>
                ))}
            </div>
        </CollapsibleSection>
    );
});