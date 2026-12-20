# Project Graph

An embeddable Astrolabe project graph built with Three.js and Shadow DOM. The component renders directly into a host page with a translucent dark background, luminous project nodes, and a single connected route on selection.

## Run locally

```bash
npm install
npm run dev
```

`npm run build` produces the standalone module at `dist/project-graph.js`.

## Embed

```html
<script type="module" src="./dist/project-graph.js"></script>
<project-graph src="./projects.json" style="height: 720px"></project-graph>
```

The component fills its parent width. Give it an explicit height or let its minimum height apply. It defaults to dark translucent glass; the optional `transparent` attribute removes the background and blur.

### Interaction

- Click a project to illuminate its shortest route from Libft, frame that route, and show its description, technologies, and optional links on the opposite side. On narrow screens the description floats at the bottom.
- Click the selected project again, empty space, outside the graph, or press Escape to restore the previous viewport.
- Drag to pan. Click the canvas to enable scroll or pinch zoom; Ctrl/Cmd + scroll also works.
- The counter below the root is computed from ungrouped projects plus one project per compact group.
- Blue halos indicate 42 projects; amber halos indicate personal or other projects.

### JavaScript API

```js
const graph = document.querySelector('project-graph');

graph.data = projectData; // alternative to the src attribute
graph.focusProject('store-studio');
graph.resetView();

graph.addEventListener('project-select', ({ detail }) => {
  // detail.project is the selected project or null on dismissal.
  console.log(detail.project);
});
```

## Data

`projects.json` contains 31 portfolio project nodes representing 23 projects, with the ten C++ modules shown in two compact groups counted once each. Its edges represent illustrative portfolio progression, not official course prerequisites. The schema consists of:

- `rings`: progression tiers with unique IDs and radii.
- `nodes`: unique IDs, titles, categories, statuses, descriptions, roles, technologies, and optional repository/live/image URLs. Optional `cluster` groups small nodes on one progression slot; `glyph` sets their compact text.
- `edges`: pairs of existing node IDs (`from`, `to`), optionally with a label and `via` visual waypoints. Waypoints reuse physical lines but do not change logical dependencies or node highlighting.

Nodes can specify an explicit `position: [x, y, z]` instead of using a ring. Otherwise, positions are generated deterministically along the fan. The root is the node with ID `libft`, or a node at the origin if no Libft node exists.

Only Astrolabe is supported. The previous theme, filtering, and list-view APIs have been removed. Project metadata remains available through the selection event.
