import type { GeometryElement, Point2D } from "./types";

export interface SkiCurveParameters {
  length: number;
  tipWidth: number;
  waistWidth: number;
  tailWidth: number;
  tipLength: number;
  tailLength: number;
  tipHeight: number;
  tailHeight: number;
  camberHeight: number;
  tipRockerLen: number;
  tailRockerLen: number;
}

export interface SkiPlanformGeometry {
  edgeRight: Point2D[];
  edgeLeft: Point2D[];
  coreRight?: Point2D[];
  coreLeft?: Point2D[];
  tipApex: Point2D;
  tailApex: Point2D;
  tipContactRight: Point2D;
  tailContactRight: Point2D;
  waistRight: Point2D;
  waistLeft: Point2D;
}

export interface SkiProfileGeometry {
  camberLine: Point2D[];
  baseLine: Point2D[];
  tipRockerStart: Point2D;
  tailRockerStart: Point2D;
}

export class SkiPlotterAdapter {
  static planformToGeometry(planform: SkiPlanformGeometry): GeometryElement[] {
    const elements: GeometryElement[] = [];

    // 1. Right & Left Edges
    if (planform.edgeRight.length > 1) {
      elements.push({
        id: "edge_right",
        type: "polyline",
        layerId: "target_contours",
        points: planform.edgeRight,
        strokeColor: "#22c55e",
        lineWidth: 2.2,
      });
    }

    if (planform.edgeLeft.length > 1) {
      elements.push({
        id: "edge_left",
        type: "polyline",
        layerId: "target_contours",
        points: planform.edgeLeft,
        strokeColor: "#22c55e",
        lineWidth: 2.2,
      });
    }

    // 2. Core Inset (if present)
    if (planform.coreRight && planform.coreRight.length > 1) {
      elements.push({
        id: "core_right",
        type: "polyline",
        layerId: "stock",
        points: planform.coreRight,
        strokeColor: "rgba(148, 163, 184, 0.5)",
        lineDash: [4, 4],
        lineWidth: 1.5,
      });
    }

    if (planform.coreLeft && planform.coreLeft.length > 1) {
      elements.push({
        id: "core_left",
        type: "polyline",
        layerId: "stock",
        points: planform.coreLeft,
        strokeColor: "rgba(148, 163, 184, 0.5)",
        lineDash: [4, 4],
        lineWidth: 1.5,
      });
    }

    // 3. Keypoints & Markers
    const keypoints = [
      { id: "tip_apex", point: planform.tipApex, label: "Tip Apex" },
      { id: "tail_apex", point: planform.tailApex, label: "Tail Apex" },
      { id: "waist_r", point: planform.waistRight, label: "Waist (R)" },
      { id: "waist_l", point: planform.waistLeft, label: "Waist (L)" },
      { id: "tip_contact_r", point: planform.tipContactRight, label: "Tip Contact" },
      { id: "tail_contact_r", point: planform.tailContactRight, label: "Tail Contact" },
    ];

    for (const kp of keypoints) {
      if (kp.point) {
        elements.push({
          id: kp.id,
          type: "point",
          layerId: "dimensions",
          point: kp.point,
          radius: 3.5,
          fillColor: "#38bdf8",
          strokeColor: "#ffffff",
        });
      }
    }

    return elements;
  }

  static profileToGeometry(profile: SkiProfileGeometry): GeometryElement[] {
    const elements: GeometryElement[] = [];

    if (profile.camberLine.length > 1) {
      elements.push({
        id: "camber_line",
        type: "polyline",
        layerId: "target_contours",
        points: profile.camberLine,
        strokeColor: "#38bdf8",
        lineWidth: 2.2,
      });
    }

    if (profile.baseLine.length > 1) {
      elements.push({
        id: "base_line",
        type: "polyline",
        layerId: "stock",
        points: profile.baseLine,
        strokeColor: "rgba(255, 255, 255, 0.2)",
        lineDash: [2, 2],
        lineWidth: 1.0,
      });
    }

    return elements;
  }
}
