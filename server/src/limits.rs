//! Sliding limits for sign-in, sign-up and password hashing.
use crate::now;
use std::{collections::HashMap, sync::Mutex};

pub struct Limits {
    hits: Mutex<HashMap<String, (i64, u32)>>,
    /// Argon2 needs ~19 MB a time: never run many at once on a small server.
    pub hashing: tokio::sync::Semaphore,
}

impl Default for Limits {
    fn default() -> Self {
        Limits { hits: Mutex::default(), hashing: tokio::sync::Semaphore::new(3) }
    }
}

impl Limits {
    /// Counts one use of `key`; false once there are more than `max` within `secs`.
    pub fn allow(&self, key: &str, max: u32, secs: i64) -> bool {
        self.count(key, secs, 1) <= max
    }
    /// Uses so far, without adding one.
    pub fn used(&self, key: &str, secs: i64) -> u32 {
        self.count(key, secs, 0)
    }
    fn count(&self, key: &str, secs: i64, add: u32) -> u32 {
        let Ok(mut m) = self.hits.lock() else { return 0 };
        let t = now();
        if m.len() > 50_000 {
            m.retain(|_, (start, _)| t - *start < 3600);
        }
        let e = m.entry(key.to_string()).or_insert((t, 0));
        if t - e.0 >= secs {
            *e = (t, 0);
        }
        e.1 = e.1.saturating_add(add);
        e.1
    }
    pub fn clear(&self, key: &str) {
        if let Ok(mut m) = self.hits.lock() {
            m.remove(key);
        }
    }
}
