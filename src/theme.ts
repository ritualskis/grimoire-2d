export interface PlotterTheme {
  name: string;
  background: string;
  gridMajor: string;
  gridMinor: string;
  axes: string;
  textPrimary: string;
  textSecondary: string;
  targetCut: string;
  spindlePath: string;
  swivelArc: string;
  rapidMove: string;
  selectionStroke: string;
  selectionFill: string;
  hoverHalo: string;
  snapMarker: string;
  scaleRuler: string;
  toolheadSpindle: string;
  toolheadBlade: string;
}

export const DARK_CAD_THEME: PlotterTheme = {
  name: "Vectric Spark Slate (Default)",
  background: "#232733",
  gridMajor: "rgba(255, 255, 255, 0.09)",
  gridMinor: "rgba(255, 255, 255, 0.035)",
  axes: "rgba(255, 255, 255, 0.18)",
  textPrimary: "#ffffff",
  textSecondary: "#94a3b8",
  targetCut: "#9333ea", // Vectric Spark Purple Vectors
  spindlePath: "#f59e0b", // Amber Spindle Path
  swivelArc: "#06b6d4", // Cyan Swivel Arcs
  rapidMove: "rgba(148, 163, 184, 0.5)",
  selectionStroke: "#38bdf8",
  selectionFill: "rgba(56, 189, 248, 0.15)",
  hoverHalo: "rgba(147, 51, 234, 0.4)",
  snapMarker: "#38bdf8",
  scaleRuler: "#ffffff",
  toolheadSpindle: "#fb923c",
  toolheadBlade: "#ef4444",
};

export const VECTRIC_SPARK_THEME: PlotterTheme = {
  name: "Vectric Spark",
  background: "#232733",
  gridMajor: "rgba(255, 255, 255, 0.09)",
  gridMinor: "rgba(255, 255, 255, 0.035)",
  axes: "rgba(255, 255, 255, 0.18)",
  textPrimary: "#ffffff",
  textSecondary: "#94a3b8",
  targetCut: "#9333ea",
  spindlePath: "#f59e0b",
  swivelArc: "#06b6d4",
  rapidMove: "rgba(148, 163, 184, 0.5)",
  selectionStroke: "#38bdf8",
  selectionFill: "rgba(56, 189, 248, 0.15)",
  hoverHalo: "rgba(147, 51, 234, 0.4)",
  snapMarker: "#38bdf8",
  scaleRuler: "#ffffff",
  toolheadSpindle: "#fb923c",
  toolheadBlade: "#ef4444",
};

export const BLUEPRINT_THEME: PlotterTheme = {
  name: "Blueprint",
  background: "#0a192f",
  gridMajor: "rgba(100, 255, 218, 0.15)",
  gridMinor: "rgba(100, 255, 218, 0.05)",
  axes: "rgba(100, 255, 218, 0.3)",
  textPrimary: "#ccd6f6",
  textSecondary: "#8892b0",
  targetCut: "#64ffda",
  spindlePath: "#ffd166",
  swivelArc: "#06d6a0",
  rapidMove: "rgba(136, 146, 176, 0.4)",
  selectionStroke: "#64ffda",
  selectionFill: "rgba(100, 255, 218, 0.15)",
  hoverHalo: "rgba(100, 255, 218, 0.5)",
  snapMarker: "#64ffda",
  scaleRuler: "#ccd6f6",
  toolheadSpindle: "#ffd166",
  toolheadBlade: "#ef476f",
};

export const HIGH_CONTRAST_THEME: PlotterTheme = {
  name: "High Contrast",
  background: "#000000",
  gridMajor: "rgba(255, 255, 255, 0.2)",
  gridMinor: "rgba(255, 255, 255, 0.08)",
  axes: "#ffffff",
  textPrimary: "#ffffff",
  textSecondary: "#d4d4d8",
  targetCut: "#00ff66",
  spindlePath: "#ffaa00",
  swivelArc: "#00ffff",
  rapidMove: "#888888",
  selectionStroke: "#00eeff",
  selectionFill: "rgba(0, 238, 255, 0.25)",
  hoverHalo: "rgba(0, 255, 255, 0.6)",
  snapMarker: "#ffff00",
  scaleRuler: "#ffffff",
  toolheadSpindle: "#ffaa00",
  toolheadBlade: "#ff0044",
};

export const PLOTTER_THEMES: Record<string, PlotterTheme> = {
  dark: DARK_CAD_THEME,
  blueprint: BLUEPRINT_THEME,
  high_contrast: HIGH_CONTRAST_THEME,
};
