//! One fight. The order of every dice roll and every comparison follows js/engine.js, so the same seed gives the same fight.
//! This file holds the state, the rules and the turn order; `react.rs` has attacks and reactions, `think.rs` how creatures choose, `act.rs` what they do.

use crate::setup::*;
use std::cell::Cell;
use std::rc::Rc;

pub(crate) const NONE: usize = usize::MAX;

/// Condition bits, in the order `web/bridge.js` numbers them.
pub(crate) mod cond {
    pub const BLINDED: u32 = 1; pub const CHARMED: u32 = 1 << 1; pub const GRAPPLED: u32 = 1 << 2; pub const INCAPACITATED: u32 = 1 << 3; pub const PARALYZED: u32 = 1 << 4;
    pub const PETRIFIED: u32 = 1 << 5; pub const POISONED: u32 = 1 << 6; pub const PRONE: u32 = 1 << 7; pub const RESTRAINED: u32 = 1 << 8; pub const STUNNED: u32 = 1 << 9; pub const UNCONSCIOUS: u32 = 1 << 10;
    pub const FRIGHTENED: u32 = 1 << 11; pub const INVISIBLE: u32 = 1 << 12; pub const FLEEING: u32 = 1 << 13; pub const STUCK: u32 = 1 << 14;
    pub const HELPLESS: u32 = PARALYZED | PETRIFIED | STUNNED | UNCONSCIOUS;        // fails Strength and Dexterity saves
    pub const NO_ACT: u32 = HELPLESS | INCAPACITATED | FLEEING;
    pub const NO_MOVE: u32 = HELPLESS | GRAPPLED | RESTRAINED | STUCK;
    pub const ATTACKS_BADLY: u32 = BLINDED | POISONED | PRONE | RESTRAINED | FRIGHTENED | FLEEING;
    pub const EASY_TO_HIT: u32 = HELPLESS | BLINDED | RESTRAINED;
    pub const MELEE_CRIT: u32 = PARALYZED | UNCONSCIOUS;
    /// How much of a creature's turn each condition is worth taking away.
    pub const WORTH: [f64; 15] = [0.5, 0.0, 0.12, 1.0, 1.4, 1.2, 0.3, 0.25, 0.5, 1.25, 1.2, 0.3, 0.0, 0.9, 0.0];
}
pub(crate) const STR: usize = 0;
pub(crate) const DEX: usize = 1;
pub(crate) const CON: usize = 2;
pub(crate) const WIS: usize = 4;
pub(crate) const BLUDGEONING: u8 = 0;
pub(crate) const PIERCING_SLASHING_BLUDGEONING: u32 = 0b111;
pub(crate) const FIRE: u8 = 4;
pub(crate) const RADIANT: u8 = 11;
pub(crate) const NONMAGICAL: u32 = 1 << 13;
pub(crate) const ANY_TYPE: u32 = 1 << 14;
pub(crate) const KI: usize = 10;
pub(crate) const SORCERY: usize = 11;
const KEY_HIDDEN: u16 = 3;
/// Sees through fog, for working out who an area reaches.
pub(crate) const THROUGH: i32 = 9999;

/// Event numbers, matching EVENTS in `web/bridge.js`.
#[derive(Clone, Copy)]
pub(crate) enum Ev { Round, Turn, Move, Hit, Miss, Dmg, Dead, Cond, Heal, Buff, Lost, Dash, End, Cast, Save, Down, Death, Conc, Zone, Blink }

pub struct Rng { a: u32 }
impl Rng {
    pub fn new(seed: u32) -> Rng { Rng { a: seed } }
    pub fn next(&mut self) -> f64 {
        self.a = self.a.wrapping_add(0x6D2B_79F5);
        let a = self.a;
        let mut t = (a ^ (a >> 15)).wrapping_mul(1 | a);
        t = t.wrapping_add((t ^ (t >> 7)).wrapping_mul(61 | t)) ^ t;
        (t ^ (t >> 14)) as f64 / 4_294_967_296.0
    }
    pub(crate) fn die(&mut self, faces: i32) -> i32 { 1 + (self.next() * faces as f64) as i32 }
    pub(crate) fn roll(&mut self, d: Dice, crit: bool) -> i32 { self.roll_low(d, crit, 0) }
    /// `low`: every die counts as at least this much.
    pub(crate) fn roll_low(&mut self, d: Dice, crit: bool, low: i32) -> i32 {
        let mut t = 0;
        for _ in 0..d.n.abs() * if crit { 2 } else { 1 } { t += self.die(d.faces).max(low); }
        d.flat + if d.n < 0 { -t } else { t }
    }
    pub(crate) fn rolls(&mut self, d: Dice, times: i32) -> i32 { (0..times).map(|_| self.roll(d, false)).sum() }
}
pub(crate) fn clamp(x: f64, a: f64, b: f64) -> f64 { if x < a { a } else if x > b { b } else { x } }
/// Math.round: halves go up.
pub(crate) fn round(x: f64) -> i32 { let r = x.ceil(); (if r - 0.5 > x { r - 1.0 } else { r }) as i32 }
/// Math.hypot as V8 works it out, so that the last digit agrees too.
pub(crate) fn hypot(a: f64, b: f64) -> f64 {
    let m = a.abs().max(b.abs());
    if m == 0.0 { return 0.0; }
    let (mut sum, mut slip) = (0.0, 0.0);
    for n in [a.abs() / m, b.abs() / m] { let s = n * n - slip; let p = sum + s; slip = (p - sum) - s; sum = p; }
    f64::sqrt(sum) * m
}
/// The chance of an event with probability `p` given two tries (or needing both).
pub(crate) fn twice(p: f64, edge: i32) -> f64 { if edge > 0 { 1.0 - (1.0 - p) * (1.0 - p) } else if edge < 0 { p * p } else { p } }

/// Lines of sight already worked out for a map. Kept between fights.
pub struct Sight { small: Vec<Cell<u8>>, big: Vec<Cell<(u32, u8)>> }
impl Sight {
    pub fn new(s: &Setup) -> Sight {
        let n = (s.w * s.h) as usize;
        if n <= 1600 { Sight { small: vec![Cell::new(0); n * n], big: vec![] } } else { Sight { small: vec![], big: vec![Cell::new((u32::MAX, 0)); 1 << 20] } }
    }
}

/// A set of squares, stored as the box around them.
#[derive(Clone, Debug, Default)]
pub(crate) struct Cells { pub x0: i32, pub y0: i32, pub w: i32, pub h: i32, pub v: Vec<bool> }
impl Cells {
    pub fn new(x0: i32, y0: i32, x1: i32, y1: i32) -> Cells { let (w, h) = ((x1 - x0).max(0), (y1 - y0).max(0)); Cells { x0, y0, w, h, v: vec![false; (w * h) as usize] } }
    pub fn has(&self, x: i32, y: i32) -> bool { let (x, y) = (x - self.x0, y - self.y0); x >= 0 && y >= 0 && x < self.w && y < self.h && self.v[(y * self.w + x) as usize] }
    pub fn set(&mut self, x: i32, y: i32, on: bool) { let i = ((y - self.y0) * self.w + x - self.x0) as usize; self.v[i] = on; }
    /// Any part of a body of size n with its corner here.
    pub fn touch(&self, x: i32, y: i32, n: i32) -> bool { (0..n).any(|i| (0..n).any(|j| self.has(x + j, y + i))) }
    pub fn len(&self) -> i32 { self.v.iter().filter(|&&b| b).count() as i32 }
}

