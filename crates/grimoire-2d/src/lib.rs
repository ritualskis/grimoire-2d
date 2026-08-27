pub mod geometry;
pub mod trajectory;
pub mod types;

pub use geometry::{compute_toolpath_bounding_box, distance_2d, distance_3d, lerp_3d};
pub use trajectory::{TrajectoryNode, TrajectorySampler};
pub use types::{
    BoundingBox2D, LiveMotionTelemetry, Point2D, Point3D, ToolpathMotionType, ToolpathSegment,
};
