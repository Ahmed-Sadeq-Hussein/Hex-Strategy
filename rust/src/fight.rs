//! One fight. The order of every dice roll and every comparison follows js/engine.js, so the same seed gives the same fight.
//! This file holds the state, the rules and the turn order; `react.rs` has attacks and reactions, `think.rs` how creatures choose, `act.rs` what they do.

use crate::setup::*;
use crate::think::Opt;
use std::cell::Cell;
use std::rc::Rc;

pub(crate) const NONE: usize = usize::MAX;

/// Condition bits, in the order `js/rust-bridge.js` numbers them.
pub(crate) mod cond {
    pub const BLINDED: u32 = 1; pub const CHARMED: u32 = 1 << 1; pub const GRAPPLED: u32 = 1 << 2; pub const INCAPACITATED: u32 = 1 << 3; pub const PARALYZED: u32 = 1 << 4;
    pub const PETRIFIED: u32 = 1 << 5; pub const POISONED: u32 = 1 << 6; pub const PRONE: u32 = 1 << 7; pub const RESTRAINED: u32 = 1 << 8; pub const STUNNED: u32 = 1 << 9; pub const UNCONSCIOUS: u32 = 1 << 10;
    pub const FRIGHTENED: u32 = 1 << 11; pub const INVISIBLE: u32 = 1 << 12; pub const FLEEING: u32 = 1 << 13; pub const STUCK: u32 = 1 << 14;
    pub const HALTED: u32 = 1 << 15; pub const BANISHED: u32 = 1 << 16;           // told to stand still, and out of this world
    pub const HELPLESS: u32 = PARALYZED | PETRIFIED | STUNNED | UNCONSCIOUS;        // fails Strength and Dexterity saves
    pub const NO_ACT: u32 = HELPLESS | INCAPACITATED | FLEEING | HALTED | BANISHED;
    pub const BREAKS_CONC: u32 = NO_ACT & !HALTED;
    pub const NO_MOVE: u32 = HELPLESS | GRAPPLED | RESTRAINED | STUCK | HALTED | BANISHED;
    pub const ATTACKS_BADLY: u32 = BLINDED | POISONED | PRONE | RESTRAINED | FRIGHTENED | FLEEING;
    pub const EASY_TO_HIT: u32 = HELPLESS | BLINDED | RESTRAINED;
    pub const MELEE_CRIT: u32 = PARALYZED | UNCONSCIOUS;
    /// How much of a creature's turn each condition is worth taking away.
    pub const WORTH: [f64; 17] = [0.5, 0.0, 0.12, 1.0, 1.4, 1.2, 0.3, 0.25, 0.5, 1.25, 1.2, 0.3, 0.0, 0.9, 0.0, 1.0, 0.8];
}
pub(crate) const STR: usize = 0;
pub(crate) const DEX: usize = 1;
pub(crate) const CON: usize = 2;
pub(crate) const WIS: usize = 4;
pub(crate) const BLUDGEONING: u8 = 0;
pub(crate) const PIERCING: u8 = 1;
pub(crate) const PIERCING_SLASHING_BLUDGEONING: u32 = 0b111;
pub(crate) const FIRE: u8 = 5;
pub(crate) const FORCE: u8 = 6;
pub(crate) const PSYCHIC: u8 = 10;
pub(crate) const RADIANT: u8 = 11;
pub(crate) const NONMAGICAL: u32 = 1 << 13;
pub(crate) const ANY_TYPE: u32 = 1 << 14;
pub(crate) const KI: usize = 10;
pub(crate) const SORCERY: usize = 11;
const KEY_HIDDEN: u16 = 3;
/// Sees through fog, for working out who an area reaches.
pub(crate) const THROUGH: i32 = 9999;

/// Event numbers, matching EVENTS in `js/rust-bridge.js`.
#[derive(Clone, Copy)]
pub(crate) enum Ev { Round, Turn, Move, Hit, Miss, Dmg, Dead, Cond, Heal, Buff, Lost, Dash, End, Cast, Save, Down, Death, Conc, Zone, Blink, Form, Spawn, Gone, Door }

#[derive(Clone)]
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
    /// `low`: every die counts as at least this much; below 0, a 1 is rolled again, once.
    pub(crate) fn roll_low(&mut self, d: Dice, crit: bool, low: i32) -> i32 {
        let mut t = 0;
        for _ in 0..d.n.abs() * if crit { 2 } else { 1 } { let v = self.die(d.faces); t += if low < 0 && v == 1 { self.die(d.faces) } else { v.max(low) }; }
        d.flat + if d.n < 0 { -t } else { t }
    }
    /// The same, but the worst die is rolled again when it came up in its lower half.
    pub(crate) fn roll_best(&mut self, d: Dice, crit: bool, low: i32) -> i32 {
        let (mut t, mut worst, low) = (d.flat, 0, low.max(1));
        for _ in 0..d.n * if crit { 2 } else { 1 } { let v = self.die(d.faces).max(low); t += v; if worst == 0 || v < worst { worst = v; } }
        if worst != 0 && worst * 2 <= d.faces { t - worst + self.die(d.faces).max(low) } else { t }
    }
    pub(crate) fn rolls(&mut self, d: Dice, times: i32, low: i32) -> i32 { (0..times).map(|_| self.roll_low(d, false, low)).sum() }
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

/// The same, with a third try on an advantage for sharp eyes.
pub(crate) fn odds(p: f64, edge: i32, keen: bool) -> f64 { if edge > 0 && keen { 1.0 - (1.0 - p) * (1.0 - p) * (1.0 - p) } else { twice(p, edge) } }

/// Where the map keeps the ground for a body like this.
fn slot_of(s: &Sheet) -> usize { slot(s.n, s.fly > 0) }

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
pub(crate) struct Status<'a> { pub id: i32, pub def: &'a StatusDef, pub src: usize, pub left: i32, pub save: Option<(usize, i32)>, pub conc: i32, pub born: i32,
    /// Whether magic resistance helps to shake it off.
    pub magic: bool,
    /// Mirror images left.
    pub images: i32 }
/// A lasting area. Areas are never thrown away during a fight, so that one that ends halfway through a step can still finish it.
#[derive(Clone)]
pub(crate) struct Zone<'a> { pub def: &'a ZoneDef, pub up: Option<(Dice, i32)>, pub src: usize, pub left: i32, pub hit: Vec<i32>, pub conc: i32, pub cells: Option<Rc<Cells>>, pub c: i32, pub area: Option<Area>, pub pool: i32, pub innate: bool, pub memo: Vec<usize> }

/// What one creature did, for the results page. Kept apart from `Unit`, so that imagined moves neither copy nor change it.
#[derive(Clone, Default)]
pub struct Stats {
    pub downs: i32, pub dmg: i32, pub taken: i32, pub over: i32, pub resisted: i32, pub kills: i32, pub crits: i32, pub turns: i32, pub lost: i32, pub heal: i32, pub aoe_casts: i32, pub aoe_hits: i32,
    pub assist: f64, pub prevented: f64, pub control: f64,
    /// Damage taken from enemies by type, and what each ability did, both in the order they first came up.
    pub types: Vec<(u8, i32)>, pub by: Vec<By>,
}
#[derive(Clone, Copy)]
pub struct By { pub name: u32, pub uses: i32, pub dmg: i32, pub hits: i32 }
impl Stats {
    fn by(&mut self, name: u32) -> &mut By {
        let k = self.by.iter().position(|b| b.name == name).unwrap_or_else(|| { self.by.push(By { name, uses: 0, dmg: 0, hits: 0 }); self.by.len() - 1 });
        &mut self.by[k]
    }
    pub(crate) fn used(&mut self, name: u16) { self.by(name as u32).uses += 1; }
    fn note(&mut self, name: u32, d: i32) { let b = self.by(name); b.dmg += d; b.hits += 1; }
}
/// Damage from touching somebody, which is named after them instead of after an ability.
pub(crate) const TOUCHING: u32 = 1 << 16;
#[derive(Clone, Copy, Default)]
pub(crate) struct Once { pub relentless: bool, pub luck: bool, pub surge: i32, pub stone: i32, pub indomitable: i32, pub second: i32, pub fury: i32, pub hurl: bool, pub own_luck: bool, pub orc_fury: bool, pub fort: i32 }

