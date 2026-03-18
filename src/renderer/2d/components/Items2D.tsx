import React, { useEffect, useRef, useMemo } from 'react';
import { Container } from 'pixi.js';
import { useSceneStore } from '../../../store/sceneStore';
import { useUIStore } from '../../../store/uiStore';
import { Renderer2D } from '../../../core/2d/Renderer2D';

interface Items2DProps {
    /** The PixiJS Container this layer should add items into. */
    parentContainer: Container;
}

/**
 * A headless React component that owns the PixiJS Renderer2D for layer items.
 * No DOM output — it manages a PixiJS sub-container inside `parentContainer`.
 */
export const Items2D: React.FC<Items2DProps> = ({ parentContainer }) => {
    const activeLayer = useSceneStore((state) => state.activeLayer);
    const updateItem = useSceneStore((state) => state.updateItem);
    const items = useMemo(() => Object.values(activeLayer.items), [activeLayer.items]);

    const selectedId = useUIStore((state) => state.selectedId);
    const selectedType = useUIStore((state) => state.selectedType);
    const select = useUIStore((state) => state.select);
    const zoom = useUIStore((state) => state.zoom);

    const rendererRef = useRef<Renderer2D | null>(null);
    const containerRef = useRef<Container | null>(null);

    // Boot: create a sub-container and Renderer2D once
    useEffect(() => {
        const layer = new Container();
        parentContainer.addChild(layer);
        containerRef.current = layer;

        rendererRef.current = new Renderer2D(
            layer,
            (id) => select('item', id),
            (id, updates) => updateItem(id, updates as any)
        );

        return () => {
            rendererRef.current?.destroy();
            rendererRef.current = null;
            layer.destroy({ children: true });
            containerRef.current = null;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [parentContainer]);

    // Sync items
    useEffect(() => {
        rendererRef.current?.sync(items);
    }, [items]);

    // Sync selection highlight
    useEffect(() => {
        rendererRef.current?.setSelected(selectedType === 'item' ? selectedId ?? null : null);
    }, [selectedId, selectedType]);

    // Sync zoom for correct drag scaling
    useEffect(() => {
        rendererRef.current?.setZoom(zoom);
    }, [zoom]);

    return null; // Headless
};
