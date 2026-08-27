import { describe, it, expect } from "vitest";
import { Vec2, GeomMath } from "../src/math";
import { LayerManager } from "../src/layers";
import { InteractionManager } from "../src/interaction";
import { PlaybackEngine } from "../src/playback";
import type { GeometryElement, ToolpathSegment } from "../src/types";

describe("Grimoire 2D Plotter Engine", () => {
  it("executes 2D vector mathematics accurately", () => {
    const a = { x: 10, y: 20 };
    const b = { x: 30, y: 40 };

    const sum = Vec2.add(a, b);
    expect(sum.x).toBe(40);
    expect(sum.y).toBe(60);

    const dist = Vec2.dist(a, b);
    expect(dist).toBeCloseTo(28.28427, 4);

    const norm = Vec2.norm({ x: 3, y: 4 });
    expect(norm.x).toBeCloseTo(0.6);
    expect(norm.y).toBeCloseTo(0.8);
  });

  it("calculates exact bounding boxes across composite 2D elements", () => {
    const elements: GeometryElement[] = [
      { id: "1", type: "line", layerId: "target", start: { x: 10, y: 20 }, end: { x: 50, y: 80 } },
      { id: "2", type: "circle", layerId: "target", center: { x: 100, y: 100 }, radius: 25 },
    ];

    const bbox = GeomMath.computeBoundingBox(elements);
    expect(bbox.minX).toBe(10);
    expect(bbox.maxX).toBe(125);
    expect(bbox.minY).toBe(20);
    expect(bbox.maxY).toBe(125);
    expect(bbox.width).toBe(115);
    expect(bbox.height).toBe(105);
  });

  it("manages layers and visibility toggles correctly", () => {
    const lm = new LayerManager();
    expect(lm.isVisible("spindle_path")).toBe(true);

    lm.setLayerVisibility("spindle_path", false);
    expect(lm.isVisible("spindle_path")).toBe(false);

    const all = lm.getAllLayers();
    expect(all.length).toBeGreaterThan(6);
  });

  it("handles selection, snapping, and element translation", () => {
    const im = new InteractionManager();
    const elements: GeometryElement[] = [
      { id: "box1", type: "line", layerId: "stock", start: { x: 0, y: 0 }, end: { x: 200, y: 0 } },
    ];

    im.select("box1");
    expect(im.isSelected("box1")).toBe(true);

    const translated = im.translateElements(elements, { x: 50, y: 100 });
    const line = translated[0];
    expect(line).toBeDefined();
    if (line && line.type === "line") {
      expect(line.start.x).toBe(50);
      expect(line.start.y).toBe(100);
      expect(line.end.x).toBe(250);
      expect(line.end.y).toBe(100);
    }
  });

  it("builds trajectory distance table and computes continuous motion telemetry", () => {
    const pe = new PlaybackEngine();
    const segments: ToolpathSegment[] = [
      {
        id: "s1",
        motionType: "linear",
        start: { x: 0, y: 0, z: -1.0 },
        end: { x: 100, y: 0, z: -1.0 },
        feedrate: 1500,
        isCut: true,
      },
      {
        id: "s2",
        motionType: "linear",
        start: { x: 100, y: 0, z: -1.0 },
        end: { x: 100, y: 100, z: -1.0 },
        feedrate: 1500,
        isCut: true,
      },
    ];

    pe.setToolpath(segments);
    expect(pe.totalDistance).toBeCloseTo(200.0);

    // Test midpoint telemetry at 50% progress (end of first segment)
    const tMid = pe.getTelemetryAt(0.5, {
      type: "dragknife",
      bladeOffset: 1.588,
      toleranceAngleDeg: 20,
      swivelLiftHeight: null,
    });

    expect(tMid.spindlePosition.x).toBeCloseTo(100.0);
    expect(tMid.spindlePosition.y).toBeCloseTo(0.0);
    expect(tMid.isCutting).toBe(true);
  });
});
