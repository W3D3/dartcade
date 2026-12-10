//! The connection to the backend: adbridge/v1 over a WebSocket, with seq/ack delivery.

mod conn;
mod outbox;
pub use conn::{CLOSE_UNAUTHORIZED, Config, Hooks, Transport, go_arch, go_os};
pub use outbox::{Envelope, Ids, OUTBOX_MAX, Outbox, load_outbox, save_outbox};

/// The adbridge level this bridge implements: x-adbridge-level in schema/adbridge-v1.json.
pub const LEVEL: i64 = 2;
pub const SCHEMA: &str = "adbridge/1.0";
