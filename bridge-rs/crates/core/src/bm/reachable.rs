use std::net::{IpAddr, UdpSocket};

use url::Url;

/// Board Manager's URL as other devices on the network can use it. A bridge next to its Board
/// Manager is configured with localhost, which is useless as a link in the browser, so a loopback
/// host becomes this machine's LAN address (the one its route to the backend leaves from).
/// Anything else, or a failed lookup, comes back unchanged.
pub fn reachable(board_url: &str, backend_url: &str) -> String {
    let Ok(mut url) = Url::parse(board_url) else {
        return board_url.to_owned();
    };
    let loopback = match url.host() {
        Some(url::Host::Domain(d)) => d == "localhost",
        Some(url::Host::Ipv4(ip)) => ip.is_loopback(),
        Some(url::Host::Ipv6(ip)) => ip.is_loopback(),
        None => false,
    };
    match outbound_ip(backend_url) {
        Some(ip) if loopback && url.set_ip_host(ip).is_ok() => {
            // Url adds a slash to a bare origin; keep the configured URL's form
            let s = url.to_string();
            if board_url.ends_with('/') {
                s
            } else {
                s.trim_end_matches('/').to_owned()
            }
        }
        _ => board_url.to_owned(),
    }
}

/// The local IPv4 address the backend is reached from. Connecting a UDP socket only picks the
/// route, so nothing is sent.
fn outbound_ip(backend_url: &str) -> Option<IpAddr> {
    let url = Url::parse(backend_url).ok()?;
    let port = url.port_or_known_default().unwrap_or(443);
    let sock = UdpSocket::bind("0.0.0.0:0").ok()?;
    sock.connect((url.host_str()?, port)).ok()?;
    let ip = sock.local_addr().ok()?.ip();
    (!ip.is_loopback()).then_some(ip)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_loopback_board_url_changes() {
        assert_eq!(
            reachable("http://192.168.1.10:3180", "wss://example.com/bridge"),
            "http://192.168.1.10:3180"
        );
        assert_eq!(
            reachable("not a url", "wss://example.com/bridge"),
            "not a url"
        );
        assert_eq!(
            reachable("http://localhost:3180", "not a url"),
            "http://localhost:3180",
            "no route: unchanged"
        );
        // 192.0.2.1 (TEST-NET-1) has a route on any machine with a default route; none in a sandbox
        let got = reachable("http://127.0.0.1:3180", "ws://192.0.2.1:3000/bridge");
        assert!(
            got == "http://127.0.0.1:3180"
                || (got.starts_with("http://")
                    && got.ends_with(":3180")
                    && !got.contains("127.0.0.1")),
            "{got}"
        );
    }
}
