// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

//! Personal report enrollment is a runtime overlay, never a manifest migration.
//! Authorization is local settings, not synced pipe metadata or preset defaults.

use super::*;

pub(super) fn applies(name: &str, personal: bool) -> bool {
    personal
        && matches!(
            name,
            "day-recap" | "standup-update" | "time-breakdown" | "missed-todos" | "weekly-review"
        )
}

fn binding(pipes_dir: &Path) -> Result<(String, ResolvedPreset)> {
    let deferred = || {
        anyhow!("Personal reports deferred: save scoped report disclosure authorization and an exact local proxy preset selection in personalReports settings; no provider fallback is allowed")
    };
    let store = pipes_dir
        .parent()
        .and_then(|dir| read_store_bin(&dir.join("store.bin")))
        .ok_or_else(deferred)?;
    let settings = store.get("settings").ok_or_else(deferred)?;
    let authorization = settings.get("personalReports").ok_or_else(deferred)?;
    if authorization
        .get("disclosureVersion")
        .and_then(|v| v.as_u64())
        != Some(1)
    {
        return Err(deferred());
    }
    let id = authorization
        .get("presetId")
        .and_then(|v| v.as_str())
        .filter(|id| !id.trim().is_empty() && !matches!(*id, "auto" | "default" | "*"))
        .ok_or_else(deferred)?;
    let presets = settings
        .get("aiPresets")
        .and_then(|v| v.as_array())
        .ok_or_else(deferred)?;
    let mut matching = presets
        .iter()
        .filter(|p| p.get("id").and_then(|v| v.as_str()) == Some(id));
    let selected = matching.next().ok_or_else(deferred)?;
    if matching.next().is_some() {
        return Err(deferred());
    }
    // Parse the same saved snapshot as the authorization. No OAuth lookup,
    // credential refresh, default bootstrap, or provider discovery.
    let preset = resolved_preset_from_value(selected, true, || None).ok_or_else(deferred)?;
    Ok((id.to_owned(), preset))
}

pub(super) fn enroll(
    pipes_dir: &Path,
    name: &str,
    raw: &str,
    config: &mut PipeConfig,
    personal: bool,
) {
    if !applies(name, personal)
        || !PipeManager::is_bundled_builtin_pipe(name, raw)
        || config.schedule != "manual"
        || config.schedule_config.is_some()
        || !config.preset.is_empty()
    {
        return;
    }
    let Ok((id, preset)) = binding(pipes_dir) else {
        return;
    };
    let (hour, minute, days) = match name {
        "standup-update" => (9, 0, vec![1, 2, 3, 4, 5]),
        "day-recap" => (18, 0, vec![]),
        "time-breakdown" => (18, 15, vec![]),
        "missed-todos" => (18, 30, vec![]),
        "weekly-review" => (19, 0, vec![5]),
        _ => return,
    };
    config.schedule_config = Some(ScheduleConfig {
        frequency: if days.is_empty() {
            Frequency::Days
        } else {
            Frequency::Weeks
        },
        interval: 1,
        days_of_week: days,
        day_of_month: None,
        at_hour: hour,
        at_minute: minute,
        timezone: None,
        starting: None,
        ending: None,
        max_occurrences: None,
    });
    config.preset = vec![id];
    config.model = preset.model;
    config.provider = Some("custom".into());
}

/// Used by all three execution entry points, before reserving execution state.
/// Edited reports keep their saved schedules/prompts, but cannot bypass binding.
pub(super) fn resolve_run(
    pipes_dir: &Path,
    name: &str,
    config: &PipeConfig,
    personal: bool,
) -> Result<Option<ResolvedPreset>> {
    if !applies(name, personal) {
        return Ok(None);
    }
    let (id, preset) = binding(pipes_dir)?;
    if config.preset != [id]
        || config.agent != "pi"
        || config.cloud_agent.is_some()
        || config.run_in.is_some()
        || config.history
        || config.subagent
        || config.trigger.is_some()
        || !config.connections.is_empty()
    {
        bail_report()?;
    }
    Ok(Some(preset))
}

fn bail_report() -> Result<()> {
    Err(anyhow!("Personal reports deferred: select only the authorized local proxy preset with the Pi executor, no fallback, event triggers, connections, session continuation, subagents or existing chat destination"))
}

/// A report can wait behind another scheduled job. Re-read consent and binding
/// immediately before dispatch; never send using credentials captured before a
/// settings change. This is not cancellation of an already dispatched request.
pub(super) fn validate_dispatch(
    pipes_dir: &Path,
    name: &str,
    config: &PipeConfig,
    model: &str,
    provider: Option<&str>,
    url: Option<&str>,
    key: Option<&str>,
) -> Result<()> {
    if let Some(current) = resolve_run(
        pipes_dir,
        name,
        config,
        crate::generative_policy::personal_local_build(),
    )? {
        if current.model != model
            || current.provider.as_deref() != provider
            || current.url.as_deref() != url
            || current.api_key.as_deref() != key
        {
            return Err(anyhow!("Personal report deferred: provider settings changed while queued; retry with the saved binding"));
        }
    }
    Ok(())
}

pub(super) fn update_status(pipes_dir: &Path, name: &str, status: &mut PipeStatus) {
    if let Err(error) = resolve_run(
        pipes_dir,
        name,
        &status.config,
        crate::generative_policy::personal_local_build(),
    ) {
        status.last_error = Some(error.to_string());
        status.next_run = None;
    }
}
