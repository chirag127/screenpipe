// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

use crate::{resource_health::ResourceHealth, server::AppState};
use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde::Deserialize;
use serde_json::json;
use std::sync::Arc;

// These optional controls require the local API key even when general API auth
// is disabled. Do not expose them through public health or pipe-token access.
fn authorized(headers: &HeaderMap, key: Option<&str>) -> bool {
    let token = headers
        .get(axum::http::header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "));
    matches!((token, key), (Some(token), Some(key)) if !key.is_empty() && token == key)
}

fn error(code: StatusCode, message: &str) -> Response {
    (code, Json(json!({"error": message}))).into_response()
}

pub(crate) async fn status(State(state): State<Arc<AppState>>, headers: HeaderMap) -> Response {
    if !authorized(
        &headers,
        state
            .api_auth_key
            .as_deref()
            .or(state.resource_control_key.as_deref()),
    ) {
        return error(
            StatusCode::UNAUTHORIZED,
            "Local API authentication required",
        );
    }
    let value = state
        .resource_health
        .as_ref()
        .map(|cache| cache.snapshot())
        .unwrap_or_else(ResourceHealth::unavailable);
    ([("cache-control", "no-store")], Json(value)).into_response()
}

pub(crate) async fn snooze_status(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Response {
    if !authorized(
        &headers,
        state
            .api_auth_key
            .as_deref()
            .or(state.resource_control_key.as_deref()),
    ) {
        return error(
            StatusCode::UNAUTHORIZED,
            "Local API authentication required",
        );
    }
    if state.external_memory_sync.is_none() {
        return error(
            StatusCode::SERVICE_UNAVAILABLE,
            "Automatic sync scheduler unavailable",
        );
    }
    match crate::external_memory_sync::snooze_status(&state.screenpipe_dir).await {
        Ok(value) => ([("cache-control", "no-store")], Json(value)).into_response(),
        Err(_) => error(StatusCode::SERVICE_UNAVAILABLE, "Snooze status unavailable"),
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct SnoozeRequest {
    seconds: u64,
}

pub(crate) async fn set_snooze(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(request): Json<SnoozeRequest>,
) -> Response {
    if !authorized(
        &headers,
        state
            .api_auth_key
            .as_deref()
            .or(state.resource_control_key.as_deref()),
    ) {
        return error(
            StatusCode::UNAUTHORIZED,
            "Local API authentication required",
        );
    }
    if state.external_memory_sync.is_none() {
        return error(
            StatusCode::SERVICE_UNAVAILABLE,
            "Automatic sync scheduler unavailable",
        );
    }
    if request.seconds > crate::external_memory_sync::MAX_SNOOZE_SECONDS {
        return error(
            StatusCode::BAD_REQUEST,
            "Snooze must be between zero and 86400 seconds",
        );
    }
    match crate::external_memory_sync::set_snooze(&state.screenpipe_dir, request.seconds).await {
        Ok(value) => Json(value).into_response(),
        Err(_) => error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not save sync snooze",
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn requires_exact_nonempty_local_bearer_key() {
        let mut headers = HeaderMap::new();
        assert!(!authorized(&headers, Some("test-key")));
        headers.insert("authorization", "Bearer test-key".parse().unwrap());
        assert!(authorized(&headers, Some("test-key")));
        assert!(!authorized(&headers, None));
        assert!(!authorized(&headers, Some("other-key")));
        headers.insert("authorization", "Bearer ".parse().unwrap());
        assert!(!authorized(&headers, Some("")));
    }
}
