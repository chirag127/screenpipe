// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use screenpipe_audio::audio_manager::AudioManagerBuilder;
use screenpipe_db::DatabaseManager;
use screenpipe_engine::SCServer;
use std::{net::SocketAddr, sync::Arc};
use tower::ServiceExt;

#[tokio::test]
async fn resource_health_remains_authenticated_with_general_auth_disabled() {
    let data_dir = tempfile::tempdir().unwrap();
    let db = Arc::new(
        DatabaseManager::new("sqlite::memory:", Default::default())
            .await
            .unwrap(),
    );
    let audio = Arc::new(
        AudioManagerBuilder::new()
            .is_disabled(true)
            .output_path(data_dir.path().join("audio"))
            .build(db.clone())
            .await
            .unwrap(),
    );
    let mut server = SCServer::new(
        db,
        SocketAddr::from(([127, 0, 0, 1], 0)),
        data_dir.path().to_path_buf(),
        true,
        true,
        audio,
        false,
        "balanced".into(),
    );
    assert!(!server.api_auth);
    assert!(server.api_auth_key.is_none());
    server.resource_control_key = Some("desktop-generation-key".into());
    let router = server.try_create_router().await.unwrap();

    for token in [None, Some("wrong-key"), Some("desktop-generation-key")] {
        let mut request = Request::builder().uri("/resources/health");
        if let Some(token) = token {
            request = request.header("authorization", format!("Bearer {token}"));
        }
        let response = router
            .clone()
            .oneshot(request.body(Body::empty()).unwrap())
            .await
            .unwrap();
        let expected = if token == Some("desktop-generation-key") {
            StatusCode::OK
        } else {
            StatusCode::UNAUTHORIZED
        };
        assert_eq!(response.status(), expected, "token {token:?}");
    }

    // Browser cookies/query strings cannot substitute for the explicit bearer header.
    let response = router
        .clone()
        .oneshot(
            Request::builder()
                .uri("/resources/health?token=desktop-generation-key")
                .header("cookie", "screenpipe_auth=desktop-generation-key")
                .header("origin", "https://untrusted.example")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);

    // General API access remains unauthenticated; the new credential does not enable it.
    let response = router
        .oneshot(
            Request::builder()
                .uri("/openapi.json")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
}
