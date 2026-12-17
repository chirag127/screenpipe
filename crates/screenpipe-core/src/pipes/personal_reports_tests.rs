// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

use super::*;
use serde_json::json;

fn fixture() -> (tempfile::TempDir, PathBuf) {
    let dir = tempfile::tempdir().unwrap();
    let pipes = dir.path().join("pipes");
    std::fs::create_dir(&pipes).unwrap();
    let store = json!({"settings": {
        "personalReports": {"presetId": "chosen-proxy", "disclosureVersion": 1},
        "aiPresets": [{"id": "chosen-proxy", "provider": "custom", "model": "sonnet",
            "url": "http://127.0.0.1:8787/v1", "apiKey": "synthetic"}]
    }});
    std::fs::write(dir.path().join("store.bin"), store.to_string()).unwrap();
    (dir, pipes)
}

#[test]
fn personal_reports_enroll_exact_templates_without_rewriting_them() {
    let (_dir, pipes) = fixture();
    for (name, hour, minute, days) in [
        ("day-recap", 18, 0, vec![]),
        ("standup-update", 9, 0, vec![1, 2, 3, 4, 5]),
        ("time-breakdown", 18, 15, vec![]),
        ("missed-todos", 18, 30, vec![]),
        ("weekly-review", 19, 0, vec![5]),
    ] {
        let raw = BUNDLED_BUILTIN_PIPES
            .iter()
            .find(|(id, _)| *id == name)
            .unwrap()
            .1;
        let (mut config, _) = parse_frontmatter(raw).unwrap();
        personal_reports::enroll(&pipes, name, raw, &mut config, true);
        assert!(config.enabled);
        assert_eq!(config.preset, vec!["chosen-proxy"]);
        assert_eq!(config.model, "sonnet");
        let schedule = config.schedule_config.as_ref().unwrap();
        assert_eq!((schedule.at_hour, schedule.at_minute), (hour, minute));
        assert_eq!(schedule.days_of_week, days);
        assert_eq!(schedule.timezone, None);
        let serialized = serialize_pipe(&config, "synthetic").unwrap();
        let (roundtrip, _) = parse_frontmatter(&serialized).unwrap();
        assert_eq!(roundtrip.schedule_config, config.schedule_config);
        // Restart reapplies the same defaults, not a second task or disk migration.
        let (mut restarted, _) = parse_frontmatter(raw).unwrap();
        personal_reports::enroll(&pipes, name, raw, &mut restarted, true);
        assert_eq!(restarted.schedule_config, config.schedule_config);
        assert_eq!(std::fs::read_dir(&pipes).unwrap().count(), 0);
    }
}

#[test]
fn personal_reports_preserve_edits_and_ordinary_builds() {
    let (_dir, pipes) = fixture();
    let raw = BUNDLED_BUILTIN_PIPES
        .iter()
        .find(|(id, _)| *id == "day-recap")
        .unwrap()
        .1;
    for (personal, content) in [
        (false, raw.to_owned()),
        (true, format!("{raw}\nUser edit")),
        (true, raw.replace("enabled: true", "enabled: false")),
    ] {
        let (mut config, _) = parse_frontmatter(&content).unwrap();
        let before = serialize_pipe(&config, "body").unwrap();
        personal_reports::enroll(&pipes, "day-recap", &content, &mut config, personal);
        assert_eq!(serialize_pipe(&config, "body").unwrap(), before);
    }
}

#[test]
fn personal_reports_defer_missing_consent_and_never_choose_a_default() {
    let (dir, pipes) = fixture();
    let raw = BUNDLED_BUILTIN_PIPES
        .iter()
        .find(|(id, _)| *id == "day-recap")
        .unwrap()
        .1;
    for settings in [
        json!({}),
        json!({"personalReports":{"presetId":"missing","disclosureVersion":1}}),
        json!({"personalReports":{"presetId":"chosen-proxy","disclosureVersion":0}}),
    ] {
        std::fs::write(
            dir.path().join("store.bin"),
            json!({"settings":settings}).to_string(),
        )
        .unwrap();
        let (mut config, _) = parse_frontmatter(raw).unwrap();
        personal_reports::enroll(&pipes, "day-recap", raw, &mut config, true);
        assert_eq!(config.schedule, "manual");
        assert!(config.schedule_config.is_none());
        assert!(personal_reports::resolve_run(&pipes, "day-recap", &config, true).is_err());
        assert!(
            personal_reports::resolve_run(&pipes, "day-recap", &config, false)
                .unwrap()
                .is_none()
        );
    }
}