#[derive(Clone, Copy)]
pub(crate) struct Status<'a> { pub id: i32, pub def: &'a StatusDef, pub src: usize, pub left: i32, pub save: Option<(usize, i32)>, pub conc: i32, pub born: i32 }
/// A lasting area. Areas are never thrown away during a fight, so that one that ends halfway through a step can still finish it.
pub(crate) struct Zone<'a> { pub def: &'a ZoneDef, pub up: Option<(Dice, i32)>, pub src: usize, pub left: i32, pub hit: Vec<i32>, pub conc: i32, pub cells: Option<Rc<Cells>>, pub c: i32, pub area: Option<Area>, pub pool: i32, pub innate: bool, pub memo: Vec<usize> }

#[derive(Clone, Copy, Default)]
pub struct Stats { pub downs: i32, pub dmg: i32, pub taken: i32, pub over: i32, pub resisted: i32, pub kills: i32, pub crits: i32, pub turns: i32, pub lost: i32, pub heal: i32 }
#[derive(Clone, Copy, Default)]
pub(crate) struct Once { pub relentless: bool, pub luck: bool, pub surge: i32, pub stone: i32, pub indomitable: i32, pub second: i32 }

pub(crate) struct Unit<'a> {
    pub team: usize, pub x: i32, pub y: i32, pub n: i32, pub hp: i32, pub max: i32, pub temp: i32, pub ac_loss: i32, pub st: Vec<Status<'a>>, pub pools: [i32; 32], pub used: Vec<i32>, pub ready: Vec<bool>, pub react: i32, pub proof: Vec<(usize, u16)>,
    pub down: bool, pub dead: bool, pub ds: i32, pub df: i32, pub stable: bool, pub conc: Option<(i32, u16)>, pub stop_regen: bool, pub mv: i32, pub bon: bool, pub slip: bool, pub safe: bool, pub cast: bool, pub struck: bool, pub gave: bool, pub counter: bool,
    pub hit_tick: i32, pub plan: Option<Plan>, pub once_tag: i32, pub burn: i32, pub moved: i32, pub readied: usize, pub asked: i32, pub far: bool, pub fought: bool, pub once: Once, pub stun_tag: i32, pub savage: i32, pub prowess: i32, pub hit_by: (usize, i32), pub init: f64, pub s: Stats,
    snap: [i32; 5], snap_keys: Vec<u16>,
}
#[derive(Clone, Copy)]
pub(crate) struct Spot { pub p: usize, pub s: f64, pub cov: u8, pub d: i32 }
#[derive(Clone, Copy)]
pub(crate) struct Seen { pub x: i32, pub y: i32, pub n: i32, pub reach: i32, pub run: i32, pub pen: f64, pub area: bool }
#[derive(Clone, Copy, Default)]
pub(crate) struct SaveBy { pub magic: bool, pub conds: u32, pub conc: bool, pub severe: bool, pub again: bool }
/// How damage arrives: magical or not, by weapon or not (which matters for "nonmagical weapons"), and whether it was a critical hit.
#[derive(Clone, Copy)]
pub(crate) struct Blow { pub magical: bool, pub weapon: bool, pub crit: bool }
pub(crate) const MAGIC: Blow = Blow { magical: true, weapon: false, crit: false };

pub struct Outcome { pub winner: i32, pub rounds: i32, pub totals: Vec<i32>, pub trace: Vec<i32> }

pub struct Fight<'a> {
    pub(crate) m: &'a Setup, pub(crate) los: &'a Sight, pub(crate) r: Rng, pub(crate) w: i32, pub(crate) h: i32, pub(crate) u: Vec<Unit<'a>>, pub(crate) round: i32, pub(crate) tick: i32, pub(crate) cur: usize, pub(crate) sid: i32,
    /// Every area made so far, and the ones still there.
    pub(crate) z: Vec<Zone<'a>>, pub(crate) zones: Vec<usize>, fog: Option<Vec<bool>>, boons: bool, set_up: bool,
    pub(crate) occ: Vec<u8>, pub(crate) cost: Vec<i16>, pub(crate) prev: Vec<i32>, pub(crate) risk: Vec<f64>, pub(crate) near: Vec<u32>, pub(crate) hit: Vec<u32>, pub(crate) score: Vec<f64>, buckets: Vec<Vec<u16>>,
    pub(crate) reach: Vec<u16>, pub(crate) look_key: Vec<i32>, pub(crate) key_buf: Vec<i32>, pub(crate) spots: Vec<(i64, Option<Spot>)>, pub(crate) spot_at: Vec<u16>, pub(crate) seen: Vec<Seen>, pub(crate) seen_mates: Vec<(i32, i32, i32)>, pub(crate) seen_zones: Vec<usize>, pub(crate) keep: bool, pub(crate) seen_plan: Option<Plan>,
    pub(crate) pull: Vec<f64>, pub(crate) log: bool, trace: Vec<i32>,
}

