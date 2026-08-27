import type { GeometryElement, Point2D, Point3D, ToolpathSegment } from "./types";

export interface DragKnifeContour {
  id: string;
  vertices: Point3D[];
  is_closed: boolean;
  cut_depth: number;
}

export interface DragKnifeSwivelArc {
  center: Point2D;
  start: Point2D;
  end: Point2D;
  radius: number;
  angle_deg: number;
  direction: "CW" | "CCW";
}

export class DragKnifePlotterAdapter {
  static contoursToGeometry(contours: DragKnifeContour[], layerId = "target_contours"): GeometryElement[] {
    const elements: GeometryElement[] = [];

    for (let i = 0; i < contours.length; i++) {
      const c = contours[i];
      if (!c || c.vertices.length < 2) continue;

      elements.push({
        id: `contour_${c.id || i}`,
        type: "polyline",
        layerId,
        points: c.vertices.map((v) => ({ x: v.x, y: v.y })),
        isClosed: c.is_closed,
        lineWidth: 2.0,
        strokeColor: "#10b981",
      });

      // Vertex nodes
      for (let j = 0; j < c.vertices.length; j++) {
        const v = c.vertices[j];
        if (v) {
          elements.push({
            id: `contour_${c.id || i}_node_${j}`,
            type: "point",
            layerId,
            point: { x: v.x, y: v.y },
            radius: 2.5,
            fillColor: "#10b981",
            strokeColor: "#064e3b",
          });
        }
      }
    }

    return elements;
  }

  static swivelsToToolpaths(swivels: DragKnifeSwivelArc[], layerId = "swivels"): ToolpathSegment[] {
    return swivels.map((sw, idx) => ({
      id: `swivel_${idx + 1}`,
      motionType: sw.direction === "CW" ? "swivel_cw" : "swivel_ccw",
      start: { x: sw.start.x, y: sw.start.y, z: 0 },
      end: { x: sw.end.x, y: sw.end.y, z: 0 },
      center: sw.center,
      radius: sw.radius,
      turnAngleDeg: sw.angle_deg,
      layerId,
      isCut: true,
    }));
  }

  static contoursToToolpaths(
    contours: DragKnifeContour[],
    feedrate = 1500,
    layerId = "spindle_path",
  ): ToolpathSegment[] {
    const segments: ToolpathSegment[] = [];

    for (let cIdx = 0; cIdx < contours.length; cIdx++) {
      const c = contours[cIdx];
      if (!c || c.vertices.length < 2) continue;

      for (let i = 0; i < c.vertices.length - 1; i++) {
        const vStart = c.vertices[i];
        const vEnd = c.vertices[i + 1];
        if (vStart && vEnd) {
          segments.push({
            id: `cut_${cIdx}_${i}`,
            motionType: "linear",
            start: vStart,
            end: vEnd,
            feedrate,
            layerId,
            isCut: true,
          });
        }
      }

      if (c.is_closed && c.vertices.length > 2) {
        const vLast = c.vertices[c.vertices.length - 1];
        const vFirst = c.vertices[0];
        if (vLast && vFirst) {
          segments.push({
            id: `cut_${cIdx}_close`,
            motionType: "linear",
            start: vLast,
            end: vFirst,
            feedrate,
            layerId,
            isCut: true,
          });
        }
      }
    }

    return segments;
  }
}
