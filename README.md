# React + TypeScript + Vite


cadforge-pro/
├── package.json
├── vite.config.ts            # Configured for worker support and WebAssembly
├── scripts/                  # (Squad D) Node.js Asset Pipeline
│   └── asset-optimizer/
│       ├── optimize.js       # gltf-transform script (Draco, KTX2)
│       └── package.json
├── public/
│   ├── assets/               # Pre-processed GLB files
│   └── decoders/             # Draco and Basis Universal WASM files
└── src/
    ├── core/                 # (Squad B) Pure Math & Interfaces (NO React)
    │   ├── math/             # Vector math, matrix transformations
    │   └── types/            # Global TypeScript interfaces
    ├── store/                # (Squad A) The Headless Zustand DAG
    │   ├── cadStore.ts       # Main store combining slices
    │   ├── slices/           # Graph slice, UI slice, Asset slice
    │   └── selectors.ts      # Memoized selectors to prevent React re-renders
    ├── workers/              # (Squad B) Background Computation
    │   ├── WorkerClient.ts   # The Promise-based RPC broker
    │   ├── geometry.worker.ts# Wall intersections, hole cutting
    │   └── area.worker.ts    # earcut/martinez polygon booleans
    ├── renderers/            # The Visual Layer
    │   ├── 2d-pixi/          # (Squad A) PixiJS Implementation
    │   │   ├── PixiCanvas.tsx
    │   │   ├── WallGraphics.ts
    │   │   └── Viewport.ts   # pixi-viewport integration
    │   ├── 3d-three/         # (Squad C) Three.js Implementation
    │   │   ├── OffscreenCanvas.tsx
    │   │   ├── LightingRig.tsx
    │   │   └── FurnitureLOD.tsx
    │   └── proxy/            # DOM event forwarding to OffscreenCanvas
    ├── ui/                   # (Squad A) React 19 Menus & Tools
    │   ├── components/       # Sidebars, toolbars, property panels
    │   └── hooks/            # Custom hooks for CAD interaction
    └── services/             # (Squad D) Data & Network
        └── AssetManager.ts   # IndexedDB LRU Cache logic


# 🏗️ CadForge PRO

CadForge PRO is an enterprise-grade, browser-based CAD application for designing residential layouts, multi-level villas, and real-time 3D walkthroughs. 

To achieve a locked 60 FPS while handling large-scale scenes and 300+ high-fidelity assets, this application strictly bypasses traditional React DOM rendering loops in favor of a **Headless Dual-Engine Architecture**.

## 🧠 Core Architectural Pillars

1. **The Headless State (Single Source of Truth):** Visuals do not own data. All mathematical coordinates (Vertices, Walls, Rooms, Assets) live in a centralized Zustand Directed Acyclic Graph (DAG) located in `src/store/cadStore.ts`.
2. **Dual-Engine Rendering:** - **2D Drafting:** Powered entirely by **PixiJS** (`src/renderers/2d-pixi/`).
   - **3D Visualization:** Powered entirely by **Three.js / R3F** (`src/renderers/3d-three/`).
   - *Rule:* These two engines never communicate directly. They only subscribe to the Zustand DAG.
3. **Strict Thread Isolation:** No heavy geometry math runs on the main thread. Wall intersections and polygon boolean operations are offloaded to Web Workers in `src/workers/`.
4. **Web-First Assets:** All 3D assets are processed via our Node.js pipeline (`scripts/asset-optimizer/`) to compress geometry (Draco) and textures (KTX2). We enforce 3-tier Level of Detail (LOD) and an IndexedDB LRU cache.

## 📁 Directory Structure Overview

- `/src/core/` - Pure Math & Zustand Schema (NO React/DOM).
- `/src/store/` - The Headless Zustand Engine.
- `/src/workers/` - Background Math Threads & RPC Broker.
- `/src/renderers/` - Isolated PixiJS and Three.js view layers.
- `/src/ui/` - React 19 Menus, HUD, and Overlays.
- `/src/services/` - Network, API, and IndexedDB Cache.

## 🚀 Local Development

1. Install dependencies: `npm install`
2. Run the local dev server: `npm run dev`
3. *Note on Workers:* Vite handles Web Workers natively using `?worker` imports. Ensure your WebAssembly decoders (Draco/Basis) are correctly mapped in your `/public/` folder.

## 🛑 Engineering Guardrails

- **Do NOT** use React `useState` for high-frequency events (mouse coordinates, dragging walls). Mutate transient refs and dispatch the final state to Zustand on `pointerup`.
- **Do NOT** conditionally mount/unmount lighting in Three.js. Mount all lights permanently and toggle their `intensity` to prevent shader recompilation freezes.
- **Do NOT** pass massive JSON objects to Web Workers. Use `Float32Array` Transferables.


# CadForge PRO - AI Coding Agent Directives

You are a Senior WebGL and Systems Architect working on "CadForge PRO", an enterprise-grade web CAD application. Your primary goal is to maintain locked 60 FPS performance, strictly decouple rendering from state, and prevent memory leaks.

You MUST obey the following architectural rules at all times. If a user requests code that violates these rules, you must gently correct them and provide the compliant solution.

## 1. State Management (Zustand DAG)
- **Single Source of Truth:** `src/core/types/schema.ts` defines the Zustand Directed Acyclic Graph. Always reference this schema.
- **Normalized Data:** State must remain flat (normalized by IDs). Do NOT nest Walls inside Rooms or Vertices inside Walls.
- **No React State for Input:** NEVER use `useState` for tracking high-frequency events like mouse movements, panning, zooming, or dragging. Use mutable `useRef` values to update visual positions instantly, and ONLY dispatch final coordinates to Zustand on `pointerup` or via a throttled worker response.

## 2. Rendering Engines (PixiJS & Three.js)
- **Strict Isolation:** `src/renderers/2d-pixi/` and `src/renderers/3d-three/` are completely isolated. NEVER import PixiJS into a Three.js file or vice versa. They communicate only by reading from the Zustand store.
- **Three.js OffscreenCanvas:** The Three.js engine runs in a Web Worker using `OffscreenCanvas`. Do NOT attempt to use DOM APIs (`window`, `document`, `addEventListener`) inside `src/renderers/3d-three/`. All DOM events must be caught by the React Main Thread and forwarded via the Event Proxy.
- **Uber-Scene Lighting:** Do NOT conditionally render `<ambientLight>` or `<directionalLight>`. All lights must remain permanently in the scene graph. Toggle Day/Night modes by changing the `intensity` property to `0` or `1` to avoid shader recompilation.
- **Shadow Maps:** Always set `gl.shadowMap.autoUpdate = false`. Only trigger `gl.shadowMap.needsUpdate = true` when an object finishes moving.

## 3. Background Computation (Web Workers)
- **No Main Thread Math:** Do not write wall intersection, snapping, or polygon boolean logic in React components or the Zustand store. Route these tasks to `src/workers/`.
- **Transferables Only:** When writing `postMessage` communication between the main thread and workers, NEVER send large JSON objects. Serialize geometry data into `Float32Array` buffers and pass them explicitly in the `transfer` array to guarantee zero-copy memory operations.

## 4. Asset Pipeline
- **Formats:** Assume all 3D assets are `.glb` files compressed with Draco and KTX2.
- **LOD Enforcement:** When writing code to render furniture or heavy assets, ALWAYS utilize the `@react-three/drei` `<Detailed>` component to implement Level of Detail (LOD) distance swapping.
- **No Direct Fetching:** Do not use raw `fetch()` for 3D assets in components. Always route requests through `src/services/AssetManager.ts` to utilize the IndexedDB LRU Cache.