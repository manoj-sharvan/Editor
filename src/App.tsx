import React, { Suspense, lazy, useEffect } from 'react';
import { useUIStore } from './store/uiStore';
import { useSceneStore } from './store/sceneStore';
import { Editor2D } from './renderer/2d/canvas/Editor2D';
import { ThemeProvider, CssBaseline } from '@mui/material';
import plannerTheme from './theme/plannerTheme';
import plannerDarkTheme from './theme/plannerDarkTheme';

const Scene3D = lazy(() => import('./renderer/3d/scene/Scene3D').then(m => ({ default: m.Scene3D })));

import { SceneErrorBoundary } from './components/SceneErrorBoundary';
import { Toolbar } from './features/ui/left-panel/Toolbar';
import { TopBar } from './features/ui/TopBar';
import { RightPanel } from './features/ui/right-panel/RightPanel';
import { CanvasControls } from './features/ui/CanvasControls';
import { StatusBar } from './features/ui/StatusBar';

import { useAutoAreaDetection } from './hooks/useAutoAreaDetection';
import './styles/global.css';
import './styles/editor.css';

const App: React.FC = () => {
  const viewMode = useUIStore(s => s.viewMode);
  const appTheme = useUIStore(s => s.theme);
  const isDark = appTheme === 'dark';
  const muiTheme = isDark ? plannerDarkTheme : plannerTheme;

  // Auto detection hook
  useAutoAreaDetection();

  // Global Undo/Redo Keyboard Shortcuts
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const activeElement = document.activeElement;
      const isInput = activeElement && (
          activeElement.tagName.toLowerCase() === 'input' ||
          activeElement.tagName.toLowerCase() === 'textarea' ||
          (activeElement as HTMLElement).isContentEditable
      );

      if (isInput) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          if (e.shiftKey) {
              useSceneStore.getState().redo();
          } else {
              useSceneStore.getState().undo();
          }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
          e.preventDefault();
          useSceneStore.getState().redo();
      }
    };
    
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  return (
    <ThemeProvider theme={muiTheme}>
      <CssBaseline />
      <div className="app-shell" data-theme={appTheme}>
        <TopBar />

        <main className="main-layout">
          <Toolbar />

          <div className="viewport">
            {/* 2D Canvas Layer - ALWAYS MOUNTED */}
            <div
              className="canvas-layer"
              style={{
                position: 'absolute', inset: 0,
                visibility: viewMode === '2d' ? 'visible' : 'hidden',
                pointerEvents: viewMode === '2d' ? 'auto' : 'none',
                zIndex: viewMode === '2d' ? 10 : 1
              }}
            >
              <Editor2D />
            </div>

            {/* 3D Canvas Layer - ALWAYS MOUNTED */}
            <div
              className="canvas-layer"
              style={{
                position: 'absolute', inset: 0,
                visibility: viewMode === '3d' ? 'visible' : 'hidden',
                pointerEvents: viewMode === '3d' ? 'auto' : 'none',
                zIndex: viewMode === '3d' ? 10 : 1
              }}
            >
              <Suspense fallback={<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%', background: 'var(--bg-deep)', color: 'var(--accent)', fontFamily: 'Inter, sans-serif' }}>Initializing 3D Engine...</div>}>
                <SceneErrorBoundary
                  name="Root3D"
                  fallback={
                    <div style={{ position: 'absolute', zIndex: 9999, background: 'red', color: 'white', padding: '20px', margin: '20px', borderRadius: '8px', maxWidth: '80%' }}>
                      <h2>3D Engine Crashed</h2>
                      <p>Please take a screenshot of this error and the browser console (F12).</p>
                    </div>
                  }
                >
                  <Scene3D />
                </SceneErrorBoundary>
              </Suspense>
            </div>
          </div>

          <CanvasControls />
          <RightPanel />
        </main>

        <StatusBar />
      </div>
    </ThemeProvider>
  );
};

export default App;

