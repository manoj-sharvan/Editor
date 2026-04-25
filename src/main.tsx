import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { getCookie, useAuthStore } from "./store/authStore";

import { AuthService } from "./services/authService.ts";
import { ProjectService } from "./services/projectService.ts";

import { FullScreenLoader } from "./ui/components/FullScreenLoader";
import { useSceneStore } from "./store/sceneStore.ts";
import { decryptProjectId } from "./utils/common/projectIdEncrypt.ts";

import { useUserFeatureStore } from "./store/userFeatureStore.ts";

const AuthGuard = ({ children }: { children: React.ReactNode }) => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);
  const projectBasicDetails = useAuthStore((s) => s.projectBasicDetails);
  const setAuth = useAuthStore((s) => s.setAuth);
  const setProjectBasicDetails = useAuthStore((s) => s.setProjectBasicDetails);
  const setViewModeToken = useAuthStore((s) => s.setViewModeToken);
  const isViewMode = useAuthStore((s) => s.isViewMode);
  const { importProject } = useSceneStore();
  const fetchFeatures = useUserFeatureStore((s) => s.fetchUserSubscriptionFeatures);
  const [authLoading, setAuthLoading] = useState(true);
  const [projectLoading, setProjectLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  
  // Dev-only token input state
  const [devToken, setDevToken] = useState("");
  const [refToken, setRefToken] = useState("");

  useEffect(() => {
    if (!authLoading && isAuthenticated && user?.userId) {
      fetchFeatures(Number(user.userId));
    }
  }, [authLoading, isAuthenticated, user?.userId, fetchFeatures]);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const tokenQuery = urlParams.get("token");

    const initializeAuth = async () => {
      try {
        // Secondary check: token from URL query params. Primary: token in cookies.
        const userToken =  getCookie('accessToken') || tokenQuery || useAuthStore.getState().accessToken ;
        console.log(userToken ,  useAuthStore.getState() , getCookie('accessToken') );
        
        if (!userToken) {
          setErrorMsg("Authentication required. No token provided.");
          setAuthLoading(false);
          return;
        }

        // First step: fetch basic user data using the token via AuthService
        const data: any = await AuthService.getUserDetailsByToken(userToken);

        if (data && (data.user || data.userId)) {
          // Success get token and refresh token, save user data
          const newAccessToken = data.token || data.accessToken || userToken;
          const newRefreshToken =
            data.refreshToken || useAuthStore.getState().refreshToken || "";

          const userData = data.user || data;

          setAuth(
            {
              ...userData,
              accessToken: newAccessToken,
              refreshToken: newRefreshToken,
            },
            !!tokenQuery,
          ); // If using token from URL params, treat as view mode potentially
        } else if (tokenQuery) {
          // Fallback to purely view mode if API fails but token in URL exists
          setViewModeToken(tokenQuery);
        } else if (useAuthStore.getState().accessToken) {
          // Has cookie token but user fetch failed - assume session is still mostly valid or let interceptor handle it
          // Actually, use setAuth lightly here
        }
      } catch (err: any) {
        console.error("Failed to validate token and fetch user details:", err);

        if (tokenQuery) {
          console.warn("Falling back to basic view mode using URL token.");
          setViewModeToken(tokenQuery);
        } else if (!useAuthStore.getState().accessToken) {
          setErrorMsg("Invalid or expired authentication token.");
        }
      } finally {
        setAuthLoading(false);
      }
    };

    initializeAuth();
  }, [setAuth, setViewModeToken]);

  useEffect(() => {
    if (authLoading || !isAuthenticated) return;

    const fetchProject = async () => {
      const urlParams = new URLSearchParams(window.location.search);
      const designid = urlParams.get("designid");
         if (!designid) return;
       const decrypteddesignid =    decryptProjectId(designid)
      if (!decrypteddesignid) return;

      setProjectLoading(true);
      try {
        // Fetch project by designId using ProjectService
        const res = await ProjectService.getProjectDetails(decrypteddesignid);
        if (res && res.projectId) {
          setProjectBasicDetails(res);
          try {
            const json = JSON.parse(res?.buildingLayoutJson);
            importProject(json);
            
          } catch (err) {
            alert("Invalid JSON file.");
          }
        }
      } catch (err: any) {
        console.warn("Project data fetch failed:", err);
      } finally {
        setProjectLoading(false);
      }
    };
    fetchProject();
  }, [authLoading, isAuthenticated, isViewMode]);

  if (authLoading) {
    return <FullScreenLoader subLabel="Authenticating..." />;
  }

  if (!isAuthenticated) {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          height: "100vh",
          background: "#0f172a",
          color: "white",
          fontFamily: "Inter, sans-serif",
        }}
      >
        <h1 style={{ fontSize: "2rem", marginBottom: "16px", fontWeight: 700 }}>
          No Access
        </h1>
        <p style={{ color: "#94a3b8", marginBottom: "32px" }}>
          {errorMsg ||
            "You do not have permission to view or edit this project."}
        </p>
        
        {((import.meta as any).env?.DEV) && (
          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <input
              type="text"
              placeholder="Dev Auth Token"
              value={devToken}
              onChange={e => setDevToken(e.target.value)}
              style={{
                padding: "8px 12px",
                borderRadius: "4px",
                border: "1px solid #475569",
                background: "#1e293b",
                color: "white",
                outline: "none"
              }}
            />
             <input
              type="text"
              placeholder="Dev Ref Token"
              value={refToken}
              onChange={e => setRefToken(e.target.value)}
              style={{
                padding: "8px 12px",
                borderRadius: "4px",
                border: "1px solid #475569",
                background: "#1e293b",
                color: "white",
                outline: "none"
              }}
            />
            <button
              onClick={() => {
                if (devToken && refToken) {
                  useAuthStore.getState().setTokens(devToken, refToken);
                  window.location.reload();
                }
              }}
              style={{
                padding: "8px 16px",
                borderRadius: "4px",
                background: "#3b82f6",
                color: "white",
                border: "none",
                cursor: "pointer",
                fontWeight: 600
              }}
            >
              Auth
            </button>
          </div>
        )}
      </div>
    );
  }

  if (projectLoading) {
    return <FullScreenLoader subLabel="Fetching project data..." />;
  }

  if (!projectBasicDetails?.projectId) {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          height: "100vh",
          background: "#0f172a",
          color: "white",
          fontFamily: "Inter, sans-serif",
        }}
      >
        <h1 style={{ fontSize: "2rem", marginBottom: "16px", fontWeight: 700 }}>
          No Project Access
        </h1>
        <p style={{ color: "#94a3b8" }}>
          {errorMsg ||
            "You do not have permission to view or edit this project."}
        </p>
      </div>
    );
  }

  

  return <>{children}</>;
};

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthGuard>
      <App />
    </AuthGuard>
  </StrictMode>,
);