#[test]
fn personal_reports_run_resolution_rejects_fallbacks_and_stale_consent() {
    let (dir, pipes) = fixture();
    let raw = BUNDLED_BUILTIN_PIPES
        .iter()
        .find(|(id, _)| *id == "day-recap")
        .unwrap()
        .1;
    let (mut config, _) = parse_frontmatter(raw).unwrap();
    personal_reports::enroll(&pipes, "day-recap", raw, &mut config, true);
    let preset = personal_reports::resolve_run(&pipes, "day-recap", &config, true)
        .unwrap()
        .unwrap();
    assert_eq!(preset.model, "sonnet");
    assert_eq!(preset.provider.as_deref(), Some("custom"));
    assert_eq!(preset.url.as_deref(), Some("http://127.0.0.1:8787/v1"));
    for field in ["fallback", "cloud", "history", "subagent", "chat"] {
        let mut edited = config.clone();
        match field {
            "fallback" => edited.preset.push("*".into()),
            "cloud" => edited.agent = "cloud-agent".into(),
            "history" => edited.history = true,
            "subagent" => edited.subagent = true,
            _ => {
                edited.run_in = Some(PipeRunIn {
                    mode: PipeRunInMode::ExistingChat,
                    chat_id: "other".into(),
                })
            }
        }
        assert!(personal_reports::resolve_run(&pipes, "day-recap", &edited, true).is_err());
    }
    std::fs::write(dir.path().join("store.bin"), "{}").unwrap();
    assert!(personal_reports::resolve_run(&pipes, "day-recap", &config, true).is_err());
}

#[test]
fn personal_reports_keep_runtime_schedule_edits_on_reenrollment() {
    let (_dir, pipes) = fixture();
    let raw = BUNDLED_BUILTIN_PIPES
        .iter()
        .find(|(id, _)| *id == "day-recap")
        .unwrap()
        .1;
    let (mut config, _) = parse_frontmatter(raw).unwrap();
    personal_reports::enroll(&pipes, "day-recap", raw, &mut config, true);
    config.schedule_config.as_mut().unwrap().at_hour = 20;
    personal_reports::enroll(&pipes, "day-recap", raw, &mut config, true);
    assert_eq!(config.schedule_config.unwrap().at_hour, 20);
}

#[test]
fn personal_reports_local_slots_use_existing_recurrence_evaluator() {
    let (_dir, pipes) = fixture();
    let zone = chrono::FixedOffset::east_opt(5 * 3600 + 30 * 60).unwrap();
    for (name, expected) in [
        ("day-recap", "2026-12-04T12:30:00Z"),
        ("standup-update", "2026-12-07T03:30:00Z"),
        ("time-breakdown", "2026-12-04T12:45:00Z"),
        ("missed-todos", "2026-12-04T13:00:00Z"),
        ("weekly-review", "2026-12-04T13:30:00Z"),
    ] {
        let raw = BUNDLED_BUILTIN_PIPES
            .iter()
            .find(|(id, _)| *id == name)
            .unwrap()
            .1;
        let (mut config, _) = parse_frontmatter(raw).unwrap();
        personal_reports::enroll(&pipes, name, raw, &mut config, true);
        // Friday 10:00 local: the next standup is Monday, others are today.
        let after = DateTime::parse_from_rfc3339("2026-12-04T04:30:00Z")
            .unwrap()
            .with_timezone(&Utc);
        let next = next_fire_in_tz(config.schedule_config.as_ref().unwrap(), &zone, after).unwrap();
        assert_eq!(
            next,
            DateTime::parse_from_rfc3339(expected)
                .unwrap()
                .with_timezone(&Utc)
        );
    }
}

