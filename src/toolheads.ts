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

    const spindleColor = config.spindleColor || "#f59e0b";
    const bladeColor = config.bladeColor || "#38bdf8";

    // 1. Caster Offset Line (Spindle to Knife Contact)
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(245, 158, 11, 0.6)";
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.moveTo(pSpindle.sx, pSpindle.sy);
    ctx.lineTo(pTip.sx, pTip.sy);
    ctx.stroke();
    ctx.setLineDash([]);

    // 2. Machine Spindle Reticle (Precision Concentric Crosshair)
    ctx.strokeStyle = spindleColor;
    ctx.lineWidth = 1.2;
    ctx.fillStyle = "rgba(245, 158, 11, 0.15)";

    // Outer ring
    ctx.beginPath();
    ctx.arc(pSpindle.sx, pSpindle.sy, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Precision crosshair hairs
    ctx.beginPath();
    ctx.moveTo(pSpindle.sx - 9, pSpindle.sy);
    ctx.lineTo(pSpindle.sx - 2, pSpindle.sy);
    ctx.moveTo(pSpindle.sx + 2, pSpindle.sy);
    ctx.lineTo(pSpindle.sx + 9, pSpindle.sy);

    ctx.moveTo(pSpindle.sx, pSpindle.sy - 9);
    ctx.lineTo(pSpindle.sx, pSpindle.sy - 2);
    ctx.moveTo(pSpindle.sx, pSpindle.sy + 2);
    ctx.lineTo(pSpindle.sx, pSpindle.sy + 9);
    ctx.stroke();

    // Center pivot point
    ctx.fillStyle = spindleColor;
    ctx.beginPath();
    ctx.arc(pSpindle.sx, pSpindle.sy, 1.5, 0, Math.PI * 2);
    ctx.fill();

    // 3. Trailing Drag Knife Blade Scalpel Silhouette
    const angle = -telemetry.headingAngleRad;
    ctx.save();
    ctx.translate(pTip.sx, pTip.sy);
    ctx.rotate(angle);

    // Blade Body
    ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
    ctx.strokeStyle = bladeColor;
    ctx.lineWidth = 1.2;

    ctx.beginPath();
    ctx.moveTo(0, 0); // Blade cutting contact tip
    ctx.lineTo(-10, -4);
    ctx.lineTo(-12, 0);
    ctx.lineTo(-10, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Beveled Cutting Edge
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-7, 0);
    ctx.stroke();

    // Blade Tip Contact Point Glow
    ctx.fillStyle = telemetry.isSwiveling ? "#00e5ff" : "#ef4444";
    ctx.beginPath();
    ctx.arc(0, 0, 2.0, 0, Math.PI * 2);
    ctx.fill();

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
    ctx.fillStyle = "rgba(56, 189, 248, 0.15)";

    ctx.beginPath();
    ctx.arc(pCenter.sx, pCenter.sy, rPx, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Center Crosshair
    ctx.beginPath();
    ctx.moveTo(pCenter.sx - 5, pCenter.sy);
    ctx.lineTo(pCenter.sx + 5, pCenter.sy);
    ctx.moveTo(pCenter.sx, pCenter.sy - 5);
    ctx.lineTo(pCenter.sx, pCenter.sy + 5);
    ctx.stroke();

    ctx.restore();
  }

  private static renderLaser(
    ctx: CanvasRenderingContext2D,
    config: LaserToolheadConfig,
    telemetry: LiveMotionTelemetry,
    toScreen: (p: Point2D) => { sx: number; sy: number },
    scale: number,
  ) {
    const pCenter = toScreen({
      x: telemetry.spindlePosition.x,
      y: telemetry.spindlePosition.y,
    });
    const beamPx = Math.max(2, (config.spotSize / 2) * scale);

    ctx.save();
    ctx.fillStyle = config.color || "#f43f5e";
    ctx.beginPath();
    ctx.arc(pCenter.sx, pCenter.sy, beamPx, 0, Math.PI * 2);
    ctx.fill();

    // Pulse Ring
    ctx.strokeStyle = "rgba(244, 63, 94, 0.5)";
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.arc(pCenter.sx, pCenter.sy, beamPx + 4, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  private static renderPen(
    ctx: CanvasRenderingContext2D,
    config: PenToolheadConfig,
    telemetry: LiveMotionTelemetry,
    toScreen: (p: Point2D) => { sx: number; sy: number },
    scale: number,
  ) {
    const pCenter = toScreen({
      x: telemetry.spindlePosition.x,
      y: telemetry.spindlePosition.y,
    });
    const rPx = Math.max(2, (config.tipWidth / 2) * scale);

    ctx.save();
    ctx.fillStyle = config.color || "#10b981";
    ctx.beginPath();
    ctx.arc(pCenter.sx, pCenter.sy, rPx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
