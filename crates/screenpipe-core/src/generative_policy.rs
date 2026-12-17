// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

//! Policy for personal-build generative text, not specialist OCR/ASR/embeddings.

use crate::pipes::ResolvedPreset;
use anyhow::{bail, Result};

/// Compile-time package policy. `enterprise-build` in core is also enabled by
/// ordinary desktop enterprise-support, so it cannot identify the package.
pub fn personal_local_build() -> bool {
    personal_local_build_for(
        cfg!(feature = "enterprise-package"),
        option_env!("SCREENPIPE_PERSONAL_LOCAL_BUILD"),
    )
}

fn personal_local_build_for(enterprise_package: bool, personal_flag: Option<&str>) -> bool {
    !enterprise_package && personal_flag == Some("1")
}

/// Model aliases the local proxy accepts in personal builds; the first is the default.
pub const PERSONAL_PROXY_MODELS: [&str; 3] = ["opus", "sonnet", "haiku"];

/// Validate only: never select another preset, refresh credentials, or rewrite
/// settings. Callers must derive `personal_local` from trusted build policy.
pub fn validate_generative_preset(preset: &ResolvedPreset, personal_local: bool) -> Result<()> {
    if !personal_local {
        return Ok(());
    }
    if preset.provider.as_deref() != Some("custom")
        || !PERSONAL_PROXY_MODELS.contains(&preset.model.as_str())
        || preset.url.as_deref() != Some("http://127.0.0.1:8787/v1")
    {
        bail!("personal AI requires a custom preset at http://127.0.0.1:8787/v1 using model opus, sonnet or haiku; repair the selected preset in AI settings");
    }
    if preset
        .executor
        .as_deref()
        .is_some_and(|value| !value.is_empty())
        || preset.executor_config.is_some()
    {
        bail!("personal AI does not allow an alternate executor; repair the selected preset in AI settings");
    }
    if preset
        .api_key
        .as_deref()
        .is_none_or(|key| key.trim().is_empty())
    {
        bail!("personal AI requires credentials in the selected preset; configure its API key in AI settings");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::pipes::ResolvedPreset;

    fn allowed() -> ResolvedPreset {
        ResolvedPreset {
            provider: Some("custom".into()),
            model: "opus".into(),
            url: Some("http://127.0.0.1:8787/v1".into()),
            api_key: Some("synthetic".into()),
            prompt: None,
            executor: None,
            executor_config: None,
        }
    }

    #[test]
    fn personal_generative_policy_accepts_only_explicit_proxy_route() {
        assert!(validate_generative_preset(&allowed(), true).is_ok());
        for model in ["opus", "sonnet", "haiku"] {
            let mut p = allowed();
            p.model = model.into();
            assert!(validate_generative_preset(&p, true).is_ok());
        }
        for provider in [
            None,
            Some(""),
            Some("openai"),
            Some("openai-chatgpt"),
            Some("screenpipe"),
            Some("screenpipe-cloud"),
            Some("ollama"),
            Some("acp"),
        ] {
            let mut p = allowed();
            p.provider = provider.map(str::to_owned);
            assert!(validate_generative_preset(&p, true).is_err());
            assert!(validate_generative_preset(&p, false).is_ok());
        }
        for model in [
            "",
            "auto",
            "default",
            "legacy-model",
            "OPUS",
            "opus ",
            " sonnet",
            "claude-opus-4",
            "other",
        ] {
            let mut p = allowed();
            p.model = model.into();
            assert!(validate_generative_preset(&p, true).is_err());
            assert!(validate_generative_preset(&p, false).is_ok());
        }
        for url in [
            None,
            Some(""),
            Some("http://127.0.0.1:8787/v1/"),
            Some("http://localhost:8787/v1"),
            Some("https://127.0.0.1:8787/v1"),
            Some("http://127.0.0.1:8788/v1"),
            Some("http://user@127.0.0.1:8787/v1"),
            Some("http://127.0.0.1:8787/v1?x=1"),
            Some("http://127.0.0.1:8787/v1#x"),
            Some("http://127.0.0.1:8787/other/../v1"),
            Some("http://example.invalid/v1"),
        ] {
            let mut p = allowed();
            p.url = url.map(str::to_owned);
            assert!(validate_generative_preset(&p, true).is_err());
            assert!(validate_generative_preset(&p, false).is_ok());
        }
    }

    #[test]
    fn personal_generative_policy_rejects_missing_keys_and_executor_overrides() {
        for key in [None, Some(""), Some(" \t\r\n")] {
            let mut p = allowed();
            p.api_key = key.map(str::to_owned);
            assert!(validate_generative_preset(&p, true).is_err());
            assert!(validate_generative_preset(&p, false).is_ok());
        }
        for executor in ["pi", "acp", " "] {
            let mut p = allowed();
            p.executor = Some(executor.into());
            assert!(validate_generative_preset(&p, true).is_err());
            assert!(validate_generative_preset(&p, false).is_ok());
        }
        let mut p = allowed();
        p.executor_config = Some(serde_json::json!({}));
        assert!(validate_generative_preset(&p, true).is_err());
        assert!(validate_generative_preset(&p, false).is_ok());
    }

    #[test]
    fn personal_build_policy_uses_package_identity_not_enterprise_support() {
        for (enterprise_package, flag, want) in [
            (false, Some("1"), true),
            (true, Some("1"), false),
            (false, Some("0"), false),
            (false, None, false),
            (true, None, false),
            (false, Some("true"), false),
        ] {
            assert_eq!(personal_local_build_for(enterprise_package, flag), want);
        }
        assert_eq!(
            personal_local_build(),
            personal_local_build_for(
                cfg!(feature = "enterprise-package"),
                option_env!("SCREENPIPE_PERSONAL_LOCAL_BUILD")
            )
        );
    }
}
