import {
  type BoundingBox2D,
  type GeometryElement,
  type Point2D,
  type SnapResult,
  type ToolheadConfig,
  type ToolpathSegment,
  type Unit,
} from "./types";
import { GeomMath, Vec2 } from "./math";
import { LayerManager } from "./layers";
import { InteractionManager } from "./interaction";
import { PlaybackEngine } from "./playback";
import { ToolheadRenderer } from "./toolheads";
import { CADTooltipRenderer } from "./tooltip";
import { DARK_CAD_THEME, type PlotterTheme } from "./theme";

export interface PlotterOptions {
  unit?: Unit;
  theme?: PlotterTheme;
  gridEnabled?: boolean;
  axesEnabled?: boolean;
  rulerEnabled?: boolean;
  toolhead?: ToolheadConfig;
}

export type PlotterEventListener<T = any> = (data: T) => void;

export class GrimoirePlotter2D {
  public canvas: HTMLCanvasElement;
  public ctx: CanvasRenderingContext2D;

  public unit: Unit = "mm";
  public scale = 4.0;
  public offsetX = 100;
  public offsetY = 100;
  public width = 800;
  public height = 600;

  public theme: PlotterTheme = DARK_CAD_THEME;
  public layerManager: LayerManager;
  public interactionManager: InteractionManager;
  public playbackEngine: PlaybackEngine;

  public elements: GeometryElement[] = [];
  public toolpathSegments: ToolpathSegment[] = [];
  public toolheadConfig: ToolheadConfig;

  public isGridVisible = true;
  public isAxesVisible = true;
  public isRulerVisible = true;

  public mouseWorldPos: Point2D | null = null;
  public mouseScreenPos: Point2D | null = null;
  public activeSnap: SnapResult | null = null;
  public hoveredElement: GeometryElement | null = null;

  private isDraggingViewport = false;
  private isDraggingElements = false;
  private dragStartScreen: Point2D = { x: 0, y: 0 };
  private dragStartWorld: Point2D = { x: 0, y: 0 };

  private eventListeners: Map<string, Set<PlotterEventListener>> = new Map();

  constructor(canvas: HTMLCanvasElement, options: PlotterOptions = {}) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not acquire Canvas 2D context");
    this.ctx = ctx;

    this.unit = options.unit || "mm";
    this.theme = options.theme || DARK_CAD_THEME;
    this.isGridVisible = options.gridEnabled !== undefined ? options.gridEnabled : true;
    this.isAxesVisible = options.axesEnabled !== undefined ? options.axesEnabled : true;
    this.isRulerVisible = options.rulerEnabled !== undefined ? options.rulerEnabled : true;

    this.toolheadConfig = options.toolhead || {
      type: "dragknife",
      bladeOffset: 1.588,
      toleranceAngleDeg: 20,
      swivelLiftHeight: null,
    };

    this.layerManager = new LayerManager();
    this.interactionManager = new InteractionManager();
    this.playbackEngine = new PlaybackEngine();

