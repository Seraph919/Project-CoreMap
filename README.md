# `<project-graph>` — 3D Holy Graph Web Component

A lightweight, framework-agnostic Three.js Web Component inspired by the 42 Intra **Holy Graph**. Drop an interactive 3D project constellation into any portfolio (Vanilla HTML, React, Next.js, Vue, or Astro) with a single script and a `projects.json` file.

## Features

- **Shadow DOM Isolation** — Zero CSS conflicts with Tailwind, Bootstrap, or custom portfolio styles.
- **Animated Top-Down Wheel** — Engraved bronze progression rings, category-colored jewel sockets, and highlighted connection paths.
- **Zero-Math Auto-Layout** — Deterministic full-circle slots place projects by ring progression and edge affinity. Labels reposition or hide when space is tight.
- **Pan & Zoom** — Drag to pan in a locked overhead view. Wheel zoom stays disabled until the visitor clicks the canvas (or holds `Ctrl`/`Cmd`), keeping host page scrolling natural.
- **Battery-Friendly** — `ResizeObserver` container fitting, `devicePixelRatio` clamped to `2`, automatic `IntersectionObserver` pausing when off-screen, additive sprite halos (no heavy shadows), and full GPU disposal on unmount.
- **Accessible Hybrid UI** — Search, category pills, tech-stack dropdown, category-colored forged project drawer (bottom sheet on mobile), and a one-click **Graph / List** toggle.

---

## Quick Start (Under 2 Minutes)

### Option 1: 2-Line CDN / Vanilla HTML Embed

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/project-graph-wc/dist/project-graph.js"></script>
<project-graph src="/projects.json" style="height: 620px;"></project-graph>
```

### Option 2: npm (React, Next.js, Vue, Astro)

```bash
npm install project-graph-wc
```

Import the package once on the client to register `<project-graph>`:

```ts
import 'project-graph-wc';
```

Then use the custom element directly in JSX/Vue/Astro:

```tsx
// React / Next.js ('use client')
import { useEffect, useRef } from 'react';
import 'project-graph-wc';
import type { ProjectGraphData, ProjectGraphElement } from 'project-graph-wc';

