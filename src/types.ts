export type Unit = "mm" | "in";

export interface Point2D {
  x: number;
  y: number;
}

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export interface BoundingBox2D {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export type SheetDatumPosition =
  | "bottom-left"
  | "top-left"
  | "center"
  | "bottom-right"
  | "top-right";

export type ZZeroPosition = "surface" | "bed";

export interface LayerVisibility {
  target?: boolean;
  spindle?: boolean;
  swivels?: boolean;
  rapids?: boolean;
  grid?: boolean;
}

export interface DragKnifeDataset {
  targetContours?: Array<{ id: string | number; vertices: Point3D[]; is_closed: boolean; cut_depth?: number }>;
  spindleContours?: Array<{ id: string | number; vertices: Point3D[]; is_closed: boolean; cut_depth?: number }>;
  swivelArcs?: Array<{ center: Point2D; start: Point2D; end: Point2D; radius: number; angle_deg: number; direction: string }>;
  sheetConfig?: SheetConfig | null;
  autoFit?: boolean;
}

export interface SheetConfig {
  width: number; // Width (X)
  height: number; // Length (Y)
  thickness: number; // Thickness (Z)
  originX: number;
  originY: number;
  datumPosition: SheetDatumPosition;
  zZero: ZZeroPosition;
  clearanceGap: number;
  plungeGap: number;
  homeX: number;
  homeY: number;
  homeZ: number;
  visible?: boolean;
}

export type ToolheadType = "dragknife" | "endmill" | "laser" | "pen";

export interface DragKnifeToolheadConfig {
  type: "dragknife";
  bladeOffset: number; // e.g. 1.588 mm (Donek D2)
  toleranceAngleDeg: number;
  swivelLiftHeight: number | null;
  bladeColor?: string;
  spindleColor?: string;
}

export interface EndmillToolheadConfig {
  type: "endmill";
  diameter: number; // e.g. 6.35 mm (1/4")
  fluteCount?: number;
  color?: string;
}

export interface LaserToolheadConfig {
  type: "laser";
  spotSize: number; // e.g. 0.1 mm
  color?: string;
  beamGlow?: boolean;
}

export interface PenToolheadConfig {
  type: "pen";
  tipWidth: number; // e.g. 0.5 mm
  color?: string;
}

export type ToolheadConfig =
  | DragKnifeToolheadConfig
  | EndmillToolheadConfig
  | LaserToolheadConfig
  | PenToolheadConfig;

export type ToolpathMotionType =
  | "rapid"
  | "linear"
  | "arc_cw"
  | "arc_ccw"
  | "swivel_cw"
  | "swivel_ccw"
  | "plunge"
  | "retract";

export interface ToolpathSegment {
  id: string;
  motionType: ToolpathMotionType;
  start: Point3D;
  end: Point3D;
  center?: Point2D;
  radius?: number;
  feedrate?: number;
  turnAngleDeg?: number;
  layerId?: string;
  isCut: boolean;
}

export type GeometryElementType =
  | "point"
  | "line"
  | "polyline"
  | "polygon"
  | "circle"
  | "arc"
  | "bezier"
  | "dimension";

export interface BaseGeometryElement {
  id: string;
  type: GeometryElementType;
  layerId: string;
  selected?: boolean;
  locked?: boolean;
  visible?: boolean;
  strokeColor?: string;
  fillColor?: string;
  lineWidth?: number;
  lineDash?: number[];
}

export interface PointElement extends BaseGeometryElement {
  type: "point";
  point: Point2D;
  radius?: number;
}

export interface LineElement extends BaseGeometryElement {
  type: "line";
  start: Point2D;
  end: Point2D;
}

export interface PolylineElement extends BaseGeometryElement {
  type: "polyline";
  points: Point2D[];
  isClosed?: boolean;
}

export interface PolygonElement extends BaseGeometryElement {
  type: "polygon";
  points: Point2D[];
}

export interface CircleElement extends BaseGeometryElement {
  type: "circle";
  center: Point2D;
  radius: number;
}

export interface ArcElement extends BaseGeometryElement {
  type: "arc";
  center: Point2D;
  radius: number;
  startAngleRad: number;
  endAngleRad: number;
  isCounterClockwise: boolean;
}

export interface BezierElement extends BaseGeometryElement {
  type: "bezier";
  start: Point2D;
  control1: Point2D;
  control2?: Point2D;
  end: Point2D;
}

export interface DimensionElement extends BaseGeometryElement {
  type: "dimension";
  start: Point2D;
  end: Point2D;
  offset: number;
  label?: string;
}

export type GeometryElement =
  | PointElement
  | LineElement
  | PolylineElement
  | PolygonElement
  | CircleElement
  | ArcElement
  | BezierElement
  | DimensionElement;

export interface PlotterLayer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  color: string;
  lineWidth: number;
  lineDash?: number[];
  opacity: number;
  zIndex: number;
}

export type SnapType = "grid" | "vertex" | "midpoint" | "center" | "origin" | "axis";

export interface SnapResult {
  point: Point2D;
  snapType: SnapType;
  targetElementId?: string;
  distance: number;
}

export interface LiveMotionTelemetry {
  progress: number;
  timeElapsedSec: number;
  totalTimeSec: number;
  spindlePosition: Point3D;
  cutterTipPosition: Point3D;
  headingAngleRad: number;
  headingAngleDeg: number;
  activeMotionType: ToolpathMotionType;
  feedrate: number;
  isCutting: boolean;
  isSwiveling: boolean;
  isRapid: boolean;
  segmentIndex: number;
  totalSegments: number;
  distanceTraveled: number;
  totalDistance: number;
}

export type PlotterInteractionMode = "select" | "pan" | "move" | "node_edit" | "measure";
