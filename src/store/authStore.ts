import { create } from 'zustand';

export function getCookie(name: string): string | null {
    const value = `; ${document.cookie}`;
    const parts = value.split(`; ${name}=`);
    if (parts.length === 2) {
        const val = parts.pop()?.split(';').shift();
        return val ? decodeURIComponent(val) : null;
    }
    return null;
}

export function setCookie(name: string, value: string, days = 7) {
    const d = new Date();
    d.setTime(d.getTime() + (days * 24 * 60 * 60 * 1000));

    // Explicitly set domain to share cookies across subdomains (e.g., editor.zlendorealty.com and app.zlendorealty.com)
    const hostname = window.location.hostname;
    const domain = hostname.includes('zlendorealty.com') ? ';domain=.zlendorealty.com' : '';

    document.cookie = `${name}=${encodeURIComponent(value)};expires=${d.toUTCString()};path=/;SameSite=Lax${domain}`;
}

export function deleteCookie(name: string) {
    const hostname = window.location.hostname;
    const domain = hostname.includes('zlendorealty.com') ? ';domain=.zlendorealty.com' : '';
    document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;${domain}`;
}

export interface AuthUser {
    userId: number;
    userName: string;
    emailId: string;
    phoneNumber: string;
    loginTypeId: number;
    profileUrl: string | null;
    coverProfileUrl: string | null;
    loginType: string;
    customerTypeId: number;
    customerType: string;
    isEmailVerified: boolean;
    activeDeviceCount: number;
    isActive: boolean;
    requiresMobileVerification: boolean;
    accountTypeId: number;
    accountType: string;
    currentPlanId: number;
    planPeriod: string;
    isFirstTimeLogin: boolean;
    activeSessions: any;
    isMarketingSubscribed: boolean;
    countryId: number;
    countryName: string;
    regionId: number;
    regionName: string;
    regionCode: string;
}


// Project Root Interface
export interface ProjectBasicDetails {
    projectId: number;
    projectName: string;
    projectLocation: string;
    projectTypeId: number;
    constructionTypeId: number;
    projectType: 'NewProject' | string;
    constructionType: 'Residencial' | string;
    siteArea: number;
    noOfFloor: number;
    budgetRange: string;
    buildingLayoutJson: string;

    isArchive: boolean;

    createdDate: string; // ISO string
    updatedDate: string; // ISO string
}


export interface AuthState {
    user: AuthUser | null;
    projectBasicDetails: ProjectBasicDetails | null;
    accessToken: string | null;
    refreshToken: string | null;
    isAuthenticated: boolean;
    isViewMode: boolean; // True if using URL token directly without cookies
    setAuth: (data: Partial<AuthUser> & { accessToken: string; refreshToken: string }, isViewMode?: boolean) => void;
    setProjectBasicDetails: (data: ProjectBasicDetails) => void;
    setTokens: (accessToken: string, refreshToken: string) => void;
    setViewModeToken: (accessToken: string) => void;
    syncFromCookies: () => boolean;
    logout: () => void;
}

export const useAuthStore = create<AuthState>()((set) => ({
    user: null,
    projectBasicDetails: null,
    accessToken: getCookie('accessToken') || getCookie('token'),
    refreshToken: getCookie('refreshToken'),
    isAuthenticated: false,
    isViewMode: false,

    setAuth: (data, isViewMode = false) => {
        const { accessToken, refreshToken, ...user } = data;
        if (!isViewMode) {
            // Persist tokens with .zlendorealty.com domain so the editor subdomain can read them
            // setCookie('accessToken', accessToken);
            // setCookie('refreshToken', refreshToken);
        }
        set({ user: user as AuthUser, accessToken, refreshToken, isAuthenticated: true, isViewMode });
    },
    setProjectBasicDetails: (data: ProjectBasicDetails) => {
        set({ projectBasicDetails: data });
    },

    setTokens: (accessToken, refreshToken) => {
        setCookie('accessToken', accessToken);
        setCookie('refreshToken', refreshToken);
        set({ accessToken, refreshToken, isAuthenticated: true });
    },

    setViewModeToken: (accessToken) => set({ accessToken, isAuthenticated: true, isViewMode: true }),

    syncFromCookies: () => {
        const freshAccess = getCookie('accessToken');
        const freshRefresh = getCookie('refreshToken');
        if (freshAccess) {
            set({ accessToken: freshAccess, refreshToken: freshRefresh, isAuthenticated: true });
            return true;
        }
        return false;
    },

    logout: () => {
        deleteCookie('accessToken');
        deleteCookie('refreshToken');
        set({ user: null, accessToken: null, refreshToken: null, isAuthenticated: false, isViewMode: false });
    },
}));

// ── Cross-subdomain token sync ────────────────────────────────────────────────
// The main app (e.g., app.zlendorealty.com) may refresh tokens AFTER the editor
// is already loaded. Browsers don't fire events for cookie changes, so we use
// two mechanisms:
//   1. localStorage "token_updated" event — main app should write
//      localStorage.setItem('token_updated', Date.now()) after every token refresh.
//   2. 60-second polling fallback for environments where postMessage/storage isn't wired.
if (typeof window !== 'undefined') {
    const hostname = window.location.hostname;

    // ── Initial load: sync 'token' → 'accessToken' if needed ─────────────────
    if (hostname.includes('zlendorealty.com')) {
        const legacyToken = getCookie('token');
        const existingAccess = getCookie('accessToken');
        if (legacyToken && !existingAccess) {
            setCookie('accessToken', legacyToken);
        }
    }

    // ── Storage-event listener (cross-tab / cross-subdomain signal) ───────────
    // Main app should call: localStorage.setItem('token_updated', Date.now().toString())
    // after every successful token refresh. Subdomains on the same root domain share
    // localStorage, so the storage event fires on the editor tab automatically.
    window.addEventListener('storage', (e) => {
        if (e.key !== 'token_updated') return;
        const freshAccess = getCookie('accessToken');
        const freshRefresh = getCookie('refreshToken');
        const store = useAuthStore.getState();
        if (freshAccess && freshAccess !== store.accessToken) {
            console.info('[authStore] Cross-subdomain token refreshed via storage event');
            store.setTokens(freshAccess, freshRefresh ?? store.refreshToken ?? '');
        }
    });

    // ── 60-second polling fallback ────────────────────────────────────────────
    // In case the main app doesn't set localStorage, poll cookies periodically.
    if (hostname.includes('zlendorealty.com')) {
        setInterval(() => {
            const freshAccess = getCookie('accessToken');
            const store = useAuthStore.getState();
            if (freshAccess && freshAccess !== store.accessToken && !store.isViewMode) {
                console.info('[authStore] Cookie token refreshed (poll). Syncing to store.');
                const freshRefresh = getCookie('refreshToken');
                // Only update in-store; cookies are already set by the main app
                useAuthStore.setState({
                    accessToken: freshAccess,
                    refreshToken: freshRefresh ?? store.refreshToken,
                    isAuthenticated: true,
                });
            }
        }, 60_000); // every 60 seconds
    }
}
