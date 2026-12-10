// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

use std::ffi::{OsStr, OsString};
use std::{fmt, io};

/// Context for a failed process launch, without command arguments or environment.
/// Retains the original I/O error for callers that inspect its kind or OS code.
#[derive(Debug)]
pub struct LaunchError {
    executable: OsString,
    source: io::Error,
}

impl LaunchError {
    pub fn new(executable: &OsStr, source: io::Error) -> Self {
        Self {
            executable: executable.to_owned(),
            source,
        }
    }
}

impl fmt::Display for LaunchError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        // Some Windows execution denials are not mapped to PermissionDenied.
        // 577: invalid image hash; 1260: disabled by policy. Error 5 alone
        // cannot establish whether permissions or a security policy caused it.
        let denied = self.source.kind() == io::ErrorKind::PermissionDenied
            || (cfg!(windows) && matches!(self.source.raw_os_error(), Some(5 | 577 | 1260)));
        let (classification, help) = if denied {
            (
                "launch denied",
                "Contact your administrator with the executable path and OS error. Ask them to review file access and application-control/security logs; this error alone does not establish the cause. Do not disable security controls or substitute another runtime to bypass the denial.",
            )
        } else if self.source.kind() == io::ErrorKind::NotFound {
            (
                "launch path not found",
                "Check that the selected executable and working directory still exist. If the bundled runtime is missing, repair Screenpipe using your approved installer.",
            )
        } else {
            (
                "launch failed",
                "Share the executable path and OS error with support or your administrator to check the installation and runtime compatibility.",
            )
        };
        // Debug-quote only the selected program, escaping control characters.
        write!(
            f,
            "{classification} for {:?}: {}",
            self.executable, self.source
        )?;
        if let Some(code) = self.source.raw_os_error() {
            write!(f, " (OS error {code})")?;
        }
        write!(f, ". {help}")
    }
}

impl std::error::Error for LaunchError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        Some(&self.source)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::error::Error;

    // Catch lost error sources/codes and denial incorrectly diagnosed as absence.
    #[test]
    fn denied_launch_preserves_source_and_selected_path() {
        let error = LaunchError::new(
            OsStr::new("runtime/bun.exe"),
            io::Error::from(io::ErrorKind::PermissionDenied),
        );
        let message = error.to_string();
        assert!(message.contains("launch denied"));
        assert!(message.contains("runtime/bun.exe"));
        assert!(message.contains("administrator"));
        assert!(!message.contains("not found"));
        assert_eq!(
            error
                .source()
                .unwrap()
                .downcast_ref::<io::Error>()
                .unwrap()
                .kind(),
            io::ErrorKind::PermissionDenied
        );
    }

    #[test]
    fn missing_path_does_not_claim_execution_was_denied() {
        let error = LaunchError::new(
            OsStr::new("runtime/bun.exe"),
            io::Error::from(io::ErrorKind::NotFound),
        );
        let message = error.to_string();
        assert!(message.contains("not found"));
        assert!(message.contains("working directory"));
        assert!(!message.contains("launch denied"));
    }

    #[test]
    fn other_errors_keep_the_original_detail() {
        let error = LaunchError::new(
            OsStr::new("runtime/bun.exe"),
            io::Error::new(io::ErrorKind::InvalidInput, "synthetic launch failure"),
        );
        let message = error.to_string();
        assert!(message.contains("launch failed"));
        assert!(message.contains("synthetic launch failure"));
        assert!(!message.contains("launch denied"));
    }

    #[test]
    fn executable_path_cannot_inject_log_lines() {
        let error = LaunchError::new(
            OsStr::new("runtime/\n\rbun.exe"),
            io::Error::from(io::ErrorKind::PermissionDenied),
        );
        assert!(!error.to_string().contains(['\n', '\r']));
    }

    #[cfg(windows)]
    #[test]
    fn windows_denials_retain_raw_os_codes() {
        for code in [5, 577, 1260] {
            let error = LaunchError::new(
                OsStr::new("runtime/bun.exe"),
                io::Error::from_raw_os_error(code),
            );
            assert!(error.to_string().contains("launch denied"));
            assert!(error.to_string().contains(&format!("OS error {code}")));
            assert_eq!(
                error
                    .source()
                    .unwrap()
                    .downcast_ref::<io::Error>()
                    .unwrap()
                    .raw_os_error(),
                Some(code)
            );
        }
    }
}
