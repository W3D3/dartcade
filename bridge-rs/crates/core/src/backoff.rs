//! Spaces out reconnect attempts.

use std::time::{Duration, Instant};

/// A reconnect schedule: start at `initial`, grow to `max`, and fall back to `initial` once a
/// connection has stayed up for `stable_after`.
#[derive(Clone, Copy, Debug)]
pub struct Policy {
    pub initial: Duration,
    pub max: Duration,
    pub stable_after: Duration,
}

/// The schedule for the bridge's long-lived connections (backend, Board Manager).
pub const RECONNECT: Policy = Policy {
    initial: Duration::from_millis(500),
    max: Duration::from_secs(30),
    stable_after: Duration::from_secs(30),
};

impl Policy {
    /// The delay after `d`: doubled up to `max`, plus up to a quarter of jitter so reconnects
    /// don't line up.
    pub fn next(&self, d: Duration) -> Duration {
        let d = (d * 2).min(self.max);
        d + d.mul_f64(rand::random::<f64>() / 4.0)
    }

    /// `initial` when the connection made at `connected_at` outlived `stable_after`, else `d`.
    pub fn reset(&self, d: Duration, connected_at: Instant) -> Duration {
        if connected_at.elapsed() > self.stable_after {
            self.initial
        } else {
            d
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn next_doubles_with_at_most_a_quarter_of_jitter_up_to_max() {
        for _ in 0..100 {
            let d = RECONNECT.next(Duration::from_secs(1));
            assert!(
                d >= Duration::from_secs(2) && d <= Duration::from_millis(2500),
                "{d:?}"
            );
            let capped = RECONNECT.next(Duration::from_secs(25));
            assert!(
                capped >= RECONNECT.max && capped <= RECONNECT.max.mul_f64(1.25),
                "{capped:?}"
            );
        }
    }

    #[test]
    fn reset_only_after_a_stable_connection() {
        let d = Duration::from_secs(8);
        assert_eq!(RECONNECT.reset(d, Instant::now()), d);
        let long_ago = Instant::now() - Duration::from_secs(31);
        assert_eq!(RECONNECT.reset(d, long_ago), RECONNECT.initial);
    }
}
