import { CADTooltipRenderer } from "./tooltip";
import { GeomMath } from "./math";
import { InteractionManager } from "./interaction";
import { LayerManager } from "./layers";
import { PlaybackEngine } from "./playback";
import { DARK_CAD_THEME, type PlotterTheme } from "./theme";
import { ToolheadRenderer } from "./toolheads";
import type {
  BoundingBox2D,
  DragKnifeDataset,
  GeometryElement,
  LayerVisibility,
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

  private currentSnap: SnapResult | null = null;
  private hoveredElement: GeometryElement | null = null;
  private mouseScreenPos: Point2D = { x: 0, y: 0 };

  private rafId: number | null = null;
  private eventListeners: Map<string, PlotterEventListener[]> = new Map();
  private cleanupFns: Array<() => void> = [];
  public onCursorMove?: (worldPos: Point2D) => void;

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

  public requestRender() {
    if (this.rafId !== null) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.render();
    });
  }

  public resize(width: number, height: number) {
    if (width <= 0 || height <= 0) return;
    const roundedW = Math.round(width);
    const roundedH = Math.round(height);

    if (this.width === roundedW && this.height === roundedH) {
      return;
    }

    // Preserve world coordinate at center of viewport
    const worldCenter = this.toWorld(this.width / 2, this.height / 2);

    this.width = roundedW;
    this.height = roundedH;

    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(roundedW * dpr);
    this.canvas.height = Math.round(roundedH * dpr);
    this.ctx.resetTransform();
    this.ctx.scale(dpr, dpr);

    // Re-align screen center to the exact same world coordinate
    this.offsetX = this.width / 2 - worldCenter.x * this.scale;
    this.offsetY = this.height / 2 + worldCenter.y * this.scale;

    this.requestRender();
  }

  public setTheme(theme: PlotterTheme) {
    this.theme = theme;
    this.requestRender();
  }

  public setUnit(unit: Unit) {
    this.unit = unit;
    this.requestRender();
  }

  public setToolhead(config: ToolheadConfig) {
    this.toolheadConfig = config;
    this.requestRender();
  }

  public setSheetConfig(config: SheetConfig | null, autoFit = false) {
    this.sheetConfig = config;
    if (autoFit) this.fitView();
    else this.requestRender();
  }

  public setLayers(layers: LayerVisibility) {
    if (layers.target !== undefined) this.layerManager.setLayerVisibility("target_contours", layers.target);
    if (layers.spindle !== undefined) this.layerManager.setLayerVisibility("spindle_path", layers.spindle);
    if (layers.swivels !== undefined) this.layerManager.setLayerVisibility("swivels", layers.swivels);
    if (layers.rapids !== undefined) this.layerManager.setLayerVisibility("rapids", layers.rapids);
    if (layers.grid !== undefined) this.isGridVisible = layers.grid;
    this.requestRender();
  }

  public loadDragKnifeData(data: DragKnifeDataset) {
    if (data.sheetConfig !== undefined) {
      this.sheetConfig = data.sheetConfig;
    }

    const segments: ToolpathSegment[] = [];
    const elements: GeometryElement[] = [];

    if (data.targetContours) {
      for (let i = 0; i < data.targetContours.length; i++) {
        const c = data.targetContours[i];
        if (c && c.vertices.length >= 2) {
          elements.push({
            id: `target_${c.id || i}`,
            type: "polyline",
            layerId: "target_contours",
            points: c.vertices.map((v) => ({ x: v.x, y: v.y })),
            isClosed: c.is_closed,
            lineWidth: 2.0,
            strokeColor: "#9333ea",
          });
        }
      }
    }

    if (data.spindleContours) {
      const remainingSwivels = data.swivelArcs ? [...data.swivelArcs] : [];

      for (let cIdx = 0; cIdx < data.spindleContours.length; cIdx++) {
        const c = data.spindleContours[cIdx];
        if (!c || c.vertices.length < 2) continue;

        for (let i = 0; i < c.vertices.length - 1; i++) {
          const vStart = c.vertices[i];
          const vEnd = c.vertices[i + 1];
          if (vStart && vEnd) {
            segments.push({
              id: `spindle_${cIdx}_${i}`,
              motionType: "linear",
              start: vStart,
              end: vEnd,
              layerId: "spindle_path",
              isCut: true,
            });

            // Check if a swivel arc starts at this vertex
            const swIndex = remainingSwivels.findIndex(
              (sw) => Math.hypot(sw.start.x - vEnd.x, sw.start.y - vEnd.y) < 0.1,
            );
            if (swIndex !== -1) {
              const sw = remainingSwivels.splice(swIndex, 1)[0]!;
              segments.push({
                id: `swivel_${cIdx}_${i}`,
                motionType: sw.direction === "CW" ? "swivel_cw" : "swivel_ccw",
                start: { x: sw.start.x, y: sw.start.y, z: vEnd.z ?? 0 },
                end: { x: sw.end.x, y: sw.end.y, z: vEnd.z ?? 0 },
                center: sw.center,
                radius: sw.radius,
                turnAngleDeg: sw.angle_deg,
                layerId: "swivels",
                isCut: true,
              });
            }
          }
        }

        if (c.is_closed && c.vertices.length > 2) {
          const vLast = c.vertices[c.vertices.length - 1];
          const vFirst = c.vertices[0];
          if (vLast && vFirst) {
            segments.push({
              id: `spindle_${cIdx}_close`,
              motionType: "linear",
              start: vLast,
              end: vFirst,
              layerId: "spindle_path",
              isCut: true,
            });
          }
        }
      }

      // Any remaining swivel arcs
      for (let i = 0; i < remainingSwivels.length; i++) {
        const sw = remainingSwivels[i];
        if (sw) {
          segments.push({
            id: `swivel_rem_${i}`,
            motionType: sw.direction === "CW" ? "swivel_cw" : "swivel_ccw",
            start: { x: sw.start.x, y: sw.start.y, z: 0 },
            end: { x: sw.end.x, y: sw.end.y, z: 0 },
            center: sw.center,
            radius: sw.radius,
            turnAngleDeg: sw.angle_deg,
            layerId: "swivels",
            isCut: true,
          });
        }
      }
    }

    this.elements = elements;
    this.toolpathSegments = segments;
    this.playbackEngine.setToolpath(segments);

    if (data.autoFit) {
      this.fitView();
    } else {
      this.requestRender();
    }
  }

  public loadGeometry(elements: GeometryElement[], autoFit = true) {
    this.elements = elements;
    if (autoFit) this.fitView();
    else this.requestRender();
  }

  public loadToolpath(segments: ToolpathSegment[], autoFit = true) {
    this.toolpathSegments = segments;
    this.playbackEngine.setToolpath(segments);
    if (autoFit) this.fitView();
    else this.requestRender();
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

  public fitView(paddingPx = 40) {
    let bbox: BoundingBox2D;

    if (this.toolpathSegments.length > 0) {
      bbox = GeomMath.computeToolpathBoundingBox(this.toolpathSegments);
    } else if (this.elements.length > 0) {
      bbox = GeomMath.computeBoundingBox(this.elements);
    } else if (this.sheetConfig && this.sheetConfig.visible !== false) {
      bbox = {
        minX: 0,
        minY: 0,
        maxX: this.sheetConfig.width,
        maxY: this.sheetConfig.height,
        width: Math.max(1, this.sheetConfig.width),
        height: Math.max(1, this.sheetConfig.height),
      };
    } else {
      bbox = { minX: 0, minY: 0, maxX: 100, maxY: 100, width: 100, height: 100 };
    }

    const availableW = Math.max(20, this.width - paddingPx * 2);
    const availableH = Math.max(20, this.height - paddingPx * 2);
    const scaleX = availableW / Math.max(1e-3, bbox.width);
    const scaleY = availableH / Math.max(1e-3, bbox.height);
    this.scale = Math.max(0.01, Math.min(scaleX, scaleY, 500));

    const midX = (bbox.minX + bbox.maxX) / 2;
    const midY = (bbox.minY + bbox.maxY) / 2;

    this.offsetX = this.width / 2 - midX * this.scale;
    this.offsetY = this.height / 2 + midY * this.scale;
    this.render();
  }

  public zoomAt(screenX: number, screenY: number, factor: number) {
    const minScale = 0.005;
    const maxScale = 5000;
    const oldScale = this.scale;
    const newScale = Math.max(minScale, Math.min(maxScale, oldScale * factor));
    if (Math.abs(newScale - oldScale) < 1e-6) return;

    const ratio = newScale / oldScale;
    this.offsetX = screenX - (screenX - this.offsetX) * ratio;
    this.offsetY = screenY - (screenY - this.offsetY) * ratio;
    this.scale = newScale;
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

  public destroy() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.playbackEngine.pause();
    for (const fn of this.cleanupFns) fn();
    this.cleanupFns = [];
    this.eventListeners.clear();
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
    let isPanning = false;
    let lastX = 0;
    let lastY = 0;

    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    c.addEventListener("contextmenu", onContextMenu);
    this.cleanupFns.push(() => c.removeEventListener("contextmenu", onContextMenu));

    const onPointerDown = (e: PointerEvent) => {
      isPanning = true;
      lastX = e.clientX;
      lastY = e.clientY;
      c.style.cursor = "grabbing";
    };
    c.addEventListener("pointerdown", onPointerDown);
    this.cleanupFns.push(() => c.removeEventListener("pointerdown", onPointerDown));

    const onPointerMove = (e: PointerEvent) => {
      const rect = c.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const worldPos = this.toWorld(sx, sy);
      this.mouseWorldPos = worldPos;
      this.onCursorMove?.(worldPos);

      if (isPanning && e.buttons !== 0) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        this.offsetX += dx;
        this.offsetY += dy;
        this.render();
      }
    };
    c.addEventListener("pointermove", onPointerMove);
    this.cleanupFns.push(() => c.removeEventListener("pointermove", onPointerMove));

    const endPan = () => {
      if (isPanning) {
        isPanning = false;
        c.style.cursor = "crosshair";
      }
    };
    c.addEventListener("pointerup", endPan);
    c.addEventListener("pointerleave", endPan);
    this.cleanupFns.push(() => {
      c.removeEventListener("pointerup", endPan);
      c.removeEventListener("pointerleave", endPan);
    });

    const onDblClick = () => this.fitView();
    c.addEventListener("dblclick", onDblClick);
    this.cleanupFns.push(() => c.removeEventListener("dblclick", onDblClick));

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = c.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (e.ctrlKey || Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
        this.zoomAt(sx, sy, factor);
      } else {
        this.offsetX -= e.deltaX;
        this.offsetY -= e.deltaY;
        this.render();
      }
    };
    c.addEventListener("wheel", onWheel, { passive: false });
    this.cleanupFns.push(() => c.removeEventListener("wheel", onWheel));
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

    // 4. Origin Datum Marker (Blue target dot)
    const datumScreen = this.toScreen({ x: cfg.originX, y: cfg.originY });
    ctx.beginPath();
    ctx.arc(datumScreen.sx, datumScreen.sy, 5, 0, Math.PI * 2);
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
    if (this.scale <= 0) return;

    // Dynamically compute clean 1, 2, 5 * 10^k grid intervals based on zoom scale
    const targetPixelSpacing = 80;
    const rawStep = targetPixelSpacing / this.scale;
    const exp = Math.floor(Math.log10(Math.max(1e-6, rawStep)));
    const base = Math.pow(10, exp);
    const mult = rawStep / base;
    let step = base;
    if (mult >= 5) step = 5 * base;
    else if (mult >= 2) step = 2 * base;
    else step = base;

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
          const center = seg.center;
          const r = seg.radius;
          const a1 = Math.atan2(seg.start.y - center.y, seg.start.x - center.x);
          const a2 = Math.atan2(seg.end.y - center.y, seg.end.x - center.x);
          const isCCW = seg.motionType === "swivel_ccw";
          let sweep = a2 - a1;
          if (isCCW && sweep <= 0) sweep += Math.PI * 2;
          if (!isCCW && sweep >= 0) sweep -= Math.PI * 2;

          const steps = 16;
          ctx.moveTo(s.sx, s.sy);
          for (let step = 1; step <= steps; step++) {
            const t = step / steps;
            const ang = a1 + sweep * t;
            const px = center.x + Math.cos(ang) * r;
            const py = center.y + Math.sin(ang) * r;
            const sp = this.toScreen({ x: px, y: py });
            ctx.lineTo(sp.sx, sp.sy);
          }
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

    // Active Cut Trail (Highlight traversed toolpath during simulation)
    const prog = this.playbackEngine.progress;
    if (this.playbackEngine.isPlaying || prog > 0) {
      const liveNodes = this.playbackEngine.trajectoryNodes;
      if (liveNodes.length > 1) {
        const targetDist = prog * this.playbackEngine.totalDistance;
        let lastNodeIdx = 0;
        while (
          lastNodeIdx < liveNodes.length - 1 &&
          (liveNodes[lastNodeIdx + 1]?.cumDist ?? Infinity) <= targetDist
        ) {
          lastNodeIdx++;
        }

        if (lastNodeIdx > 0) {
          ctx.strokeStyle = "rgba(16, 185, 129, 0.85)";
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          const firstP = this.toScreen(liveNodes[0]!.pt);
          ctx.moveTo(firstP.sx, firstP.sy);

          for (let i = 1; i <= lastNodeIdx; i++) {
            const node = liveNodes[i];
            if (node) {
              const sp = this.toScreen(node.pt);
              ctx.lineTo(sp.sx, sp.sy);
            }
          }
          ctx.stroke();
        }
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
    if (this.scale <= 0) return;

    const targetPx = 80;
    const rawVal = targetPx / this.scale;
    const exp = Math.floor(Math.log10(Math.max(1e-6, rawVal)));
    const base = Math.pow(10, exp);
    const mult = rawVal / base;
    let rulerVal = base;
    if (mult >= 5) rulerVal = 5 * base;
    else if (mult >= 2) rulerVal = 2 * base;
    else rulerVal = base;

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
