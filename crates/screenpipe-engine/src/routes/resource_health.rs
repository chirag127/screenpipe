// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

use crate::{resource_health::ResourceHealth, server::AppState};
use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde_json::json;
use std::sync::Arc;

// This optional reading requires the local API key even when general API auth
// is disabled. Do not expose it through public health or pipe-token access.
fn authorized(headers: &HeaderMap, key: Option<&str>) -> bool {
    let token = headers
        .get(axum::http::header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "));
    matches!((token, key), (Some(token), Some(key)) if !key.is_empty() && token == key)
}

pub(crate) async fn status(State(state): State<Arc<AppState>>, headers: HeaderMap) -> Response {
    let key = state
        .api_auth_key
        .as_deref()
        .or(state.resource_control_key.as_deref());
    if !authorized(&headers, key) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({"error": "Local API authentication required"})),
        )
            .into_response();
    }
    let value = state
        .resource_health
        .as_ref()
        .map(|cache| cache.snapshot())
        .unwrap_or_else(ResourceHealth::unavailable);
    ([("cache-control", "no-store")], Json(value)).into_response()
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