    this.bindEvents();
  }

  public resize(width: number, height: number) {
    const dpr = window.devicePixelRatio || 1;
    this.width = width;
    this.height = height;

    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.resetTransform();
    this.ctx.scale(dpr, dpr);
    this.render();
  }

  public setTheme(theme: PlotterTheme) {
    this.theme = theme;
    this.render();
  }

  public setUnit(unit: Unit) {
    this.unit = unit;
    this.render();
  }

  public setToolhead(config: ToolheadConfig) {
    this.toolheadConfig = config;
    this.render();
  }

  public loadGeometry(elements: GeometryElement[], autoFit = true) {
    this.elements = elements;
    if (autoFit) this.fitView();
    else this.render();
  }

  public loadToolpath(segments: ToolpathSegment[], autoFit = true) {
    this.toolpathSegments = segments;
    this.playbackEngine.setToolpath(segments);
    if (autoFit) this.fitView();
    else this.render();
  }

  public toScreen(p: Point2D): { sx: number; sy: number } {
    return {
      sx: this.offsetX + p.x * this.scale,
      sy: this.offsetY - p.y * this.scale,
    };
  }

  public toWorld(sx: number, sy: number): Point2D {
    return {
      x: (sx - this.offsetX) / this.scale,
      y: -(sy - this.offsetY) / this.scale,
    };
  }

  public fitView(paddingPx = 60) {
    let bbox: BoundingBox2D;

    if (this.toolpathSegments.length > 0) {
      bbox = GeomMath.computeToolpathBoundingBox(this.toolpathSegments);
    } else if (this.elements.length > 0) {
      bbox = GeomMath.computeBoundingBox(this.elements);
    } else {
      bbox = { minX: 0, minY: 0, maxX: 100, maxY: 100, width: 100, height: 100 };
    }

    const scaleX = (this.width - paddingPx * 2) / bbox.width;
    const scaleY = (this.height - paddingPx * 2) / bbox.height;
    this.scale = Math.max(0.05, Math.min(scaleX, scaleY, 500.0));

    const midX = (bbox.minX + bbox.maxX) / 2;
    const midY = (bbox.minY + bbox.maxY) / 2;

    this.offsetX = this.width / 2 - midX * this.scale;
    this.offsetY = this.height / 2 + midY * this.scale;
    this.render();
  }

  public zoomAt(screenX: number, screenY: number, factor: number) {
    const minScale = 0.05;
    const maxScale = 5000;
    const targetScale = Math.max(minScale, Math.min(maxScale, this.scale * factor));
    const actualFactor = targetScale / this.scale;

    this.offsetX = screenX - (screenX - this.offsetX) * actualFactor;
    this.offsetY = screenY + (this.offsetY - screenY) * actualFactor;
    this.scale = targetScale;
    this.render();
  }

  public startPlayback() {
    this.playbackEngine.play((telemetry) => {
      this.emit("telemetry", telemetry);
      this.render();
    }, this.toolheadConfig);
  }

  public pausePlayback() {
    this.playbackEngine.pause();
    this.render();
  }

  public scrubTo(progress: number) {
    this.playbackEngine.scrubTo(progress);
    const telemetry = this.playbackEngine.getTelemetryAt(progress, this.toolheadConfig);
    this.emit("telemetry", telemetry);
    this.render();
  }

  public on(event: string, listener: PlotterEventListener) {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, new Set());
    }
    this.eventListeners.get(event)?.add(listener);
  }

  public off(event: string, listener: PlotterEventListener) {
    this.eventListeners.get(event)?.delete(listener);
  }

  private emit(event: string, data: any) {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      for (const fn of listeners) fn(data);
    }
  }

  private bindEvents() {
    this.canvas.addEventListener("mousedown", (e) => this.handleMouseDown(e));
    window.addEventListener("mousemove", (e) => this.handleMouseMove(e));
    window.addEventListener("mouseup", (e) => this.handleMouseUp(e));
    this.canvas.addEventListener("wheel", (e) => this.handleWheel(e), { passive: false });
  }

  private handleMouseDown(e: MouseEvent) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const world = this.toWorld(sx, sy);

    if (e.button === 0) {
      if (
        this.interactionManager.mode === "move" &&
        this.interactionManager.selectedElementIds.size > 0
      ) {
        this.isDraggingElements = true;
        this.dragStartWorld = world;
        this.dragStartScreen = { x: sx, y: sy };
      } else {
        const hit = this.interactionManager.hitTest(world, this.elements, 14 / this.scale);
        if (hit) {
          this.interactionManager.select(hit.element.id, e.shiftKey);
          this.emit("select", { element: hit.element, multiSelect: e.shiftKey });
          this.isDraggingElements = true;
          this.dragStartWorld = world;
        } else if (!e.shiftKey) {
          this.interactionManager.clearSelection();
          this.emit("select", null);
          this.isDraggingViewport = true;
          this.dragStartScreen = { x: sx - this.offsetX, y: sy - this.offsetY };
        }
      }
    } else if (e.button === 1 || e.button === 2) {
      this.isDraggingViewport = true;
      this.dragStartScreen = { x: sx - this.offsetX, y: sy - this.offsetY };
    }
    this.render();
  }

  private handleMouseMove(e: MouseEvent) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const world = this.toWorld(sx, sy);
    this.mouseWorldPos = world;
    this.mouseScreenPos = { x: sx, y: sy };

    if (this.isDraggingViewport) {
      this.offsetX = sx - this.dragStartScreen.x;
      this.offsetY = sy - this.dragStartScreen.y;
      this.render();
      return;
    }

    if (this.isDraggingElements && this.interactionManager.selectedElementIds.size > 0) {
      const delta = Vec2.sub(world, this.dragStartWorld);
      this.elements = this.interactionManager.translateElements(this.elements, delta);
      this.dragStartWorld = world;
      this.emit("transform", { delta, elements: this.elements });
      this.render();
      return;
    }

    // Hover hit test
    const hit = this.interactionManager.hitTest(world, this.elements, 14 / this.scale);
    this.hoveredElement = hit ? hit.element : null;

    // Snapping detection
    const snap = this.interactionManager.findSnap(
      world,
      this.elements,
      this.interactionManager.snapRadiusPx / this.scale,
    );
    this.activeSnap = snap;

    this.emit("hover", { screenPos: { x: sx, y: sy }, worldPos: world, snap, hovered: this.hoveredElement });
    this.render();
  }

  private handleMouseUp(_e: MouseEvent) {
    this.isDraggingViewport = false;
    this.isDraggingElements = false;
  }

  private handleWheel(e: WheelEvent) {
    e.preventDefault();
    const rect = this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    const zoomFactor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    this.zoomAt(sx, sy, zoomFactor);
  }

  public render() {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    ctx.clearRect(0, 0, w, h);

    // 1. Background
    ctx.fillStyle = this.theme.background;
    ctx.fillRect(0, 0, w, h);

    // 2. Grid Layer
    if (this.isGridVisible && this.layerManager.isVisible("grid")) {
      this.drawGrid();
    }

    // 3. Coordinate Origin Axes
    if (this.isAxesVisible) {
      this.drawAxes();
    }

    // 4. Toolpath Segments (Rapids, Feeds, Arcs, Swivels)
    this.drawToolpath();

    // 5. Geometry Elements
    this.drawGeometryElements();

    // 6. Hover Halo & Selection Highlight
    this.drawHoverHalo();

    // 7. Active Toolhead Cutter
    if (this.layerManager.isVisible("toolhead")) {
      const telemetry = this.playbackEngine.getTelemetryAt(
        this.playbackEngine.progress,
        this.toolheadConfig,
      );
      ToolheadRenderer.render(
        ctx,
        this.toolheadConfig,
        telemetry,
        (p) => this.toScreen(p),
        this.scale,
      );
    }

    // 8. Snap Indicator
    if (this.activeSnap) {
      this.drawSnapMarker(this.activeSnap);
    }

    // 9. Physical Scale Ruler
    if (this.isRulerVisible) {
      this.drawScaleRuler();
    }

    // 10. Hover Tooltip
    if (this.hoveredElement && this.mouseScreenPos) {
      this.drawHoverTooltip(this.hoveredElement, this.mouseScreenPos);
    }
  }

  private drawHoverHalo() {
    if (!this.hoveredElement) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = this.theme.hoverHalo;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (this.hoveredElement.type === "point") {
      const p = this.toScreen(this.hoveredElement.point);
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, 12, 0, Math.PI * 2);
      ctx.stroke();
    } else if (this.hoveredElement.type === "line") {
      const p1 = this.toScreen(this.hoveredElement.start);
      const p2 = this.toScreen(this.hoveredElement.end);
      ctx.beginPath();
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
      ctx.stroke();
    } else if (this.hoveredElement.type === "polyline" || this.hoveredElement.type === "polygon") {
      if (this.hoveredElement.points.length > 1) {
        const firstPt = this.hoveredElement.points[0];
        if (firstPt) {
          const p0 = this.toScreen(firstPt);
          ctx.beginPath();
          ctx.moveTo(p0.sx, p0.sy);
          for (let i = 1; i < this.hoveredElement.points.length; i++) {
            const pt = this.hoveredElement.points[i];
            if (pt) {
              const pi = this.toScreen(pt);
              ctx.lineTo(pi.sx, pi.sy);
            }
          }
          if (this.hoveredElement.type === "polygon" || this.hoveredElement.isClosed) ctx.closePath();
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  private drawHoverTooltip(element: GeometryElement, mousePos: Point2D) {
    CADTooltipRenderer.render(this.ctx, this.width, this.height, {
      anchorX: mousePos.x,
      anchorY: mousePos.y,
      headerTitle: `${element.type.toUpperCase()} ELEMENT`,
      headerColor: this.theme.selectionStroke,
      detailLines: [
        `ID: ${element.id}`,
        `Layer: ${element.layerId}`,
      ],
      footerTip: "Click to select, drag to translate (in move mode).",
    });
  }

  private drawAxes() {
    const ctx = this.ctx;
    const origin = this.toScreen({ x: 0, y: 0 });

    ctx.save();
    ctx.lineWidth = 1.0;
    ctx.strokeStyle = this.theme.axes;

    ctx.beginPath();
    ctx.moveTo(origin.sx, 0);
    ctx.lineTo(origin.sx, this.height);
    ctx.moveTo(0, origin.sy);
    ctx.lineTo(this.width, origin.sy);
    ctx.stroke();

    ctx.strokeStyle = this.theme.selectionStroke;
    ctx.fillStyle = this.theme.selectionFill;
    ctx.beginPath();
    ctx.arc(origin.sx, origin.sy, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.font = "9px ui-monospace, 'Fira Code', Menlo, monospace";
    ctx.fillStyle = this.theme.selectionStroke;
    ctx.fillText("(0,0)", origin.sx + 6, origin.sy - 6);
    ctx.restore();
  }

  private drawGrid() {
    const ctx = this.ctx;
    const isMetric = this.unit === "mm";

    const candidateSteps = isMetric
      ? [0.1, 0.5, 1, 5, 10, 20, 50, 100, 250, 500]
      : [0.005, 0.01, 0.05, 0.1, 0.25, 0.5, 1.0, 2.0, 5.0, 10.0, 25.0];

    const minPixelSpacing = 65;
    let step: number = candidateSteps[candidateSteps.length - 1] ?? 10;
    for (const c of candidateSteps) {
      if (c * this.scale >= minPixelSpacing) {
        step = c;
        break;
      }
    }
    this.interactionManager.gridSpacing = step;

    const topLeft = this.toWorld(0, 0);
    const bottomRight = this.toWorld(this.width, this.height);

    const startX = Math.floor(topLeft.x / step) * step;
    const endX = Math.ceil(bottomRight.x / step) * step;
    const startY = Math.floor(bottomRight.y / step) * step;
    const endY = Math.ceil(topLeft.y / step) * step;

    ctx.save();
    ctx.lineWidth = 0.5;
    ctx.strokeStyle = this.theme.gridMinor;

    ctx.beginPath();
    for (let x = startX; x <= endX; x += step) {
      const sx = this.toScreen({ x, y: 0 }).sx;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, this.height);
    }
    for (let y = startY; y <= endY; y += step) {
      const sy = this.toScreen({ x: 0, y }).sy;
      ctx.moveTo(0, sy);
      ctx.lineTo(this.width, sy);
    }
    ctx.stroke();

    ctx.font = "9px ui-monospace, 'Fira Code', Menlo, monospace";
    ctx.fillStyle = this.theme.textSecondary;

    for (let x = startX; x <= endX; x += step) {
      const sx = this.toScreen({ x, y: 0 }).sx;
      if (sx > 40 && sx < this.width - 40) {
        ctx.fillText(x.toFixed(isMetric ? 0 : 2), sx + 2, this.height - 8);
      }
    }
    for (let y = startY; y <= endY; y += step) {
      const sy = this.toScreen({ x: 0, y }).sy;
      if (sy > 40 && sy < this.height - 40) {
        ctx.fillText(y.toFixed(isMetric ? 0 : 2), 8, sy - 2);
      }
    }

    ctx.restore();
  }

  private drawToolpath() {
    if (this.toolpathSegments.length === 0) return;
    const ctx = this.ctx;

    ctx.save();
    for (const seg of this.toolpathSegments) {
      const s = this.toScreen(seg.start);
      const e = this.toScreen(seg.end);

      ctx.beginPath();
      if (seg.motionType === "rapid") {
        if (!this.layerManager.isVisible("rapids")) continue;
        ctx.strokeStyle = this.theme.rapidMove;
        ctx.lineWidth = 1.0;
        ctx.setLineDash([4, 4]);
        ctx.moveTo(s.sx, s.sy);
        ctx.lineTo(e.sx, e.sy);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (seg.motionType === "swivel_cw" || seg.motionType === "swivel_ccw") {
        if (!this.layerManager.isVisible("swivels")) continue;
        ctx.strokeStyle = this.theme.swivelArc;
        ctx.lineWidth = 2.2;
        if (seg.center && seg.radius) {
          const c = this.toScreen(seg.center);
          const rPx = seg.radius * this.scale;
          const a1 = -Math.atan2(seg.start.y - seg.center.y, seg.start.x - seg.center.x);
          const a2 = -Math.atan2(seg.end.y - seg.center.y, seg.end.x - seg.center.x);
          ctx.arc(c.sx, c.sy, rPx, a1, a2, seg.motionType === "swivel_ccw");
        } else {
          ctx.moveTo(s.sx, s.sy);
          ctx.lineTo(e.sx, e.sy);
        }
        ctx.stroke();
      } else {
        if (!this.layerManager.isVisible("target_contours")) continue;
        ctx.strokeStyle = this.theme.targetCut;
        ctx.lineWidth = 2.2;
        ctx.moveTo(s.sx, s.sy);
        ctx.lineTo(e.sx, e.sy);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawGeometryElements() {
    const ctx = this.ctx;

    for (const el of this.elements) {
      if (el.visible === false) continue;
      const isSelected = this.interactionManager.isSelected(el.id);

      ctx.save();
      ctx.strokeStyle = isSelected ? this.theme.selectionStroke : el.strokeColor || this.theme.textPrimary;
      ctx.lineWidth = isSelected ? (el.lineWidth || 1.5) + 1.2 : el.lineWidth || 1.5;
      if (el.lineDash) ctx.setLineDash(el.lineDash);

      switch (el.type) {
        case "point": {
          const pt = this.toScreen(el.point);
          ctx.fillStyle = el.fillColor || el.strokeColor || this.theme.textPrimary;
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, (el.radius || 3) * (isSelected ? 1.4 : 1), 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          break;
        }

        case "line": {
          const p1 = this.toScreen(el.start);
          const p2 = this.toScreen(el.end);
          ctx.beginPath();
          ctx.moveTo(p1.sx, p1.sy);
          ctx.lineTo(p2.sx, p2.sy);
          ctx.stroke();
          break;
        }

        case "polyline":
        case "polygon": {
          if (el.points.length < 2) break;
          const firstPoint = el.points[0];
          if (!firstPoint) break;
          const p0 = this.toScreen(firstPoint);
          ctx.beginPath();
          ctx.moveTo(p0.sx, p0.sy);
          for (let i = 1; i < el.points.length; i++) {
            const currentPoint = el.points[i];
            if (currentPoint) {
              const pi = this.toScreen(currentPoint);
              ctx.lineTo(pi.sx, pi.sy);
            }
          }
          if (el.type === "polygon" || el.isClosed) ctx.closePath();
          if (el.fillColor) {
            ctx.fillStyle = el.fillColor;
            ctx.fill();
          }
          ctx.stroke();
          break;
        }

        case "circle": {
          const c = this.toScreen(el.center);
          const rPx = el.radius * this.scale;
          ctx.beginPath();
          ctx.arc(c.sx, c.sy, rPx, 0, Math.PI * 2);
          if (el.fillColor) {
            ctx.fillStyle = el.fillColor;
            ctx.fill();
          }
          ctx.stroke();
          break;
        }
      }
      ctx.restore();
    }
  }

  private drawSnapMarker(snap: SnapResult) {
    const ctx = this.ctx;
    const pt = this.toScreen(snap.point);

    ctx.save();
    ctx.strokeStyle = this.theme.snapMarker;
    ctx.lineWidth = 1.8;

    if (snap.snapType === "vertex") {
      ctx.strokeRect(pt.sx - 5, pt.sy - 5, 10, 10);
    } else if (snap.snapType === "midpoint") {
      ctx.beginPath();
      ctx.moveTo(pt.sx, pt.sy - 6);
      ctx.lineTo(pt.sx + 5, pt.sy + 4);
      ctx.lineTo(pt.sx - 5, pt.sy + 4);
      ctx.closePath();
      ctx.stroke();
    } else if (snap.snapType === "grid" || snap.snapType === "origin") {
      ctx.beginPath();
      ctx.arc(pt.sx, pt.sy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawScaleRuler() {
    const ctx = this.ctx;
    const isMetric = this.unit === "mm";

    const candidateRulers = isMetric
      ? [1, 2, 5, 10, 20, 50, 100, 250, 500]
      : [0.05, 0.1, 0.25, 0.5, 1.0, 2.0, 5.0, 10.0];

    const targetPx = 90;
    let rulerVal: number = candidateRulers[0] ?? 10;
    for (const r of candidateRulers) {
      if (r * this.scale >= targetPx) {
        rulerVal = r;
        break;
      }
    }
    const rulerPx = rulerVal * this.scale;
    const startX = 20;
    const startY = this.height - 24;

    ctx.save();
    ctx.lineWidth = 2.0;
    ctx.strokeStyle = this.theme.scaleRuler;
    ctx.beginPath();
    ctx.moveTo(startX, startY - 4);
    ctx.lineTo(startX, startY);
    ctx.lineTo(startX + rulerPx, startY);
    ctx.lineTo(startX + rulerPx, startY - 4);
    ctx.stroke();

    ctx.font = "bold 10px ui-monospace, 'Fira Code', Menlo, monospace";
    ctx.fillStyle = this.theme.scaleRuler;
    ctx.fillText(`${rulerVal} ${this.unit}`, startX + 4, startY - 6);
    ctx.restore();
  }
}
