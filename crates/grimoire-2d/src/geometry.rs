use crate::types::{BoundingBox2D, Point2D, Point3D, ToolpathSegment};

pub fn distance_2d(a: Point2D, b: Point2D) -> f64 {
    (b.x - a.x).hypot(b.y - a.y)
}

pub fn distance_3d(a: Point3D, b: Point3D) -> f64 {
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    let dz = b.z - a.z;
    (dx * dx + dy * dy + dz * dz).sqrt()
}

pub fn lerp_3d(a: Point3D, b: Point3D, t: f64) -> Point3D {
    Point3D {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: a.z + (b.z - a.z) * t,
    }
}

pub fn compute_toolpath_bounding_box(segments: &[ToolpathSegment]) -> BoundingBox2D {
    if segments.is_empty() {
        return BoundingBox2D {
            min_x: 0.0,
            min_y: 0.0,
            max_x: 100.0,
            max_y: 100.0,
            width: 100.0,
            height: 100.0,
        };
    }

    let mut min_x = f64::INFINITY;
    let mut min_y = f64::INFINITY;
    let mut max_x = f64::NEG_INFINITY;
    let mut max_y = f64::NEG_INFINITY;

    for seg in segments {
        min_x = min_x.min(seg.start.x).min(seg.end.x);
        min_y = min_y.min(seg.start.y).min(seg.end.y);
        max_x = max_x.max(seg.start.x).max(seg.end.x);
        max_y = max_y.max(seg.start.y).max(seg.end.y);
    }

    BoundingBox2D {
        min_x,
        min_y,
        max_x,
        max_y,
        width: (max_x - min_x).max(0.001),
        height: (max_y - min_y).max(0.001),
    }
}
