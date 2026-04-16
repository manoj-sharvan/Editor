import { create } from 'zustand';
import subscriptionService, { type UserSubscriptionFeature } from '../services/subscriptionService.ts';

interface FeatureStatus {
  isEnabled: boolean;
  isUnlimited: boolean;
  count: number;
  restrictionType: string;
  name: string;
  featureCode : number
}

interface UserFeatureState {
  features: UserSubscriptionFeature[];
  loading: boolean;
  error: string | null;
  featureStatus: Record<string, FeatureStatus>;

  fetchUserSubscriptionFeatures: (userId: number) => Promise<void>;
  clearUserFeatures: () => void;
  selectIsFeatureEnabled: (featureName: string) => FeatureStatus | null;
}

export const useUserFeatureStore = create<UserFeatureState>((set, get) => ({
  features: [],
  loading: false,
  error: null,
  featureStatus: {},

  fetchUserSubscriptionFeatures: async (userId: number) => {
    set({ loading: true, error: null });
    try {
      const data = await subscriptionService.getUserSubscriptionFeaturesService(userId);

      const statusMap: Record<string, FeatureStatus> = {};
      data.forEach((feature: UserSubscriptionFeature) => {
        let isEnabled: boolean;
        if (feature.restrictionType === "Unlimited") {
          isEnabled = true;
        } else {
          isEnabled = feature.restrictionValue > feature.usedCount;
        }

        const fieldName = `${feature.featureCodeName}_${feature.featureCodeValue}`;
        statusMap[fieldName] = {
          name: feature?.featureName,
          isEnabled,
          featureCode : feature?.featureCode,
          count: feature.restrictionValue - feature.usedCount,
          restrictionType: feature.restrictionType,
          isUnlimited : feature.restrictionType === "Unlimited" || false
        };
      });

      set({
        features: data,
        featureStatus: statusMap,
        loading: false
      });
    } catch (err: any) {
      set({
        loading: false,
        error: err?.message || 'Failed to fetch user subscription features'
      });
    }
  },

  clearUserFeatures: () => set({
    features: [],
    featureStatus: {},
    error: null
  }),

  selectIsFeatureEnabled: (featureName: string) => {
    return get().featureStatus[featureName] ?? null;
  }
}));
