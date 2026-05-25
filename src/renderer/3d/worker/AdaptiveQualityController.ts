export type QualityLevel = 'HIGH' | 'BALANCED' | 'LOW';

export interface QualityConfig {
    shadowMapSize: number;
    shadowSamples: number;
    shadowFrustum: number;
    maxPixelRatio: number;
    lodBias: number;
    maxActiveLights: number;
}

export class AdaptiveQualityController {
    private targetFPS = 30;
    private level: QualityLevel = 'HIGH';
    private fpsHistory: number[] = [];
    private readonly HISTORY_SIZE = 20;
    private readonly DOWNSAMPLE_INTERVAL = 60;
    private framesSinceChange = 0;

    private configs: Record<QualityLevel, QualityConfig> = {
        HIGH: {
            shadowMapSize: 1024,
            shadowSamples: 16,
            shadowFrustum: 50,
            maxPixelRatio: 2.0,
            lodBias: 1.0,
            maxActiveLights: 8
        },
        BALANCED: {
            shadowMapSize: 1024,
            shadowSamples: 8,
            shadowFrustum: 40,
            maxPixelRatio: 1.5,
            lodBias: 1.5,
            maxActiveLights: 5
        },
        LOW: {
            shadowMapSize: 512,
            shadowSamples: 4,
            shadowFrustum: 30,
            maxPixelRatio: 1.0,
            lodBias: 2.0,
            maxActiveLights: 3
        }
    };

    tick(deltaMs: number): QualityLevel | null {
        this.framesSinceChange++;
        // Evaluate every 10 frames
        if (this.framesSinceChange % 10 !== 0) return null;

        // const fps = deltaMs > 0 ? 1000 / deltaMs : 0; // Wait, deltaMs or delta in seconds? Usually delta is in seconds.
        // If delta is seconds: fps = 1.0 / delta
        // Let's assume delta is seconds based on previous WorkerLightingManager logic: `const fps = 1.0 / delta;`
        const actualFps = deltaMs > 0 ? 1.0 / deltaMs : 0;
        
        this.fpsHistory.push(actualFps);
        if (this.fpsHistory.length > this.HISTORY_SIZE) {
            this.fpsHistory.shift();
        }

        if (this.fpsHistory.length < this.HISTORY_SIZE || this.framesSinceChange < this.DOWNSAMPLE_INTERVAL) {
            return null;
        }

        let sum = 0;
        for (let i = 0; i < this.fpsHistory.length; i++) {
            sum += this.fpsHistory[i];
        }
        const avgFps = sum / this.fpsHistory.length;

        let newLevel = this.level;
        if (avgFps < this.targetFPS * 0.8) {
            if (this.level === 'HIGH') newLevel = 'BALANCED';
            else if (this.level === 'BALANCED') newLevel = 'LOW';
        } else if (avgFps > this.targetFPS * 1.3) {
            if (this.level === 'LOW') newLevel = 'BALANCED';
            else if (this.level === 'BALANCED') newLevel = 'HIGH';
        }

        if (newLevel !== this.level) {
            this.level = newLevel;
            this.framesSinceChange = 0;
            this.fpsHistory = [];
            return this.level;
        }

        return null;
    }

    getConfig(): QualityConfig {
        return this.configs[this.level];
    }

    forceLevel(level: QualityLevel): void {
        this.level = level;
        this.framesSinceChange = 0;
        this.fpsHistory = [];
    }
}
