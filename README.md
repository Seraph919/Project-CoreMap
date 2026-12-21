<div align="center">

# Project-CoreMap

**Turn your 42 Common Core and personal projects into an interactive 3D graph — in 2 minutes.**

Drop-in Web Component built with **Three.js** and **Shadow DOM**. Zero framework lock-in, zero CSS leaks, five switchable themes, and a visual JSON generator that runs right in your browser.

[![MIT License](https://img.shields.io/badge/license-MIT-FBAB26?style=flat-square&labelColor=0e0b10)](./package.json)
[![Web Component](https://img.shields.io/badge/Web_Component-Shadow_DOM-FC0184?style=flat-square&labelColor=0e0b10)](#drop-it-in-in-2-minutes)
[![Three.js](https://img.shields.io/badge/Three.js-0.170-C801B9?style=flat-square&labelColor=0e0b10)](https://threejs.org/)
[![Themes](https://img.shields.io/badge/themes-5_presets-9001D3?style=flat-square&labelColor=0e0b10)](#5-themes-out-of-the-box)

[**Try the JSON Generator**](https://seraph919.github.io/Project-CoreMap/) · [**2-Line Embed**](#drop-it-in-in-2-minutes) · [**Themes**](#5-themes-out-of-the-box) · [**Data Schema**](#data-schema)

<br />

<img src="./promo/out/promo.gif" alt="Project-CoreMap interactive 42 portfolio graph promo" width="100%" />

</div>

---

## Stop listing your 42 projects as flat bullet cards

Every 42 student has built `Libft`, `minishell`, `cub3d`, and `ft_transcendence` — then buried them inside identical portfolio cards. **Project-CoreMap** (`<project-graph>`) turns your curriculum and personal projects into an interactive constellation where visitors click any project to trace its progression path, read what you built, and jump straight to your repo or live demo.

| Feature | What you get |
| :--- | :--- |
| **5 switchable themes** | `astrolabe`, `holy-graph`, `rpg`, `cyber`, and light-mode `minimal` — change one attribute |
| **Polar skill tree & outer spider web** | *Jedi: Fallen Order*–inspired branching tree for `astrolabe`, and a clean 12-spoke outer spider web with polar-orthogonal routing for circular themes |
| **Built-in JSON generator** | Supports **Old & New 42 Common Core**, custom personal projects, custom **Connections**, and live preview |
| **Shadow DOM isolation** | Drop into Vanilla HTML, React, Next.js, Vue, or Astro with zero Tailwind or CSS conflicts |
| **Smooth click-to-zoom** | Click any project to illuminate its route, frame it automatically, and save/restore the previous viewport on `Escape` or outside click |
| **Scroll-hijack safe & lightweight** | Wheel zoom stays off until clicked (or `Ctrl`/`Cmd` + scroll), and `IntersectionObserver` pauses rendering when off-screen |

---

## 5 themes out of the box

Switch live with a single HTML attribute (`theme="astrolabe" | "holy-graph" | "rpg" | "cyber" | "minimal"`).

### Astrolabe — Polar Skill Tree *(default)*

Balanced 3-sector semi-circular fan with luminous planar branches, corner/fork junction dots, and a subtle concentric backdrop. Click any project to trace the glowing progression path straight back to `Libft`.

<table>
  <tr>
    <td width="50%">
      <img src="./assets/screenshots/astrolabe-tree.png" alt="Astrolabe polar skill tree overview" />
      <br /><sub><strong>Overview</strong> — 3-sector fan, compact CPP clusters, zero stray background lines</sub>
    </td>
    <td width="50%">
      <img src="./assets/screenshots/astrolabe-focus.png" alt="Astrolabe ft_transcendence selected route and details card" />
      <br /><sub><strong>Click-to-zoom</strong> — illuminated path + floating details card on <code>ft_transcendence</code></sub>
    </td>
  </tr>
</table>

### Circular Themes — 12-Spoke Outer Spider Web

All four circular presets share a symmetrical **12-spoke outer spider web** that starts strictly outside the innermost circle (keeping the center `Libft` ring clean), snaps projects onto ring × spoke intersections, scatters multi-module clusters organically, and routes connections polar-orthogonally along the grid.

<table>
  <tr>
    <td width="50%">
      <img src="./assets/screenshots/theme-holy-graph.png" alt="Holy Graph theme" />
      <br /><sub><strong>Holy Graph</strong> — <code>theme="holy-graph"</code></sub>
    </td>
    <td width="50%">
      <img src="./assets/screenshots/theme-rpg.png" alt="RPG Skill Wheel theme" />
      <br /><sub><strong>RPG Skill Wheel</strong> — <code>theme="rpg"</code></sub>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="./assets/screenshots/theme-cyber.png" alt="Cyber theme" />
      <br /><sub><strong>Cyber</strong> — <code>theme="cyber"</code></sub>
    </td>
    <td width="50%">
      <img src="./assets/screenshots/theme-minimal.png" alt="Minimal light-mode theme with selected polar-orthogonal route" />
      <br /><sub><strong>Minimal</strong> — <code>theme="minimal"</code> (light mode + active polar-orthogonal spiral)</sub>
    </td>
  </tr>
</table>

---

## Visual JSON Generator

No hand-editing coordinates. Open the [**JSON Generator**](https://seraph919.github.io/Project-CoreMap/) (runs 100% client-side), toggle between **Old** and **New 42 Common Core**, add personal projects, wire custom **Connections** (e.g. `ft_printf → Minishell`), preview every theme live, download `projects.json`, and click **Copy embed**.

<table>
  <tr>
    <td width="50%">
      <img src="./assets/screenshots/generator-builder.png" alt="JSON generator builder interface" />
      <br /><sub><strong>Builder</strong> — Old / New Common Core, custom projects, and Connections editor</sub>
    </td>
    <td width="50%">
      <img src="./assets/screenshots/generator-preview.png" alt="Live graph preview toolbar with theme switcher and Copy embed" />
      <br /><sub><strong>Live preview</strong> — instant 5-theme switcher and one-click CDN snippet copy</sub>
    </td>
  </tr>
</table>

---

## Drop it in (in 2 minutes)

### 1. Build your `projects.json`
Open the [JSON Generator](https://seraph919.github.io/Project-CoreMap/) (or run `npm run dev` locally), select your projects, and click **Download JSON**. Put `projects.json` next to your `index.html` (or in `public/` for Vite / React / Next.js / Astro).

### 2. Paste 2 lines of HTML

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/project-graph-wc/dist/project-graph.js"></script>
<project-graph src="./projects.json" theme="astrolabe" style="height: 680px"></project-graph>
```

> **Note:** Serve your site over `http://` or `https://` (browsers block `fetch('./projects.json')` when opening a file directly via `file://`). The jsDelivr CDN URL activates once `project-graph-wc` is published to npm — until then, use the local bundle below.

<details>
<summary><strong>Local build / self-hosted embed</strong></summary>

```bash
npm install
npm run build   # outputs standalone dist/project-graph.js (Three.js bundled inline)
```

```html
<script type="module" src="./dist/project-graph.js"></script>
<project-graph src="./projects.json" theme="holy-graph" style="height: 680px"></project-graph>
```

Add the optional `transparent` attribute to blend the graph seamlessly onto your existing portfolio background.

</details>

<details>
<summary><strong>JavaScript API</strong></summary>

```js
const graph = document.querySelector('project-graph');

graph.data = projectData;     // alternative to the src attribute
graph.theme = 'minimal';      // 'astrolabe' | 'holy-graph' | 'rpg' | 'cyber' | 'minimal'
graph.focusProject('cub3d');  // illuminates route, zooms in, opens details card
graph.resetView();            // returns to overview

graph.addEventListener('project-select', ({ detail }) => {
  // detail.project is the selected node, or null when dismissed
  console.log(detail.project);
});
```

</details>

<a id="data-schema"></a>

<details>
<summary><strong>Data schema & limits</strong></summary>

`projects.json` is validated strictly before rendering; invalid imports leave the previous valid graph intact.

- **Limits:** 5 MB · 100 nodes · 24 rings · 500 edges
- **`rings`:** progression tiers with unique `id`, `label`, and `radius`
- **`nodes`:** unique `id`, `title`, `category` (`core`, `personal`, etc.), `status` (`completed` | `in-progress`), `role`, `description`, `technologies[]`, optional `githubUrl`, `liveUrl`, `imageUrl`, `featured`, `cluster` (groups modules onto one slot), `glyph`, and optional manual `position: [x, y, z]`
- **`edges`:** pairs of existing node IDs (`from`, `to`) with optional `label` (legacy `via` waypoints are accepted and ignored by automatic routers)

</details>

---

## Development & Publishing

```bash
npm install
npm run dev          # start Vite dev server with the JSON generator
npm test             # run JSON validation, routing, and spider-web layout tests
npm run build        # build standalone Web Component into dist/
npm run build:demo   # build static JSON generator into dist-demo/
```

To publish the CDN package to npm (`prepublishOnly` runs `npm test && npm run build`):

```bash
npm login
npm publish --access public
```

---

<div align="center">

**If Project-CoreMap upgrades your 42 portfolio, consider giving it a star ⭐ — it helps other students find it.**

Built with Three.js, TypeScript, and Shadow DOM · Licensed under [MIT](./package.json)

</div>
