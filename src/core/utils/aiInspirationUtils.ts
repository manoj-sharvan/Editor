import { useSceneStore } from '../../store/sceneStore';
import { UnitConverter } from './unitConversion';
import type { Item } from '../models/Scene';

/**
 * Parses and applies AI inspiration response to the current project.
 * Handles unit conversion, targeted item replacement, and material propagation.
 * 
 * @param responseData The JSON response from the AI service
 * @param originalFilteredItems The items that were sent to the AI (to be removed)
 */
export async function applyAIInspirationToRoom(
    responseData: any, 
    originalFilteredItems: Record<string, Item>
): Promise<void> {
    if (!responseData || !responseData.json) return;

    try {
        const inspirationData = JSON.parse(responseData.json);
        const firstLayerKey = Object.keys(inspirationData.layers)[0];
        const inspLayer = inspirationData.layers[firstLayerKey];

        if (inspLayer) {
            // Convert AI response (typically CM) to Editor environment (MM)
            // Defaulting to 10 if unit is cm, otherwise check data
            const multiplier = 10;
            UnitConverter.processLayer(inspLayer, multiplier, true);

            // Batch update: Remove items specifically sent in request and apply inspiration items
            useSceneStore.getState().mutate((layer) => {
                // 1. Remove only the items that were specifically in the target room (filteredItems)
                Object.keys(originalFilteredItems).forEach(id => {
                    delete layer.items[id];
                });

                // 2. Add the new items from the AI response
                Object.entries(inspLayer.items || {}).forEach(([id, item]) => {
                    layer.items[id] = item as any;
                });
                
                // 3. Update materials for floors/ceilings
                if (inspLayer.areas) {
                    Object.entries(inspLayer.areas).forEach(([id, inspArea]: [string, any]) => {
                        const targetArea = layer.areas[id];
                        if (targetArea) {
                            const newArea = { ...targetArea };
                            if (inspArea.floor_properties?.material) {
                                newArea.floor_properties = {
                                    ...targetArea.floor_properties,
                                    material: inspArea.floor_properties.material,
                                    thickness: targetArea.floor_properties?.thickness ?? 5,
                                    isvisible: targetArea.floor_properties?.isvisible ?? true,
                                    height: targetArea.floor_properties?.height ?? 0
                                };
                            }
                            if (inspArea.ceiling_properties?.material) {
                                newArea.ceiling_properties = {
                                    ...targetArea.ceiling_properties,
                                    material: inspArea.ceiling_properties.material,
                                    thickness: targetArea.ceiling_properties?.thickness ?? 2,
                                    isvisible: targetArea.ceiling_properties?.isvisible ?? true,
                                    height: targetArea.ceiling_properties?.height ?? 300
                                };
                            }
                            layer.areas[id] = newArea;
                        }
                    });
                }

                // 4. Update wall materials
                if (inspLayer.lines) {
                    Object.entries(inspLayer.lines).forEach(([id, inspWall]: [string, any]) => {
                        const targetWall = layer.lines[id];
                        if (targetWall) {
                            const newWall = { ...targetWall };
                            if (inspWall.inner_properties?.material) {
                                newWall.inner_properties = {
                                    ...targetWall.inner_properties,
                                    material: inspWall.inner_properties.material
                                };
                            }
                            if (inspWall.outer_properties?.material) {
                                newWall.outer_properties = {
                                    ...targetWall.outer_properties,
                                    material: inspWall.outer_properties.material
                                };
                            }
                            layer.lines[id] = newWall;
                        }
                    });
                }
            });
        }
    } catch (error) {
        console.error('Failed to parse and apply AI inspiration:', error);
        throw new Error('Invalid inspiration data format');
    }
}
