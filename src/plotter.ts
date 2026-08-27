import { CADTooltipRenderer } from "./tooltip";
import { GeomMath } from "./math";
import { InteractionManager } from "./interaction";
import { LayerManager } from "./layers";
import { PlaybackEngine } from "./playback";
import { DARK_CAD_THEME, type PlotterTheme } from "./theme";
import { ToolheadRenderer } from "./toolheads";
import type {
  BoundingBox2D,
  GeometryElement,
  PlotterInteractionMode,
  Point2D,
  SheetConfig,
  SnapResult,
  ToolheadConfig,
  ToolpathSegment,
  Unit,
} from "./types";

export interface PlotterOptions {
  theme?: PlotterTheme;
  unit?: Unit;
  toolhead?: ToolheadConfig;
  showGrid?: boolean;
  showAxes?: boolean;
  showScaleRuler?: boolean;
}

export type PlotterEventListener = (payload: any) => void;

export class GrimoirePlotter2D {
  public canvas: HTMLCanvasElement;
  public ctx: CanvasRenderingContext2D;

  public width = 800;
  public height = 600;

  public offsetX = 400;
  public offsetY = 300;
  public scale = 1.0;

  public theme: PlotterTheme = DARK_CAD_THEME;
  public unit: Unit = "mm";
  public toolheadConfig: ToolheadConfig;
  public sheetConfig: SheetConfig | null = null;

  public isGridVisible = true;
  public isAxesVisible = true;
  public isScaleRulerVisible = true;

  public elements: GeometryElement[] = [];
  public toolpathSegments: ToolpathSegment[] = [];
  public mouseWorldPos: Point2D = { x: 0, y: 0 };

  public layerManager: LayerManager;
  public interactionManager: InteractionManager;
  public playbackEngine: PlaybackEngine;

  private isDragging = false;
  private hasDragged = false;
  private activeDragHit: GeometryElement | null = null;
  private dragStartX = 0;
  private dragStartY = 0;
  private currentSnap: SnapResult | null = null;
  private hoveredElement: GeometryElement | null = null;
  private mouseScreenPos: Point2D = { x: 0, y: 0 };

  private eventListeners: Map<string, PlotterEventListener[]> = new Map();

  constructor(canvas: HTMLCanvasElement, options?: PlotterOptions) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Unable to obtain 2D rendering context.");
    this.ctx = ctx;

    if (options?.theme) this.theme = options.theme;
    if (options?.unit) this.unit = options.unit;
    if (options?.showGrid !== undefined) this.isGridVisible = options.showGrid;
    if (options?.showAxes !== undefined) this.isAxesVisible = options.showAxes;
    if (options?.showScaleRuler !== undefined)
      this.isScaleRulerVisible = options.showScaleRuler;

