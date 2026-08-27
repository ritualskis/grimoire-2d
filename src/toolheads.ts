import type {
  DragKnifeToolheadConfig,
  EndmillToolheadConfig,
  LaserToolheadConfig,
  LiveMotionTelemetry,
  PenToolheadConfig,
  Point2D,
  ToolheadConfig,
} from "./types";

export class ToolheadRenderer {
  static render(
    ctx: CanvasRenderingContext2D,
    config: ToolheadConfig,
    telemetry: LiveMotionTelemetry,
    toScreen: (p: Point2D) => { sx: number; sy: number },
    scale: number,
  ) {
    switch (config.type) {
      case "dragknife":
        ToolheadRenderer.renderDragKnife(ctx, config, telemetry, toScreen);
        break;
      case "endmill":
        ToolheadRenderer.renderEndmill(ctx, config, telemetry, toScreen, scale);
        break;
      case "laser":
        ToolheadRenderer.renderLaser(ctx, config, telemetry, toScreen, scale);
        break;
      case "pen":
        ToolheadRenderer.renderPen(ctx, config, telemetry, toScreen, scale);
        break;
    }
  }

  private static renderDragKnife(
    ctx: CanvasRenderingContext2D,
    config: DragKnifeToolheadConfig,
    telemetry: LiveMotionTelemetry,
    toScreen: (p: Point2D) => { sx: number; sy: number },
  ) {
    const pSpindle = toScreen({
      x: telemetry.spindlePosition.x,
      y: telemetry.spindlePosition.y,
    });
    const pTip = toScreen({
      x: telemetry.cutterTipPosition.x,
      y: telemetry.cutterTipPosition.y,
    });

    ctx.save();

    if (telemetry.isRapid) {
      ctx.globalAlpha = 0.45;
    }

    // 1. Connecting Rigid Caster Bar
    ctx.lineWidth = 3.0;
    ctx.strokeStyle = config.spindleColor || "#fb923c";
    ctx.beginPath();
    ctx.moveTo(pSpindle.sx, pSpindle.sy);
    ctx.lineTo(pTip.sx, pTip.sy);
    ctx.stroke();

    // 2. Machine Spindle Center Circle with Crosshairs (+)
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = config.spindleColor || "#fb923c";
    ctx.fillStyle = "rgba(251, 146, 60, 0.25)";
    ctx.beginPath();
    ctx.arc(pSpindle.sx, pSpindle.sy, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(pSpindle.sx - 11, pSpindle.sy);
    ctx.lineTo(pSpindle.sx + 11, pSpindle.sy);
    ctx.moveTo(pSpindle.sx, pSpindle.sy - 11);
    ctx.lineTo(pSpindle.sx, pSpindle.sy + 11);
    ctx.stroke();

    // 3. Trailing Razor Blade Triangular Tip (▲)
    const angle = -telemetry.headingAngleRad;
    ctx.save();
    ctx.translate(pTip.sx, pTip.sy);
    ctx.rotate(angle);

    ctx.fillStyle = config.bladeColor || "#ef4444";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-8, -5);
    ctx.lineTo(-8, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  private static renderEndmill(
    ctx: CanvasRenderingContext2D,
    config: EndmillToolheadConfig,
    telemetry: LiveMotionTelemetry,
    toScreen: (p: Point2D) => { sx: number; sy: number },
    scale: number,
  ) {
    const pCenter = toScreen({
      x: telemetry.spindlePosition.x,
      y: telemetry.spindlePosition.y,
    });
    const rPx = Math.max(3, (config.diameter / 2) * scale);

    ctx.save();
    if (telemetry.isRapid) {
      ctx.globalAlpha = 0.45;
    }

    ctx.lineWidth = 1.5;
    ctx.strokeStyle = config.color || "#38bdf8";
    ctx.fillStyle = "rgba(56, 189, 248, 0.25)";
    ctx.beginPath();
    ctx.arc(pCenter.sx, pCenter.sy, rPx, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(pCenter.sx, pCenter.sy, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private static renderLaser(
    ctx: CanvasRenderingContext2D,
    config: LaserToolheadConfig,
    telemetry: LiveMotionTelemetry,
    toScreen: (p: Point2D) => { sx: number; sy: number },
    _scale: number,
  ) {
    const pCenter = toScreen({
      x: telemetry.spindlePosition.x,
      y: telemetry.spindlePosition.y,
    });

    ctx.save();
    if (!telemetry.isCutting) {
      ctx.globalAlpha = 0.3;
    }

    const color = config.color || "#ec4899";
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(pCenter.sx, pCenter.sy, 3.5, 0, Math.PI * 2);
    ctx.fill();

    if (telemetry.isCutting) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pCenter.sx, pCenter.sy, 10, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  private static renderPen(
    ctx: CanvasRenderingContext2D,
    config: PenToolheadConfig,
    telemetry: LiveMotionTelemetry,
    toScreen: (p: Point2D) => { sx: number; sy: number },
    _scale: number,
  ) {
    const pCenter = toScreen({
      x: telemetry.spindlePosition.x,
      y: telemetry.spindlePosition.y,
    });

    ctx.save();
    ctx.fillStyle = config.color || "#a855f7";
    ctx.beginPath();
    ctx.arc(pCenter.sx, pCenter.sy, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
