use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Point2D {
    pub x: f64,
    pub y: f64,
}

impl Point2D {
    pub fn new(x: f64, y: f64) -> Self {
        Self { x, y }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Point3D {
    pub x: f64,
    pub y: f64,
    pub z: f64,
}

impl Point3D {
    pub fn new(x: f64, y: f64, z: f64) -> Self {
        Self { x, y, z }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct BoundingBox2D {
    pub min_x: f64,
    pub min_y: f64,
    pub max_x: f64,
    pub max_y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ToolpathMotionType {
    Rapid,
    Linear,
    ArcCw,
    ArcCcw,
    SwivelCw,
    SwivelCcw,
    Plunge,
    Retract,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolpathSegment {
    pub id: String,
    pub motion_type: ToolpathMotionType,
    pub start: Point3D,
    pub end: Point3D,
    pub center: Option<Point2D>,
    pub radius: Option<f64>,
    pub feedrate: Option<f64>,
    pub is_cut: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveMotionTelemetry {
    pub progress: f64,
    pub time_elapsed_sec: f64,
    pub total_time_sec: f64,
    pub spindle_position: Point3D,
    pub cutter_tip_position: Point3D,
    pub heading_angle_rad: f64,
    pub heading_angle_deg: f64,
    pub is_cutting: bool,
    pub is_swiveling: bool,
    pub is_rapid: bool,
    pub segment_index: usize,
    pub total_segments: usize,
    pub distance_traveled: f64,
    pub total_distance: f64,
}
