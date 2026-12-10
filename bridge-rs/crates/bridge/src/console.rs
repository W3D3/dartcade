//! The lean, human-friendly output on stdout (logs go to stderr). Colour and the in-place
//! countdown only on a terminal, so pipes and docker logs get plain lines.

use std::{
    io::{IsTerminal, Write},
    sync::Mutex,
    time::{Duration, Instant},
};

use dartcade_bridge_core::pairing::PairingUi;

const RESET: &str = "\x1b[0m";
const DIM: &str = "\x1b[90m";
const GREEN: &str = "\x1b[38;5;155m";
const BOLD: &str = "\x1b[1m";
const CODE_CHARSET: &str = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

pub struct Console {
    color: bool,
    /// When the last plain waiting line was printed (at most one every 30 s off a terminal).
    last_wait: Mutex<Option<Instant>>,
}

impl Console {
    pub fn new() -> Self {
        Console {
            color: std::io::stdout().is_terminal(),
            last_wait: Mutex::new(None),
        }
    }

    fn paint(&self, code: &str, s: &str) -> String {
        if self.color {
            format!("{code}{s}{RESET}")
        } else {
            s.to_owned()
        }
    }

    fn line(&self, s: &str) {
        println!("{s}");
    }

    pub fn banner(&self, version: &str) {
        self.line(&format!(
            "{} {}",
            self.paint(BOLD, "dartcade-bridge"),
            self.paint(DIM, version)
        ));
    }

    pub fn board_found(&self, addr: &str, cams: usize) {
        let check = self.paint(GREEN, "✓");
        self.line(&format!("{check} Board Manager found at {addr}"));
        self.line(&format!(
            "{check} {cams} {} detected",
            if cams == 1 { "camera" } else { "cameras" }
        ));
    }

    pub fn board_unreachable(&self, addr: &str) {
        self.line(&format!(
            "{} Couldn't reach the Board Manager at {addr}",
            self.paint(BOLD, "✗")
        ));
        self.line(&self.paint(
            DIM,
            "  Check that the board is on and dartcade-bridge points at the right address.",
        ));
    }

    pub fn paired(&self) {
        self.line(&format!(
            "{} Paired! Connecting to Dartcade…",
            self.paint(GREEN, "✓")
        ));
    }
}

impl PairingUi for Console {
    fn code(&self, code: &str) {
        *self.last_wait.lock().unwrap() = None; // the first waiting line prints at once
        self.line("");
        self.line(&self.paint(DIM, "── Pair this board ────────────────────"));
        self.line(&format!(
            "In Dartcade, open {} and enter:",
            self.paint(BOLD, "Boards → Pair board")
        ));
        self.line("");
        self.line(&format!(
            "    {}",
            self.paint(&format!("{BOLD}{GREEN}"), &format_code(code))
        ));
        self.line("");
    }

    fn waiting(&self, remaining: Duration) {
        let msg = format!(
            "Next code in {} · older codes stop working · Waiting for pairing…",
            countdown(remaining)
        );
        if self.color {
            print!("\r{DIM}{msg}{RESET}");
            let _ = std::io::stdout().flush();
            return;
        }
        let mut last = self.last_wait.lock().unwrap();
        if last.is_none_or(|t| t.elapsed() >= Duration::from_secs(30)) {
            *last = Some(Instant::now());
            self.line(&msg);
        }
    }

    fn done_waiting(&self) {
        if self.color {
            println!();
        }
    }

    fn expired(&self, code: &str) {
        self.line(&self.paint(
            DIM,
            &format!("· code {} expired · new code issued", format_code(code)),
        ));
    }
}

/// The pairing code upper-cased and grouped as XXXX-XXXX; characters outside the charset dropped.
fn format_code(raw: &str) -> String {
    let s: String = raw
        .to_uppercase()
        .chars()
        .filter(|c| CODE_CHARSET.contains(*c))
        .collect();
    if s.len() <= 4 {
        s
    } else {
        format!("{}-{}", &s[..4], &s[4..])
    }
}

/// M:SS, rounded to the second.
fn countdown(d: Duration) -> String {
    let total = d.as_secs_f64().round() as u64;
    format!("{}:{:02}", total / 60, total % 60)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codes_and_countdowns_read_well() {
        assert_eq!(format_code("abcd2345"), "ABCD-2345");
        assert_eq!(format_code("ab1o"), "AB", "1 and O are not in the charset");
        assert_eq!(countdown(Duration::from_millis(125_600)), "2:06");
        assert_eq!(countdown(Duration::ZERO), "0:00");
    }
}
