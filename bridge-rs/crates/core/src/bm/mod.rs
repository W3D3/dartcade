//! Board Manager: the frames its client emits and the payloads the differ reads.

mod client;
mod reachable;
mod source;
mod types;
pub use client::{Cameras, Client, Info, Timing};
pub use reachable::reachable;
pub use source::BmSource;
pub use types::*;
