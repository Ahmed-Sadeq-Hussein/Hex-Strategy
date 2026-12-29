//! Hex Strategy's fight engine in Rust, stage 2: creatures and playable characters, with spells, healing, areas, reactions, summoning, beast shapes, legendary powers and creatures that think ahead.
//! js/engine.js is the reference. `js/rust-bridge.js` turns a prepared setup into numbers and refuses what this stage does not cover.

mod act;
pub mod fight;
mod react;
pub mod setup;
mod think;

use fight::{Fight, Outcome, Sight};
use setup::Setup;
use std::cell::RefCell;

/// A setup that is ready to be fought any number of times.
pub struct Engine { setup: Setup, sight: Sight }
impl Engine {
    pub fn new(data: &[f64]) -> Option<Engine> { let setup = Setup::read(data)?; let sight = Sight::new(&setup); Some(Engine { setup, sight }) }
    pub fn fight(&self, seed: u32, log: bool) -> Option<Outcome> { Fight::new(&self.setup, &self.sight, seed, log).run() }
}
/// The same fingerprint as `hash` in `js/rust-bridge.js` (FNV-1a over whole numbers).
pub fn hash(list: &[i32], start: u32) -> u32 { list.iter().fold(start, |h, &v| (h ^ v as u32).wrapping_mul(16_777_619)) }
pub const HASH_START: u32 = 2_166_136_261;

/* ---- what the browser calls ---- */
#[derive(Default)]
struct Room { input: Vec<f64>, engine: Option<Engine>, totals: Vec<i32>, trace: Vec<i32>, wins: [i32; 3], report: Vec<f64> }
thread_local! { static ROOM: RefCell<Room> = RefCell::new(Room::default()); }

/// Which kind of setup this build reads, so that the bridge never sends one it does not know.
#[no_mangle]
pub extern "C" fn format() -> i32 { 2 }
/// Makes room for a setup of `n` numbers and returns where to write them.
#[no_mangle]
pub extern "C" fn room(n: usize) -> *mut f64 { ROOM.with(|r| { let mut r = r.borrow_mut(); r.input = vec![0.0; n]; r.input.as_mut_ptr() }) }
/// Reads the setup written there. 1 when it makes sense.
#[no_mangle]
pub extern "C" fn load(_n: usize) -> i32 { ROOM.with(|r| { let mut r = r.borrow_mut(); let e = Engine::new(&r.input); r.engine = e; r.engine.is_some() as i32 }) }
/// Fights `n` times and keeps the last result. Returns how many numbers it holds, or 0 if the fight cannot be set up.
#[no_mangle]
pub extern "C" fn fights(from: u32, n: u32) -> usize { play(from, n, false) }
/// Fights once and records every event. Returns the length of the record.
#[no_mangle]
pub extern "C" fn trace(seed: u32) -> usize { play(seed, 1, true) }
fn play(from: u32, n: u32, log: bool) -> usize {
    ROOM.with(|r| {
        let mut r = r.borrow_mut();
        r.wins = [0; 3];
        for k in 0..n {
            let Some(o) = r.engine.as_ref().and_then(|e| e.fight(from.wrapping_add(k), log)) else { return 0 };
            r.wins[(o.winner + 1) as usize] += 1;
            r.totals = o.totals;
            r.report = o.report;
            r.trace = o.trace;
        }
        if log { r.trace.len() } else { r.totals.len() }
    })
}
/// How many of the last batch side `t` won; -1 counts draws.
#[no_mangle]
pub extern "C" fn wins(t: i32) -> i32 { ROOM.with(|r| r.borrow().wins[(t + 1).clamp(0, 2) as usize]) }
#[no_mangle]
pub extern "C" fn totals() -> *const i32 { ROOM.with(|r| r.borrow().totals.as_ptr()) }
#[no_mangle]
pub extern "C" fn totals_len() -> usize { ROOM.with(|r| r.borrow().totals.len()) }
#[no_mangle]
pub extern "C" fn trace_at() -> *const i32 { ROOM.with(|r| r.borrow().trace.as_ptr()) }
/// Fights `n` times and keeps everything about each one. Returns how many numbers that is, or 0 if one cannot be set up.
#[no_mangle]
pub extern "C" fn batch(from: u32, n: u32) -> usize {
    ROOM.with(|r| {
        let r = &mut *r.borrow_mut();
        r.report.clear();
        for k in 0..n {
            let Some(o) = r.engine.as_ref().and_then(|e| e.fight(from.wrapping_add(k), false)) else { return 0 };
            r.report.extend(o.report);
        }
        r.report.len()
    })
}
#[no_mangle]
pub extern "C" fn report_at() -> *const f64 { ROOM.with(|r| r.borrow().report.as_ptr()) }