#[test]
fn personal_reports_reject_invalid_provider_without_rewriting_store() {
    let (dir, pipes) = fixture();
    let original: serde_json::Value =
        serde_json::from_slice(&std::fs::read(dir.path().join("store.bin")).unwrap()).unwrap();
    for (field, value) in [
        ("model", json!("auto")),
        ("provider", json!("screenpipe-cloud")),
        ("url", json!("http://localhost:8787/v1")),
        ("apiKey", json!(" ")),
        ("executorConfig", json!({})),
    ] {
        let mut store = original.clone();
        store["settings"]["aiPresets"][0][field] = value;
        let bytes = store.to_string();
        std::fs::write(dir.path().join("store.bin"), &bytes).unwrap();
        let raw = BUNDLED_BUILTIN_PIPES
            .iter()
            .find(|(id, _)| *id == "day-recap")
            .unwrap()
            .1;
        let (mut config, _) = parse_frontmatter(raw).unwrap();
        personal_reports::enroll(&pipes, "day-recap", raw, &mut config, true);
        assert!(config.schedule_config.is_none());
        assert!(personal_reports::resolve_run(&pipes, "day-recap", &config, true).is_err());
        assert_eq!(
            std::fs::read_to_string(dir.path().join("store.bin")).unwrap(),
            bytes
        );
    }
}

#[tokio::test]
async fn personal_reports_missing_authorization_blocks_execution_before_side_effects() {
    let (dir, pipes) = fixture();
    std::fs::write(dir.path().join("store.bin"), "{}").unwrap();
    let manager = PipeManager::new(pipes.clone(), HashMap::new(), None, 3030);
    manager.install_builtin_pipes().unwrap();
    manager.load_pipes().await.unwrap();
    if crate::generative_policy::personal_local_build() {
        for name in [
            "day-recap",
            "standup-update",
            "time-breakdown",
            "missed-todos",
            "weekly-review",
        ] {
            let error = manager
                .run_pipe_with_trigger(name, "manual")
                .await
                .unwrap_err();
            assert!(error.to_string().contains("Personal reports deferred"));
            let error = manager
                .start_pipe_background_inner(name, "manual", None, None)
                .await
                .unwrap_err();
            assert!(error.to_string().contains("Personal reports deferred"));
            assert!(!manager.running.lock().await.contains_key(name));
            assert!(read_pid_file(&pipes, name).is_none());
            let status = manager
                .list_pipes()
                .await
                .into_iter()
                .find(|p| p.config.name == name)
                .unwrap();
            assert!(status
                .last_error
                .unwrap()
                .contains("Personal reports deferred"));
            assert!(status.next_run.is_none());
        }
    } else {
        assert!(manager
            .list_pipes()
            .await
            .iter()
            .filter(|p| personal_reports::applies(&p.config.name, true))
            .all(|p| p.config.schedule_config.is_none()));
    }
}

// An unavailable executor observes admission without touching Pi configuration,
// launching a process, or making any provider request.
struct AdmissionProbe(std::sync::atomic::AtomicUsize);

#[async_trait::async_trait]
impl AgentExecutor for AdmissionProbe {
    async fn run(
        &self,
        _prompt: &str,
        _model: &str,
        _working_dir: &Path,
        _provider: Option<&str>,
        _provider_url: Option<&str>,
        _provider_api_key: Option<&str>,
        _shared_pid: Option<SharedPid>,
        _continue_session: bool,
    ) -> Result<crate::agents::AgentOutput> {
        panic!("admission probe must never execute")
    }

    fn kill(&self, _handle: &ExecutionHandle) -> Result<()> {
        Ok(())
    }
    fn is_available(&self) -> bool {
        self.0.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        false
    }
    async fn ensure_installed(&self) -> Result<()> {
        panic!("admission probe must never install")
    }
    fn name(&self) -> &str {
        "admission-probe"
    }
}