#[derive(Clone)]
pub(crate) struct Unit<'a> {
    pub team: usize, pub x: i32, pub y: i32, pub n: i32, pub hp: i32, pub max: i32, pub temp: i32, pub ac_loss: i32, pub st: Vec<Status<'a>>, pub pools: [i32; 32], pub used: Vec<i32>, pub react: i32, pub proof: Vec<(usize, u16)>,
    pub down: bool, pub dead: bool, pub ds: i32, pub df: i32, pub stable: bool, pub conc: Option<(i32, u16)>, pub conc_level: i32, pub died: i32, pub stop_regen: bool, pub mv: i32, pub bon: bool, pub slip: bool, pub safe: bool, pub cast: bool, pub struck: bool, pub gave: bool, pub counter: bool,
    pub hit_tick: i32, pub plan: Option<Plan>, pub once_tag: i32, pub burn: i32, pub moved: i32, pub readied: Option<&'a Ability>, pub asked: i32, pub far: bool, pub fought: bool, pub once: Once, pub stun_tag: i32, pub savage: i32, pub prowess: i32, pub slay: i32, pub hit_by: (usize, i32), pub init: f64,
    /// Feats: when it last gave its luck away, sharpened a blow, pushed somebody or dashed; whom it will push; who got past it; and whether it is about to strike back.
    pub dry: i32, pub pierced: i32, pub crushed: i32, pub rushed: i32, pub crush: Option<usize>, pub brushed: (usize, i32), pub spite: bool,
    /// Its sheet right now, and the body waiting underneath while it wears another shape.
    pub sh: &'a Sheet, pub base: Option<Body<'a>>,
    /// Legendary actions left, the ones already used since its last turn, and legendary resistances left.
    pub leg: i32, pub leg_done: Vec<usize>, pub leg_res: i32,
    /// For somebody called in during the fight: by whom, with which ability, held by which concentration, until which round.
    pub summoner: usize, pub by: u16, pub from: i32, pub until: i32,
    /// The round it has to sit out.
    pub wait: i32,
    /// Gone altogether, leaving no body; and a body that has been used already.
    pub gone: bool, pub raised: bool,
    snap: [i32; 5], snap_keys: Vec<u16>,
}
#[derive(Clone)]
pub(crate) struct Body<'a> { sh: &'a Sheet, hp: i32, max: i32, n: i32 }
#[derive(Clone, Copy)]
pub(crate) struct Spot { pub p: usize, pub s: f64, pub cov: u8, pub d: i32 }
#[derive(Clone, Copy)]
pub(crate) struct Seen { pub x: i32, pub y: i32, pub n: i32, pub reach: i32, pub run: i32, pub pen: f64, pub area: bool }
#[derive(Clone, Copy, Default)]
pub(crate) struct SaveBy { pub magic: bool, pub conds: u32, pub conc: bool, pub severe: bool, pub again: bool,
    /// Cast from right beside the target; or the one hurting it makes concentrating harder.
    pub close: bool, pub harry: bool,
    /// Added to the roll for standing behind something.
    pub cover: i32,
    /// Damage that saving avoids, credited to whoever's help made the difference.
    pub worth: f64 }
/// How damage arrives: magical or not, by weapon or not (which matters for "nonmagical weapons"), and whether it was a critical hit.
#[derive(Clone, Copy)]
pub(crate) struct Blow { pub magical: bool, pub weapon: bool, pub crit: bool,
    /// Already worked out: what a beast shape could not soak up.
    pub raw: bool,
    /// What it counts under: an ability, status or area by key, or TOUCHING.
    pub name: u32,
    /// How many separate hits this is for concentration, when it is more than one.
    pub darts: i32 }
pub(crate) const MAGIC: Blow = Blow { magical: true, weapon: false, crit: false, raw: false, name: 0, darts: 0 };
/// Magical damage that counts under this key.
pub(crate) fn magic(key: u16) -> Blow { Blow { name: key as u32, ..MAGIC } }

/// What is left of a turn besides the action itself: whole extra actions, a quick attack, Action Surges, and how far dashing has got.
#[derive(Clone, Copy)]
pub(crate) struct Rest { pub more: i32, pub quick: bool, pub surge: i32, pub dashed: f64 }

pub struct Outcome { pub winner: i32, pub rounds: i32, pub totals: Vec<i32>, pub trace: Vec<i32>, pub report: Vec<f64> }

pub struct Fight<'a> {
    pub(crate) m: &'a Setup, pub(crate) los: &'a Sight, pub(crate) r: Rng, pub(crate) w: i32, pub(crate) h: i32, pub(crate) u: Vec<Unit<'a>>, pub(crate) round: i32, pub(crate) tick: i32, pub(crate) cur: usize, pub(crate) sid: i32,
    /// The very start of a turn, when that turn is still to come.
    dawn: bool,
    /// Who goes when, and whose turn it is. Nobody's during legendary actions.
    pub(crate) order: Vec<usize>, pub(crate) acting: usize,
    /// Every area made so far, and the ones still there.
    pub(crate) z: Vec<Zone<'a>>, pub(crate) zones: Vec<usize>, fog: Option<Vec<bool>>, boons: bool, set_up: bool,
    /// Squares filled by conjured stone, or None while there are none, and the damage done to each.
    pub(crate) solid: Option<Vec<bool>>, pub(crate) cracks: Vec<(usize, i32)>,
    pub(crate) occ: Vec<u8>, pub(crate) cost: Vec<i16>, pub(crate) prev: Vec<i32>, pub(crate) risk: Vec<f64>, pub(crate) near: Vec<u32>, pub(crate) hit: Vec<u32>, pub(crate) score: Vec<f64>, buckets: Vec<Vec<u16>>,
    pub(crate) reach: Vec<u16>, pub(crate) look_key: Vec<i32>, pub(crate) key_buf: Vec<i32>, pub(crate) spots: Vec<(i64, Option<Spot>)>, pub(crate) spot_at: Vec<u16>, pub(crate) seen: Vec<Seen>, pub(crate) seen_mates: Vec<(i32, i32, i32)>, pub(crate) seen_zones: Vec<usize>, pub(crate) keep: bool, pub(crate) gaze: i32, pub(crate) seen_plan: Option<Plan>,
    pub(crate) pull: Vec<f64>, pub(crate) log: bool, trace: Vec<i32>,
    seed: u32,
    /// Only imagining: nobody thinks ahead inside somebody else's thoughts.
    pub(crate) trial: bool,
    /// One for each creature, and one more for each that is called in. `curve`: each side's share of its hit points as every round begins, and at the end.
    pub(crate) s: Vec<Stats>, curve: Vec<f64>,
}

/// Everything about a fight that can change, put aside while a creature plays a move out in its head.
pub(crate) struct Saved<'a> { u: Vec<Unit<'a>>, z: Vec<Zone<'a>>, zones: Vec<usize>, order: Vec<usize>, r: Rng, round: i32, pub tick: i32, cur: usize, sid: i32, acting: usize, log: bool, cracks: Vec<(usize, i32)> }

