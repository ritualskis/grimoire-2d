import type {
  GeometryElement,
  Point2D,
  PlotterInteractionMode,
  SnapResult,
} from "./types";
import { Vec2 } from "./math";

export interface HitTestResult {
  element: GeometryElement;
  distance: number;
  hitPoint: Point2D;
  vertexIndex?: number;
}

export class InteractionManager {
  public mode: PlotterInteractionMode = "select";
  public selectedElementIds: Set<string> = new Set();
  public snapEnabled = true;
  public snapRadiusPx = 12;
  public gridSpacing = 10;

  public activeDragStart: Point2D | null = null;
  public activeDragNodeIndex: number | null = null;
  public isMarqueeSelecting = false;
  public marqueeStart: Point2D | null = null;
  public marqueeCurrent: Point2D | null = null;

  select(id: string, multiSelect = false) {
    if (!multiSelect) {
      this.selectedElementIds.clear();
    }
    this.selectedElementIds.add(id);
  }

  deselect(id: string) {
    this.selectedElementIds.delete(id);
  }

  clearSelection() {
    this.selectedElementIds.clear();
  }

  isSelected(id: string): boolean {
    return this.selectedElementIds.has(id);
  }

  hitTest(
    worldPos: Point2D,
    elements: GeometryElement[],
    toleranceWorld: number,
  ): HitTestResult | null {
    let closest: HitTestResult | null = null;
    let minD = toleranceWorld;

    for (let i = elements.length - 1; i >= 0; i--) {
      const el = elements[i];
      if (!el || el.visible === false || el.locked === true) continue;

      switch (el.type) {
        case "point": {
          const d = Vec2.dist(worldPos, el.point);
          if (d < minD) {
            minD = d;
            closest = { element: el, distance: d, hitPoint: el.point };
          }
          break;
        }

        case "line": {
          const { dist, proj } = Vec2.distToSegment(worldPos, el.start, el.end);
          if (dist < minD) {
            minD = dist;
            closest = { element: el, distance: dist, hitPoint: proj };
          }
          break;
        }

        case "polyline":
        case "polygon": {
          for (let j = 0; j < el.points.length - 1; j++) {
            const p1 = el.points[j];
            const p2 = el.points[j + 1];
            if (p1 && p2) {
              const { dist, proj } = Vec2.distToSegment(worldPos, p1, p2);
              if (dist < minD) {
                minD = dist;
                closest = { element: el, distance: dist, hitPoint: proj, vertexIndex: j };
              }
            }
          }
          if (el.type === "polygon" && el.points.length > 2) {
            const pFirst = el.points[0];
            const pLast = el.points[el.points.length - 1];
            if (pFirst && pLast) {
              const { dist, proj } = Vec2.distToSegment(worldPos, pLast, pFirst);
              if (dist < minD) {
                minD = dist;
                closest = { element: el, distance: dist, hitPoint: proj };
              }
            }
          }
          break;
        }

        case "circle": {
          const d = Math.abs(Vec2.dist(worldPos, el.center) - el.radius);
          if (d < minD) {
            minD = d;
            const dir = Vec2.norm(Vec2.sub(worldPos, el.center));
            closest = {
              element: el,
              distance: d,
              hitPoint: Vec2.add(el.center, Vec2.scale(dir, el.radius)),
            };
          }
          break;
        }

        case "arc": {
          const dToCenter = Vec2.dist(worldPos, el.center);
          const d = Math.abs(dToCenter - el.radius);
          if (d < minD) {
            minD = d;
            const dir = Vec2.norm(Vec2.sub(worldPos, el.center));
            closest = {
              element: el,
              distance: d,
              hitPoint: Vec2.add(el.center, Vec2.scale(dir, el.radius)),
            };
          }
          break;
        }
      }
    }

    return closest;
  }