#[tokio::test]
async fn personal_reports_scheduler_defers_without_creating_execution_state() {
    let (dir, pipes) = fixture();
    std::fs::write(dir.path().join("store.bin"), "{}").unwrap();
    let probe = Arc::new(AdmissionProbe(std::sync::atomic::AtomicUsize::new(0)));
    let mut executors: HashMap<String, Arc<dyn AgentExecutor>> = HashMap::new();
    executors.insert("pi".into(), probe.clone());
    let mut manager = PipeManager::new(pipes.clone(), executors, None, 3030);
    // Install only the five report fixtures. No starter skills or unrelated
    // event-driven pipes belong in this scheduler test.
    for &(name, raw) in BUNDLED_BUILTIN_PIPES {
        if personal_reports::applies(name, true) {
            let path = pipes.join(name);
            std::fs::create_dir(&path).unwrap();
            std::fs::write(path.join("pipe.md"), raw).unwrap();
        }
    }
    manager.load_pipes().await.unwrap();
    // Force due slots in memory so this exercises scheduler admission, not just
    // the fact that an unenrolled template has a manual schedule.
    for (config, _, _) in manager.pipes.lock().await.values_mut() {
        config.schedule = "every 1s".into();
    }
    // A final ordinary pipe proves the scheduler actually completed admission
    // for this tick. An empty executor map would hide a missing report guard.
    let (mut control, body) = parse_frontmatter("---\nschedule: every 1s\n---\ncontrol").unwrap();
    control.name = "zz-admission-control".into();
    manager
        .pipes
        .lock()
        .await
        .insert(control.name.clone(), (control, body, String::new()));
    let expected = if crate::generative_policy::personal_local_build() {
        1
    } else {
        6
    };
    manager.start_scheduler().await.unwrap();
    let observed = tokio::time::timeout(std::time::Duration::from_secs(2), async {
        while probe.0.load(std::sync::atomic::Ordering::SeqCst) < expected {
            tokio::task::yield_now().await;
        }
    })
    .await;
    manager.stop_scheduler().await;
    assert!(
        observed.is_ok(),
        "scheduler did not reach the admission control"
    );
    assert_eq!(probe.0.load(std::sync::atomic::Ordering::SeqCst), expected);
    assert!(manager.running.lock().await.is_empty());
    assert!(manager.logs.lock().await.is_empty());
    for name in manager.pipes.lock().await.keys() {
        assert!(read_pid_file(&pipes, name).is_none());
        assert!(!pipes.join(name).join("logs").exists());
    }
    assert_eq!(
        std::fs::read_to_string(dir.path().join("store.bin")).unwrap(),
        "{}"
    );
}

#[test]
fn personal_reports_dispatch_rechecks_revoked_authorization() {
    let (dir, pipes) = fixture();
    let raw = BUNDLED_BUILTIN_PIPES
        .iter()
        .find(|(id, _)| *id == "day-recap")
        .unwrap()
        .1;
    let (mut config, _) = parse_frontmatter(raw).unwrap();
    personal_reports::enroll(&pipes, "day-recap", raw, &mut config, true);
    let check = || {
        personal_reports::validate_dispatch(
            &pipes,
            "day-recap",
            &config,
            "sonnet",
            Some("custom"),
            Some("http://127.0.0.1:8787/v1"),
            Some("synthetic"),
        )
    };
    assert!(check().is_ok());
    std::fs::write(dir.path().join("store.bin"), "{}").unwrap();
    assert_eq!(
        check().is_err(),
        crate::generative_policy::personal_local_build()
    );
}

#[tokio::test]
async fn personal_reports_scan_preserves_local_disables_and_deleted_tasks() {
    let (_dir, pipes) = fixture();
    // Run this case in both build modes; the pure enrollment cases exercise
    // personal defaults independently of the compiled package policy.
    let manager = PipeManager::new(pipes.clone(), HashMap::new(), None, 3030);
    manager.install_builtin_pipes().unwrap();
    set_local_override(&pipes, "day-recap", false).unwrap();
    std::fs::remove_file(pipes.join("weekly-review/pipe.md")).unwrap();
    add_tombstone(&pipes, "weekly-review", None).unwrap();
    manager.install_builtin_pipes().unwrap();
    manager.load_pipes().await.unwrap();
    assert!(!manager.pipes.lock().await["day-recap"].0.enabled);
    assert!(!manager.pipes.lock().await.contains_key("weekly-review"));
    let before = std::fs::read(pipes.join("day-recap/pipe.md")).unwrap();
    manager.load_pipes().await.unwrap();
    assert_eq!(
        std::fs::read(pipes.join("day-recap/pipe.md")).unwrap(),
        before
    );
    assert_eq!(
        manager
            .pipes
            .lock()
            .await
            .keys()
            .filter(|n| n.as_str() == "day-recap")
            .count(),
        1
    );
}
