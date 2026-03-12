import React from 'react';
import { v4 as uuid } from 'uuid';
import { AssetRegistry } from '../../core/scene/AssetRegistry';
import { useSceneStore } from '../../store/sceneStore';
import { useUIStore } from '../../store/uiStore';
import { Box as BoxIcon } from 'lucide-react';
import './FurnitureCatalog.css';

export const FurnitureCatalog: React.FC = () => {
    const addItem = useSceneStore((state) => state.addItem);
    const select = useUIStore((state) => state.select);

    return (
        <div className="furniture-catalog">
            <div className="panel-sub-header">
                <span className="panel-sub-title">ASSET CATALOG</span>
            </div>
            <div className="catalog-grid">
                {Object.values(AssetRegistry).map((asset) => (
                    <button
                        key={asset.id}
                        className="catalog-item-btn"
                        onClick={() => {
                            const id = uuid();
                            addItem({
                                id,
                                type: 'item',
                                x: 500 + Math.random() * 2000,
                                y: 500 + Math.random() * 2000,
                                rotation: 0,
                                assetId: asset.id,
                                flipX: false,
                                flipZ: false,
                                properties: {
                                    width: { length: asset.defaultSize.w },
                                    depth: { length: asset.defaultSize.d },
                                    height: { length: asset.defaultSize.h },
                                    altitude: { length: 0 }
                                },
                                asset_urls: {
                                    GLB_File_URL: asset.glbSource,
                                    SVG_URL: null
                                },
                                visible: true,
                                selected: false,
                                prototype: 'item'
                            } as any);
                            select('item', id);
                        }}
                    >
                        <BoxIcon size={14} />
                        <span>{asset.name}</span>
                    </button>
                ))}
            </div>
        </div>
    );
};