impl<'a> Fight<'a> {
    pub fn new(m: &'a Setup, los: &'a Sight, seed: u32, log: bool) -> Fight<'a> {
        let c = (m.w * m.h) as usize;
        let u: Vec<Unit> = m.sheets.iter().zip(&m.teams).map(|(s, &team)| Self::unit(m, s, team)).collect();
        let s = vec![Stats::default(); u.len()];
        Fight {
            m, los, r: Rng::new(seed), w: m.w, h: m.h, u, round: 0, tick: 0, cur: NONE, sid: 0, dawn: false, order: vec![], acting: NONE, z: vec![], zones: vec![], fog: None, boons: false, set_up: false, solid: None, cracks: vec![],
            occ: vec![0; c], cost: vec![-1; c], prev: vec![-1; c], risk: vec![0.0; c], near: vec![0; c], hit: vec![0; c], score: vec![f64::NAN; c], buckets: vec![],
            reach: vec![], look_key: vec![], key_buf: vec![], spots: vec![], spot_at: vec![0; 4096], seen: vec![], seen_mates: vec![], seen_zones: vec![], keep: false, seen_plan: None, gaze: 0, pull: vec![], log, trace: vec![], seed, trial: false, s, curve: vec![],
        }
    }

    fn unit(m: &'a Setup, s: &'a Sheet, team: usize) -> Unit<'a> {
        let mut pools = [0; 32];
        for &(k, n) in &s.pools { pools[k] = n; }
        let used = s.abilities.iter().flat_map(|a| &a.forms).fold(s.used, |n, &k| n.max(m.sheets[k].used));
        Unit {
            team, x: -1, y: -1, n: s.n, hp: s.hp, max: s.hp, temp: s.temp, ac_loss: 0, st: vec![], pools, used: vec![0; used], react: 1, proof: vec![],
            down: false, dead: false, ds: 0, df: 0, stable: false, conc: None, conc_level: 0, died: -99, stop_regen: false, mv: 0, bon: false, slip: false, safe: false, cast: false, struck: false, gave: false, counter: false,
            hit_tick: -99, plan: if s.int > 4 { m.plans[team] } else { None }, once_tag: -1, burn: -1, moved: 0, readied: None, asked: -1, far: false, fought: false, once: Once::default(), stun_tag: -1, savage: -1, prowess: -1, slay: -1, hit_by: (NONE, -1), init: 0.0, dry: 0, pierced: -1, crushed: -1, rushed: -1, crush: None, brushed: (NONE, -1), spite: false,
            sh: s, base: None, leg: s.legendary, leg_done: vec![], leg_res: s.leg_res, summoner: NONE, by: 0, from: 0, until: 0, wait: -1, gone: false, raised: false, snap: [i32::MIN; 5], snap_keys: vec![],
        }
    }

    /* --- recording --- */
    fn snap(&self, i: usize) -> [i32; 5] { let v = &self.u[i]; [v.x, v.y, v.hp.max(0), v.temp, if v.gone { 3 } else if v.dead { 2 } else if v.down { 1 } else { 0 }] }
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
    pub(crate) fn sh(&self, i: usize) -> &'a Sheet { self.u[i].sh }
    pub(crate) fn ab(&self, i: usize, k: usize) -> &'a Ability { &self.sh(i).abilities[k] }
    pub(crate) fn on(&self, i: usize) -> bool { !self.u[i].dead && !self.u[i].down }
    pub(crate) fn has(&self, i: usize, c: u32) -> bool { self.u[i].st.iter().any(|s| s.def.conds & c != 0) }
    pub(crate) fn has_key(&self, i: usize, k: u16) -> bool { self.u[i].st.iter().any(|s| s.def.key == k) }
    pub(crate) fn mod_any(&self, i: usize, f: impl Fn(&Mods) -> bool) -> bool { self.u[i].st.iter().any(|s| f(&s.def.m)) }
    pub(crate) fn mod_sum(&self, i: usize, f: impl Fn(&Mods) -> i32) -> i32 { self.u[i].st.iter().map(|s| f(&s.def.m)).sum() }
    pub(crate) fn can_act(&self, i: usize) -> bool { self.on(i) && !self.has(i, cond::NO_ACT) }
    /// The charmed cannot attack whoever charmed them.
    pub(crate) fn fond(&self, u: usize, v: usize) -> bool { self.u[u].st.iter().any(|s| s.src == v && s.def.conds & cond::CHARMED != 0) }
    pub(crate) fn is_foe(&self, u: usize, v: usize) -> bool { self.u[v].team != self.u[u].team && self.on(v) && !self.fond(u, v) && !self.banished(v) }
    pub(crate) fn banished(&self, v: usize) -> bool { self.has(v, cond::BANISHED) }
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
    /// A d20. Lucky creatures reroll a natural 1, unless they have just given their luck to a friend.
    pub(crate) fn d20(&mut self, u: usize) -> i32 {
        let d = self.r.die(20);
        if d != 1 { return d; }
        if self.sh(u).lucky && self.u[u].dry == 0 { return self.r.die(20); }
        let Some(v) = (0..self.u.len()).find(|&v| v != u && self.u[v].team == self.u[u].team && self.sh(v).bountiful && self.can_react(v) && self.ud(v, u) <= 30) else { return d };
        self.u[v].react -= 1;
        self.u[v].dry = self.tick;
        self.r.die(20)
    }
    /// Called-in help does not keep a side in the fight on its own.
    pub(crate) fn standing(&self, team: usize) -> bool { (0..self.u.len()).any(|v| self.u[v].team == team && self.u[v].summoner == NONE && self.on(v)) }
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
        let r = self.map_los(a, b);
        if r != 1 && self.solid.as_ref().map_or(false, |s| self.walled(s, a.min(b), a.max(b))) { 1 } else { r }
    }
    /// Does conjured stone stand in between?
    fn walled(&self, solid: &[bool], a: usize, b: usize) -> bool {
        let ((ax, ay), (bx, by)) = (self.xy(a), self.xy(b));
        let n = (bx - ax).abs().max((by - ay).abs()) * 3;
        (1..n).any(|i| {
            let c = (round(ay as f64 + ((by - ay) * i) as f64 / n as f64) * self.w + round(ax as f64 + ((bx - ax) * i) as f64 / n as f64)) as usize;
            c != a && c != b && solid[c]
        })
    }
    /// Is there no conjured stone where a body of size `n` would stand?
    pub(crate) fn gap(&self, n: i32, x: i32, y: i32) -> bool {
        self.solid.as_ref().map_or(true, |s| !(0..n).any(|i| (0..n).any(|j| s[((y + i) * self.w + x + j) as usize])))
    }
    /// The same for the map alone, which never changes.
    fn map_los(&self, a: usize, b: usize) -> u8 {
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
    pub(crate) fn fits(&self, i: usize, x: i32, y: i32) -> bool { self.fits_as(i, self.u[i].n, x, y) }
    fn fits_as(&self, i: usize, n: i32, x: i32, y: i32) -> bool {
        if x < 0 || y < 0 || x + n > self.w || y + n > self.h { return false; }
        let fly = self.sh(i).fly > 0;
        for a in 0..n { for b in 0..n { let g = self.m.ground[((y + a) * self.w + x + b) as usize]; if g == 1 || (g == 5 && !fly) { return false; } } }
        self.gap(n, x, y)
    }
    pub(crate) fn free(&self, i: usize, x: i32, y: i32) -> bool { self.free_as(i, self.u[i].n, x, y) }
    fn free_as(&self, i: usize, n: i32, x: i32, y: i32) -> bool {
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
        self.redraw();
        if self.set_up { self.auras(); }
    }
    /// Works out again where there is fog and stone.
    pub(crate) fn redraw(&mut self) {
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
        let mut solid: Option<Vec<bool>> = None;
        for &z in &self.zones {
            let q = &self.z[z];
            if q.def.solid == 0 { continue; }
            let Some(c) = &q.cells else { continue };
            let f = solid.get_or_insert_with(|| vec![false; (self.w * self.h) as usize]);
            for y in c.y0..c.y0 + c.h { for x in c.x0..c.x0 + c.w { if c.has(x, y) { f[(y * self.w + x) as usize] = true; } } }
        }
        self.solid = solid;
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
                if self.u[src].team == self.u[u].team && self.zone_on(z, u) && !self.has_key(u, a.key) { self.add_status(src, u, a, 0, None, 0, false); }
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
        let (un, walls) = (self.u[i].n, self.solid.is_some());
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
                    if walls {
                        let ((x, y), (px, py)) = (self.xy(t), self.xy(p));
                        if !self.gap(un, x, y) || (x != px && y != py && !(self.gap(un, x, py) && self.gap(un, px, y))) { continue; }
                    }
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
        if self.banished(t) { return true; }
        if let Some(src) = src {
            if d.shrug && self.u[t].proof.contains(&(src, d.key)) { return true; }        // shook this one off before
            if d.cap > 0 && self.u.iter().filter(|v| v.st.iter().any(|q| q.src == src && q.def.key == d.key)).count() as i32 >= d.cap { return true; }
        }
        if s.rank > d.max_rank || (d.max_hp > 0 && self.u[t].hp > d.max_hp) || d.only.map_or(false, |m| m >> s.kind & 1 == 0) || d.not >> s.kind & 1 == 1 { return true; }
        if d.conds & cond::FRIGHTENED != 0 && (0..self.u.len()).any(|v| self.u[v].team == self.u[t].team && self.sh(v).courage && self.can_act(v) && self.ud(v, t) <= self.aura_of(v)) { return true; }
        if (d.charm || d.conds & cond::CHARMED != 0) && (0..self.u.len()).any(|v| self.u[v].team == self.u[t].team && self.sh(v).devotion && self.can_act(v) && self.ud(v, t) <= self.aura_of(v)) { return true; }
        s.cond_imm & d.conds != 0 || (d.charm && s.cond_imm & cond::CHARMED != 0)
    }
    /// `stat` and `dc` are what the ability that caused it uses, for effects that do not name their own.
    pub(crate) fn add_status(&mut self, src: usize, t: usize, d: &'a StatusDef, conc: i32, stat: Option<usize>, dc: i32, magic: bool) -> bool {
        if self.immune(t, d, Some(src)) { return false; }
        if let Some(i) = self.u[t].st.iter().position(|s| s.def.key == d.key) {
            self.shield_hp(t, d);
            if d.has_until || conc == 0 { let s = &mut self.u[t].st[i]; s.left = s.left.max(if d.rounds != 0 { d.rounds } else { 1 }); s.src = src; }
            return false;
        }
        let how = if d.save_ends != 0 { d.save_ends } else { d.save_hurt };
        let save = if how == 0 { None } else { Some((if how >= 2 { how as usize - 2 } else { d.save_stat.or(stat).unwrap_or(WIS) }, if d.dc != 0 { d.dc } else if dc != 0 { dc } else { 10 })) };
        self.sid += 1;
        let s = Status { id: self.sid, def: d, src, left: if d.rounds != 0 { d.rounds } else { 10 }, save, conc, born: self.tick, magic, images: d.images };
        self.u[t].st.push(s);
        self.shield_hp(t, d);
        if self.has(t, cond::BREAKS_CONC) { self.drop_conc(t); }
        if d.conds & cond::BANISHED != 0 { // whoever it held is free, and so is it
            for v in 0..self.u.len() { self.remove_where(v, |_, s| s.src == t && (s.def.bound || s.def.conds & cond::GRAPPLED != 0)); }
            self.remove_where(t, |_, s| s.src != t && s.def.conds & cond::GRAPPLED != 0);
        }
        if self.has(t, cond::NO_ACT | cond::NO_MOVE) { self.u[t].st.retain(|s| !(s.src == t && s.def.m.dis_against && s.def.m.save_adv >> DEX & 1 == 1)); }   // no dodging while stunned or held
        true
    }
    fn shield_hp(&mut self, t: usize, d: &StatusDef) { if let Some(q) = d.temp { let n = self.r.roll(q, false); let v = &mut self.u[t]; v.temp = v.temp.max(n); } }
    fn lie_down(&mut self, t: usize) {
        self.sid += 1;
        let s = Status { id: self.sid, def: &self.m.common.prone, src: t, left: 99, save: None, conc: 0, born: self.tick, magic: false, images: 0 };
        self.u[t].st.push(s);
    }
    /// When Haste ends, its target loses the next turn.
    fn slump(&mut self, t: usize, by: usize) {
        if !self.on(t) { return; }
        self.sid += 1;
        let s = Status { id: self.sid, def: &self.m.common.lethargic, src: by, left: 1, save: None, conc: 0, born: if self.dawn && self.cur == t { self.tick - 1 } else { self.tick }, magic: false, images: 0 };
        self.u[t].st.push(s);
    }
    pub(crate) fn remove(&mut self, u: usize, id: i32) {
        let Some(i) = self.u[u].st.iter().position(|s| s.id == id) else { return };
        let s = self.u[u].st.remove(i);
        if s.def.conds & cond::UNCONSCIOUS != 0 && self.on(u) && self.u[u].hp > 0 && !self.has(u, cond::PRONE | cond::UNCONSCIOUS) && self.sh(u).cond_imm & cond::PRONE == 0 { self.lie_down(u); }
        if s.def.crash { self.slump(u, s.src); }
        if s.conc != 0 { self.end_conc(s.src, s.conc); }
        self.say(Ev::Cond, u);
    }
    pub(crate) fn remove_where(&mut self, u: usize, f: impl Fn(&Self, &Status<'a>) -> bool) {
        let list = self.u[u].st.clone();
        for s in list { if f(self, &s) { self.remove(u, s.id); } }
    }
    /// A concentration spell that holds nobody any more is not worth holding.
    pub(crate) fn end_conc(&mut self, u: usize, id: i32) {
        if id != 0 && self.u[u].conc.map_or(false, |c| c.0 == id) && !self.u.iter().any(|v| v.st.iter().any(|s| s.conc == id) || (v.from == id && !v.dead)) && !self.zones.iter().any(|&z| self.z[z].conc == id) { self.u[u].conc = None; }
    }
    pub(crate) fn drop_conc(&mut self, u: usize) {
        let Some((id, _)) = self.u[u].conc.take() else { return };
        for v in 0..self.u.len() {
            for s in self.u[v].st.clone() { if s.conc == id { self.u[v].st.retain(|q| q.id != s.id); if s.def.crash { self.slump(v, s.src); } } }
        }
        for k in (0..self.zones.len()).rev() { if k < self.zones.len() && self.z[self.zones[k]].conc == id { self.drop_zone(k); } }
        for v in 0..self.u.len() { if self.u[v].from == id && !self.u[v].dead { self.vanish(v); } }
        self.say(Ev::Conc, u);
    }

    /* --- damage and healing --- */
    pub(crate) fn factor(&self, t: usize, ty: u8, magical: bool, weapon: bool) -> f64 {
        let (s, b) = (self.sh(t), 1u32 << ty);
        let m = if b & PIERCING_SLASHING_BLUDGEONING != 0 && !magical && weapon { b | NONMAGICAL } else { b };
        if s.imm & m != 0 { return 0.0; }
        (if s.res & m != 0 || self.u[t].st.iter().any(|q| q.def.m.resist & (m | ANY_TYPE) != 0 || q.def.conds & cond::PETRIFIED != 0) { 0.5 } else { 1.0 }) * if s.vuln & b != 0 { 2.0 } else { 1.0 }
    }
    /// Holding on to a spell through pain. Every dart of a Magic Missile is a hit of its own.
    fn jolt(&mut self, t: usize, total: i32, darts: i32, src: usize) {
        let (n, harry) = (darts.max(1), src != NONE && self.u[src].team != self.u[t].team && self.sh(src).mage_slayer);
        for _ in 0..n { if self.u[t].conc.is_some() && !self.save(t, CON, 10.max(total / n / 2), SaveBy { conc: true, harry, ..SaveBy::default() }) { self.drop_conc(t); } }
    }
    /// Deals damage that has already been rolled. Returns the hit points actually lost.
    pub(crate) fn hurt(&mut self, src: usize, t: usize, parts: &[(i32, u8)], b: Blow) -> i32 {
        if self.u[t].dead || self.banished(t) { return 0; }
        let sh = self.sh(t);
        let less;
        let mut parts = parts;
        if src != NONE && !b.raw && !sh.rx(When::Brace).is_empty() { if let Some(p) = self.braced(t, parts) { less = p; parts = &less; } }
        let foe = src != NONE && self.u[src].team != self.u[t].team;
        let (mut total, mut radiant, mut first, mut drink) = (0, false, None, 0);
        for &(amt, ty) in parts {
            let mut f = if b.raw { 1.0 } else { self.factor(t, ty, b.magical, b.weapon) };
            if f == 0.5 && src != NONE && !b.weapon && self.sh(src).pierce >> ty & 1 == 1 { f = 1.0; }
            if f == 0.0 && ty as i32 == sh.absorb { drink += amt.max(0); }
            let v = (amt.max(0) as f64 * f).floor() as i32;
            // Protection somebody cast on the target is credited to them instead.
            if f < 1.0 {
                let help = if f == 0.5 && sh.res >> ty & 1 == 0 { self.u[t].st.iter().find(|s| s.def.m.resist != 0).map(|s| s.src) } else { None };
                if let Some(h) = help { self.s[h].prevented += (amt - v).min(self.u[t].hp) as f64; } else if src != NONE { self.s[src].resisted += amt - v; }
            }
            total += v;
            if v > 0 { if foe { let l = &mut self.s[t].types; match l.iter().position(|q| q.0 == ty) { Some(k) => l[k].1 += v, None => l.push((ty, v)) } } first = first.or(Some(ty)); if sh.regen > 0 && sh.regen_stop >> ty & 1 == 1 { self.u[t].stop_regen = true; } if ty == RADIANT { radiant = true; } }
        }
        if drink > 0 { self.heal(t, t, drink); }
        if self.u[t].down { // hitting someone who is dying
            if total > 0 { let v = &mut self.u[t]; v.df += if b.crit { 2 } else { 1 }; if v.stable { v.stable = false; v.ds = 0; } if self.u[t].df >= 3 { self.die(t); } }
            return 0;
        }
        let soak = self.u[t].temp.min(total);
        self.u[t].temp -= soak;
        if self.u[t].base.is_some() { // a borrowed body takes it first
            let x = total - soak;
            let took = self.u[t].hp.min(x);
            self.u[t].hp -= took;
            if foe { self.u[t].hit_tick = self.tick; let s = &mut self.s[src]; s.dmg += took + soak; s.note(b.name, took + soak); }
            self.ev(Ev::Dmg, t, NONE, total, 0, &[]);
            if self.u[t].hp <= 0 { self.unform(t); self.say(Ev::Form, t); if x > took { self.hurt(src, t, &[(x - took, first.unwrap_or(FORCE))], Blow { raw: true, ..b }); } }
            if total > 0 && self.on(t) { self.jolt(t, total, b.darts, src); }
            return took;
        }
        let eff = self.u[t].hp.min(total - soak);
        self.u[t].hp -= total - soak;
        self.s[t].taken += eff;
        if foe { self.u[t].hit_tick = self.tick; let s = &mut self.s[src]; s.dmg += eff + soak; s.over += total - soak - eff; s.note(b.name, eff + soak); }
        if total > 0 && !self.u[t].st.is_empty() {
            for s in self.u[t].st.clone() {
                if s.def.end_on_dmg { self.remove(t, s.id); }
                else if s.def.save_hurt != 0 && self.u[t].hp > 0 && s.src != t {
                    let (stat, dc) = s.save.unwrap_or((WIS, 10));
                    if self.save(t, stat, dc, SaveBy { conds: s.def.conds, magic: s.magic, ..SaveBy::default() }) { self.remove(t, s.id); if s.def.shrug { self.u[t].proof.push((s.src, s.def.key)); } }
                }
            }
        }
        if self.u[t].hp <= 0 {
            if sh.undead_fort && !radiant && !b.crit && self.r.die(20) + sh.saves[CON] >= 5 + total { self.u[t].hp = 1; self.ev(Ev::Dmg, t, NONE, total, 0, &[]); return eff; }
            if sh.relentless && !self.u[t].once.relentless { self.u[t].once.relentless = true; self.u[t].hp = 1; if sh.orc_fury { self.u[t].spite = true; } self.ev(Ev::Dmg, t, NONE, total, 0, &[]); return eff; }
            if sh.relentless_rage && -self.u[t].hp < self.u[t].max && self.has_key(t, crate::setup::RAGE) { // harder every time
                let (was, dc) = (self.u[t].hp, 10 + 5 * self.u[t].once.fury);
                self.u[t].once.fury += 1;
                self.u[t].hp = 1;
                if self.save(t, CON, dc, SaveBy::default()) { self.ev(Ev::Dmg, t, NONE, total, 0, &[]); return eff; }
                self.u[t].hp = was;
            }
            let left = -self.u[t].hp;
            self.u[t].hp = 0;
            if foe { let k = self.sh(src).kill_temp; self.s[src].kills += 1; let v = &mut self.u[src]; v.temp = v.temp.max(k); }
            self.ev(Ev::Dmg, t, NONE, total, 0, &[]);
            if sh.pc && left < self.u[t].max { self.fall(t); } else { self.die(t); }
            return eff;
        }
        self.ev(Ev::Dmg, t, NONE, total, 0, &[]);
        if total > 0 { self.jolt(t, total, b.darts, src); }
        eff
    }
    /* --- changing shape: a second body with its own hit points. Damage past them carries over. --- */
    /// The nearest place where a body of size `n` fits.
    pub(crate) fn room(&self, u: usize, n: i32) -> Option<(i32, i32)> {
        let (x, y) = (self.u[u].x, self.u[u].y);
        for r in 0..3i32 { for dy in -r..=r { for dx in -r..=r {
            if dx.abs().max(dy.abs()) == r && self.fits_as(u, n, x + dx, y + dy) && self.free_as(u, n, x + dx, y + dy) { return Some((x + dx, y + dy)); }
        } } }
        None
    }
    pub(crate) fn become_form(&mut self, u: usize, k: usize) {
        let m: &'a Setup = self.m;
        let f = &m.sheets[k];
        let Some((x, y)) = self.room(u, f.n) else { return };
        let v = &mut self.u[u];
        let quicker = (f.speed.max(f.fly) - v.sh.speed.max(v.sh.fly)).div_euclid(5);
        v.base = Some(Body { sh: v.sh, hp: v.hp, max: v.max, n: v.n });
        v.sh = f; v.hp = f.hp; v.max = f.hp; v.n = f.n; v.x = x; v.y = y;
        self.look_key.clear();
        self.u[u].mv = 0.max(self.speed(u).min(self.u[u].mv + quicker));
        self.say(Ev::Form, u);
        self.enter(u);
    }
    fn unform(&mut self, u: usize) {
        let v = &mut self.u[u];
        let Some(b) = v.base.take() else { return };
        v.sh = b.sh; v.hp = b.hp; v.max = b.max; v.n = b.n;
        self.look_key.clear();
    }

    /* --- summoning --- */
    fn vanish(&mut self, v: usize) {
        { let q = &mut self.u[v]; q.dead = true; q.gone = true; q.down = false; q.hp = 0; q.st.clear(); }
        self.drop_conc(v);
        for w in &mut self.u { w.st.retain(|q| !(q.src == v && (q.def.bound || q.def.conds & (cond::CHARMED | cond::GRAPPLED) != 0))); }
        self.say(Ev::Gone, v);
    }
    /// The dead body a "raise the dead" ability would use, if there is one close by.
    fn body_for(&self, u: usize, s: &Summon, kinds: u32) -> Option<usize> {
        (0..self.u.len()).find(|&v| { let q = &self.u[v]; q.dead && !q.gone && !q.raised && kinds >> q.sh.kind & 1 == 1 && self.ud(u, v) <= s.range + self.u[u].mv * 5 })
    }
    /// Which of the offered groups helps most right now: enough bodies to matter, tough enough to last. Its sheet, how many, and what that is worth.
    pub(crate) fn pick_summon(&self, u: usize, ab: &Ability, slot: i32) -> Option<(usize, i32, f64)> {
        let s = ab.summon.as_ref()?;
        let room = 30 - self.u.iter().filter(|v| v.team == self.u[u].team && !v.dead).count() as i32;
        let turns = 0.6f64.max(self.est() - 0.4);
        if s.max > 0 && self.u.iter().filter(|v| v.summoner == u && v.by == ab.key && !v.dead).count() as i32 >= s.max { return None; }
        if let Some(k) = s.corpse { self.body_for(u, s, k)?; }
        let mut b: Option<(usize, i32, f64)> = None;
        for &(k, count, need) in &s.list {
            let n = count.min(room);
            if slot < need || n < 1 { continue; }
            let sh = &self.m.sheets[k];
            let v = n as f64 * (sh.threat * turns * 0.75 + sh.hp.min(60) as f64 * 0.12);
            if b.map_or(true, |b| v > b.2) { b = Some((k, n, v)); }
        }
        b
    }
    pub(crate) fn summon(&mut self, u: usize, ab: &Ability, slot: i32, conc: i32) {
        let (Some(s), Some((k, count, _))) = (&ab.summon, self.pick_summon(u, ab, slot)) else { return };
        let (m, foes) = (self.m, self.foes(u));
        let body = s.corpse.and_then(|k| self.body_for(u, s, k));
        if let Some(b) = body { self.u[b].raised = true; }
        let (sh, un) = (&m.sheets[k], self.u[u].n);
        for made in 0..count as usize {
            let kid = self.u.len();
            self.u.push(Self::unit(m, sh, self.u[u].team));
            self.s.resize(self.u.len(), Stats::default());
            let ground = m.terrain[slot_of(sh)].as_ref().unwrap();
            let ((cx, cy, _), (ux, uy, _)) = (self.body(body.unwrap_or(u)), self.body(u));
            let r = self.w.max(self.h).min((if body.is_some() { 10 } else { s.range } + 4) / 5 + 1);
            let (mut at, mut bs) = (None, 1e9);
            for y in 0.max(cy - r)..=(self.h - 1).min(cy + r) { for x in 0.max(cx - r)..=(self.w - 1).min(cx + r) {
                let g = ground[(y * self.w + x) as usize];
                let d = Self::dist(x, y, sh.n, ux, uy, un);
                if (g != 1 && g != 2) || !self.free(kid, x, y) || !self.gap(sh.n, x, y) || (body.is_none() && d > s.range) { continue; }
                let v = match body {
                    Some(b) => self.from(x, y, sh.n, b) as f64,
                    None => { let near = foes.iter().fold(99, |n, &e| n.min(self.from(x, y, sh.n, e))); (near - if sh.ranged { 30 } else { 5 }).abs() as f64 + d as f64 * 0.1 }
                };
                if v < bs && self.see_unit(x, y, sh.n, u) != 1 { bs = v; at = Some((x, y)); }
            } }
            let Some((x, y)) = at else { self.u.pop(); break };
            for z in &mut self.z { z.hit.push(-1); }
            let until = self.round + s.rounds;
            { let v = &mut self.u[kid]; v.x = x; v.y = y; v.summoner = u; v.by = ab.key; v.from = conc; v.until = until; }
            for d in &sh.always { self.add_status(kid, kid, d, 0, None, 0, false); }
            for d in &sh.innate { self.innate(kid, d); self.rezone(); }
            // It acts right after whoever called it, or at the end of the round when called on someone else's turn.
            if u == self.acting { let i = self.order.iter().position(|&q| q == u).unwrap_or(0); self.order.insert(i + 1 + made, kid); } else { self.order.push(kid); self.u[kid].wait = self.round; }
            self.say(Ev::Spawn, kid);
        }
    }
    /// An area that is always around this creature.
    fn innate(&mut self, i: usize, d: &'a ZoneDef) {
        self.zones.push(self.z.len());
        self.z.push(Zone { def: d, up: None, src: i, left: 999, hit: vec![-1; self.u.len()], conc: 0, cells: None, c: -1, area: None, pool: d.pool, innate: true, memo: vec![] });
    }
    fn fall(&mut self, t: usize) {
        let v = &mut self.u[t];
        v.down = true; v.ds = 0; v.df = 0;
        self.s[t].downs += 1;
        self.drop_conc(t);
        // What was done to it lasts. Its own stances and Rage end, and whoever held it lets go.
        let mut st = std::mem::take(&mut self.u[t].st);
        st.retain(|s| s.conc != 0 || (!s.def.aura && !s.def.bound && s.def.conds & (cond::PRONE | cond::GRAPPLED) == 0 && s.def.key != RAGE && s.def.key != HIDDEN && (self.u[s.src].team != self.u[t].team || (s.left > 1 && matches!(s.def.until, Until::SrcStart | Until::TgtEnd)))));
        self.u[t].st = st;
        self.say(Ev::Down, t);
    }
    pub(crate) fn die(&mut self, t: usize) {
        self.unform(t);
        let round = self.round;
        let v = &mut self.u[t];
        v.dead = true; v.down = false; v.hp = 0; v.died = round;
        let (from, who) = (v.from, v.summoner);
        if from != 0 { self.end_conc(who, from); }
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
            for v in near { self.resolve_save(t, v, ab, &rolled, 0, None, 0); }
        }
    }
    /// `src` is NONE when nobody did it.
    pub(crate) fn heal(&mut self, src: usize, t: usize, amt: i32) {
        if self.u[t].dead || self.mod_any(t, |m| m.no_heal) || self.banished(t) { return; }
        let (h, was) = (amt.min(self.u[t].max - self.u[t].hp), self.u[t].down);
        self.u[t].hp += h;
        if was && h > 0 {
            let v = &mut self.u[t];
            v.down = false; v.ds = 0; v.df = 0;
            if !self.free(t, self.u[t].x, self.u[t].y) { self.nudge(t); }
            self.lie_down(t);
        }
        if src != NONE { self.s[src].heal += h; }
        if h > 0 { self.ev(Ev::Heal, t, NONE, h, 0, &[]); }
    }
    /// Someone who died in the last minute can still be called back.
    pub(crate) fn fallen(&self, u: usize) -> Vec<usize> {
        (0..self.u.len()).filter(|&t| { let v = &self.u[t]; v.team == self.u[u].team && v.dead && !v.gone && !v.raised && v.summoner == NONE && v.died >= 0 && self.round - v.died < 10 && !v.sh.undead && !v.sh.construct }).collect()
    }
    pub(crate) fn revive(&mut self, t: usize) {
        { let v = &mut self.u[t]; v.dead = false; v.down = false; v.ds = 0; v.df = 0; v.stable = false; v.hp = 1; v.st.clear(); v.temp = 0; }
        if !self.free(t, self.u[t].x, self.u[t].y) { self.nudge(t); }
        self.lie_down(t);
        self.ev(Ev::Heal, t, NONE, 1, 0, &[]);
    }
    /// Attacking or casting a spell gives plain Invisibility away.
    pub(crate) fn reveal(&mut self, u: usize) { if self.u[u].st.iter().any(|s| s.def.frail) { self.remove_where(u, |_, s| s.def.frail); } }
    fn nudge(&mut self, u: usize) {
        let (x, y) = (self.u[u].x, self.u[u].y);
        for r in 1..6 { for dy in -r..=r { for dx in -r..=r {
            if self.fits(u, x + dx, y + dy) && self.free(u, x + dx, y + dy) { self.u[u].x += dx; self.u[u].y += dy; return; }
        } } }
    }
    /// Pushed aside when it cannot stay where it is.
    pub(crate) fn settle(&mut self, u: usize) { if self.on(u) && !self.free(u, self.u[u].x, self.u[u].y) { self.nudge(u); } }

    /* --- saving throws --- */
    /// How far a paladin's auras reach.
    fn aura_of(&self, v: usize) -> i32 { if self.sh(v).wide_aura { 30 } else { 10 } }
    fn save_bonus(&self, t: usize, stat: usize) -> i32 {
        let b = self.sh(t).saves[stat] + self.mod_sum(t, |m| m.saves) + if stat == DEX { self.mod_sum(t, |m| m.dex_save) } else { 0 };
        b + (0..self.u.len()).find(|&v| self.u[v].team == self.u[t].team && self.sh(v).save_aura > 0 && self.can_act(v) && self.ud(v, t) <= self.aura_of(v)).map_or(0, |v| self.sh(v).save_aura)
    }
    fn save_adv(&self, t: usize, stat: usize, o: SaveBy) -> i32 {
        let s = self.sh(t);
        let a = (o.magic && s.magic_res) || s.save_adv & o.conds != 0 || (o.conc && s.war_caster) || s.save_stat_adv >> stat & 1 == 1 || self.mod_any(t, |m| m.save_adv >> stat & 1 == 1) || (stat == DEX && s.danger_sense) || (o.close && s.mage_slayer);
        a as i32 - o.harry as i32 - (stat == DEX && self.has(t, cond::RESTRAINED)) as i32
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
        let mut v = d + self.save_bonus(t, stat) + o.cover;
        let mut helped = NONE;
        for i in 0..self.u[t].st.len() { if let Some(q) = self.u[t].st[i].def.m.save_dice { let x = self.r.roll(q, false); if v < dc && v + x >= dc { helped = self.u[t].st[i].src; } v += x; } }
        if v >= dc && helped != NONE { self.s[helped].prevented += o.worth; }
        if v >= dc { return true; }
        if let Some(q) = self.sh(t).own_luck {
            if o.severe && v + 10 >= dc && !self.u[t].once.own_luck {
                self.u[t].once.own_luck = true;
                v += self.r.roll(q, false);
                self.say(Ev::Buff, t);
                if v >= dc { return true; }
            }
        }
        self.big_fail(t, stat, dc, o)
    }
    /// Second tries for a save that matters.
    fn big_fail(&mut self, t: usize, stat: usize, dc: i32, o: SaveBy) -> bool {
        if !o.severe { return false; }
        if !o.again {
            if self.u[t].once.indomitable < self.sh(t).indomitable { self.u[t].once.indomitable += 1; return self.save(t, stat, dc, SaveBy { again: true, ..o }); }
            if self.second(t) { return self.save(t, stat, dc, SaveBy { again: true, ..o }); }
        }
        if self.u[t].leg_res > 0 { self.u[t].leg_res -= 1; return true; }      // legendary resistance
        false
    }
    pub(crate) fn second(&mut self, u: usize) -> bool { if self.u[u].once.second < self.sh(u).second { self.u[u].once.second += 1; true } else { false } }

    /* --- turns --- */
    fn start_turn(&mut self, u: usize) -> bool {
        self.tick += 1;
        self.cur = u;
        self.dawn = true;
        let sh = self.sh(u);
        { let v = &mut self.u[u]; v.cast = false; v.moved = 0; v.struck = false; v.bon = false; v.slip = false; v.readied = None; v.safe = sh.flyby; v.leg = sh.legendary; v.leg_done.clear(); v.crush = None; v.spite = false; }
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
        self.dawn = false;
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
            if self.u[u].down { for z in self.zones.clone() { if self.u[u].down && self.z[z].def.has_dmg && !self.z[z].def.step && self.zone_hits(z, u) && self.z[z].hit[u] != self.tick && self.zone_on(z, u) { self.zone_bite(z, u); } } }   // lying in a cloud of blades
            if !self.on(u) { return false; }
        }
        self.u[u].react = if self.mod_any(u, |m| m.no_react) { 0 } else { 1 + sh.extra_react };
        self.say(Ev::Turn, u);
        for a in &sh.abilities { if let Limit::Recharge(i, k) = a.limit { if self.u[u].used[i] != 0 && self.r.die(6) >= k { self.u[u].used[i] = 0; } } }
        if sh.survivor > 0 && self.u[u].hp * 2 <= self.u[u].max { self.heal(u, u, sh.survivor); }
        if sh.regen > 0 { if !self.u[u].stop_regen { self.heal(u, u, sh.regen); } self.u[u].stop_regen = false; }
        self.remove_where(u, |me, s| (s.def.bound || s.def.conds & cond::GRAPPLED != 0) && (!me.can_act(s.src) || me.ud(u, s.src) > me.sh(s.src).reach.max(5)));
        if !self.u[u].st.is_empty() {
            for s in self.u[u].st.clone() {
                if let Some((q, ty)) = s.def.dot { if self.on(u) { let n = self.r.roll(q, false); self.hurt(s.src, u, &[(n, ty)], Blow { weapon: true, ..magic(s.def.key) }); } }
                if s.def.temp_turn != 0 { let v = &mut self.u[u]; v.temp = v.temp.max(s.def.temp_turn); }
            }
        }
        if self.sh(u).fly == 0 && self.on(u) && self.m.ground[self.here(u)] == 4 { self.enter(u); }
        for z in self.zones.clone() { if self.on(u) && self.bites(z) && !self.z[z].def.step && self.zone_hits(z, u) && self.z[z].hit[u] != self.tick && self.zone_on(z, u) { self.zone_bite(z, u); } }
        self.on(u)
    }
    fn end_turn(&mut self, u: usize) {
        if self.u[u].dry != self.tick { self.u[u].dry = 0; }
        if let Some(c) = self.u[u].crush.take() { // Crusher: one step back, unless a friend is busy with it
            if self.on(u) && self.on(c) && self.sh(c).rank <= self.sh(u).rank + 1 && !self.u[c].st.iter().any(|s| s.def.bound || s.def.conds & cond::GRAPPLED != 0)
                && !(0..self.u.len()).any(|v| v != u && self.u[v].team == self.u[u].team && self.on(v) && !self.sh(v).ranged && self.ud(v, c) <= 5) { self.shove(u, c, 1); }
        }
        if self.sh(u).aim { let k = self.m.common.aiming.key; self.u[u].st.retain(|s| s.def.key != k); }   // an aim that was not used does not last
        for s in self.u[u].st.clone() {
            let Some(i) = self.u[u].st.iter().position(|q| q.id == s.id) else { continue };
            if s.def.until == Until::TgtEnd && s.born != self.tick {
                self.u[u].st[i].left -= 1;
                if self.u[u].st[i].left <= 0 { self.remove(u, s.id); continue; }
            }
            let Some((stat, dc)) = s.save else { continue };
            if s.def.save_hurt != 0 || s.born == self.tick || !self.on(u) { continue; }
            if self.save(u, stat, dc, SaveBy { conds: s.def.conds, magic: s.magic, ..SaveBy::default() }) { self.remove(u, s.id); if s.def.shrug { self.u[u].proof.push((s.src, s.def.key)); } }
            else if let Some(w) = &s.def.worsen { self.u[u].st.retain(|q| q.id != s.id); self.add_status(s.src, u, w, 0, None, 0, false); self.say(Ev::Cond, u); }
        }
    }
    fn take_turn(&mut self, u: usize) {
        self.s[u].turns += 1;
        if let Some(lock) = self.u[u].st.iter().find(|s| s.def.conds & cond::NO_ACT != 0).map(|s| (s.def.conds, s.src)) {
            let (lock, by) = lock;
            self.s[u].lost += 1;
            if self.u[by].team != self.u[u].team { self.s[by].control += self.sh(u).threat; }
            self.say(Ev::Lost, u);
            if lock & cond::FLEEING != 0 && !self.has(u, cond::NO_MOVE) { self.flee(u); }
            return;
        }
        self.search(u);
        let sh = self.sh(u);
        self.u[u].mv = self.speed(u);
        self.u[u].fought = false;
        self.u[u].gave = false;
        if self.u[u].mv > 0 { if let Some(id) = self.u[u].st.iter().find(|s| s.def.conds & cond::PRONE != 0).map(|s| s.id) { if sh.athlete { self.u[u].mv -= 1; } else { self.u[u].mv /= 2; } self.remove(u, id); } }
        self.u[u].bon = !self.mod_any(u, |m| m.one_attack);
        self.u[u].slip = sh.nimble;
        if sh.reckless && !sh.ranged { self.add_status(u, u, &self.m.common.reckless, 0, None, 0, false); }
        let left = Rest { more: sh.extra_act, quick: self.mod_any(u, |m| m.haste), surge: sh.surge, dashed: 0.0 };
        self.carry_on(u, left, None);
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
    fn one_turn(&mut self, u: usize) {
        if self.u[u].dead || self.u[u].stable || self.u[u].wait == self.round { return; }
        self.acting = u;
        let (who, from) = (self.u[u].summoner, self.u[u].from);
        if who != NONE && self.round > self.u[u].until { self.vanish(u); if from != 0 { self.end_conc(who, from); } return; }
        if self.start_turn(u) && !self.over() { self.take_turn(u); if self.on(u) { self.end_turn(u); } }
        self.after(u);
    }
    /* --- thinking ahead --- */
    pub(crate) fn save_all(&self) -> Saved<'a> {
        Saved { u: self.u.clone(), z: self.z.clone(), zones: self.zones.clone(), order: self.order.clone(), r: self.r.clone(), round: self.round, tick: self.tick, cur: self.cur, sid: self.sid, acting: self.acting, log: self.log, cracks: self.cracks.clone() }
    }
    pub(crate) fn load_all(&mut self, s: &Saved<'a>) {
        self.u.clone_from(&s.u); self.z.clone_from(&s.z); self.zones.clone_from(&s.zones); self.order.clone_from(&s.order);
        self.r = s.r.clone(); self.round = s.round; self.tick = s.tick; self.cur = s.cur; self.sid = s.sid; self.acting = s.acting; self.log = s.log; self.cracks.clone_from(&s.cracks);
        self.redraw();
    }
    /// How well a side is doing, from 0 to 1: fighting strength times staying power, compared with the enemy's.
    fn outlook(&self, team: usize) -> f64 {
        let (mut p, mut q) = ([0.0; 2], [0.0; 2]);
        for (i, u) in self.u.iter().enumerate() {
            if u.dead { continue; }
            let k = if u.down { if u.stable { 0.1 } else { 0.25 } } else if self.has(i, cond::NO_ACT) { 0.55 } else if self.has(i, cond::RESTRAINED | cond::BLINDED) { 0.8 } else { 1.0 };
            let slots: i32 = (1..=9).map(|l| u.pools[l] * l as i32).sum();
            p[u.team] += u.sh.threat * k * (0.75 + 0.25 * u.hp as f64 / u.max as f64) * (1.0 + 0.3f64.min(slots as f64 * 0.012));
            q[u.team] += (u.hp + u.temp + u.base.as_ref().map_or(0, |b| b.hp)) as f64 * if u.down { 0.0 } else { 1.0 } * (1.0 + (u.sh.ac - 14) as f64 * 0.04) + if u.down { 2.0 } else { 0.0 };
        }
        let (a, b) = (p[team] * q[team], p[1 - team] * q[1 - team]);
        if a + b > 0.0 { a.sqrt() / (a.sqrt() + b.sqrt()) } else { 0.5 }
    }
    /// Plays one move out, then a round of quick tactics from everybody, and says how it leaves this side. `go`: the same number means the same luck.
    pub(crate) fn imagine(&mut self, s: &Saved<'a>, u: usize, left: Rest, first: Opt, rounds: f64, go: u32) -> f64 {
        self.load_all(s);
        self.log = false;
        self.r = Rng::new(self.seed.wrapping_mul(7919).wrapping_add((s.tick as u32).wrapping_mul(104_729)).wrapping_add(go.wrapping_mul(1_299_709)));
        self.look(u);
        self.aim(u);
        self.carry_on(u, left, Some(first));
        if self.on(u) { self.end_turn(u); }
        self.after(u);
        let mut at = self.order.iter().position(|&q| q == u).unwrap_or(0);
        let mut turns = (self.order.len() as f64 * rounds + 0.5).floor() as i32 - 1;
        while turns > 0 && !self.over() {
            turns -= 1;
            at += 1;
            if at >= self.order.len() { at = 0; self.round += 1; if self.round > self.m.max_rounds { break; } }
            self.one_turn(self.order[at]);
        }
        let team = self.u[u].team;
        self.outlook(team) + if self.standing(1 - team) { 0.0 } else { 0.2 } - if self.standing(team) { 0.0 } else { 0.2 }
    }
    /// The end of anybody's turn: legendary actions, then the stable stop being skipped.
    fn after(&mut self, u: usize) {
        self.legends(u);
        for v in &mut self.u { if v.stable && !v.down { v.stable = false; } }
    }
    fn mark(&mut self) {
        for t in 0..2 {
            let (mut a, mut b) = (0, 0);
            for v in self.u.iter().filter(|v| v.team == t && v.summoner == NONE) { let (hp, max) = v.base.as_ref().map_or((v.hp, v.max), |b| (b.hp, b.max)); a += hp.max(0); b += max; }
            self.curve.push(a as f64 / b as f64);
        }
    }
    /// Everything the results page needs, as numbers. `decode` in `js/rust-bridge.js` reads it in this order.
    fn report(&self, winner: i32) -> Vec<f64> {
        let own = self.m.teams.len();
        let mut o = vec![winner as f64, self.round as f64, (self.curve.len() / 2) as f64];
        o.extend(&self.curve);
        for i in 0..own {
            let (v, mut s) = (&self.u[i], self.s[i].clone());
            let kids: Vec<usize> = (own..self.u.len()).filter(|&k| self.u[k].summoner == i).collect();
            // What called-in creatures did counts for whoever called them.
            for k in kids.iter().map(|&k| &self.s[k]) { s.dmg += k.dmg; s.heal += k.heal; s.kills += k.kills; s.over += k.over; s.resisted += k.resisted; s.assist += k.assist; s.prevented += k.prevented; s.control += k.control; }
            o.extend([v.hp.max(0), v.down as i32, v.dead as i32, (1..=9).map(|l| v.pools[l] * l as i32).sum::<i32>(), s.dmg].map(f64::from));
            o.extend([s.assist, s.prevented, s.control]);
            o.extend([s.heal, s.taken, s.over, s.resisted, s.kills, s.downs, s.aoe_casts, s.aoe_hits, s.turns, s.lost, s.crits, s.types.len() as i32].map(f64::from));
            for &(ty, n) in &s.types { o.extend([ty as f64, n as f64]); }
            o.push((s.by.len() + kids.iter().map(|&k| self.s[k].by.len()).sum::<usize>()) as f64);
            for b in &s.by { o.extend([-1.0, -1.0, b.name as f64, b.uses as f64, b.dmg as f64, b.hits as f64]); }
            for &k in &kids {
                let sheet = self.m.sheets.iter().position(|q| std::ptr::eq(q, self.u[k].sh)).unwrap_or(0);
                for b in &self.s[k].by { o.extend([k as f64, sheet as f64, b.name as f64, b.uses as f64, b.dmg as f64, b.hits as f64]); }
            }
        }
        o
    }
    /// Plays the whole fight. `None` when the map has no room for everybody.
    pub fn run(mut self) -> Option<Outcome> {
        if !self.deploy() { return None; }
        for i in 0..self.u.len() {
            let sh = self.sh(i);
            for d in &sh.always { self.add_status(i, i, d, 0, None, 0, false); }
            for d in &sh.innate { self.innate(i, d); }
            let mut d = self.r.die(20);
            if sh.init_adv > 0 { d = d.max(self.r.die(20)); }
            self.u[i].init = (d + sh.dex_mod + sh.init) as f64 + self.r.next() * 0.5;
        }
        for i in 0..self.u.len() { // Inspiring Leader
            let (n, mut left) = (self.sh(i).inspire, 6);
            if n > 0 { for v in 0..self.u.len() { if left > 0 && self.u[v].team == self.u[i].team && self.ud(i, v) <= 30 { left -= 1; self.u[v].temp = self.u[v].temp.max(n); } } }
        }
        self.set_up = true;
        if !self.zones.is_empty() { self.rezone(); }
        let mut order: Vec<usize> = (0..self.u.len()).collect();
        order.sort_by(|&a, &b| self.u[b].init.partial_cmp(&self.u[a].init).unwrap());
        self.order = order;
        if self.log { for i in 0..self.u.len() { self.resnap(i); } }
        while self.round < self.m.max_rounds && !self.over() {
            self.round += 1;
            self.mark();
            self.say(Ev::Round, NONE);
            // Areas outlive whoever made them, but not for ever.
            for k in (0..self.zones.len()).rev() {
                let Some(&z) = self.zones.get(k) else { continue };
                if self.u[self.z[z].src].dead && !self.z[z].def.follow { self.z[z].left -= 1; if self.z[z].left <= 0 { self.drop_zone(k); } }
            }
            let mut i = 0;
            while i < self.order.len() && !self.over() { self.one_turn(self.order[i]); i += 1; }  // the list can grow on the way
        }
        self.mark();
        for u in 0..self.u.len() { if self.u[u].base.is_some() { self.unform(u); if self.u[u].dead { self.u[u].hp = 0; } } }
        let winner = match (self.standing(0), self.standing(1)) { (true, false) => 0, (false, true) => 1, _ => -1 };
        self.say(Ev::End, NONE);
        let report = self.report(winner);
        for i in 0..self.u.len() {
            let w = self.u[i].summoner;
            if w != NONE { let k = std::mem::take(&mut self.s[i]); let s = &mut self.s[w]; s.dmg += k.dmg; s.heal += k.heal; s.kills += k.kills; s.over += k.over; s.resisted += k.resisted; }
        }
        let mut totals = vec![winner, self.round];
        for (v, s) in self.u.iter().zip(&self.s).filter(|q| q.0.summoner == NONE) { totals.extend([v.hp.max(0), v.dead as i32, v.down as i32, s.downs, s.dmg, s.taken, s.over, s.resisted, s.kills, s.crits, s.turns, s.lost, s.heal]); }
        Some(Outcome { winner, rounds: self.round, totals, trace: self.trace, report })
    }
}