impl<'a> Fight<'a> {
    pub fn new(m: &'a Setup, los: &'a Sight, seed: u32, log: bool) -> Fight<'a> {
        let c = (m.w * m.h) as usize;
        let u = m.sheets.iter().zip(&m.teams).map(|(s, &team)| {
            let mut pools = [0; 32];
            for &(k, n) in &s.pools { pools[k] = n; }
            Unit {
                team, x: -1, y: -1, n: s.n, hp: s.hp, max: s.hp, temp: s.temp, ac_loss: 0, st: vec![], pools, used: vec![0; s.used], ready: vec![true; s.abilities.len()], react: 1, proof: vec![],
                down: false, dead: false, ds: 0, df: 0, stable: false, conc: None, stop_regen: false, mv: 0, bon: false, slip: false, safe: false, cast: false, struck: false, gave: false, counter: false,
                hit_tick: -99, plan: if s.int > 4 { m.plans[team] } else { None }, once_tag: -1, burn: -1, moved: 0, readied: NONE, asked: -1, far: false, fought: false, once: Once::default(), stun_tag: -1, savage: -1, prowess: -1, hit_by: (NONE, -1), init: 0.0, s: Stats::default(), snap: [0; 5], snap_keys: vec![],
            }
        }).collect();
        Fight {
            m, los, r: Rng::new(seed), w: m.w, h: m.h, u, round: 0, tick: 0, cur: NONE, sid: 0, z: vec![], zones: vec![], fog: None, boons: false, set_up: false,
            occ: vec![0; c], cost: vec![-1; c], prev: vec![-1; c], risk: vec![0.0; c], near: vec![0; c], hit: vec![0; c], score: vec![f64::NAN; c], buckets: vec![],
            reach: vec![], look_key: vec![], key_buf: vec![], spots: vec![], spot_at: vec![0; 4096], seen: vec![], seen_mates: vec![], seen_zones: vec![], keep: false, seen_plan: None, pull: vec![], log, trace: vec![],
        }
    }

    /* --- recording --- */
    fn snap(&self, i: usize) -> [i32; 5] { let v = &self.u[i]; [v.x, v.y, v.hp.max(0), v.temp, if v.dead { 2 } else if v.down { 1 } else { 0 }] }
    fn resnap(&mut self, i: usize) -> bool {
        let s = self.snap(i);
        let v = &mut self.u[i];
        if s == v.snap && v.st.len() == v.snap_keys.len() && v.st.iter().zip(&v.snap_keys).all(|(a, &b)| a.def.key == b) { return false; }
        v.snap = s;
        v.snap_keys = v.st.iter().map(|s| s.def.key).collect();
        true
    }
    pub(crate) fn ev(&mut self, k: Ev, u: usize, tg: usize, d: i32, cells: i32, path: &[u16]) {
        if !self.log { return; }
        let id = |i: usize| if i == NONE { -1 } else { i as i32 };
        self.trace.extend([k as i32, id(u), id(tg), d, cells, path.len() as i32]);
        self.trace.extend(path.iter().map(|&p| p as i32));
        let at = self.trace.len();
        self.trace.push(0);
        for i in 0..self.u.len() {
            if self.resnap(i) { let (s, n) = (self.u[i].snap, self.u[i].st.len() as i32); self.trace[at] += 1; self.trace.extend([i as i32, s[0], s[1], s[2], s[3], n, s[4]]); }
        }
    }
    pub(crate) fn say(&mut self, k: Ev, u: usize) { self.ev(k, u, NONE, 0, 0, &[]); }
    pub(crate) fn say_to(&mut self, k: Ev, u: usize, tg: usize) { self.ev(k, u, tg, 0, 0, &[]); }

    /* --- who is who --- */
    pub(crate) fn sh(&self, i: usize) -> &'a Sheet { let m: &'a Setup = self.m; &m.sheets[i] }
    pub(crate) fn ab(&self, i: usize, k: usize) -> &'a Ability { &self.sh(i).abilities[k] }
    pub(crate) fn on(&self, i: usize) -> bool { !self.u[i].dead && !self.u[i].down }
    pub(crate) fn has(&self, i: usize, c: u32) -> bool { self.u[i].st.iter().any(|s| s.def.conds & c != 0) }
    pub(crate) fn has_key(&self, i: usize, k: u16) -> bool { self.u[i].st.iter().any(|s| s.def.key == k) }
    pub(crate) fn mod_any(&self, i: usize, f: impl Fn(&Mods) -> bool) -> bool { self.u[i].st.iter().any(|s| f(&s.def.m)) }
    pub(crate) fn mod_sum(&self, i: usize, f: impl Fn(&Mods) -> i32) -> i32 { self.u[i].st.iter().map(|s| f(&s.def.m)).sum() }
    pub(crate) fn can_act(&self, i: usize) -> bool { self.on(i) && !self.has(i, cond::NO_ACT) }
    /// The charmed cannot attack whoever charmed them.
    pub(crate) fn fond(&self, u: usize, v: usize) -> bool { self.u[u].st.iter().any(|s| s.src == v && s.def.conds & cond::CHARMED != 0) }
    pub(crate) fn is_foe(&self, u: usize, v: usize) -> bool { self.u[v].team != self.u[u].team && self.on(v) && !self.fond(u, v) }
    pub(crate) fn is_mate(&self, u: usize, v: usize) -> bool { self.u[v].team == self.u[u].team && self.on(v) }
    pub(crate) fn foes(&self, u: usize) -> Vec<usize> { (0..self.u.len()).filter(|&v| self.is_foe(u, v)).collect() }
    pub(crate) fn mates(&self, u: usize) -> usize { (0..self.u.len()).filter(|&v| self.is_mate(u, v)).count() }
    pub(crate) fn speed(&self, i: usize) -> i32 {
        if self.has(i, cond::NO_MOVE) { return 0; }
        let s = self.sh(i);
        let mut v = s.speed.max(s.fly) as f64;
        for q in &self.u[i].st { if q.def.m.speed > 0.0 { v *= q.def.m.speed; } }
        (v / 5.0).floor() as i32
    }
    pub(crate) fn ac(&self, i: usize) -> i32 { self.sh(i).ac - self.u[i].ac_loss + self.mod_sum(i, |m| m.ac) }
    /// A d20. Lucky creatures reroll a natural 1.
    pub(crate) fn d20(&mut self, u: usize) -> i32 { let d = self.r.die(20); if d == 1 && self.sh(u).lucky { self.r.die(20) } else { d } }
    pub(crate) fn standing(&self, team: usize) -> bool { (0..self.u.len()).any(|v| self.u[v].team == team && self.on(v)) }
    pub(crate) fn over(&self) -> bool { !self.standing(0) || !self.standing(1) }
    pub(crate) fn here(&self, i: usize) -> usize { (self.u[i].y * self.w + self.u[i].x) as usize }
    pub(crate) fn xy(&self, p: usize) -> (i32, i32) { (p as i32 % self.w, p as i32 / self.w) }

    /* --- geometry --- */
    pub(crate) fn dist(ax: i32, ay: i32, an: i32, bx: i32, by: i32, bn: i32) -> i32 {
        let dx = 0.max(bx - (ax + an - 1)).max(ax - (bx + bn - 1));
        let dy = 0.max(by - (ay + an - 1)).max(ay - (by + bn - 1));
        dx.max(dy) * 5
    }
    pub(crate) fn from(&self, x: i32, y: i32, n: i32, v: usize) -> i32 { let q = &self.u[v]; Self::dist(x, y, n, q.x, q.y, q.n) }
    pub(crate) fn ud(&self, a: usize, b: usize) -> i32 { let p = &self.u[a]; self.from(p.x, p.y, p.n, b) }
    /// 1 blocked, 2 clear, 3 half cover.
    pub(crate) fn los(&self, a: usize, b: usize) -> u8 {
        if a == b { return 2; }
        let (a, b) = if a > b { (b, a) } else { (a, b) };
        let k = a * (self.w * self.h) as usize + b;
        if !self.los.small.is_empty() {
            let c = &self.los.small[k];
            if c.get() != 0 { return c.get(); }
            let r = self.ray(a, b); c.set(r); r
        } else {
            let c = &self.los.big[(k ^ (k >> 11)) & 1_048_575];
            let (q, v) = c.get();
            if q == k as u32 { return v; }
            let r = self.ray(a, b); c.set((k as u32, r)); r
        }
    }
    fn ray(&self, a: usize, b: usize) -> u8 {
        let ((ax, ay), (bx, by)) = (self.xy(a), self.xy(b));
        let n = (bx - ax).abs().max((by - ay).abs()) * 3;
        let mut r = 2;
        for i in 1..n {
            let x = round(ax as f64 + ((bx - ax) * i) as f64 / n as f64);
            let y = round(ay as f64 + ((by - ay) * i) as f64 / n as f64);
            let c = (y * self.w + x) as usize;
            if c == a || c == b { continue; }
            match self.m.ground[c] { 1 => return 1, 3 => r = 3, _ => {} }
        }
        r
    }
    /// Is there fog in between? `blind`: how far the viewer senses without eyes.
    fn murky(&self, fog: &[bool], x: i32, y: i32, n: i32, v: (i32, i32, i32), blind: i32) -> bool {
        let d = Self::dist(x, y, n, v.0, v.1, v.2);
        if d <= 5 || blind >= d { return false; }
        let half = |a: i32, n: i32| a as f64 + (n - 1) as f64 / 2.0;
        let (ax, ay, bx, by) = (half(x, n), half(y, n), half(v.0, v.2), half(v.1, v.2));
        let k = 1f64.max((bx - ax).abs().max((by - ay).abs()).ceil());
        (0..=k as i32).any(|i| fog[(round(ay + (by - ay) * i as f64 / k) * self.w + round(ax + (bx - ax) * i as f64 / k)) as usize])
    }
    pub(crate) fn see(&self, x: i32, y: i32, n: i32, v: (i32, i32, i32), blind: i32) -> u8 {
        if let Some(f) = &self.fog { if self.murky(f, x, y, n, v, blind) { return 1; } }
        let (w, (vx, vy, vn)) = (self.w, v);
        if n == 1 && vn == 1 { return self.los((y * w + x) as usize, (vy * w + vx) as usize); }
        let (s, t) = ((n - 1).max(1) as usize, (vn - 1).max(1) as usize);
        let mut best = 1;
        for i in (0..n).step_by(s) { for j in (0..n).step_by(s) { for p in (0..vn).step_by(t) { for q in (0..vn).step_by(t) {
            match self.los(((y + i) * w + x + j) as usize, ((vy + p) * w + vx + q) as usize) { 2 => return 2, 3 => best = 3, _ => {} }
        } } } }
        best
    }
    pub(crate) fn body(&self, v: usize) -> (i32, i32, i32) { let q = &self.u[v]; (q.x, q.y, q.n) }
    /// What anyone standing there would see of `v`.
    pub(crate) fn see_unit(&self, x: i32, y: i32, n: i32, v: usize) -> u8 { self.see(x, y, n, self.body(v), 0) }
    pub(crate) fn sees(&self, a: usize, b: usize) -> u8 { let p = &self.u[a]; self.see(p.x, p.y, p.n, self.body(b), self.sh(a).blind) }
    pub(crate) fn fits(&self, i: usize, x: i32, y: i32) -> bool {
        let n = self.u[i].n;
        if x < 0 || y < 0 || x + n > self.w || y + n > self.h { return false; }
        let fly = self.sh(i).fly > 0;
        for a in 0..n { for b in 0..n { let g = self.m.ground[((y + a) * self.w + x + b) as usize]; if g == 1 || (g == 5 && !fly) { return false; } } }
        true
    }
    pub(crate) fn free(&self, i: usize, x: i32, y: i32) -> bool {
        let n = self.u[i].n;
        !self.u.iter().enumerate().any(|(j, v)| j != i && !v.dead && !v.down && v.x >= 0 && x < v.x + v.n && v.x < x + n && y < v.y + v.n && v.y < y + n)
    }

    /* --- lasting areas --- */
    pub(crate) fn zone_at(&self, z: usize, x: i32, y: i32, n: i32) -> bool {
        let q = &self.z[z];
        if q.def.follow { return self.on(q.src) && self.from(x, y, n, q.src) <= q.def.radius; }
        q.cells.as_ref().map_or(false, |c| c.touch(x, y, n))
    }
    pub(crate) fn zone_on(&self, z: usize, u: usize) -> bool { let v = &self.u[u]; self.zone_at(z, v.x, v.y, v.n) }
    pub(crate) fn zone_hits(&self, z: usize, u: usize) -> bool {
        let q = &self.z[z];
        q.def.ally.is_none() && (if q.src == u { q.def.any && !q.def.follow } else { q.def.any || self.u[q.src].team != self.u[u].team }) && !(q.def.ground && self.sh(u).fly > 0) && !q.memo.contains(&u)
    }
    pub(crate) fn bites(&self, z: usize) -> bool { let d = self.z[z].def; d.has_dmg || d.status.is_some() }
    /// Nobody can cast here.
    pub(crate) fn quiet_at(&self, p: usize, n: i32) -> bool { let (x, y) = self.xy(p); self.zones.iter().any(|&z| self.z[z].def.no_cast && self.zone_at(z, x, y, n)) }
    /// The usual damage of an area to `t`, before saves.
    pub(crate) fn zone_avg(&self, t: usize, d: &ZoneDef, up: Option<(Dice, i32)>) -> f64 {
        d.dmg.iter().enumerate().fold(0.0, |a, (i, &(q, ty))| a + (q.avg() + if i == 0 { up.map_or(0.0, |(e, k)| e.avg() * k as f64) } else { 0.0 }) * self.factor(t, ty, true, false))
    }
    pub(crate) fn rezone(&mut self) {
        self.look_key.clear();
        self.boons = self.zones.iter().any(|&z| self.z[z].def.ally.is_some());
        let mut fog: Option<Vec<bool>> = None;
        for &z in &self.zones {
            let q = &self.z[z];
            if !q.def.obscure { continue; }
            let Some(c) = &q.cells else { continue };
            let f = fog.get_or_insert_with(|| vec![false; (self.w * self.h) as usize]);
            for y in c.y0..c.y0 + c.h { for x in c.x0..c.x0 + c.w { if c.has(x, y) { f[(y * self.w + x) as usize] = true; } } }
        }
        self.fog = fog;
        if self.set_up { self.auras(); }
    }
    /// Auras that help allies: on while inside, gone when outside.
    fn auras(&mut self) {
        for u in 0..self.u.len() {
            let mut k = 0;
            while k < self.u[u].st.len() {
                let s = self.u[u].st[k];
                if s.def.aura && !(self.on(u) && self.zones.iter().any(|&z| self.z[z].src == s.src && self.z[z].def.ally.as_ref().map_or(false, |a| a.key == s.def.key) && self.zone_on(z, u))) { self.u[u].st.remove(k); } else { k += 1; }
            }
            if !self.boons || !self.on(u) { continue; }
            for z in self.zones.clone() {
                let (d, src): (&'a ZoneDef, usize) = (self.z[z].def, self.z[z].src);
                let Some(a) = &d.ally else { continue };
                if self.u[src].team == self.u[u].team && self.zone_on(z, u) && !self.has_key(u, a.key) { self.add_status(src, u, a, 0, None, 0); }
            }
        }
    }
    /// Takes the area at this place in the list away.
    pub(crate) fn drop_zone(&mut self, k: usize) -> usize { let z = self.zones.remove(k); self.rezone(); z }

    /* --- movement --- */
    /// Cheapest route to every square within `budget`. With `until`, stops at the first (cheapest) square that passes.
    pub(crate) fn flood(&mut self, i: usize, budget: i32, ghost: bool, until: Option<&dyn Fn(&Self, usize) -> bool>) -> (Vec<u16>, Option<usize>) {
        self.look_key.clear();
        self.cost.fill(-1);
        let (w, h, start, sh, m) = (self.w, self.h, self.here(i), self.sh(i), self.m);
        let mut out = Vec::with_capacity(64);
        self.cost[start] = 0;
        self.prev[start] = -1;
        let fly = sh.fly > 0;
        let ok = fly || sh.imm >> m.hazard.1 & 1 == 1 || m.ground[start] == 4;
        let steps = m.steps[slot(sh.n, fly) * 2 + ok as usize].as_ref().unwrap();
        let slow: Vec<usize> = self.zones.iter().copied().filter(|&z| self.z[z].def.difficult && self.zone_hits(z, i)).collect();
        let un = self.u[i].n;
        self.occ.fill(0);
        if !ghost {
            let team = self.u[i].team;
            for j in 0..self.u.len() {
                if j == i || !self.on(j) { continue; }
                let v = &self.u[j];
                let k = if v.team != team && (self.sh(j).rank - sh.rank).abs() < 2 { 2 } else { 1 }; // enemies can only be passed when two sizes apart
                for y in 0.max(v.y - un + 1)..h.min(v.y + v.n) { for x in 0.max(v.x - un + 1)..w.min(v.x + v.n) { let o = &mut self.occ[(y * w + x) as usize]; if *o < k { *o = k; } } }
            }
        }
        let mut buckets = std::mem::take(&mut self.buckets);
        for b in &mut buckets { b.clear(); }
        if buckets.is_empty() { buckets.push(vec![]); }
        buckets[0].push(start as u16);
        let (mut c, mut last, mut found) = (0usize, 0usize, None);
        'all: while c <= last {
            let mut q = 0;
            while q < buckets[c].len() {
                let p = buckets[c][q] as usize;
                q += 1;
                if self.cost[p] as usize != c { continue; }
                out.push(p as u16);
                if let Some(f) = until { if f(self, p) { found = Some(p); break 'all; } }
                for &(to, k) in &steps.to[steps.at[p] as usize..steps.at[p + 1] as usize] {
                    let t = to as usize;
                    let o = self.occ[t];
                    if o == 2 { continue; }
                    let mut k = if o != 0 { 2 } else { k as i32 };
                    if k == 1 && !slow.is_empty() { let (x, y) = self.xy(t); if slow.iter().any(|&z| self.zone_at(z, x, y, un)) { k = 2; } }
                    let nc = c as i32 + k;
                    let old = self.cost[t] as i32;
                    if nc <= budget && (old < 0 || nc < old) {
                        self.cost[t] = nc as i16;
                        self.prev[t] = p as i32;
                        let nc = nc as usize;
                        while buckets.len() <= nc { buckets.push(vec![]); }
                        buckets[nc].push(to);
                        last = last.max(nc);
                    }
                }
            }
            c += 1;
        }
        self.buckets = buckets;
        (out, found)
    }
    pub(crate) fn path_to(&self, cell: usize) -> Vec<u16> {
        let (mut p, mut c) = (vec![], cell as i32);
        while c >= 0 { p.push(c as u16); c = self.prev[c as usize]; }
        p.reverse();
        p
    }

    /* --- conditions --- */
    /// `src` is None when only guessing, before anyone in particular tries it.
    pub(crate) fn immune(&self, t: usize, d: &StatusDef, src: Option<usize>) -> bool {
        let s = self.sh(t);
        if let Some(src) = src {
            if d.shrug && self.u[t].proof.contains(&(src, d.key)) { return true; }        // shook this one off before
            if d.cap > 0 && self.u.iter().filter(|v| v.st.iter().any(|q| q.src == src && q.def.key == d.key)).count() as i32 >= d.cap { return true; }
        }
        if s.rank > d.max_rank || (d.max_hp > 0 && self.u[t].hp > d.max_hp) || d.only.map_or(false, |m| m >> s.kind & 1 == 0) || d.not >> s.kind & 1 == 1 { return true; }
        if d.conds & cond::FRIGHTENED != 0 && (0..self.u.len()).any(|v| self.u[v].team == self.u[t].team && self.sh(v).courage && self.can_act(v) && self.ud(v, t) <= 10) { return true; }
        s.cond_imm & d.conds != 0 || (d.charm && s.cond_imm & cond::CHARMED != 0)
    }
    /// `stat` and `dc` are what the ability that caused it uses, for effects that do not name their own.
    pub(crate) fn add_status(&mut self, src: usize, t: usize, d: &'a StatusDef, conc: i32, stat: Option<usize>, dc: i32) -> bool {
        if self.immune(t, d, Some(src)) { return false; }
        if let Some(i) = self.u[t].st.iter().position(|s| s.def.key == d.key) {
            self.shield_hp(t, d);
            if d.has_until || conc == 0 { let s = &mut self.u[t].st[i]; s.left = s.left.max(if d.rounds != 0 { d.rounds } else { 1 }); s.src = src; }
            return false;
        }
        let how = if d.save_ends != 0 { d.save_ends } else { d.save_hurt };
        let save = if how == 0 { None } else { Some((if how >= 2 { how as usize - 2 } else { d.save_stat.or(stat).unwrap_or(WIS) }, if d.dc != 0 { d.dc } else if dc != 0 { dc } else { 10 })) };
        self.sid += 1;
        let s = Status { id: self.sid, def: d, src, left: if d.rounds != 0 { d.rounds } else { 10 }, save, conc, born: self.tick };
        self.u[t].st.push(s);
        self.shield_hp(t, d);
        if self.has(t, cond::NO_ACT) { self.drop_conc(t); }
        true
    }
    fn shield_hp(&mut self, t: usize, d: &StatusDef) { if let Some(q) = d.temp { let n = self.r.roll(q, false); let v = &mut self.u[t]; v.temp = v.temp.max(n); } }
    pub(crate) fn remove(&mut self, u: usize, id: i32) {
        let Some(i) = self.u[u].st.iter().position(|s| s.id == id) else { return };
        let s = self.u[u].st.remove(i);
        if s.conc != 0 { self.end_conc(s.src, s.conc); }
        self.say(Ev::Cond, u);
    }
    pub(crate) fn remove_where(&mut self, u: usize, f: impl Fn(&Self, &Status<'a>) -> bool) {
        let list = self.u[u].st.clone();
        for s in list { if f(self, &s) { self.remove(u, s.id); } }
    }
    /// A concentration spell that holds nobody any more is not worth holding.
    pub(crate) fn end_conc(&mut self, u: usize, id: i32) {
        if id != 0 && self.u[u].conc.map_or(false, |c| c.0 == id) && !self.u.iter().any(|v| v.st.iter().any(|s| s.conc == id)) && !self.zones.iter().any(|&z| self.z[z].conc == id) { self.u[u].conc = None; }
    }
    pub(crate) fn drop_conc(&mut self, u: usize) {
        let Some((id, _)) = self.u[u].conc.take() else { return };
        for v in &mut self.u { v.st.retain(|s| s.conc != id); }
        for k in (0..self.zones.len()).rev() { if k < self.zones.len() && self.z[self.zones[k]].conc == id { self.drop_zone(k); } }
        self.say(Ev::Conc, u);
    }

    /* --- damage and healing --- */
    pub(crate) fn factor(&self, t: usize, ty: u8, magical: bool, weapon: bool) -> f64 {
        let (s, b) = (self.sh(t), 1u32 << ty);
        let m = if b & PIERCING_SLASHING_BLUDGEONING != 0 && !magical && weapon { b | NONMAGICAL } else { b };
        if s.imm & m != 0 { return 0.0; }
        (if s.res & m != 0 || self.u[t].st.iter().any(|q| q.def.m.resist & (m | ANY_TYPE) != 0) { 0.5 } else { 1.0 }) * if s.vuln & b != 0 { 2.0 } else { 1.0 }
    }
    /// Deals damage that has already been rolled. Returns the hit points actually lost.
    pub(crate) fn hurt(&mut self, src: usize, t: usize, parts: &[(i32, u8)], b: Blow) -> i32 {
        if self.u[t].dead { return 0; }
        let sh = self.sh(t);
        let less;
        let mut parts = parts;
        if src != NONE && !sh.rx(When::Brace).is_empty() { if let Some(p) = self.braced(t, parts) { less = p; parts = &less; } }
        let foe = src != NONE && self.u[src].team != self.u[t].team;
        let (mut total, mut radiant) = (0, false);
        for &(amt, ty) in parts {
            let f = self.factor(t, ty, b.magical, b.weapon);
            let v = (amt.max(0) as f64 * f).floor() as i32;
            // Protection somebody cast on the target is credited to them instead.
            if f < 1.0 && src != NONE && !(f == 0.5 && sh.res >> ty & 1 == 0 && self.mod_any(t, |m| m.resist != 0)) { self.u[src].s.resisted += amt - v; }
            total += v;
            if v > 0 { if sh.regen > 0 && sh.regen_stop >> ty & 1 == 1 { self.u[t].stop_regen = true; } if ty == RADIANT { radiant = true; } }
        }
        if self.u[t].down { // hitting someone who is dying
            if total > 0 { self.u[t].df += if b.crit { 2 } else { 1 }; if self.u[t].df >= 3 { self.die(t); } }
            return 0;
        }
        let soak = self.u[t].temp.min(total);
        self.u[t].temp -= soak;
        let eff = self.u[t].hp.min(total - soak);
        self.u[t].hp -= total - soak;
        self.u[t].s.taken += eff;
        if foe { self.u[t].hit_tick = self.tick; let s = &mut self.u[src].s; s.dmg += eff + soak; s.over += total - soak - eff; }
        if total > 0 && !self.u[t].st.is_empty() {
            for s in self.u[t].st.clone() {
                if s.def.end_on_dmg { self.remove(t, s.id); }
                else if s.def.save_hurt != 0 && self.u[t].hp > 0 && s.src != t {
                    let (stat, dc) = s.save.unwrap_or((WIS, 10));
                    if self.save(t, stat, dc, SaveBy { conds: s.def.conds, magic: true, ..SaveBy::default() }) { self.remove(t, s.id); if s.def.shrug { self.u[t].proof.push((s.src, s.def.key)); } }
                }
            }
        }
        if self.u[t].hp <= 0 {
            if sh.undead_fort && !radiant && !b.crit && self.r.die(20) + sh.saves[CON] >= 5 + total { self.u[t].hp = 1; self.ev(Ev::Dmg, t, NONE, total, 0, &[]); return eff; }
            if sh.relentless && !self.u[t].once.relentless { self.u[t].once.relentless = true; self.u[t].hp = 1; self.ev(Ev::Dmg, t, NONE, total, 0, &[]); return eff; }
            let left = -self.u[t].hp;
            self.u[t].hp = 0;
            if foe { let k = self.sh(src).kill_temp; let v = &mut self.u[src]; v.s.kills += 1; v.temp = v.temp.max(k); }
            self.ev(Ev::Dmg, t, NONE, total, 0, &[]);
            if sh.pc && left < self.u[t].max { self.fall(t); } else { self.die(t); }
            return eff;
        }
        self.ev(Ev::Dmg, t, NONE, total, 0, &[]);
        if self.u[t].conc.is_some() && total > 0 && !self.save(t, CON, 10.max(total / 2), SaveBy { conc: true, ..SaveBy::default() }) { self.drop_conc(t); }
        eff
    }
    fn fall(&mut self, t: usize) {
        let v = &mut self.u[t];
        v.down = true; v.ds = 0; v.df = 0; v.s.downs += 1;
        self.drop_conc(t);
        self.u[t].st.retain(|s| s.conc != 0);
        self.say(Ev::Down, t);
    }
    pub(crate) fn die(&mut self, t: usize) {
        let v = &mut self.u[t];
        v.dead = true; v.down = false; v.hp = 0;
        self.drop_conc(t);
        for k in (0..self.zones.len()).rev() { if k < self.zones.len() && self.z[self.zones[k]].src == t && self.z[self.zones[k]].def.follow { self.drop_zone(k); } }
        for v in 0..self.u.len() { self.remove_where(v, |_, s| s.src == t && s.def.conds & cond::GRAPPLED != 0); }
        for v in 0..self.u.len() { self.remove_where(v, |_, s| s.src == t && (s.def.bound || s.def.conds & cond::CHARMED != 0)); }
        for s in std::mem::take(&mut self.u[t].st) { if s.conc != 0 { self.end_conc(s.src, s.conc); } }
        self.say(Ev::Dead, t);
        let sh: &'a Sheet = self.sh(t);
        if let Some((radius, ab)) = &sh.burst {
            let near: Vec<usize> = (0..self.u.len()).filter(|&v| !self.u[v].dead && v != t && self.ud(v, t) <= *radius).collect();
            let rolled: Vec<(i32, u8)> = ab.dmg.iter().map(|&(q, ty)| (self.r.roll(q, false), ty)).collect();
            if !near.is_empty() { let n = if self.log { self.aura_cells(t, *radius).len() } else { 0 }; self.ev(Ev::Cast, t, NONE, 0, n, &[]); }
            for v in near { self.resolve_save(t, v, ab, &rolled, 0); }
        }
    }
    /// `src` is NONE when nobody did it.
    pub(crate) fn heal(&mut self, src: usize, t: usize, amt: i32) {
        if self.u[t].dead || self.mod_any(t, |m| m.no_heal) { return; }
        let (h, was) = (amt.min(self.u[t].max - self.u[t].hp), self.u[t].down);
        self.u[t].hp += h;
        if was && h > 0 {
            let v = &mut self.u[t];
            v.down = false; v.ds = 0; v.df = 0;
            if !self.free(t, self.u[t].x, self.u[t].y) { self.nudge(t); }
            self.sid += 1;
            let s = Status { id: self.sid, def: &self.m.common.prone, src: t, left: 99, save: None, conc: 0, born: self.tick };
            self.u[t].st.push(s);
        }
        if src != NONE { self.u[src].s.heal += h; }
        if h > 0 { self.ev(Ev::Heal, t, NONE, h, 0, &[]); }
    }
    fn nudge(&mut self, u: usize) {
        let (x, y) = (self.u[u].x, self.u[u].y);
        for r in 1..6 { for dy in -r..=r { for dx in -r..=r {
            if self.fits(u, x + dx, y + dy) && self.free(u, x + dx, y + dy) { self.u[u].x += dx; self.u[u].y += dy; return; }
        } } }
    }
    /// Pushed aside when it cannot stay where it is.
    pub(crate) fn settle(&mut self, u: usize) { if self.on(u) && !self.free(u, self.u[u].x, self.u[u].y) { self.nudge(u); } }

    /* --- saving throws --- */
    fn save_bonus(&self, t: usize, stat: usize) -> i32 {
        let b = self.sh(t).saves[stat] + self.mod_sum(t, |m| m.saves) + if stat == DEX { self.mod_sum(t, |m| m.dex_save) } else { 0 };
        b + (0..self.u.len()).find(|&v| self.u[v].team == self.u[t].team && self.sh(v).save_aura > 0 && self.can_act(v) && self.ud(v, t) <= 10).map_or(0, |v| self.sh(v).save_aura)
    }
    fn save_adv(&self, t: usize, stat: usize, o: SaveBy) -> i32 {
        let s = self.sh(t);
        let a = (o.magic && s.magic_res) || s.save_adv & o.conds != 0 || (o.conc && s.war_caster) || s.save_stat_adv >> stat & 1 == 1 || self.mod_any(t, |m| m.save_adv >> stat & 1 == 1) || (stat == DEX && s.danger_sense);
        a as i32 - (stat == DEX && self.has(t, cond::RESTRAINED)) as i32
    }
    pub(crate) fn save_chance(&self, t: usize, stat: usize, dc: i32, o: SaveBy) -> f64 {
        if (stat == STR || stat == DEX) && self.has(t, cond::HELPLESS) { return 0.0; }
        let mut b = self.save_bonus(t, stat) as f64;
        for s in &self.u[t].st { if let Some(d) = s.def.m.save_dice { b += d.avg(); } }
        twice(clamp(((21 - dc) as f64 + b) / 20.0, 0.0, 1.0), self.save_adv(t, stat, o))
    }
    pub(crate) fn save(&mut self, t: usize, stat: usize, dc: i32, o: SaveBy) -> bool {
        if (stat == STR || stat == DEX) && self.has(t, cond::HELPLESS) { return self.big_fail(t, stat, dc, o); }
        let a = self.save_adv(t, stat, o);
        let mut d = self.d20(t);
        if a != 0 { let e = self.d20(t); d = if a > 0 { d.max(e) } else { d.min(e) }; }
        let mut v = d + self.save_bonus(t, stat);
        for i in 0..self.u[t].st.len() { if let Some(q) = self.u[t].st[i].def.m.save_dice { v += self.r.roll(q, false); } }
        v >= dc || self.big_fail(t, stat, dc, o)
    }
    /// Second tries for a save that matters.
    fn big_fail(&mut self, t: usize, stat: usize, dc: i32, o: SaveBy) -> bool {
        if !o.severe || o.again { return false; }
        if self.u[t].once.indomitable < self.sh(t).indomitable { self.u[t].once.indomitable += 1; return self.save(t, stat, dc, SaveBy { again: true, ..o }); }
        if self.second(t) { return self.save(t, stat, dc, SaveBy { again: true, ..o }); }
        false
    }
    pub(crate) fn second(&mut self, u: usize) -> bool { if self.u[u].once.second < self.sh(u).second { self.u[u].once.second += 1; true } else { false } }

    /* --- turns --- */
    fn start_turn(&mut self, u: usize) -> bool {
        self.tick += 1;
        self.cur = u;
        let sh = self.sh(u);
        { let v = &mut self.u[u]; v.cast = false; v.moved = 0; v.struck = false; v.bon = false; v.slip = false; v.readied = NONE; v.safe = sh.flyby; }
        // Effects that last until this creature's turn comes round.
        for v in 0..self.u.len() {
            let ids: Vec<i32> = self.u[v].st.iter().filter(|s| s.src == u && s.def.until == Until::SrcStart && s.born != self.tick).map(|s| s.id).collect();
            for id in ids { if let Some(s) = self.u[v].st.iter_mut().find(|s| s.id == id) { s.left -= 1; if s.left <= 0 { self.remove(v, id); } } }
        }
        for k in (0..self.zones.len()).rev() {
            let Some(&z) = self.zones.get(k) else { continue };
            if self.z[z].src != u || self.z[z].innate { continue; }
            self.z[z].left -= 1;
            if self.z[z].left > 0 { continue; }
            self.drop_zone(k);
            let c = self.z[z].conc;
            if c != 0 && self.u[u].conc.map_or(false, |q| q.0 == c) { self.drop_conc(u); }
        }
        if self.boons { self.auras(); }
        for z in self.zones.clone() { if self.z[z].def.drift != 0 && self.z[z].src == u && self.z[z].c >= 0 { self.drift(z); } }
        if self.u[u].down {
            let d = self.r.die(20);
            if d == 20 { self.heal(NONE, u, 1); }
            else {
                let v = &mut self.u[u];
                if d == 1 { v.df += 2; } else if d < 10 { v.df += 1; } else { v.ds += 1; }
                self.say(Ev::Death, u);
                if self.u[u].df >= 3 { self.die(u); } else if self.u[u].ds >= 3 { self.u[u].stable = true; }
            }
            if !self.on(u) { return false; }
        }
        self.u[u].react = if self.mod_any(u, |m| m.no_react) { 0 } else { 1 + sh.extra_react };
        self.say(Ev::Turn, u);
        for (i, a) in sh.abilities.iter().enumerate() { if let Limit::Recharge(k) = a.limit { if !self.u[u].ready[i] && self.r.die(6) >= k { self.u[u].ready[i] = true; } } }
        if sh.survivor > 0 && self.u[u].hp * 2 <= self.u[u].max { self.heal(u, u, sh.survivor); }
        if sh.regen > 0 { if !self.u[u].stop_regen { self.heal(u, u, sh.regen); } self.u[u].stop_regen = false; }
        self.remove_where(u, |me, s| (s.def.bound || s.def.conds & cond::GRAPPLED != 0) && (!me.can_act(s.src) || me.ud(u, s.src) > me.sh(s.src).reach.max(5)));
        if !self.u[u].st.is_empty() {
            for s in self.u[u].st.clone() {
                if let Some((q, ty)) = s.def.dot { if self.on(u) { let n = self.r.roll(q, false); self.hurt(s.src, u, &[(n, ty)], Blow { weapon: true, ..MAGIC }); } }
                if s.def.temp_turn != 0 { let v = &mut self.u[u]; v.temp = v.temp.max(s.def.temp_turn); }
            }
        }
        if sh.fly == 0 && self.on(u) && self.m.ground[self.here(u)] == 4 { self.enter(u); }
        for z in self.zones.clone() { if self.on(u) && self.bites(z) && !self.z[z].def.step && self.zone_hits(z, u) && self.z[z].hit[u] != self.tick && self.zone_on(z, u) { self.zone_bite(z, u); } }
        self.on(u)
    }
    fn end_turn(&mut self, u: usize) {
        for s in self.u[u].st.clone() {
            let Some(i) = self.u[u].st.iter().position(|q| q.id == s.id) else { continue };
            if s.def.until == Until::TgtEnd && s.born != self.tick {
                self.u[u].st[i].left -= 1;
                if self.u[u].st[i].left <= 0 { self.remove(u, s.id); continue; }
            }
            let Some((stat, dc)) = s.save else { continue };
            if s.def.save_hurt != 0 || s.born == self.tick || !self.on(u) { continue; }
            if self.save(u, stat, dc, SaveBy { conds: s.def.conds, magic: true, ..SaveBy::default() }) { self.remove(u, s.id); if s.def.shrug { self.u[u].proof.push((s.src, s.def.key)); } }
            else if let Some(w) = &s.def.worsen { self.u[u].st.retain(|q| q.id != s.id); self.add_status(s.src, u, w, 0, None, 0); self.say(Ev::Cond, u); }
        }
    }
    fn take_turn(&mut self, u: usize) {
        self.u[u].s.turns += 1;
        if let Some(lock) = self.u[u].st.iter().find(|s| s.def.conds & cond::NO_ACT != 0).map(|s| s.def.conds) {
            self.u[u].s.lost += 1;
            self.say(Ev::Lost, u);
            if lock & cond::FLEEING != 0 && !self.has(u, cond::NO_MOVE) { self.flee(u); }
            return;
        }
        self.search(u);
        let sh = self.sh(u);
        self.u[u].mv = self.speed(u);
        self.u[u].fought = false;
        self.u[u].gave = false;
        if self.u[u].mv > 0 { if let Some(id) = self.u[u].st.iter().find(|s| s.def.conds & cond::PRONE != 0).map(|s| s.id) { self.u[u].mv /= 2; self.remove(u, id); } }
        self.u[u].bon = !self.mod_any(u, |m| m.one_attack);
        self.u[u].slip = sh.nimble;
        if sh.reckless && !sh.ranged { self.add_status(u, u, &self.m.common.reckless, 0, None, 0); }
        self.carry_on(u);
    }
    /// Hidden creatures are found by any enemy that gets them in view.
    pub(crate) fn search(&mut self, u: usize) {
        for v in 0..self.u.len() {
            if self.u[v].team == self.u[u].team { continue; }
            if let Some(id) = self.u[v].st.iter().find(|s| s.def.key == KEY_HIDDEN).map(|s| s.id) { if self.sees(u, v) != 1 { self.remove(v, id); } }
        }
    }

    /* --- setting up --- */
    fn deploy(&mut self) -> bool {
        let (w, h) = (self.w, self.h);
        for team in 0..2 {
            let mut us: Vec<usize> = (0..self.u.len()).filter(|&i| self.u[i].team == team).collect();
            us.sort_by_key(|&i| (-self.u[i].n, self.sh(i).ranged));
            let edge = (w as f64 * 0.24).floor() as i32;
            let far = w - 1 - 2 * edge;
            let (mid, half) = ((w - 1) as f64 / 2.0, far.min(16) as f64 / 2.0);
            let front = if far <= 16 { if team == 0 { edge } else { w - 1 - edge } } else if team == 0 { 1.max((mid - half).floor() as i32) } else { (w - 2).min((mid + half).ceil() as i32) };
            let (x0, x1, y0, y1) = if w * h > 1600 { (0.max(front - 14), w.min(front + 15), 0.max((h >> 1) - 22), h.min((h >> 1) + 22)) } else { (0, w, 0, h) };
            for i in us {
                let (n, sh) = (self.u[i].n, self.sh(i));
                let ground = self.m.terrain[slot(n, sh.fly > 0)].as_ref().unwrap();
                let (mut b, mut bs) = (None, 1e9);
                for y in y0..y1 { for x in x0..x1 {
                    let (p, k) = ((y * w + x) as usize, self.m.ground[(y * w + x) as usize]);
                    if ground[p] == 0 || !self.free(i, x, y) || k == 4 || k == 5 { continue; }
                    let ahead = if team == 0 { x + n - 1 - front } else { front - x };
                    if ahead > 0 { continue; }
                    let want = if sh.ranged { 3 } else { 0 };
                    let s = (-ahead - want).abs() as f64 * 2.0 + (y as f64 + n as f64 / 2.0 - h as f64 / 2.0).abs() + self.r.next() * 1.5;
                    if s < bs { bs = s; b = Some((x, y)); }
                } }
                if b.is_none() {
                    'a: for y in 0..h { for x in 0..w { if self.fits(i, x, y) && self.free(i, x, y) && (((x * 2) < w) == (team == 0)) { b = Some((x, y)); break 'a; } } }
                }
                if b.is_none() {
                    'b: for x in 0..w { for y in 0..h { let q = if team == 0 { x } else { w - 1 - x }; if self.fits(i, q, y) && self.free(i, q, y) { b = Some((q, y)); break 'b; } } }
                }
                let Some((x, y)) = b else { return false };
                self.u[i].x = x; self.u[i].y = y;
            }
        }
        true
    }
    /// Plays the whole fight. `None` when the map has no room for everybody.
    pub fn run(mut self) -> Option<Outcome> {
        if !self.deploy() { return None; }
        for i in 0..self.u.len() {
            let sh = self.sh(i);
            for d in &sh.always { self.add_status(i, i, d, 0, None, 0); }
            for d in &sh.innate { let n = self.u.len(); self.zones.push(self.z.len()); self.z.push(Zone { def: d, up: None, src: i, left: 999, hit: vec![-1; n], conc: 0, cells: None, c: -1, area: None, pool: d.pool, innate: true, memo: vec![] }); }
            let mut d = self.r.die(20);
            if sh.init_adv > 0 { d = d.max(self.r.die(20)); }
            self.u[i].init = (d + sh.dex_mod + sh.init) as f64 + self.r.next() * 0.5;
        }
        self.set_up = true;
        if !self.zones.is_empty() { self.rezone(); }
        let mut order: Vec<usize> = (0..self.u.len()).collect();
        order.sort_by(|&a, &b| self.u[b].init.partial_cmp(&self.u[a].init).unwrap());
        if self.log { for i in 0..self.u.len() { self.resnap(i); } }
        while self.round < self.m.max_rounds && !self.over() {
            self.round += 1;
            self.say(Ev::Round, NONE);
            // Areas outlive whoever made them, but not for ever.
            for k in (0..self.zones.len()).rev() {
                let Some(&z) = self.zones.get(k) else { continue };
                if self.u[self.z[z].src].dead && !self.z[z].def.follow { self.z[z].left -= 1; if self.z[z].left <= 0 { self.drop_zone(k); } }
            }
            for &u in &order {
                if self.over() { break; }
                if self.u[u].dead || self.u[u].stable { continue; }
                if self.start_turn(u) && !self.over() { self.take_turn(u); if self.on(u) { self.end_turn(u); } }
                for v in &mut self.u { if v.stable && !v.down { v.stable = false; } }
            }
        }
        let winner = match (self.standing(0), self.standing(1)) { (true, false) => 0, (false, true) => 1, _ => -1 };
        self.say(Ev::End, NONE);
        let mut totals = vec![winner, self.round];
        for v in &self.u { let s = &v.s; totals.extend([v.hp.max(0), v.dead as i32, v.down as i32, s.downs, s.dmg, s.taken, s.over, s.resisted, s.kills, s.crits, s.turns, s.lost, s.heal]); }
        Some(Outcome { winner, rounds: self.round, totals, trace: self.trace })
    }
}
