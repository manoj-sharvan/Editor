import { convertToCountryTime } from './dateandtimeUtils';
import { useAuthStore } from '../../store/authStore';

export const formatGalleryDate = (dateValue: any): string => {
    if (!dateValue) return '';

    const countryName = useAuthStore.getState().user?.countryName || 'India';
    // console.log(useAuthStore.getState().user, "useAuthStore.getState().user")
    return convertToCountryTime(dateValue, countryName);
};
