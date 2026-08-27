import type { PlotterLayer } from "./types";

export const DEFAULT_PLOTTER_LAYERS: PlotterLayer[] = [
  {
    id: "grid",
    name: "Engineering Grid",
    visible: true,
    locked: true,
    color: "rgba(255, 255, 255, 0.05)",
    lineWidth: 1,
    opacity: 1.0,
    zIndex: 0,
  },
  {
    id: "stock",
    name: "Workpiece Stock",
    visible: true,
    locked: true,
    color: "rgba(148, 163, 184, 0.2)",
    lineWidth: 1.5,
    opacity: 1.0,
    zIndex: 10,
  },
  {
    id: "rapids",
    name: "Rapid Travel (G0)",
    visible: true,
    locked: true,
    color: "rgba(148, 163, 184, 0.4)",
    lineWidth: 1.0,
    lineDash: [4, 4],
    opacity: 0.8,
    zIndex: 20,
  },
  {
    id: "target_contours",
    name: "Target Cut Profile",
    visible: true,
    locked: false,
    color: "#22c55e",
    lineWidth: 2.2,
    opacity: 1.0,
    zIndex: 30,
  },
  {
    id: "spindle_path",
    name: "Spindle Lead Path",
    visible: true,
    locked: false,
    color: "#f97316",
    lineWidth: 1.8,
    opacity: 1.0,
    zIndex: 40,
  },
  {
    id: "swivels",
    name: "Corner Swivels",
    visible: true,
    locked: false,
    color: "#06b6d4",
    lineWidth: 2.2,
    opacity: 1.0,
    zIndex: 50,
  },
  {
    id: "dimensions",
    name: "Dimensions & Notes",
    visible: true,
    locked: true,
    color: "#38bdf8",
    lineWidth: 1.0,
    opacity: 0.9,
    zIndex: 60,
  },
  {
    id: "selection",
    name: "Selection Handles",
    visible: true,
    locked: true,
    color: "#38bdf8",
    lineWidth: 1.5,
    opacity: 1.0,
    zIndex: 90,
  },
  {
    id: "toolhead",
    name: "Live Toolhead Assembly",
    visible: true,
    locked: true,
    color: "#fb923c",
    lineWidth: 2.0,
    opacity: 1.0,
    zIndex: 100,
  },
];

export class LayerManager {
  private layers: Map<string, PlotterLayer> = new Map();

  constructor(initialLayers = DEFAULT_PLOTTER_LAYERS) {
    for (const l of initialLayers) {
      this.layers.set(l.id, { ...l });
    }
  }

  getLayer(id: string): PlotterLayer | undefined {
    return this.layers.get(id);
  }

  getAllLayers(): PlotterLayer[] {
    return Array.from(this.layers.values()).sort((a, b) => a.zIndex - b.zIndex);
  }

  setLayerVisibility(id: string, visible: boolean) {
    const l = this.layers.get(id);
    if (l) l.visible = visible;
  }

  setLayerLocked(id: string, locked: boolean) {
    const l = this.layers.get(id);
    if (l) l.locked = locked;
  }

  setLayerColor(id: string, color: string) {
    const l = this.layers.get(id);
    if (l) l.color = color;
  }

  addLayer(layer: PlotterLayer) {
    this.layers.set(layer.id, { ...layer });
  }

  removeLayer(id: string) {
    this.layers.delete(id);
  }

  isVisible(id: string): boolean {
    const l = this.layers.get(id);
    return l ? l.visible : true;
  }
}
