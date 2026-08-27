import type {
  BoundingBox2D,
  GeometryElement,
  Point2D,
  Point3D,
  ToolpathSegment,
} from "./types";

export class Vec2 {
  static create(x = 0, y = 0): Point2D {
    return { x, y };
  }

  static add(a: Point2D, b: Point2D): Point2D {
    return { x: a.x + b.x, y: a.y + b.y };
  }

  static sub(a: Point2D, b: Point2D): Point2D {
    return { x: a.x - b.x, y: a.y - b.y };
  }

  static scale(v: Point2D, s: number): Point2D {
    return { x: v.x * s, y: v.y * s };
  }

  static dot(a: Point2D, b: Point2D): number {
    return a.x * b.x + a.y * b.y;
  }

  static cross(a: Point2D, b: Point2D): number {
    return a.x * b.y - a.y * b.x;
  }

  static len(v: Point2D): number {
    return Math.hypot(v.x, v.y);
  }

  static dist(a: Point2D, b: Point2D): number {
    return Math.hypot(b.x - a.x, b.y - a.y);
  }

  static dist3D(a: Point3D, b: Point3D): number {
    return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }

  static norm(v: Point2D): Point2D {
    const l = Math.hypot(v.x, v.y);
    if (l < 1e-9) return { x: 0, y: 0 };
    return { x: v.x / l, y: v.y / l };
  }

  static angle(v: Point2D): number {
    return Math.atan2(v.y, v.x);
  }

  static rotate(v: Point2D, rad: number): Point2D {
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    return {
      x: v.x * cos - v.y * sin,
      y: v.x * sin + v.y * cos,
    };
  }

  static lerp(a: Point2D, b: Point2D, t: number): Point2D {
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
    };
  }

  static lerp3D(a: Point3D, b: Point3D, t: number): Point3D {
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
    };
  }

  static distToSegment(
    p: Point2D,
    a: Point2D,
    b: Point2D,
  ): { dist: number; proj: Point2D; t: number } {
    const ab = Vec2.sub(b, a);
    const lenSq = ab.x * ab.x + ab.y * ab.y;
    if (lenSq < 1e-9) {
      return { dist: Vec2.dist(p, a), proj: { ...a }, t: 0 };
    }
    const ap = Vec2.sub(p, a);
    let t = Vec2.dot(ap, ab) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const proj = Vec2.add(a, Vec2.scale(ab, t));
    return { dist: Vec2.dist(p, proj), proj, t };
  }
}

export class GeomMath {
  static computeBoundingBox(elements: GeometryElement[]): BoundingBox2D {
    if (elements.length === 0) {
      return { minX: 0, minY: 0, maxX: 100, maxY: 100, width: 100, height: 100 };
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    const expand = (x: number, y: number) => {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    };

    for (const el of elements) {
      switch (el.type) {
        case "point":
          expand(el.point.x, el.point.y);
          break;
        case "line":
          expand(el.start.x, el.start.y);
          expand(el.end.x, el.end.y);
          break;
        case "polyline":
        case "polygon":
          for (const p of el.points) expand(p.x, p.y);
          break;
        case "circle":
        case "arc":
          expand(el.center.x - el.radius, el.center.y - el.radius);
          expand(el.center.x + el.radius, el.center.y + el.radius);
          break;
        case "bezier":
          expand(el.start.x, el.start.y);
          expand(el.control1.x, el.control1.y);
          if (el.control2) expand(el.control2.x, el.control2.y);
          expand(el.end.x, el.end.y);
          break;
        case "dimension":
          expand(el.start.x, el.start.y);
          expand(el.end.x, el.end.y);
          break;
      }
    }

    if (minX === Infinity) {
      return { minX: 0, minY: 0, maxX: 100, maxY: 100, width: 100, height: 100 };
    }

    return {
      minX,
      minY,
      maxX,
      maxY,
      width: Math.max(0.001, maxX - minX),
      height: Math.max(0.001, maxY - minY),
    };
  }

  static computeToolpathBoundingBox(segments: ToolpathSegment[]): BoundingBox2D {
    if (segments.length === 0) {
      return { minX: 0, minY: 0, maxX: 100, maxY: 100, width: 100, height: 100 };
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const seg of segments) {
      minX = Math.min(minX, seg.start.x, seg.end.x);
      minY = Math.min(minY, seg.start.y, seg.end.y);
      maxX = Math.max(maxX, seg.start.x, seg.end.x);
      maxY = Math.max(maxY, seg.start.y, seg.end.y);
    }

    return {
      minX,
      minY,
      maxX,
      maxY,
      width: Math.max(0.001, maxX - minX),
      height: Math.max(0.001, maxY - minY),
    };
  }
}
