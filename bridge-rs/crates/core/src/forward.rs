//! Hands a source's event batches to the transport.

use tokio::sync::{Notify, mpsc};

use crate::{
    source::{Event, EventData},
    transport::Transport,
};

/// Sends each batch from the source, and the current motion state again each time `connected`
/// is notified: sources emit it only when it changes, and the backend keeps it in memory only.
/// A link going down forgets it, as the backend does. Returns when the source ends.
pub async fn forward(
    transport: &Transport,
    mut batches: mpsc::Receiver<Vec<Event>>,
    connected: &Notify,
) {
    let mut motion: Option<Event> = None;
    loop {
        tokio::select! {
            // Batches first: a link that went down before the connect must not be repeated over
            biased;
            batch = batches.recv() => {
                let Some(batch) = batch else { return };
                for ev in &batch {
                    match &ev.data {
                        EventData::MotionState(_) => motion = Some(ev.clone()),
                        EventData::BmLink(link) if !link.up => motion = None,
                        _ => {}
                    }
                }
                transport.send(batch);
            }
            () = connected.notified() => {
                if let Some(ev) = &motion {
                    transport.send(vec![ev.clone()]);
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use chrono::Utc;
    use dartcade_bridge_schema as schema;

    use super::*;
    use crate::transport::{Config, Ids};

    fn ev(data: EventData) -> Event {
        Event {
            data,
            recv_wall: Utc::now(),
            recv_mono_ns: 0,
        }
    }

    fn stable() -> Event {
        ev(EventData::MotionState(schema::MotionStateData {
            state: schema::MotionStateDataState::Stable,
            takeout: None,
        }))
    }

    #[tokio::test]
    async fn the_motion_state_is_sent_again_on_each_connect_until_the_link_drops() {
        let t = Transport::new(
            Config::new("ws://127.0.0.1:9/bridge".into(), String::new()),
            Ids::default(),
        );
        let (tx, rx) = mpsc::channel(4);
        let connected = Notify::new();
        let run = forward(&t, rx, &connected);
        let drive = async {
            connected.notify_one();
            tokio::task::yield_now().await;
            assert_eq!(
                t.backlog().0,
                0,
                "nothing to repeat before the first motion state"
            );
            tx.send(vec![stable()]).await.unwrap();
            tokio::task::yield_now().await;
            connected.notify_one();
            tokio::task::yield_now().await;
            assert_eq!(t.backlog().0, 2, "sent, then sent again on connect");
            tx.send(vec![ev(EventData::BmLink(schema::BmLinkData {
                up: false,
                reason: None,
            }))])
            .await
            .unwrap();
            tokio::task::yield_now().await;
            connected.notify_one();
            tokio::task::yield_now().await;
            assert_eq!(t.backlog().0, 3, "the link went down: nothing repeated");
            drop(tx);
        };
        tokio::join!(run, drive);
    }
}
