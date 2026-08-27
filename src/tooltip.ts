export interface TooltipRenderOptions {
  anchorX: number;
  anchorY: number;
  headerTitle: string;
  headerColor?: string;
  detailLines: string[];
  footerTip?: string;
}

export class CADTooltipRenderer {
  static render(
    ctx: CanvasRenderingContext2D,
    canvasW: number,
    canvasH: number,
    opts: TooltipRenderOptions,
  ) {
    const anchorX = opts.anchorX || 100;
    const anchorY = opts.anchorY || 100;
    const headerTitle = opts.headerTitle || "";
    const headerColor = opts.headerColor || "#38bdf8";
    const detailLines = opts.detailLines || [];
    const footerTip = opts.footerTip || null;

    ctx.save();

    ctx.font = "bold 11px ui-monospace, 'Fira Code', Menlo, monospace";
    const headerWidth = ctx.measureText(headerTitle).width;

    ctx.font = "11px ui-monospace, 'Fira Code', Menlo, monospace";
    let maxLineW = headerWidth;
    for (const line of detailLines) {
      const w = ctx.measureText(line).width;
      if (w > maxLineW) maxLineW = w;
    }

    ctx.font = "10px system-ui, -apple-system, sans-serif";
    const footerW = footerTip ? ctx.measureText(footerTip).width : 0;
    if (footerW > maxLineW) maxLineW = footerW;

    const paddingX = 14;
    const paddingY = 12;
    const boxW = Math.max(260, Math.ceil(maxLineW + paddingX * 2 + 12));
    const totalLines = 1 + detailLines.length + (footerTip ? 1 : 0);
    const lineGap = 18;
    const boxH = Math.ceil(paddingY * 2 + totalLines * lineGap + 4);

    let tipX = anchorX + 16;
    let tipY = anchorY - Math.round(boxH / 2);

    if (tipX + boxW > canvasW - 14) tipX = anchorX - boxW - 16;
    if (tipY < 12) tipY = 12;
    if (tipY + boxH > canvasH - 12) tipY = canvasH - boxH - 12;

    ctx.fillStyle = "rgba(14, 18, 26, 0.96)";
    ctx.strokeStyle = headerColor;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(tipX, tipY, boxW, boxH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = headerColor;
    ctx.fillRect(tipX + 12, tipY, 36, 2.5);

    let currY = tipY + 18;
    ctx.font = "bold 11px ui-monospace, 'Fira Code', Menlo, monospace";
    ctx.fillStyle = headerColor;
    ctx.fillText(headerTitle, tipX + paddingX, currY);
    currY += lineGap;

    ctx.font = "11px ui-monospace, 'Fira Code', Menlo, monospace";
    ctx.fillStyle = "#ffffff";
    for (const line of detailLines) {
      ctx.fillText(line, tipX + paddingX, currY);
      currY += lineGap;
    }

    if (footerTip) {
      currY += 2;
      ctx.font = "10px system-ui, -apple-system, sans-serif";
      ctx.fillStyle = "#94a3b8";
      ctx.fillText(footerTip, tipX + paddingX, currY);
    }

    ctx.restore();
  }
}
