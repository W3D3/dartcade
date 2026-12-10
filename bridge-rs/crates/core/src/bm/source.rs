use std::{convert::Infallible, sync::Arc};

use tokio::sync::mpsc;

use super::Client;
use crate::{
    differ,
    source::{Event, EventSource},
};

/// Board Manager as an event source: its frames through the differ.
pub struct BmSource(pub Arc<Client>);

impl EventSource for BmSource {
    type Error = Infallible;

    async fn run(self, out: mpsc::Sender<Vec<Event>>) -> Result<(), Infallible> {
        let (tx, mut frames) = mpsc::channel(64);
        let diff = async {
            let mut state = differ::State::default();
            while let Some(frame) = frames.recv().await {
                let events = state.process(&frame);
                if !events.is_empty() && out.send(events).await.is_err() {
                    return; // the bridge is shutting down
                }
            }
        };
        tokio::select! {
            () = self.0.run(&tx) => {}
            () = diff => {}
        }
        Ok(())
    }
}