  findSnap(
    worldPos: Point2D,
    elements: GeometryElement[],
    toleranceWorld: number,
  ): SnapResult | null {
    if (!this.snapEnabled) return null;

    let closest: SnapResult | null = null;
    let minD = toleranceWorld;

    // 1. Origin Snap (0, 0)
    const dOrigin = Vec2.dist(worldPos, { x: 0, y: 0 });
    if (dOrigin < minD) {
      minD = dOrigin;
      closest = { point: { x: 0, y: 0 }, snapType: "origin", distance: dOrigin };
    }

    // 2. Vertex & Midpoint Snapping across elements
    for (const el of elements) {
      if (el.visible === false) continue;

      if (el.type === "line") {
        const dStart = Vec2.dist(worldPos, el.start);
        if (dStart < minD) {
          minD = dStart;
          closest = {
            point: { ...el.start },
            snapType: "vertex",
            targetElementId: el.id,
            distance: dStart,
          };
        }
        const dEnd = Vec2.dist(worldPos, el.end);
        if (dEnd < minD) {
          minD = dEnd;
          closest = {
            point: { ...el.end },
            snapType: "vertex",
            targetElementId: el.id,
            distance: dEnd,
          };
        }
        const mid = Vec2.scale(Vec2.add(el.start, el.end), 0.5);
        const dMid = Vec2.dist(worldPos, mid);
        if (dMid < minD) {
          minD = dMid;
          closest = {
            point: mid,
            snapType: "midpoint",
            targetElementId: el.id,
            distance: dMid,
          };
        }
      } else if (el.type === "polyline" || el.type === "polygon") {
        for (const p of el.points) {
          const d = Vec2.dist(worldPos, p);
          if (d < minD) {
            minD = d;
            closest = {
              point: { ...p },
              snapType: "vertex",
              targetElementId: el.id,
              distance: d,
            };
          }
        }
      } else if (el.type === "circle" || el.type === "arc") {
        const dCenter = Vec2.dist(worldPos, el.center);
        if (dCenter < minD) {
          minD = dCenter;
          closest = {
            point: { ...el.center },
            snapType: "center",
            targetElementId: el.id,
            distance: dCenter,
          };
        }
      }
    }

    // 3. Grid Snapping
    if (this.gridSpacing > 0) {
      const gridX = Math.round(worldPos.x / this.gridSpacing) * this.gridSpacing;
      const gridY = Math.round(worldPos.y / this.gridSpacing) * this.gridSpacing;
      const dGrid = Vec2.dist(worldPos, { x: gridX, y: gridY });
      if (dGrid < minD) {
        closest = { point: { x: gridX, y: gridY }, snapType: "grid", distance: dGrid };
      }
    }

    return closest;
  }

  translateElements(
    elements: GeometryElement[],
    delta: Point2D,
    targetIds?: Set<string>,
  ): GeometryElement[] {
    const ids = targetIds || this.selectedElementIds;
    return elements.map((el) => {
      if (!ids.has(el.id) || el.locked) return el;

      switch (el.type) {
        case "point":
          return { ...el, point: Vec2.add(el.point, delta) };
        case "line":
          return {
            ...el,
            start: Vec2.add(el.start, delta),
            end: Vec2.add(el.end, delta),
          };
        case "polyline":
        case "polygon":
          return {
            ...el,
            points: el.points.map((p) => Vec2.add(p, delta)),
          };
        case "circle":
        case "arc":
          return {
            ...el,
            center: Vec2.add(el.center, delta),
          };
        case "bezier":
          return {
            ...el,
            start: Vec2.add(el.start, delta),
            control1: Vec2.add(el.control1, delta),
            ...(el.control2 ? { control2: Vec2.add(el.control2, delta) } : {}),
            end: Vec2.add(el.end, delta),
          };
        case "dimension":
          return {
            ...el,
            start: Vec2.add(el.start, delta),
            end: Vec2.add(el.end, delta),
          };
        default:
          return el;
      }
    });
  }
}
