import * as THREE from 'three';

export function generateRoomLights(areas: any[], group: THREE.Group) {
    const lights: THREE.PointLight[] = [];

    for (const area of areas) {
        const center = getCenter(area.vertices);
        const size = getSize(area.vertices);

        if (size.x * size.z < 2) continue;

        const positions = generateGrid(center, size);

        // Main ceiling lights
        for (const pos of positions.slice(0, 6)) {
            const cfg = getConfig(area.type);

            const l = new THREE.PointLight(cfg.color);
            l.power = cfg.power;
            l.decay = 2;
            l.distance = 12;

            l.position.copy(pos);
            l.visible = false;

            group.add(l);
            lights.push(l);
        }

        // ✅ Bounce light (Fake GI)
        const bounce = new THREE.PointLight(0xfff3e0);
        bounce.position.set(center.x, 1.2, center.z);
        bounce.power = 300;
        bounce.decay = 2;
        bounce.distance = Math.max(size.x, size.z) * 1.5;
        bounce.visible = false;

        group.add(bounce);
        lights.push(bounce);
    }

    return lights;
}

function getCenter(v: THREE.Vector3[]) {
    const c = new THREE.Vector3();
    v.forEach(p => c.add(p));
    return c.divideScalar(v.length);
}

function getSize(v: THREE.Vector3[]) {
    return new THREE.Box3().setFromPoints(v).getSize(new THREE.Vector3());
}

function generateGrid(center: THREE.Vector3, size: THREE.Vector3) {
    const res: THREE.Vector3[] = [];
    const spacing = 3;

    const cols = Math.max(1, Math.floor(size.x / spacing));
    const rows = Math.max(1, Math.floor(size.z / spacing));

    for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
            res.push(new THREE.Vector3(
                center.x + (i - cols / 2) * spacing,
                2.8,
                center.z + (j - rows / 2) * spacing
            ));
        }
    }

    return res;
}

function getConfig(type?: string) {
    switch (type) {
        case 'bedroom': return { color: 0xffd6aa, power: 600 };
        case 'kitchen': return { color: 0xffffff, power: 1000 };
        case 'hall': return { color: 0xfff3e0, power: 1200 };
        default: return { color: 0xffe6cc, power: 800 };
    }
}