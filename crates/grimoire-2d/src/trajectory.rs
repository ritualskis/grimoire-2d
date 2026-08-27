use crate::geometry::{distance_3d, lerp_3d};
use crate::types::{LiveMotionTelemetry, Point3D, ToolpathMotionType, ToolpathSegment};

#[derive(Debug, Clone)]
pub struct TrajectoryNode {
    pub cum_dist: f64,
    pub cum_time_sec: f64,
    pub segment_index: usize,
    pub pt: Point3D,
    pub heading_rad: f64,
    pub is_cut: bool,
    pub is_swivel: bool,
    pub is_rapid: bool,
}

#[derive(Debug, Clone)]
pub struct TrajectorySampler {
    pub nodes: Vec<TrajectoryNode>,
    pub total_distance: f64,
    pub total_estimated_time_sec: f64,
}

impl TrajectorySampler {
    pub fn from_segments(segments: &[ToolpathSegment]) -> Self {
        let mut nodes = Vec::new();
        let mut acc_dist = 0.0;
        let mut acc_time = 0.0;

        for (i, seg) in segments.iter().enumerate() {
            let feed = seg.feedrate.unwrap_or(if seg.motion_type == ToolpathMotionType::Rapid {
                3000.0
            } else {
                1500.0
            });
            let speed_units_per_sec = feed / 60.0;

            let dist = distance_3d(seg.start, seg.end);
            let steps = (dist / 1.0).ceil().max(2.0) as usize;
            let dx = seg.end.x - seg.start.x;
            let dy = seg.end.y - seg.start.y;
            let heading = dy.atan2(dx);

            for j in 0..=steps {
                let t = j as f64 / steps as f64;
                let pt = lerp_3d(seg.start, seg.end, t);
                let step_dist = dist / steps as f64;
                if j > 0 {
                    acc_dist += step_dist;
                    acc_time += step_dist / speed_units_per_sec;
                }

                nodes.push(TrajectoryNode {
                    cum_dist: acc_dist,
                    cum_time_sec: acc_time,
                    segment_index: i,
                    pt,
                    heading_rad: heading,
                    is_cut: seg.is_cut,
                    is_swivel: seg.motion_type == ToolpathMotionType::SwivelCw
                        || seg.motion_type == ToolpathMotionType::SwivelCcw,
                    is_rapid: seg.motion_type == ToolpathMotionType::Rapid,
                });
            }
        }

        Self {
            nodes,
            total_distance: acc_dist,
            total_estimated_time_sec: if acc_time > 0.0 { acc_time } else { 1.0 },
        }
    }

    pub fn sample(&self, progress: f64, blade_offset: f64) -> LiveMotionTelemetry {
        let clamped = progress.clamp(0.0, 1.0);
        if self.nodes.is_empty() {
            return LiveMotionTelemetry {
                progress: clamped,
                time_elapsed_sec: 0.0,
                total_time_sec: 0.0,
                spindle_position: Point3D::new(0.0, 0.0, 0.0),
                cutter_tip_position: Point3D::new(0.0, 0.0, 0.0),
                heading_angle_rad: 0.0,
                heading_angle_deg: 0.0,
                is_cutting: false,
                is_swiveling: false,
                is_rapid: true,
                segment_index: 0,
                total_segments: 0,
                distance_traveled: 0.0,
                total_distance: 0.0,
            };
        }

        let target_dist = clamped * self.total_distance;
        let mut idx = 0;
        while idx < self.nodes.len() - 1 && self.nodes[idx + 1].cum_dist < target_dist {
            idx += 1;
        }

        let n0 = &self.nodes[idx];
        let n1 = &self.nodes[(idx + 1).min(self.nodes.len() - 1)];
        let span = n1.cum_dist - n0.cum_dist;
        let t = if span > 1e-7 {
            (target_dist - n0.cum_dist) / span
        } else {
            0.0
        };

        let sx = n0.pt.x + (n1.pt.x - n0.pt.x) * t;
        let sy = n0.pt.y + (n1.pt.y - n0.pt.y) * t;
        let sz = n0.pt.z + (n1.pt.z - n0.pt.z) * t;
        let heading = n1.heading_rad;

        let tip_x = sx - heading.cos() * blade_offset;
        let tip_y = sy - heading.sin() * blade_offset;

        LiveMotionTelemetry {
            progress: clamped,
            time_elapsed_sec: clamped * self.total_estimated_time_sec,
            total_time_sec: self.total_estimated_time_sec,
            spindle_position: Point3D::new(sx, sy, sz),
            cutter_tip_position: Point3D::new(tip_x, tip_y, sz),
            heading_angle_rad: heading,
            heading_angle_deg: (heading * 180.0 / std::f64::consts::PI).round(),
            is_cutting: n0.is_cut,
            is_swiveling: n0.is_swivel,
            is_rapid: n0.is_rapid,
            segment_index: n0.segment_index + 1,
            total_segments: self.nodes.last().map(|n| n.segment_index + 1).unwrap_or(0),
            distance_traveled: target_dist,
            total_distance: self.total_distance,
        }
    }
}
