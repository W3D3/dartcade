//! What the bridge has sent and the backend not yet acked. Game data is never dropped and is
//! kept in a file across restarts; telemetry (`bm.frame`, `motion`) is collapsed when the
//! outbox is full. Pure state: the connection loop drives it.

use std::{collections::VecDeque, fs, io::Write, path::Path};

use chrono::SecondsFormat;
use serde::{Deserialize, Serialize};
use tracing::{info, warn};

use super::SCHEMA;
use crate::source::{Event, EventData};

/// Beyond this many entries telemetry is collapsed, and the outbox file keeps only the newest.
pub const OUTBOX_MAX: usize = 1000;

/// One seq-numbered adbridge/v1 message, as sent and as kept in the outbox file.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Envelope {
    pub v: u8,
    pub schema: String,
    pub bridge_id: String,
    pub boot_id: String,
    pub seq: u64,
    pub board_id: String,
    pub bm_version: String,
    pub recv_wall: String,
    pub recv_mono_ns: i64,
    pub kind: String,
    pub data: serde_json::Value,
}

/// The fields every envelope of this boot carries.
#[derive(Clone, Debug, Default)]
pub struct Ids {
    pub bridge_id: String,
    pub boot_id: String,
    pub board_id: String,
    pub bm_version: String,
}

#[derive(Debug)]
struct Entry {
    env: Envelope,
    telemetry: bool,
}

#[derive(Debug)]
pub struct Outbox {
    ids: Ids,
    seq: u64,
    /// This boot's unacked envelopes, in seq order.
    entries: VecDeque<Entry>,
    /// Unacked game data from earlier boots (the outbox file), sent before this boot's.
    replay: Vec<Envelope>,
}

impl Outbox {
    pub fn new(ids: Ids, replay: Vec<Envelope>) -> Self {
        Outbox {
            ids,
            seq: 0,
            entries: VecDeque::new(),
            replay,
        }
    }

    /// Adds a batch of events. Returns the seq of the batch's `bm.frame` (0 without one), which
    /// its dart events carry as `source_seq`, and whether game data was added (the file is due).
    pub fn enqueue(&mut self, events: Vec<Event>) -> (u64, bool) {
        let (mut frame_seq, mut game) = (0, false);
        for mut ev in events {
            // A seq is never reused, even for an event dropped below: source_seq must keep
            // pointing at its bm.frame (gaps are fine, the backend only dedupes)
            self.seq += 1;
            let seq = self.seq;
            match &mut ev.data {
                EventData::BmFrame(_) => frame_seq = seq,
                EventData::DartDetected(d) if frame_seq > 0 => d.source_seq = frame_seq as i64,
                EventData::DartCorrected(d) if frame_seq > 0 => d.source_seq = frame_seq as i64,
                EventData::DartMoved(d) if frame_seq > 0 => d.source_seq = frame_seq as i64,
                _ => {}
            }
            let telemetry = matches!(ev.data, EventData::BmFrame(_) | EventData::Motion(_));
            let env = self.envelope(seq, &ev);
            if self.entries.len() >= OUTBOX_MAX {
                if telemetry {
                    // Collapse: the newest of this kind replaces the last one queued; with none
                    // queued it is dropped. The entries stay in seq order.
                    if let Some(i) = self
                        .entries
                        .iter()
                        .rposition(|e| e.telemetry && e.env.kind == env.kind)
                    {
                        self.entries.remove(i);
                        self.entries.push_back(Entry { env, telemetry });
                    }
                    continue;
                }
                warn!(
                    kind = env.kind,
                    size = self.entries.len(),
                    "outbox over capacity, game data kept"
                );
            }
            game |= !telemetry;
            self.entries.push_back(Entry { env, telemetry });
        }
        (frame_seq, game)
    }

    fn envelope(&self, seq: u64, ev: &Event) -> Envelope {
        let Ids {
            bridge_id,
            boot_id,
            board_id,
            bm_version,
        } = self.ids.clone();
        let (kind, data) = match serde_json::to_value(&ev.data).expect("events serialise") {
            serde_json::Value::Object(mut m) => (m.remove("kind"), m.remove("data")),
            _ => unreachable!("EventData serialises as {{kind, data}}"),
        };
        Envelope {
            v: 1,
            schema: SCHEMA.into(),
            bridge_id,
            boot_id,
            seq,
            board_id,
            bm_version,
            recv_wall: ev.recv_wall.to_rfc3339_opts(SecondsFormat::AutoSi, true),
            recv_mono_ns: ev.recv_mono_ns,
            kind: kind
                .and_then(|k| k.as_str().map(str::to_owned))
                .unwrap_or_default(),
            data: data.unwrap_or_default(),
        }
    }

