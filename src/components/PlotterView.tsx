import {
  Component,
  createEffect,
  createSignal,
  onCleanup,
  onMount,
  Show,
} from "solid-js";
import type {
  GeometryElement,
  LiveMotionTelemetry,
  ToolheadConfig,
  ToolpathSegment,
  Unit,
} from "../types";
import { GrimoirePlotter2D } from "../plotter";

export interface PlotterViewProps {
  geometry?: GeometryElement[];
  toolpath?: ToolpathSegment[];
  toolhead?: ToolheadConfig;
  unit?: Unit;
  onSelect?: (element: GeometryElement | null) => void;
  onTelemetry?: (telemetry: LiveMotionTelemetry) => void;
  onTransform?: (elements: GeometryElement[]) => void;
  showPlaybackBar?: boolean;
}

export const PlotterView: Component<PlotterViewProps> = (props) => {
  let canvasRef: HTMLCanvasElement | undefined;
  let containerRef: HTMLDivElement | undefined;
  let plotter: GrimoirePlotter2D | null = null;

  const [isPlaying, setIsPlaying] = createSignal(false);
  const [progress, setProgress] = createSignal(0.0);
  const [telemetry, setTelemetry] = createSignal<LiveMotionTelemetry | null>(null);
  const [activeMode, setActiveMode] = createSignal<"select" | "move">("select");
  const [snapEnabled, setSnapEnabled] = createSignal(true);

  const handleResize = () => {
    if (!canvasRef || !plotter) return;
    const w = canvasRef.clientWidth;
    const h = canvasRef.clientHeight;
    if (w > 0 && h > 0) {
      plotter.resize(w, h);
    }
  };

  onMount(() => {
    if (!canvasRef || !containerRef) return;
    plotter = new GrimoirePlotter2D(canvasRef, {
      unit: props.unit || "mm",
      ...(props.toolhead ? { toolhead: props.toolhead } : {}),
    });

    if (props.toolpath && props.toolpath.length > 0) {
      plotter.loadToolpath(props.toolpath);
    } else if (props.geometry && props.geometry.length > 0) {
      plotter.loadGeometry(props.geometry);
    }

    plotter.on("select", (data) => {
      if (props.onSelect) props.onSelect(data ? data.element : null);
    });

    plotter.on("telemetry", (data: LiveMotionTelemetry) => {
      setTelemetry(data);
      setProgress(data.progress);
      if (props.onTelemetry) props.onTelemetry(data);
    });

    plotter.on("transform", (data) => {
      if (props.onTransform) props.onTransform(data.elements);
    });

    handleResize();
    window.addEventListener("resize", handleResize);
  });

  onCleanup(() => {
    window.removeEventListener("resize", handleResize);
    if (plotter) plotter.pausePlayback();
  });

  createEffect(() => {
    if (plotter && props.unit) {
      plotter.setUnit(props.unit);
    }
  });

  createEffect(() => {
    if (plotter && props.toolhead) {
      plotter.setToolhead(props.toolhead);
    }
  });

  createEffect(() => {
    if (plotter && props.toolpath) {
      plotter.loadToolpath(props.toolpath, false);
    }
  });

  createEffect(() => {
    if (plotter && props.geometry) {
      plotter.loadGeometry(props.geometry, false);
    }
  });

  const togglePlay = () => {
    if (!plotter) return;
    const next = !isPlaying();
    setIsPlaying(next);
    if (next) plotter.startPlayback();
    else plotter.pausePlayback();
  };

  const handleScrubber = (val: number) => {
    setProgress(val);
    if (plotter) plotter.scrubTo(val);
  };

  const setMode = (mode: "select" | "move") => {
    setActiveMode(mode);
    if (plotter) plotter.interactionManager.mode = mode;
  };

  const toggleSnap = () => {
    const next = !snapEnabled();
    setSnapEnabled(next);
    if (plotter) plotter.interactionManager.snapEnabled = next;
  };

  return (
    <div
      ref={containerRef}
      style={{
        display: "flex",
        "flex-direction": "column",
        width: "100%",
        height: "100%",
        background: "#0c0f17",
        overflow: "hidden",
        position: "relative",
      }}
    >
      {/* Top Controls Toolbar */}
      <div
        style={{
          display: "flex",
          "align-items": "center",
          "justify-content": "space-between",
          padding: "6px 12px",
          background: "rgba(14, 18, 26, 0.95)",
          "border-bottom": "1px solid rgba(255, 255, 255, 0.08)",
          "font-family": "var(--font-mono, monospace)",
          "font-size": "11px",
          "z-index": 10,
        }}
      >
        <div style={{ display: "flex", "align-items": "center", gap: "8px" }}>
          <button
            type="button"
            style={{
              background: activeMode() === "select" ? "rgba(56, 189, 248, 0.2)" : "transparent",
              color: activeMode() === "select" ? "#38bdf8" : "#94a3b8",
              border: "1px solid",
              "border-color": activeMode() === "select" ? "#38bdf8" : "rgba(255, 255, 255, 0.1)",
              padding: "3px 8px",
              "border-radius": "4px",
              cursor: "pointer",
            }}
            onClick={() => setMode("select")}
          >
            SELECT
          </button>
          <button
            type="button"
            style={{
              background: activeMode() === "move" ? "rgba(56, 189, 248, 0.2)" : "transparent",
              color: activeMode() === "move" ? "#38bdf8" : "#94a3b8",
              border: "1px solid",
              "border-color": activeMode() === "move" ? "#38bdf8" : "rgba(255, 255, 255, 0.1)",
              padding: "3px 8px",
              "border-radius": "4px",
              cursor: "pointer",
            }}
            onClick={() => setMode("move")}
          >
            MOVE
          </button>
          <button
            type="button"
            style={{
              background: snapEnabled() ? "rgba(34, 197, 94, 0.15)" : "transparent",
              color: snapEnabled() ? "#22c55e" : "#94a3b8",
              border: "1px solid",
              "border-color": snapEnabled() ? "#22c55e" : "rgba(255, 255, 255, 0.1)",
              padding: "3px 8px",
              "border-radius": "4px",
              cursor: "pointer",
            }}
            onClick={toggleSnap}
          >
            SNAP {snapEnabled() ? "ON" : "OFF"}
          </button>
        </div>

        <div style={{ display: "flex", "align-items": "center", gap: "6px" }}>
          <button
            type="button"
            style={{
              background: "rgba(255, 255, 255, 0.05)",
              color: "#ffffff",
              border: "1px solid rgba(255, 255, 255, 0.1)",
              padding: "3px 8px",
              "border-radius": "4px",
              cursor: "pointer",
            }}
            onClick={() => plotter?.zoomAt(plotter.width / 2, plotter.height / 2, 1.25)}
          >
            +
          </button>
          <button
            type="button"
            style={{
              background: "rgba(255, 255, 255, 0.05)",
              color: "#ffffff",
              border: "1px solid rgba(255, 255, 255, 0.1)",
              padding: "3px 8px",
              "border-radius": "4px",
              cursor: "pointer",
            }}
            onClick={() => plotter?.zoomAt(plotter.width / 2, plotter.height / 2, 0.8)}
          >
            -
          </button>
          <button
            type="button"
            style={{
              background: "rgba(255, 255, 255, 0.05)",
              color: "#ffffff",
              border: "1px solid rgba(255, 255, 255, 0.1)",
              padding: "3px 8px",
              "border-radius": "4px",
              cursor: "pointer",
            }}
            onClick={() => plotter?.fitView()}
          >
            FIT
          </button>
        </div>
      </div>

      {/* Canvas Viewport */}
      <div style={{ flex: 1, position: "relative", width: "100%", height: "100%" }}>
        <canvas
          ref={canvasRef}
          style={{ width: "100%", height: "100%", display: "block", cursor: "crosshair" }}
        />

        {/* Live Coordinate Overlay */}
        <Show when={telemetry()}>
          {(t) => (
            <div
              style={{
                position: "absolute",
                top: "10px",
                right: "10px",
                padding: "6px 12px",
                background: "rgba(14, 18, 26, 0.9)",
                border: "1px solid rgba(255, 255, 255, 0.1)",
                "border-radius": "6px",
                "font-family": "var(--font-mono, monospace)",
                "font-size": "11px",
                color: "#94a3b8",
                display: "flex",
                gap: "12px",
                "pointer-events": "none",
              }}
            >
              <span>X: <strong style={{ color: "#ffffff" }}>{t().spindlePosition.x.toFixed(2)}</strong></span>
              <span>Y: <strong style={{ color: "#ffffff" }}>{t().spindlePosition.y.toFixed(2)}</strong></span>
              <span>Z: <strong style={{ color: "#ffffff" }}>{t().spindlePosition.z.toFixed(2)}</strong></span>
              <span>Angle: <strong style={{ color: "#38bdf8" }}>{t().headingAngleDeg}°</strong></span>
            </div>
          )}
        </Show>
      </div>

      {/* Bottom Playback & Scrubber Bar */}
      <Show when={props.showPlaybackBar !== false}>
        <div
          style={{
            display: "flex",
            "align-items": "center",
            gap: "12px",
            padding: "8px 16px",
            background: "rgba(14, 18, 26, 0.95)",
            "border-top": "1px solid rgba(255, 255, 255, 0.08)",
            "font-family": "var(--font-mono, monospace)",
            "font-size": "11px",
            "z-index": 10,
          }}
        >
          <button
            type="button"
            style={{
              background: isPlaying() ? "rgba(239, 68, 68, 0.2)" : "rgba(34, 197, 94, 0.2)",
              color: isPlaying() ? "#ef4444" : "#22c55e",
              border: "1px solid",
              "border-color": isPlaying() ? "#ef4444" : "#22c55e",
              padding: "4px 14px",
              "border-radius": "4px",
              cursor: "pointer",
              "font-weight": "700",
              "letter-spacing": "0.05em",
            }}
            onClick={togglePlay}
          >
            {isPlaying() ? "PAUSE" : "PLAY"}
          </button>

          <span style={{ color: "#94a3b8" }}>Timeline:</span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.001"
            value={progress()}
            onInput={(e) => handleScrubber(parseFloat(e.currentTarget.value))}
            style={{ flex: 1, cursor: "pointer", "accent-color": "#38bdf8" }}
          />
          <span style={{ width: "45px", "text-align": "right", color: "#38bdf8" }}>
            {(progress() * 100).toFixed(0)}%
          </span>
        </div>
      </Show>
    </div>
  );
};
