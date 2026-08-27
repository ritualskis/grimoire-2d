# grimoire-2d

High-performance 2D CAD canvas, element manipulation, and CNC toolpath motion playback engine for Grimoire & Ritual Skis.

---

## Features

- **Multi-Layer 2D Canvas Engine**:
  - High-DPI crisp rendering (`window.devicePixelRatio` scaling).
  - Layer manager with visibility, locking, custom styling, and z-ordering.
  - Adaptive engineering grid with physical units (`mm` / `in`), major/minor divisions, origin axes, and dynamic scale ruler bar.
- **Interactive CAD Element Manipulation**:
  - Selection engine (single click, shift multi-select, box marquee select).
  - Real-time element translation and dragging.
  - Multi-target snapping engine (vertex, midpoint, center, origin, and grid snapping).
- **Toolpath & Kinematic Motion Playback**:
  - Trajectory sampling with arc-length parameterization.
  - Scrubbable timeline controller (`play`, `pause`, `stop`, `scrubTo`, `setSpeed`).
  - Pluggable cutter toolhead simulation:
    - **Drag Knife**: Spindle center crosshair, rigid caster link, trailing razor blade tip (▲), and stationary corner swivel animation.
    - **CNC Endmill**: Cutter diameter footprint and depth profile.
    - **Laser / Waterjet**: Kerf width, spot focus, and lead-in indicators.
    - **Pen Plotter**: Stylus contact and stroke path.
- **Precision Hover Inspector**:
  - Screen-clamped, measured tooltips with zero overflow.
  - Real-time coordinate and telemetry HUD overlays.

---

## Quick Start (TypeScript / SolidJS)

```tsx
import { PlotterView, GrimoirePlotter2D } from "@grimoire/plotter-2d";

export const App = () => {
  return (
    <div style={{ width: "100vw", height: "100vh" }}>
      <PlotterView
        unit="mm"
        toolhead={{
          type: "dragknife",
          bladeOffset: 1.588,
          toleranceAngleDeg: 20,
          swivelLiftHeight: 0.5,
        }}
        onSelect={(el) => console.log("Selected element:", el)}
        onTelemetry={(t) => console.log("Live motion:", t)}
      />
    </div>
  );
};
```

---

## Direct Canvas API

```ts
import { GrimoirePlotter2D } from "@grimoire/plotter-2d";

const canvas = document.getElementById("canvas") as HTMLCanvasElement;
const plotter = new GrimoirePlotter2D(canvas, { unit: "mm" });

// Load 2D CAD geometry
plotter.loadGeometry([
  {
    id: "outline",
    type: "polyline",
    layerId: "target_contours",
    points: [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 80 }, { x: 0, y: 80 }],
    isClosed: true,
  },
]);

// Start toolpath playback
plotter.startPlayback();
```

---

## Rust Core Engine (`crates/grimoire-2d`)

```rust
use grimoire_2d::{TrajectorySampler, ToolpathSegment, ToolpathMotionType, Point3D};

let segments = vec![
    ToolpathSegment {
        id: "cut1".to_string(),
        motion_type: ToolpathMotionType::Linear,
        start: Point3D::new(0.0, 0.0, -1.0),
        end: Point3D::new(100.0, 0.0, -1.0),
        center: None,
        radius: None,
        feedrate: Some(1200.0),
        is_cut: true,
    },
];

let sampler = TrajectorySampler::from_segments(&segments);
let telemetry = sampler.sample(0.5, 1.588);
println!("Spindle: ({}, {}), Tip: ({}, {})", 
    telemetry.spindle_position.x, telemetry.spindle_position.y,
    telemetry.cutter_tip_position.x, telemetry.cutter_tip_position.y
);
```

---

## Test Suites

```bash
# Run TypeScript Vitest suite
npm test

# Run Rust crate tests
cargo test --manifest-path crates/grimoire-2d/Cargo.toml
```