    this.toolheadConfig = options?.toolhead ?? {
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
    if (width <= 0 || height <= 0) return;
    const roundedW = Math.round(width);
    const roundedH = Math.round(height);

    if (
      Math.abs(this.width - roundedW) < 1 &&
      Math.abs(this.height - roundedH) < 1
    ) {
      return;
    }

    const oldWidth = this.width;
    const oldHeight = this.height;

    // Shift offset so the world point at current center stays invariant without zooming/rescaling
    if (oldWidth > 0 && oldHeight > 0) {
      this.offsetX += (roundedW - oldWidth) / 2;
      this.offsetY += (roundedH - oldHeight) / 2;
    }

    this.width = roundedW;
    this.height = roundedH;

    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(roundedW * dpr);
    this.canvas.height = Math.round(roundedH * dpr);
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

  public setSheetConfig(config: SheetConfig | null, autoFit = false) {
    this.sheetConfig = config;
    if (autoFit) this.fitView();
    else this.render();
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

    if (this.sheetConfig && this.sheetConfig.visible !== false) {
      let sMinX = 0;
      let sMinY = 0;
      let sMaxX = this.sheetConfig.width;
      let sMaxY = this.sheetConfig.height;

      if (this.sheetConfig.datumPosition === "center") {
        sMinX = -this.sheetConfig.width / 2;
        sMinY = -this.sheetConfig.height / 2;
        sMaxX = this.sheetConfig.width / 2;
        sMaxY = this.sheetConfig.height / 2;
      } else if (this.sheetConfig.datumPosition === "top-left") {
        sMinX = 0;
        sMinY = -this.sheetConfig.height;
        sMaxX = this.sheetConfig.width;
        sMaxY = 0;
      }

      if (this.toolpathSegments.length > 0 || this.elements.length > 0) {
        const combMinX = Math.min(bbox.minX, sMinX);
        const combMinY = Math.min(bbox.minY, sMinY);
        const combMaxX = Math.max(bbox.maxX, sMaxX);
        const combMaxY = Math.max(bbox.maxY, sMaxY);
        bbox = {
          minX: combMinX,
          minY: combMinY,
          maxX: combMaxX,
          maxY: combMaxY,
          width: Math.max(1, combMaxX - combMinX),
          height: Math.max(1, combMaxY - combMinY),
        };
      } else {
        bbox = {
          minX: sMinX,
          minY: sMinY,
          maxX: sMaxX,
          maxY: sMaxY,
          width: Math.max(1, this.sheetConfig.width),
          height: Math.max(1, this.sheetConfig.height),
        };
      }
    }

    const scaleX = (this.width - paddingPx * 2) / Math.max(1, bbox.width);
    const scaleY = (this.height - paddingPx * 2) / Math.max(1, bbox.height);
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
      this.eventListeners.set(event, []);
    }
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      listeners.push(listener);
    }
  }

  public off(event: string, listener: PlotterEventListener) {
    const list = this.eventListeners.get(event);
    if (list) {
      this.eventListeners.set(
        event,
        list.filter((l) => l !== listener),
      );
    }
  }

  private emit(event: string, payload: any) {
    const list = this.eventListeners.get(event);
    if (list) {
      for (const fn of list) fn(payload);
    }
  }

  public setInteractionMode(mode: PlotterInteractionMode) {
    this.interactionManager.mode = mode;
    this.render();
  }

  public render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // 1. Viewport Canvas Background
    ctx.fillStyle = this.theme.background;
    ctx.fillRect(0, 0, this.width, this.height);

    // 2. Workpiece Material Stock Sheet (Vectric Spark Sheet Preview)
    this.drawSheet();

    // 3. Engineering Grid
    if (this.isGridVisible) {
      this.drawGrid();
    }

    // 3. Coordinate Axes
    if (this.isAxesVisible) {
      this.drawAxes();
    }

    // 4. Geometry Elements
    this.drawGeometryElements();

    // 5. Toolpath Motion Lines (Cut, Spindle, Swivels, Rapids)
    this.drawToolpath();

    // 6. Interactive Hover Halos & Snap Markers
    if (this.hoveredElement) {
      this.drawHoverHalo(this.hoveredElement);
    }
    if (this.currentSnap) {
      this.drawSnapMarker(this.currentSnap);
    }

    // 7. Active Simulation Toolhead
    const liveTelemetry = this.playbackEngine.getTelemetryAt(
      this.playbackEngine.progress,
      this.toolheadConfig,
    );
    ToolheadRenderer.render(
      ctx,
      this.toolheadConfig,
      liveTelemetry,
      (p) => this.toScreen(p),
      this.scale,
    );

    // 8. Scale Reference Ruler
    if (this.isScaleRulerVisible) {
      this.drawScaleRuler();
    }

    // 9. CAD Telemetry Tooltip Popover
    if (this.hoveredElement) {
      this.drawHoverTooltip(this.hoveredElement, this.mouseScreenPos);
    }
  }

  private bindEvents() {
    const c = this.canvas;

    c.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const rect = c.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;

        // Normalize deltaMode (0: pixels, 1: lines, 2: pages)
        const rawDelta =
          e.deltaMode === 1
            ? e.deltaY * 16
            : e.deltaMode === 2
              ? e.deltaY * 400
              : e.deltaY;

        // Ignore tiny sub-pixel inertia jitter to prevent infinite zoom drift
        if (Math.abs(rawDelta) < 0.2) return;

        // Smooth exponential zoom clamped to prevent trackpad momentum runaway
        const delta = Math.max(-50, Math.min(50, rawDelta));
        const factor = Math.exp(-delta * 0.0015);
        this.zoomAt(sx, sy, factor);
      },
      { passive: false },
    );

    c.addEventListener("pointerdown", (e) => {
      const rect = c.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      this.isDragging = true;
      this.hasDragged = false;
      this.dragStartX = sx;
      this.dragStartY = sy;

      const worldPos = this.toWorld(sx, sy);
      const hit = this.interactionManager.hitTest(
        worldPos,
        this.elements,
        15 / this.scale,
      );

      this.activeDragHit = hit ? hit.element : null;
      c.style.cursor = "grabbing";
    });

    window.addEventListener("pointermove", (e) => {
      const rect = c.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      this.mouseScreenPos = { x: sx, y: sy };
      const worldPos = this.toWorld(sx, sy);
      this.mouseWorldPos = worldPos;

      if (this.isDragging) {
        const dx = sx - this.dragStartX;
        const dy = sy - this.dragStartY;

        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
          this.hasDragged = true;
        }

        if (
          this.interactionManager.mode === "move" &&
          this.interactionManager.selectedElementIds.size > 0 &&
          this.activeDragHit &&
          this.interactionManager.isSelected(this.activeDragHit.id)
        ) {
          const worldDelta: Point2D = {
            x: dx / this.scale,
            y: -dy / this.scale,
          };
          this.elements = this.interactionManager.translateElements(this.elements, worldDelta);
          this.emit("transform", { elements: this.elements });
        } else {
          // Pan viewport on left click, middle click, right click, or pan mode drag
          this.offsetX += dx;
          this.offsetY += dy;
        }

        this.dragStartX = sx;
        this.dragStartY = sy;
        this.render();
      } else {
        // Hover inspection
        const hit = this.interactionManager.hitTest(
          worldPos,
          this.elements,
          12 / this.scale,
        );
        this.hoveredElement = hit ? hit.element : null;

        // Snapping
        const snap = this.interactionManager.findSnap(
          worldPos,
          this.elements,
          15 / this.scale,
        );
        this.currentSnap = snap;

        this.emit("hover", {
          worldPos,
          screenPos: { x: sx, y: sy },
          hitElement: this.hoveredElement,
          snap,
        });

        this.render();
      }
    });

    window.addEventListener("pointerup", (e) => {
      if (!this.isDragging) return;
      this.isDragging = false;
      c.style.cursor = "crosshair";

      if (!this.hasDragged && e.button === 0) {
        // Simple click without drag -> select or clear selection
        if (this.activeDragHit && this.interactionManager.mode === "select") {
          this.interactionManager.select(this.activeDragHit.id, e.shiftKey);
          this.emit("selection", {
            selectedIds: Array.from(this.interactionManager.selectedElementIds),
            element: this.activeDragHit,
          });
        } else if (!this.activeDragHit && !e.shiftKey) {
          this.interactionManager.clearSelection();
          this.emit("selection", { selectedIds: [], element: null });
        }
      }

      this.activeDragHit = null;
      this.hasDragged = false;
      this.render();
    });
  }

  private drawHoverHalo(element: GeometryElement) {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = this.theme.hoverHalo;
    ctx.fillStyle = this.theme.selectionFill;
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (element.type === "point") {
      const p = this.toScreen(element.point);
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (element.type === "line") {
      const p1 = this.toScreen(element.start);
      const p2 = this.toScreen(element.end);
      ctx.beginPath();
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
      ctx.stroke();
    } else if (element.type === "polyline" || element.type === "polygon") {
      if (element.points.length > 1) {
        const firstPt = element.points[0];
        if (firstPt) {
          const p0 = this.toScreen(firstPt);
          ctx.beginPath();
          ctx.moveTo(p0.sx, p0.sy);
          for (let i = 1; i < element.points.length; i++) {
            const pt = element.points[i];
            if (pt) {
              const pi = this.toScreen(pt);
              ctx.lineTo(pi.sx, pi.sy);
            }
          }
          if (element.type === "polygon" || element.isClosed) ctx.closePath();
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  private drawHoverTooltip(element: GeometryElement, mousePos: Point2D) {
    let title = "Geometry Element";
    let desc = `Type: ${element.type}`;
    let color = this.theme.selectionStroke;

    if (element.layerId === "target_contours") {
      title = "Target Cut Shape";
      desc = "Your original part outline";
      color = this.theme.targetCut;
    } else if (element.layerId === "spindle_path") {
      title = "Spindle Path";
      desc = "Steering path the CNC head follows";
      color = this.theme.spindlePath;
    } else if (element.layerId === "swivels") {
      title = "Corner Swivel Arc";
      desc = "In-place blade turn at sharp corner";
      color = this.theme.swivelArc;
    } else if (element.layerId === "rapids") {
      title = "Rapid Move";
      desc = "Air travel between cuts";
      color = this.theme.rapidMove;
    }

    CADTooltipRenderer.render(this.ctx, this.width, this.height, {
      anchorX: mousePos.x,
      anchorY: mousePos.y,
      headerTitle: title,
      headerColor: color,
      detailLines: [desc],
    });
  }

  private drawSheet() {
    if (!this.sheetConfig || this.sheetConfig.visible === false) return;
    const ctx = this.ctx;
    const cfg = this.sheetConfig;
    const isMetric = this.unit === "mm";

    let minX = 0;
    let minY = 0;
    let maxX = cfg.width;
    let maxY = cfg.height;

    if (cfg.datumPosition === "center") {
      minX = -cfg.width / 2;
      minY = -cfg.height / 2;
      maxX = cfg.width / 2;
      maxY = cfg.height / 2;
    } else if (cfg.datumPosition === "top-left") {
      minX = 0;
      minY = -cfg.height;
      maxX = cfg.width;
      maxY = 0;
    } else if (cfg.datumPosition === "bottom-right") {
      minX = -cfg.width;
      minY = 0;
      maxX = 0;
      maxY = cfg.height;
    } else if (cfg.datumPosition === "top-right") {
      minX = -cfg.width;
      minY = -cfg.height;
      maxX = 0;
      maxY = 0;
    }

    const pTopLeft = this.toScreen({ x: minX, y: maxY });
    const pBottomRight = this.toScreen({ x: maxX, y: minY });
    const sheetW = pBottomRight.sx - pTopLeft.sx;
    const sheetH = pBottomRight.sy - pTopLeft.sy;

    ctx.save();

    // 1. Drop shadow
    ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
    ctx.shadowBlur = 20;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 4;

    // 2. White workpiece sheet fill
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(pTopLeft.sx, pTopLeft.sy, sheetW, sheetH);

    // Reset shadow
    ctx.shadowColor = "transparent";

    // 3. Subtle sheet perimeter border
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 1.0;
    ctx.strokeRect(pTopLeft.sx, pTopLeft.sy, sheetW, sheetH);

    // 4. Calibrated Left & Top Margin Rulers with Ticks (Vectric Spark Style)
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
    ctx.font = "10px ui-monospace, 'SF Mono', Menlo, monospace";

    const tickStep = isMetric ? (cfg.height > 1000 ? 100 : 50) : (cfg.height > 50 ? 8 : 4);
    const subTickStep = tickStep / 2;

    // Vertical Y Ticks along left edge
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let y = minY; y <= maxY + 0.01; y += subTickStep) {
      const sy = this.toScreen({ x: minX, y }).sy;
      const isMajor = Math.abs(Math.round(y / tickStep) * tickStep - y) < 0.001;
      const tickLen = isMajor ? 6 : 3;

      ctx.beginPath();
      ctx.moveTo(pTopLeft.sx - tickLen, sy);
      ctx.lineTo(pTopLeft.sx, sy);
      ctx.stroke();

      if (isMajor) {
        const valText = Math.round(y - minY).toString();
        ctx.fillText(valText, pTopLeft.sx - 8, sy);
      }
    }

    // Horizontal X Ticks along top edge
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    const xTickStep = isMetric ? (cfg.width > 500 ? 50 : 25) : (cfg.width > 20 ? 4 : 2);
    const xSubTick = xTickStep / 2;
    for (let x = minX; x <= maxX + 0.01; x += xSubTick) {
      const sx = this.toScreen({ x, y: maxY }).sx;
      const isMajor = Math.abs(Math.round(x / xTickStep) * xTickStep - x) < 0.001;
      const tickLen = isMajor ? 6 : 3;

      ctx.beginPath();
      ctx.moveTo(sx, pTopLeft.sy - tickLen);
      ctx.lineTo(sx, pTopLeft.sy);
      ctx.stroke();

      if (isMajor) {
        const valText = Math.round(x - minX).toString();
        ctx.fillText(valText, sx, pTopLeft.sy - 8);
      }
    }

    // 5. Origin Datum Marker (Blue target dot)
    const datumScreen = this.toScreen({ x: cfg.originX, y: cfg.originY });
    ctx.beginPath();
    ctx.arc(datumScreen.sx, datumScreen.sy, 6, 0, Math.PI * 2);
    ctx.fillStyle = "#2563eb";
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.restore();
  }

  private drawAxes() {
    const ctx = this.ctx;
    const origin = this.toScreen({ x: 0, y: 0 });

    ctx.save();
    // Hairline major origin crosshair lines
    ctx.lineWidth = 1.0;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";

    ctx.beginPath();
    ctx.moveTo(origin.sx, 0);
    ctx.lineTo(origin.sx, this.height);
    ctx.moveTo(0, origin.sy);
    ctx.lineTo(this.width, origin.sy);
    ctx.stroke();

    // Precision Dual-Axis Origin Indicator (X = Red, Y = Green)
    const armLen = 22;

    // X Axis Vector
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = "#f43f5e";
    ctx.beginPath();
    ctx.moveTo(origin.sx, origin.sy);
    ctx.lineTo(origin.sx + armLen, origin.sy);
    ctx.stroke();

    // Y Axis Vector
    ctx.strokeStyle = "#10b981";
    ctx.beginPath();
    ctx.moveTo(origin.sx, origin.sy);
    ctx.lineTo(origin.sx, origin.sy - armLen);
    ctx.stroke();

    // Origin Pivot Ring
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(origin.sx, origin.sy, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawGrid() {
    const ctx = this.ctx;
    const isMetric = this.unit === "mm";

    const candidateSteps = isMetric
      ? [0.1, 0.5, 1, 5, 10, 20, 50, 100, 250, 500]
      : [0.005, 0.01, 0.05, 0.1, 0.25, 0.5, 1.0, 2.0, 5.0, 10.0, 25.0];

    const minPixelSpacing = 70;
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

    // Grid Coordinates along margins
    ctx.font = "10px ui-monospace, 'SF Mono', Menlo, Monaco, monospace";
    ctx.fillStyle = "rgba(148, 163, 184, 0.65)";

    for (let x = startX; x <= endX; x += step) {
      const sx = this.toScreen({ x, y: 0 }).sx;
      if (sx > 50 && sx < this.width - 50) {
        ctx.fillText(x.toFixed(isMetric ? 0 : 2), sx + 3, this.height - 8);
      }
    }
    for (let y = startY; y <= endY; y += step) {
      const sy = this.toScreen({ x: 0, y }).sy;
      if (sy > 30 && sy < this.height - 30) {
        ctx.fillText(y.toFixed(isMetric ? 0 : 2), 10, sy - 3);
      }
    }

    ctx.restore();
  }

  private drawToolpath() {
    if (this.toolpathSegments.length === 0) return;
    const ctx = this.ctx;

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (const seg of this.toolpathSegments) {
      const isVisible = this.layerManager.isVisible(seg.layerId || "spindle_path");
      if (!isVisible) continue;

      const s = this.toScreen(seg.start);
      const e = this.toScreen(seg.end);

      ctx.beginPath();
      if (seg.motionType === "rapid") {
        ctx.strokeStyle = this.theme.rapidMove;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 4]);
        ctx.moveTo(s.sx, s.sy);
        ctx.lineTo(e.sx, e.sy);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (seg.motionType === "swivel_cw" || seg.motionType === "swivel_ccw") {
        ctx.strokeStyle = this.theme.swivelArc;
        ctx.lineWidth = 2.4;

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

        // Swivel arc entry/exit key dots
        ctx.fillStyle = this.theme.swivelArc;
        ctx.beginPath();
        ctx.arc(s.sx, s.sy, 2.2, 0, Math.PI * 2);
        ctx.arc(e.sx, e.sy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const isTargetLayer = seg.layerId === "target_contours";
        ctx.strokeStyle = isTargetLayer ? this.theme.targetCut : this.theme.spindlePath;
        ctx.lineWidth = 2.0;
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
      const isVisible = this.layerManager.isVisible(el.layerId);
      if (!isVisible) continue;

      const isSelected = this.interactionManager.isSelected(el.id);

      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = isSelected
        ? this.theme.selectionStroke
        : el.strokeColor || (el.layerId === "target_contours" ? this.theme.targetCut : this.theme.textPrimary);
      ctx.lineWidth = isSelected ? (el.lineWidth || 1.8) + 1.2 : el.lineWidth || 1.8;
      if (el.lineDash) ctx.setLineDash(el.lineDash);

      switch (el.type) {
        case "point": {
          const pt = this.toScreen(el.point);
          ctx.fillStyle = el.fillColor || el.strokeColor || this.theme.targetCut;
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, (el.radius || 2.5) * (isSelected ? 1.4 : 1), 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "rgba(0, 0, 0, 0.4)";
          ctx.lineWidth = 1.0;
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
      ctx.arc(pt.sx, pt.sy, 4, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(56, 189, 248, 0.4)";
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
    const startX = 18;
    const startY = this.height - 22;

    ctx.save();
    // Frosted glass background pill
    const pillW = rulerPx + 20;
    const pillH = 22;
    ctx.fillStyle = "rgba(11, 14, 20, 0.85)";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.roundRect(startX - 8, startY - 14, pillW, pillH, 4);
    ctx.fill();
    ctx.stroke();

    // Precision Scale Bracket
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(startX, startY - 3);
    ctx.lineTo(startX, startY);
    ctx.lineTo(startX + rulerPx, startY);
    ctx.lineTo(startX + rulerPx, startY - 3);
    ctx.stroke();

    // Scale Text
    ctx.font = "10px ui-monospace, 'SF Mono', Menlo, Monaco, monospace";
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.fillText(`${rulerVal} ${this.unit}`, startX + rulerPx / 2, startY - 4);

    ctx.restore();
  }
}
