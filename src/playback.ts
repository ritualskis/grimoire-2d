import type {
  LiveMotionTelemetry,
  Point3D,
  ToolheadConfig,
  ToolpathSegment,
} from "./types";
import { Vec2 } from "./math";

interface TrajectoryNode {
  cumDist: number;
  cumTimeSec: number;
  segmentIndex: number;
  t: number;
  pt: Point3D;
  headingRad: number;
  feedrate: number;
  isCut: boolean;
  isSwivel: boolean;
  isRapid: boolean;
}

export class PlaybackEngine {
  public segments: ToolpathSegment[] = [];
  public trajectoryNodes: TrajectoryNode[] = [];
  public totalDistance = 0;
  public totalEstimatedTimeSec = 0;

  public progress = 0.0;
  public isPlaying = false;
  public isLooping = true;
  public speedMultiplier = 1.0;

  private animFrameId: number | null = null;
  private lastTimestamp = 0;
  private onTelemetryUpdate?: (telemetry: LiveMotionTelemetry) => void;

  setToolpath(segments: ToolpathSegment[]) {
    this.segments = segments;
    this.buildTrajectory();
    this.progress = 0.0;
  }

  private buildTrajectory() {
    this.trajectoryNodes = [];
    let accDist = 0;
    let accTime = 0;

    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      if (!seg) continue;

      const feed =
        seg.feedrate && seg.feedrate > 0
          ? seg.feedrate
          : seg.motionType === "rapid"
            ? 3000
            : 1500;
      const speedUnitsPerSec = feed / 60;

      if (
        seg.motionType === "arc_cw" ||
        seg.motionType === "arc_ccw" ||
        seg.motionType === "swivel_cw" ||
        seg.motionType === "swivel_ccw"
      ) {
        const center =
          seg.center || {
            x: (seg.start.x + seg.end.x) / 2,
            y: (seg.start.y + seg.end.y) / 2,
          };
        const r = seg.radius || Vec2.dist(seg.start, center);
        const a1 = Math.atan2(seg.start.y - center.y, seg.start.x - center.x);
        let a2 = Math.atan2(seg.end.y - center.y, seg.end.x - center.x);
        const isCCW = seg.motionType === "arc_ccw" || seg.motionType === "swivel_ccw";

        let sweep = a2 - a1;
        if (isCCW && sweep <= 0) sweep += Math.PI * 2;
        if (!isCCW && sweep >= 0) sweep -= Math.PI * 2;

        const arcLen = Math.abs(sweep * r);
        const arcSubdivisions = Math.max(8, Math.ceil(arcLen / 0.5));

        for (let j = 0; j <= arcSubdivisions; j++) {
          const t = j / arcSubdivisions;
          const a = a1 + sweep * t;
          const px = center.x + Math.cos(a) * r;
          const py = center.y + Math.sin(a) * r;
          const pz = seg.start.z + (seg.end.z - seg.start.z) * t;

          const heading = isCCW ? a + Math.PI / 2 : a - Math.PI / 2;

          const stepDist = arcLen / arcSubdivisions;
          if (j > 0) {
            accDist += stepDist;
            accTime += stepDist / speedUnitsPerSec;
          }

          this.trajectoryNodes.push({
            cumDist: accDist,
            cumTimeSec: accTime,
            segmentIndex: i,
            t,
            pt: { x: px, y: py, z: pz },
            headingRad: heading,
            feedrate: feed,
            isCut: seg.isCut,
            isSwivel: seg.motionType === "swivel_cw" || seg.motionType === "swivel_ccw",
            isRapid: false,
          });
        }
      } else {
        const segDist = Vec2.dist3D(seg.start, seg.end);
        const numSteps = Math.max(2, Math.ceil(segDist / 1.0));
        const dx = seg.end.x - seg.start.x;
        const dy = seg.end.y - seg.start.y;
        const heading = Math.atan2(dy, dx);

        for (let j = 0; j <= numSteps; j++) {
          const t = j / numSteps;
          const pt = Vec2.lerp3D(seg.start, seg.end, t);
          const stepDist = segDist / numSteps;
          if (j > 0) {
            accDist += stepDist;
            accTime += stepDist / speedUnitsPerSec;
          }

          this.trajectoryNodes.push({
            cumDist: accDist,
            cumTimeSec: accTime,
            segmentIndex: i,
            t,
            pt,
            headingRad: heading,
            feedrate: feed,
            isCut: seg.isCut,
            isSwivel: false,
            isRapid: seg.motionType === "rapid",
          });
        }
      }
    }