export function PortfolioGraph({ data }: { data: ProjectGraphData }) {
  const ref = useRef<ProjectGraphElement>(null);

  useEffect(() => {
    if (ref.current) ref.current.data = data;
  }, [data]);

  return (
    <project-graph
      ref={ref}
      theme="astrolabe"
      transparent
      style={{ width: '100%', height: '640px' }}
    />
  );
}
```

---

## Attributes & JavaScript API

| Attribute | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `src` | `string` | — | URL or relative path to your `projects.json` file. |
| `theme` | `"astrolabe" \| "rpg" \| "holy-graph" \| "cyber" \| "minimal"` | `rpg` | Visual preset. Switch live without fetching project data. |
| `accent-color` | `string` | Theme default | Override the UI accent and rim lighting. Nodes retain preset colors. |
| `bg-color` | `string` | Theme default | Canvas background hex color (ignored when `transparent` is set). |
| `transparent` | `boolean` | `false` | Renders WebGL with `alpha: true` so your portfolio background shows through. |
| `initial-view` | `"graph" \| "list"` | `"graph"` | Starting display mode (useful for defaulting to `"list"` on mobile). |

### Properties, Methods & Events

- `element.data = projectGraphData` — Pass `ProjectGraphData` programmatically instead of fetching `src`.
- `element.focusProject(id: string)` — Saves the current viewport, zooms in on the node, and opens its details drawer. Closing the drawer or pressing Esc restores that viewport.
- `element.resetView()` — Returns the camera to the constellation overview and closes the drawer.
- `element.setView('graph' | 'list')` — Switches between 3D Graph and Card List views.
- `project-select` (`CustomEvent<{ project: ProjectNode | null }>`) — Dispatched whenever a node is selected or cleared.

---

## `projects.json` Schema

No Three.js knowledge required. Omit `position` on any node and the layout engine places it automatically around its full concentric ring. Overcrowded automatic rings expand to fit their sockets; explicit coordinates remain fixed. Core projects are crimson, personal projects emerald, and hackathon projects violet. Custom categories receive deterministic jewel colors. Ring colors tint the bronze engravings.

```json
{
  "rings": [
    { "id": "rank-0", "label": "Rank 00 · Origin", "radius": 0, "color": "#00babc" },
    { "id": "rank-1", "label": "Rank 01 · C Basics", "radius": 4.2 }
  ],
  "nodes": [
    {
      "id": "libft",
      "title": "Libft",
      "category": "core",
      "ringId": "rank-0",
      "status": "completed",
      "role": "Solo Developer",
      "description": "Custom C standard library built from scratch.",
      "technologies": ["C", "Makefile"],
      "githubUrl": "https://github.com/you/libft"
    },
    {
      "id": "my-side-project",
      "title": "RayForge Studio",
      "category": "personal",
      "status": "in-progress",
      "role": "Creator",
      "description": "Browser-based 3D raycaster map editor.",
      "technologies": ["TypeScript", "Three.js"],
      "githubUrl": "https://github.com/you/rayforge",
      "liveUrl": "https://rayforge.example.dev",
      "imageUrl": "/images/rayforge-preview.png",
      "featured": true
    }
  ],
  "edges": [
    { "from": "libft", "to": "my-side-project", "label": "Inspired by" }
  ]
}
```

### Field Reference

- **`rings[]`**: `{ id: string, label: string, radius: number, color?: string }`
  - `radius: 0` places a single origin node (e.g., `Libft`) at `[0, 0, 0]`.
- **`nodes[]`**:
  - `id` *(required)* — Unique string ID referenced by `edges`.
  - `title` *(required)* — Display name shown on the floating 3D label and drawer.
  - `category` *(required)* — `"core"`, `"personal"`, or any custom slug (auto-generates filter pills).
  - `ringId` *(optional)* — Places the node on that concentric XZ ring (`y = 0`). Omit for outer rings.
  - `position` *(optional)* — Manual `[x, y, z]` tuple overriding auto-layout.
  - `status` *(required)* — `"completed"` or `"in-progress"` (renders a pulsing wireframe shell).
  - `role` *(required)* — Your role on the project.
  - `description` *(required)* — Short summary displayed in the drawer and list card.
  - `technologies` *(required)* — Array of tech stack strings populating pills and the tech dropdown.
  - `githubUrl` *(optional)* — Renders the **GitHub Repo** button (`target="_blank" rel="noopener noreferrer"`).
  - `liveUrl` *(optional)* — Renders the **Live Website** button only when provided.
  - `imageUrl` *(optional)* — Optional 16:9 preview image in the details drawer.
  - `featured` *(optional)* — Highlights the node with a larger multi-ringed bronze medallion and jewel.
- **`edges[]`**: `{ from: string, to: string, label?: string }`

---

## Local Development & Build

```bash
npm install
npm run dev      # Opens demo/index.html with HMR
npm run build    # Typechecks and builds dist/project-graph.js + dist/index.d.ts
```

### Built-in visual themes

| Theme | Layout | Appearance |
| --- | --- | --- |
| `astrolabe` | Upward fan | Etched celestial arcs, luminous dependency paths and ivory project glyphs |
| `rpg` (default) | Circular | Bronze sockets, jewels and gold paths |
| `holy-graph` | Circular | Cyan progress rings and glass panels |
| `cyber` | Circular | Neon hexes, radar ticks, animated circuit traces |
| `minimal` | Circular | Warm-neutral canvas, ink dots, clean panels |

Set or change the attribute with `graph.setAttribute('theme', 'cyber')`.
The current data, filters and selection are retained. Changing between fan and circular layouts fits the new layout when no project is selected.
Explicit `accent-color` and `bg-color` attributes override preset defaults. Explicit node coordinates remain unchanged in every theme.
