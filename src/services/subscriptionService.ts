import api from '../api/axiosConfig';
import { API_ENDPOINTS } from '../api/endpoints';

export interface SplitPeriod {
  periodNo: number;
  startDate: string;
  endDate: string;
  usedCount: number;
  limit: number;
  isCurrent: boolean;
}

export interface UserSubscriptionFeature {
  featureId: number;
  featureName: string;
  featureCodeName: string;
  featureCode:number;
  featureCodeValue: string;
  restrictionType: string;
  restrictionValue: number;
  usedCount: number;
  isSplitPeriod: boolean;
  periods?: SplitPeriod[];
  periodRemainingCount?: number;
  nextUnlockDate?: string;
}

export interface ActivePlan {
  subscriptionId: number;
  userId: number;
  planId: number;
  startDate: string;
  endDate: string;
  planStatus: string;
  isActive: boolean;
  planName: string;
  planCode: string;
  title: string;
  displayOrder : number;
}

export interface ActiveSubscriptionResponse {
  currentActivePlan: ActivePlan | null;
  pendingPlan: any;
}

const subscriptionService = {
  /**
   * Fetches the subscription features for a specific user.
   */
  getUserSubscriptionFeaturesService: async (userId: number): Promise<UserSubscriptionFeature[]> => {
    const endpoint = API_ENDPOINTS.SUBSCRIPTION.GET_USER_FEATURES(userId);

    try {
      const data: any = await api.get(endpoint);

      if (Array.isArray(data)) {
        return data;
      }

      if (data && typeof data === 'object' && !Array.isArray(data)) {
        if (Array.isArray(data.data)) {
          return data.data;
        } else if (Array.isArray(data.features)) {
          return data.features;
        } else if (Array.isArray(data.result)) {
          return data.result;
        }
      }

      return [];
    } catch (error) {
      console.error('[SubscriptionService] Failed to fetch features:', error);
      return [];
    }
  },

  /**
   * Fetches the active subscription details for a specific user.
   */
  getActiveSubscriptionDetail: async (userId: number): Promise<ActiveSubscriptionResponse | null> => {
      const endpoint = API_ENDPOINTS.SUBSCRIPTION.GET_ACTIVE_SUBSCRIPTION(userId);
      try {
          const data: any = await api.get(endpoint);
          return data as ActiveSubscriptionResponse;
      } catch (error) {
          console.error('[SubscriptionService] Failed to fetch active subscription:', error);
          return null;
      }
  },

  /**
   * Updates the usage count for a specific feature.
   */
  updateFeatureUsageCountService: async (payload: {
    userId: number;
    featureId: number;
    subscriptionId: number;
    planId: number;
    usageCount: number;
  }): Promise<any> => {
    try {
      const response = await api.post(API_ENDPOINTS.SUBSCRIPTION.UPDATE_FEATURE_USAGE, payload);
      return response;
    } catch (error) {
      console.error('[SubscriptionService] Failed to update feature usage:', error);
      throw error;
    }
  }
};

export default subscriptionService;
