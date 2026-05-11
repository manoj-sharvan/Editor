import { create } from 'zustand';
import subscriptionService, { type UserSubscriptionFeature, type ActivePlan } from '../services/subscriptionService.ts';

interface FeatureStatus {
  isEnabled: boolean;
  isUnlimited: boolean;
  count: number;
  restrictionType: string;
  name: string;
  featureCode: number
  nextUnlockDate: string
  isSplitePeriod: boolean
}

interface UserFeatureState {
  features: UserSubscriptionFeature[];
  activePlan: ActivePlan | null;
  isPlanValid: boolean;
  loading: boolean;
  error: string | null;
  featureStatus: Record<string, FeatureStatus>;

  fetchUserSubscriptionFeatures: (userId: number) => Promise<void>;
  clearUserFeatures: () => void;
  selectIsFeatureEnabled: (featureName: string) => FeatureStatus | null;
}

export const useUserFeatureStore = create<UserFeatureState>((set, get) => ({
  features: [],
  activePlan: null,
  isPlanValid: false,
  loading: false,
  error: null,
  featureStatus: {},

  fetchUserSubscriptionFeatures: async (userId: number) => {
    set({ loading: true, error: null });
    try {
      const [featuresData, planData] = await Promise.all([
        subscriptionService.getUserSubscriptionFeaturesService(userId),
        subscriptionService.getActiveSubscriptionDetail(userId)
      ]);

      const statusMap: Record<string, FeatureStatus> = {};
      featuresData.forEach((feature: UserSubscriptionFeature) => {
        // For split-period features, find the period where isCurrent === true
        // and derive count from its limit - usedCount.
        // Falls back to periodRemainingCount if periods array is absent/empty.
        let currentPeriodCount = 0;
        if (feature.isSplitPeriod) {
          const currentPeriod = feature.periods?.find(p => p.isCurrent);
          currentPeriodCount = currentPeriod
            ? Math.max(0, currentPeriod.limit - currentPeriod.usedCount)
            : (feature.periodRemainingCount ?? 0);
        }

        let isEnabled: boolean;
        if (feature.restrictionType === "Unlimited") {
          isEnabled = true;
        } else if (feature.isSplitPeriod) {
          isEnabled = currentPeriodCount > 0;
        } else {
          isEnabled = feature.restrictionValue > feature.usedCount;
        }

        const fieldName = `${feature.featureCodeName}_${feature.featureCodeValue}`;
        statusMap[fieldName] = {
          name: feature?.featureName,
          isEnabled,
          featureCode: feature?.featureCode,
          count: feature.isSplitPeriod
            ? currentPeriodCount
            : feature.restrictionValue - feature.usedCount,
          restrictionType: feature.restrictionType,
          isUnlimited: feature.restrictionType === "Unlimited" || false,
          nextUnlockDate: feature?.nextUnlockDate || "",
          isSplitePeriod: feature?.isSplitPeriod || false
        };
      });

      const activePlan = planData?.currentActivePlan ?? null;
      let isPlanValid = false;
      if (activePlan) {
        const now = new Date();
        const endDate = new Date(activePlan.endDate);
        isPlanValid = activePlan.isActive && endDate > now;
      }

      set({
        features: featuresData,
        featureStatus: statusMap,
        activePlan,
        isPlanValid,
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
    activePlan: null,
    isPlanValid: false,
    featureStatus: {},
    error: null
  }),

  selectIsFeatureEnabled: (featureName: string) => {
    return get().featureStatus[featureName] ?? null;
  }
}));