    this.totalDistance = accDist;
    this.totalEstimatedTimeSec = accTime > 0 ? accTime : 1.0;
  }

  getTelemetryAt(progress: number, toolheadConfig?: ToolheadConfig): LiveMotionTelemetry {
    const clampedProgress = Math.max(0, Math.min(1, progress));

    if (this.trajectoryNodes.length === 0) {
      return {
        progress: clampedProgress,
        timeElapsedSec: 0,
        totalTimeSec: 0,
        spindlePosition: { x: 0, y: 0, z: 0 },
        cutterTipPosition: { x: 0, y: 0, z: 0 },
        headingAngleRad: 0,
        headingAngleDeg: 0,
        activeMotionType: "rapid",
        feedrate: 0,
        isCutting: false,
        isSwiveling: false,
        isRapid: true,
        segmentIndex: 0,
        totalSegments: this.segments.length,
        distanceTraveled: 0,
        totalDistance: 0,
      };
    }

    const targetDist = clampedProgress * this.totalDistance;
    let idx = 0;
    while (
      idx < this.trajectoryNodes.length - 1 &&
      (this.trajectoryNodes[idx + 1]?.cumDist ?? Infinity) < targetDist
    ) {
      idx++;
    }

    const n0 = this.trajectoryNodes[idx] ?? this.trajectoryNodes[0]!;
    const n1 = this.trajectoryNodes[Math.min(idx + 1, this.trajectoryNodes.length - 1)] ?? n0;
    const segSpan = n1.cumDist - n0.cumDist;
    const t = segSpan > 1e-7 ? Math.max(0, Math.min(1, (targetDist - n0.cumDist) / segSpan)) : 0;

    const spindleX = n0.pt.x + (n1.pt.x - n0.pt.x) * t;
    const spindleY = n0.pt.y + (n1.pt.y - n0.pt.y) * t;
    const spindleZ = n0.pt.z + (n1.pt.z - n0.pt.z) * t;

    // Smooth shortest-arc angular interpolation between nodes
    let diff = n1.headingRad - n0.headingRad;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const heading = n0.headingRad + diff * t;

    let tipX = spindleX;
    let tipY = spindleY;
    let tipZ = spindleZ;

    const activeSeg = this.segments[n0.segmentIndex] ?? this.segments[0];

    if (toolheadConfig && toolheadConfig.type === "dragknife") {
      const offset = toolheadConfig.bladeOffset;
      if (n0.isSwivel && activeSeg && activeSeg.center) {
        // Physical Drag Knife Corner Pivot: Blade tip is pinned at corner center while spindle swivels around it
        tipX = activeSeg.center.x;
        tipY = activeSeg.center.y;
      } else {
        // Trailing offset behind spindle
        tipX = spindleX - Math.cos(heading) * offset;
        tipY = spindleY - Math.sin(heading) * offset;
      }
    }

    const timeElapsed = clampedProgress * this.totalEstimatedTimeSec;

    return {
      progress: clampedProgress,
      timeElapsedSec: timeElapsed,
      totalTimeSec: this.totalEstimatedTimeSec,
      spindlePosition: { x: spindleX, y: spindleY, z: spindleZ },
      cutterTipPosition: { x: tipX, y: tipY, z: tipZ },
      headingAngleRad: heading,
      headingAngleDeg: Math.round((((heading * 180) / Math.PI) % 360 + 360) % 360),
      activeMotionType: activeSeg ? activeSeg.motionType : "linear",
      feedrate: n0.feedrate,
      isCutting: n0.isCut,
      isSwiveling: n0.isSwivel,
      isRapid: n0.isRapid,
      segmentIndex: n0.segmentIndex + 1,
      totalSegments: this.segments.length,
      distanceTraveled: targetDist,
      totalDistance: this.totalDistance,
    };
  }

  play(onUpdate?: (telemetry: LiveMotionTelemetry) => void, toolheadConfig?: ToolheadConfig) {
    if (this.isPlaying) return;
    this.isPlaying = true;
    this.lastTimestamp = performance.now();
    if (onUpdate) {
      this.onTelemetryUpdate = onUpdate;
    }

    const loop = (timestamp: number) => {
      if (!this.isPlaying) return;
      const rawDt = (timestamp - this.lastTimestamp) / 1000;
      const dtSec = Math.min(0.05, Math.max(0.001, rawDt)); // Clamp delta to avoid frame-drop jumps
      this.lastTimestamp = timestamp;

      // Smooth nominal cycle playback duration (scaled by speed multiplier)
      const nominalDurationSec = 12.0 / Math.max(0.1, this.speedMultiplier);
      let nextProgress = this.progress + dtSec / nominalDurationSec;

      if (nextProgress >= 1.0) {
        if (this.isLooping) {
          nextProgress = 0.0;
        } else {
          nextProgress = 1.0;
          this.isPlaying = false;
        }
      }

      this.progress = nextProgress;
      if (this.onTelemetryUpdate) {
        this.onTelemetryUpdate(this.getTelemetryAt(this.progress, toolheadConfig));
      }

      if (this.isPlaying) {
        this.animFrameId = requestAnimationFrame(loop);
      }
    };

    this.animFrameId = requestAnimationFrame(loop);
  }

  pause() {
    this.isPlaying = false;
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
  }

  stop() {
    this.pause();
    this.progress = 0.0;
  }

  scrubTo(progress: number) {
    this.progress = Math.max(0, Math.min(1, progress));
  }
}
