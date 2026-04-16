import api from '../api/axiosConfig';
import { API_ENDPOINTS } from '../api/endpoints';

export interface UserSubscriptionFeature {
  featureId: number;
  featureName: string;
  featureCodeName: string;
  featureCode:number;
  featureCodeValue: string;
  restrictionType: string;
  restrictionValue: number;
  usedCount: number;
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
  }
};

export default subscriptionService;