    /// Applies an ack: everything of `boot` up to `seq` is delivered. A backend that doesn't
    /// name the boot acks in the order sent, earlier boots first. Returns whether game data
    /// left the outbox (the file is due).
    pub fn ack(&mut self, seq: u64, boot: Option<&str>) -> bool {
        let boot = match boot {
            Some(b) if !b.is_empty() => b.to_owned(),
            _ => self
                .replay
                .first()
                .map_or_else(|| self.ids.boot_id.clone(), |e| e.boot_id.clone()),
        };
        let n = self.replay.len();
        self.replay.retain(|e| !(e.boot_id == boot && e.seq <= seq));
        let mut changed = self.replay.len() != n;
        if boot == self.ids.boot_id {
            while self.entries.front().is_some_and(|e| e.env.seq <= seq) {
                changed |= !self.entries.pop_front().expect("checked").telemetry;
            }
        }
        changed
    }

    /// Everything unacked, earlier boots' first: what a new connection sends before anything else.
    pub fn unacked(&self) -> Vec<Envelope> {
        self.replay
            .iter()
            .cloned()
            .chain(self.entries.iter().map(|e| e.env.clone()))
            .collect()
    }

    /// This boot's envelopes after `seq`, for a connection that sent up to it.
    pub fn after(&self, seq: u64) -> Vec<Envelope> {
        self.entries
            .iter()
            .filter(|e| e.env.seq > seq)
            .map(|e| e.env.clone())
            .collect()
    }

    /// The seq of this boot's newest queued envelope; 0 with none.
    pub fn last_seq(&self) -> u64 {
        self.entries.back().map_or(0, |e| e.env.seq)
    }

    /// How many envelopes wait for an ack, and the receive time of the oldest.
    pub fn backlog(&self) -> (usize, Option<&str>) {
        let oldest = self
            .replay
            .first()
            .or_else(|| self.entries.front().map(|e| &e.env));
        (
            self.replay.len() + self.entries.len(),
            oldest.map(|e| e.recv_wall.as_str()),
        )
    }

    /// The unacked game data to keep in the outbox file, earlier boots' first.
    pub fn to_persist(&self) -> Vec<Envelope> {
        let mut envs: Vec<Envelope> = self
            .replay
            .iter()
            .cloned()
            .chain(
                self.entries
                    .iter()
                    .filter(|e| !e.telemetry)
                    .map(|e| e.env.clone()),
            )
            .collect();
        // shortcut: past OUTBOX_MAX the oldest are left out of the file (memory keeps them); raise it if longer outages matter
        if envs.len() > OUTBOX_MAX {
            envs.drain(..envs.len() - OUTBOX_MAX);
        }
        envs
    }
}

/// The envelopes an earlier boot left unacked; none when the file is missing or unreadable.
pub fn load_outbox(path: &Path) -> Vec<Envelope> {
    let envs = match fs::read(path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return vec![],
        Err(e) => Err(e.to_string()),
        Ok(b) => serde_json::from_slice::<Vec<Envelope>>(&b).map_err(|e| e.to_string()),
    };
    match envs {
        Ok(envs) => {
            if !envs.is_empty() {
                info!(
                    count = envs.len(),
                    "replaying unacked events from before the restart"
                );
            }
            envs
        }
        Err(err) => {
            warn!(path = %path.display(), err, "could not read the outbox file, starting without it");
            vec![]
        }
    }
}

/// Writes the outbox file: a synced temp file renamed over it, so a crash leaves the old file
/// or the new one.
pub fn save_outbox(path: &Path, envs: &[Envelope]) -> std::io::Result<()> {
    let dir = path.parent().unwrap_or(Path::new("."));
    fs::create_dir_all(dir)?;
    let mut tmp = tempfile::Builder::new()
        .prefix(".outbox-")
        .tempfile_in(dir)?;
    tmp.write_all(&serde_json::to_vec(envs)?)?;
    tmp.as_file().sync_all()?;
    tmp.persist(path).map(drop).map_err(|e| e.error)
}

#[cfg(test)]
mod tests;
