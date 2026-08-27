use grimoire_2d::{
    compute_toolpath_bounding_box, distance_2d, distance_3d, Point2D, Point3D, ToolpathMotionType,
    ToolpathSegment, TrajectorySampler,
};

#[test]
fn test_geometric_distance() {
    let p1 = Point2D::new(0.0, 0.0);
    let p2 = Point2D::new(3.0, 4.0);
    assert_eq!(distance_2d(p1, p2), 5.0);

    let p3d_1 = Point3D::new(0.0, 0.0, 0.0);
    let p3d_2 = Point3D::new(2.0, 3.0, 6.0);
    assert_eq!(distance_3d(p3d_1, p3d_2), 7.0);
}

#[test]
fn test_toolpath_bounding_box() {
    let segments = vec![
        ToolpathSegment {
            id: "1".to_string(),
            motion_type: ToolpathMotionType::Linear,
            start: Point3D::new(-10.0, 20.0, 0.0),
            end: Point3D::new(100.0, 50.0, 0.0),
            center: None,
            radius: None,
            feedrate: Some(1200.0),
            is_cut: true,
        },
        ToolpathSegment {
            id: "2".to_string(),
            motion_type: ToolpathMotionType::Linear,
            start: Point3D::new(100.0, 50.0, 0.0),
            end: Point3D::new(150.0, -30.0, 0.0),
            center: None,
            radius: None,
            feedrate: Some(1200.0),
            is_cut: true,
        },
    ];

    let bbox = compute_toolpath_bounding_box(&segments);
    assert_eq!(bbox.min_x, -10.0);
    assert_eq!(bbox.max_x, 150.0);
    assert_eq!(bbox.min_y, -30.0);
    assert_eq!(bbox.max_y, 50.0);
    assert_eq!(bbox.width, 160.0);
    assert_eq!(bbox.height, 80.0);
}

#[test]
fn test_trajectory_sampling_and_telemetry() {
    let segments = vec![
        ToolpathSegment {
            id: "cut1".to_string(),
            motion_type: ToolpathMotionType::Linear,
            start: Point3D::new(0.0, 0.0, -1.0),
            end: Point3D::new(100.0, 0.0, -1.0),
            center: None,
            radius: None,
            feedrate: Some(1200.0),
            is_cut: true,
        },
    ];

    let sampler = TrajectorySampler::from_segments(&segments);
    assert_eq!(sampler.total_distance, 100.0);

    // Sample at midpoint 50%
    let telemetry = sampler.sample(0.5, 2.0);
    assert_eq!(telemetry.spindle_position.x, 50.0);
    assert_eq!(telemetry.spindle_position.y, 0.0);
    // Cutter tip is 2.0mm behind spindle in motion direction (+X)
    assert_eq!(telemetry.cutter_tip_position.x, 48.0);
    assert_eq!(telemetry.cutter_tip_position.y, 0.0);
    assert!(telemetry.is_cutting);
}
