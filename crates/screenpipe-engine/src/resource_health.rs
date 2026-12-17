// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

//! A single local aggregate, populated only by the existing resource monitor.
use screenpipe_resource::ResourceSnapshot;
use serde::Serialize;
use std::sync::RwLock;
use std::time::{Duration, Instant};

#[derive(Clone, Copy, Debug, Serialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum ResourceHealthState {
    Collecting,
    Current,
    Stale,
    Unavailable,
}

#[derive(Clone, Debug, Serialize)]
pub struct ResourceHealth {
    pub state: ResourceHealthState,
    pub sample_age_seconds: Option<u64>,
    pub process_tree_cpu_percent: Option<f32>,
    pub process_tree_rss_gib: Option<f64>,
    pub available_ram_gib: Option<f64>,
}

impl ResourceHealth {
    pub fn unavailable() -> Self {
        Self::empty(ResourceHealthState::Unavailable)
    }

    fn empty(state: ResourceHealthState) -> Self {
        Self {
            state,
            sample_age_seconds: None,
            process_tree_cpu_percent: None,
            process_tree_rss_gib: None,
            available_ram_gib: None,
        }
    }
}

#[derive(Default)]
pub struct ResourceHealthCache {
    latest: RwLock<Option<(Instant, ResourceHealth)>>,
}

impl ResourceHealthCache {
    pub(crate) fn observe(&self, snapshot: &ResourceSnapshot) {
        self.record(
            Instant::now(),
            snapshot.total_cpu_percent,
            snapshot.total_memory_gb,
            snapshot.available_memory_gb,
        );
    }

    fn record(&self, at: Instant, cpu: f32, rss: f64, available: f64) {
        let valid = cpu.is_finite()
            && cpu >= 0.0
            && rss.is_finite()
            && rss >= 0.0
            && available.is_finite()
            && available >= 0.0;
        if let Ok(mut latest) = self.latest.write() {
            *latest = Some((
                at,
                if valid {
                    ResourceHealth {
                        state: ResourceHealthState::Current,
                        sample_age_seconds: Some(0),
                        process_tree_cpu_percent: Some(cpu),
                        process_tree_rss_gib: Some(rss),
                        available_ram_gib: Some(available),
                    }
                } else {
                    ResourceHealth::unavailable()
                },
            ));
        }
    }

    pub fn snapshot(&self) -> ResourceHealth {
        self.snapshot_at(Instant::now())
    }

    fn snapshot_at(&self, now: Instant) -> ResourceHealth {
        let Ok(latest) = self.latest.read() else {
            return ResourceHealth::unavailable();
        };
        let Some((sampled_at, value)) = latest.as_ref() else {
            return ResourceHealth::empty(ResourceHealthState::Collecting);
        };
        let mut value = value.clone();
        let age = now.saturating_duration_since(*sampled_at);
        value.sample_age_seconds = Some(age.as_secs());
        // Three missed 30-second samples make the cached reading stale.
        if value.state == ResourceHealthState::Current && age >= Duration::from_secs(90) {
            value.state = ResourceHealthState::Stale;
        }
        value
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cache_reports_collecting_current_and_stale_without_resampling() {
        let cache = ResourceHealthCache::default();
        assert_eq!(cache.snapshot().state, ResourceHealthState::Collecting);
        let now = Instant::now();
        cache.record(now, 225.0, 1.5, 8.0);
        let current = cache.snapshot_at(now + Duration::from_secs(89));
        assert_eq!(current.state, ResourceHealthState::Current);
        assert_eq!(current.process_tree_cpu_percent, Some(225.0));
        assert_eq!(current.process_tree_rss_gib, Some(1.5));
        let stale = cache.snapshot_at(now + Duration::from_secs(90));
        assert_eq!(stale.state, ResourceHealthState::Stale);
        assert_eq!(stale.sample_age_seconds, Some(90));
        let json = serde_json::to_value(stale).unwrap();
        assert_eq!(json.as_object().unwrap().len(), 5);
        assert_eq!(json["available_ram_gib"], 8.0);
    }

    #[test]
    fn invalid_readings_are_unavailable_not_zero() {
        let cache = ResourceHealthCache::default();
        cache.record(Instant::now(), f32::NAN, 1.0, 2.0);
        let value = cache.snapshot();
        assert_eq!(value.state, ResourceHealthState::Unavailable);
        assert_eq!(value.process_tree_cpu_percent, None);
    }
}
