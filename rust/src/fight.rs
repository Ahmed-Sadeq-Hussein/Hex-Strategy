//! One fight. The order of every dice roll and every comparison follows js/engine.js, so the same seed gives the same fight.

use crate::setup::*;
use std::cell::Cell;

const NONE: usize = usize::MAX;

/// Condition bits, in the order `web/bridge.js` numbers them.
mod cond {
    pub const BLINDED: u32 = 1; pub const CHARMED: u32 = 1 << 1; pub const GRAPPLED: u32 = 1 << 2; pub const INCAPACITATED: u32 = 1 << 3; pub const PARALYZED: u32 = 1 << 4;
    pub const PETRIFIED: u32 = 1 << 5; pub const POISONED: u32 = 1 << 6; pub const PRONE: u32 = 1 << 7; pub const RESTRAINED: u32 = 1 << 8; pub const STUNNED: u32 = 1 << 9; pub const UNCONSCIOUS: u32 = 1 << 10;
    pub const HELPLESS: u32 = PARALYZED | PETRIFIED | STUNNED | UNCONSCIOUS;        // fails Strength and Dexterity saves
    pub const NO_ACT: u32 = HELPLESS | INCAPACITATED;
    pub const NO_MOVE: u32 = HELPLESS | GRAPPLED | RESTRAINED;
    pub const ATTACKS_BADLY: u32 = BLINDED | POISONED | PRONE | RESTRAINED;
    pub const EASY_TO_HIT: u32 = HELPLESS | BLINDED | RESTRAINED;
    pub const MELEE_CRIT: u32 = PARALYZED | UNCONSCIOUS;
    /// How much of a creature's turn each condition is worth taking away.
    pub const WORTH: [f64; 11] = [0.5, 0.0, 0.12, 1.0, 1.4, 1.2, 0.3, 0.25, 0.5, 1.25, 1.2];
}
const STR: usize = 0;
const DEX: usize = 1;
const CON: usize = 2;
const PHYSICAL: u32 = 0b111;
const NONMAGICAL: u32 = 1 << 13;
const RADIANT: u8 = 11;
const KEY_PRONE: u16 = 0;
const KEY_RECKLESS: u16 = 1;
const KEY_DODGING: u16 = 2;
const KEY_HIDDEN: u16 = 3;

/// Event numbers, matching EVENTS in `web/bridge.js`.
#[derive(Clone, Copy)]
enum Ev { Round, Turn, Move, Hit, Miss, Dmg, Dead, Cond, Heal, Buff, Lost, Dash, End }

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
    fn die(&mut self, faces: i32) -> i32 { 1 + (self.next() * faces as f64) as i32 }
    fn roll(&mut self, d: Dice, crit: bool) -> i32 {
        let mut t = d.flat;
        for _ in 0..d.n * if crit { 2 } else { 1 } { t += self.die(d.faces); }
        t
    }
}
fn clamp(x: f64, a: f64, b: f64) -> f64 { if x < a { a } else if x > b { b } else { x } }
/// Math.round: halves go up.
fn round(x: f64) -> i32 { let r = x.ceil(); (if r - 0.5 > x { r - 1.0 } else { r }) as i32 }

/// Lines of sight already worked out for a map. Kept between fights.
pub struct Sight { small: Vec<Cell<u8>>, big: Vec<Cell<(u32, u8)>> }
impl Sight {
    pub fn new(s: &Setup) -> Sight {
        let n = (s.w * s.h) as usize;
        if n <= 1600 { Sight { small: vec![Cell::new(0); n * n], big: vec![] } } else { Sight { small: vec![], big: vec![Cell::new((u32::MAX, 0)); 1 << 20] } }
    }
}

#[derive(Clone, Copy)]
struct Status { key: u16, conds: u32, adv_atk: u8, adv_against: bool, dis_against: bool, dex_adv: bool, src: usize, left: i32, stand: bool, save: Option<(usize, i32)>, escape: i32, bound: bool, born: i32 }
const PLAIN: Status = Status { key: 0, conds: 0, adv_atk: 0, adv_against: false, dis_against: false, dex_adv: false, src: 0, left: 10, stand: false, save: None, escape: 0, bound: false, born: 0 };

#[derive(Clone, Copy, Default)]
pub struct Stats { pub dmg: i32, pub taken: i32, pub over: i32, pub resisted: i32, pub kills: i32, pub crits: i32, pub turns: i32, pub lost: i32, pub heal: i32 }

struct Unit {
    team: usize, x: i32, y: i32, n: i32, hp: i32, max: i32, st: Vec<Status>, ready: Vec<bool>, react: i32, dead: bool, stop_regen: bool, mv: i32, bon: bool, slip: bool, safe: bool,
    hit_tick: i32, plan: Option<Plan>, once_tag: i32, burn: i32, moved: i32, readied: usize, asked: i32, far: bool, fought: bool, relentless: bool, init: f64, s: Stats, snap: [i32; 5],
}
#[derive(Clone, Copy)]
struct Spot { p: usize, s: f64, cov: u8, d: i32 }
#[derive(Clone, Copy)]
struct Opt { ab: usize, t: usize, p: usize, score: f64 }
#[derive(Clone, Copy)]
struct Seen { x: i32, y: i32, n: i32, reach: i32, run: i32, pen: f64 }

pub struct Outcome { pub winner: i32, pub rounds: i32, pub totals: Vec<i32>, pub trace: Vec<i32> }

pub struct Fight<'a> {
    m: &'a Setup, los: &'a Sight, r: Rng, w: i32, h: i32, u: Vec<Unit>, round: i32, tick: i32, cur: usize, sid: i32,
    occ: Vec<u8>, cost: Vec<i16>, prev: Vec<i32>, risk: Vec<f64>, near: Vec<u32>, hit: Vec<u32>, score: Vec<f64>, buckets: Vec<Vec<u16>>,
    reach: Vec<u16>, look_key: Vec<i32>, key_buf: Vec<i32>, spots: Vec<(i64, Option<Spot>)>, seen: Vec<Seen>, keep: bool, seen_far: f64, pull: Vec<f64>, watch: Vec<usize>,
    log: bool, trace: Vec<i32>,
}

impl<'a> Fight<'a> {
    pub fn new(m: &'a Setup, los: &'a Sight, seed: u32, log: bool) -> Fight<'a> {
        let c = (m.w * m.h) as usize;
        let u = m.sheets.iter().zip(&m.teams).map(|(s, &team)| Unit {
            team, x: -1, y: -1, n: s.n, hp: s.hp, max: s.hp, st: vec![], ready: vec![true; s.abilities.len()], react: 1, dead: false, stop_regen: false, mv: 0, bon: false, slip: false, safe: false,
            hit_tick: -99, plan: if s.int > 4 { m.plans[team] } else { None }, once_tag: -1, burn: -1, moved: 0, readied: NONE, asked: -1, far: false, fought: false, relentless: false, init: 0.0, s: Stats::default(), snap: [0; 5],
        }).collect();
        Fight {
            m, los, r: Rng::new(seed), w: m.w, h: m.h, u, round: 0, tick: 0, cur: NONE, sid: 0,
            occ: vec![0; c], cost: vec![-1; c], prev: vec![-1; c], risk: vec![0.0; c], near: vec![0; c], hit: vec![0; c], score: vec![f64::NAN; c], buckets: vec![],
            reach: vec![], look_key: vec![], key_buf: vec![], spots: vec![], seen: vec![], keep: false, seen_far: 0.0, pull: vec![], watch: vec![], log, trace: vec![],
        }
    }

    /* --- recording --- */
    fn snap(&self, i: usize) -> [i32; 5] { let v = &self.u[i]; [v.x, v.y, v.hp.max(0), v.st.len() as i32, if v.dead { 2 } else { 0 }] }
    fn ev(&mut self, k: Ev, u: usize, tg: usize, d: i32, path: &[u16]) {
        if !self.log { return; }
        let id = |i: usize| if i == NONE { -1 } else { i as i32 };
        self.trace.extend([k as i32, id(u), id(tg), d, path.len() as i32]);
        self.trace.extend(path.iter().map(|&p| p as i32));
        let at = self.trace.len();
        self.trace.push(0);
        for i in 0..self.u.len() {
            let s = self.snap(i);
            if s != self.u[i].snap { self.u[i].snap = s; self.trace[at] += 1; self.trace.push(i as i32); self.trace.extend(s); }
        }
    }
    fn say(&mut self, k: Ev, u: usize) { self.ev(k, u, NONE, 0, &[]); }

    /* --- who is who --- */
    fn sh(&self, i: usize) -> &'a Sheet { let m: &'a Setup = self.m; &m.sheets[i] }
    fn on(&self, i: usize) -> bool { !self.u[i].dead }
    fn has(&self, i: usize, c: u32) -> bool { self.u[i].st.iter().any(|s| s.conds & c != 0) }
    fn can_act(&self, i: usize) -> bool { self.on(i) && !self.has(i, cond::NO_ACT) }
    /// The charmed cannot attack whoever charmed them.
    fn fond(&self, u: usize, v: usize) -> bool { self.u[u].st.iter().any(|s| s.src == v && s.conds & cond::CHARMED != 0) }
    fn is_foe(&self, u: usize, v: usize) -> bool { self.u[v].team != self.u[u].team && self.on(v) && !self.fond(u, v) }
    fn is_mate(&self, u: usize, v: usize) -> bool { self.u[v].team == self.u[u].team && self.on(v) }
    fn foes(&self, u: usize) -> Vec<usize> { (0..self.u.len()).filter(|&v| self.is_foe(u, v)).collect() }
    fn mates(&self, u: usize) -> usize { (0..self.u.len()).filter(|&v| self.is_mate(u, v)).count() }
    fn speed(&self, i: usize) -> i32 { if self.has(i, cond::NO_MOVE) { 0 } else { let s = self.sh(i); s.speed.max(s.fly) / 5 } }
    fn standing(&self, team: usize) -> bool { self.u.iter().any(|v| v.team == team && !v.dead) }
    fn over(&self) -> bool { !self.standing(0) || !self.standing(1) }
    fn here(&self, i: usize) -> usize { (self.u[i].y * self.w + self.u[i].x) as usize }
    fn xy(&self, p: usize) -> (i32, i32) { (p as i32 % self.w, p as i32 / self.w) }

    /* --- geometry --- */
    fn dist(ax: i32, ay: i32, an: i32, bx: i32, by: i32, bn: i32) -> i32 {
        let dx = 0.max(bx - (ax + an - 1)).max(ax - (bx + bn - 1));
        let dy = 0.max(by - (ay + an - 1)).max(ay - (by + bn - 1));
        dx.max(dy) * 5
    }
    fn ud(&self, a: usize, b: usize) -> i32 { let (p, q) = (&self.u[a], &self.u[b]); Self::dist(p.x, p.y, p.n, q.x, q.y, q.n) }
    /// 1 blocked, 2 clear, 3 half cover.
    fn los(&self, a: usize, b: usize) -> u8 {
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
    fn see(&self, x: i32, y: i32, n: i32, vx: i32, vy: i32, vn: i32) -> u8 {
        let w = self.w;
        if n == 1 && vn == 1 { return self.los((y * w + x) as usize, (vy * w + vx) as usize); }
        let (s, t) = ((n - 1).max(1) as usize, (vn - 1).max(1) as usize);
        let mut best = 1;
        for i in (0..n).step_by(s) { for j in (0..n).step_by(s) { for p in (0..vn).step_by(t) { for q in (0..vn).step_by(t) {
            match self.los(((y + i) * w + x + j) as usize, ((vy + p) * w + vx + q) as usize) { 2 => return 2, 3 => best = 3, _ => {} }
        } } } }
        best
    }
    fn see_unit(&self, x: i32, y: i32, n: i32, v: usize) -> u8 { let q = &self.u[v]; self.see(x, y, n, q.x, q.y, q.n) }
    fn sees(&self, a: usize, b: usize) -> u8 { let p = &self.u[a]; self.see_unit(p.x, p.y, p.n, b) }
    fn fits(&self, i: usize, x: i32, y: i32) -> bool {
        let n = self.u[i].n;
        if x < 0 || y < 0 || x + n > self.w || y + n > self.h { return false; }
        let fly = self.sh(i).fly > 0;
        for a in 0..n { for b in 0..n { let g = self.m.ground[((y + a) * self.w + x + b) as usize]; if g == 1 || (g == 5 && !fly) { return false; } } }
        true
    }
    fn free(&self, i: usize, x: i32, y: i32) -> bool {
        let n = self.u[i].n;
        !self.u.iter().enumerate().any(|(j, v)| j != i && !v.dead && v.x >= 0 && x < v.x + v.n && v.x < x + n && y < v.y + v.n && v.y < y + n)
    }

    /* --- movement --- */
    /// Cheapest route to every square within `budget`. With `until`, stops at the first (cheapest) square that passes.
    fn flood(&mut self, i: usize, budget: i32, ghost: bool, until: Option<&dyn Fn(&Self, usize) -> bool>) -> (Vec<u16>, Option<usize>) {
        self.look_key.clear();
        self.cost.fill(-1);
        let (w, h, start, sh, m) = (self.w, self.h, self.here(i), self.sh(i), self.m);
        let mut out = Vec::with_capacity(64);
        self.cost[start] = 0;
        self.prev[start] = -1;
        let fly = sh.fly > 0;
        let ok = fly || sh.imm >> m.hazard.1 & 1 == 1 || m.ground[start] == 4;
        let steps = m.steps[slot(sh.n, fly) * 2 + ok as usize].as_ref().unwrap();
        self.occ.fill(0);
        if !ghost {
            let (un, team) = (self.u[i].n, self.u[i].team);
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
                    let nc = c as i32 + if o != 0 { 2 } else { k as i32 };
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
    fn path_to(&self, cell: usize) -> Vec<u16> {
        let (mut p, mut c) = (vec![], cell as i32);
        while c >= 0 { p.push(c as u16); c = self.prev[c as usize]; }
        p.reverse();
        p
    }
    /// Can `e` strike `u` when `u` leaves its reach?
    fn guards(&self, e: usize, u: usize) -> bool { self.u[e].team != self.u[u].team && self.u[e].react > 0 && !self.sh(e).oas.is_empty() && !self.fond(e, u) && self.can_act(e) }
    /// The expected cost of opportunity attacks along the route to each square.
    fn dangers(&mut self, i: usize, cells: &[u16]) {
        for &p in cells { self.risk[p as usize] = 0.0; }
        let me = &self.u[i];
        if me.safe || (me.slip && me.bon) { return; }
        let g: Vec<(i32, i32, i32, i32, f64)> = (0..self.u.len()).filter(|&e| self.u[e].team != me.team && self.ud(e, i) - me.mv * 5 <= self.sh(e).reach && self.guards(e, i)).take(30)
            .map(|e| { let s = self.sh(e); (self.u[e].x, self.u[e].y, self.u[e].n, s.reach, s.abilities[s.oas[0]].avg) }).collect();
        if g.is_empty() { return; }
        let n = me.n;
        let care = 0.55 * if (me.hp as f64) < me.max as f64 * 0.4 { 1.8 } else { 1.0 } * if self.sh(i).int <= 4 { 0.4 } else { 1.0 };
        for &p in cells {
            let p = p as usize;
            let (x, y) = self.xy(p);
            let mut near = 0u32;
            for (k, e) in g.iter().enumerate() { if Self::dist(x, y, n, e.0, e.1, e.2) <= e.3 { near |= 1 << k; } }
            self.near[p] = near;
            if self.prev[p] < 0 { self.hit[p] = 0; continue; }
            let q = self.prev[p] as usize;
            let left = self.near[q] & !near & !self.hit[q];
            self.hit[p] = self.hit[q] | left;
            let mut r = if q == cells[0] as usize { 0.0 } else { self.risk[q] };
            if left != 0 { for (k, e) in g.iter().enumerate() { if left >> k & 1 == 1 { r += e.4 * care; } } }
            self.risk[p] = r;
        }
    }
    /// Who would rather keep their distance.
    fn wary(&self, i: usize) -> bool { let (s, v) = (self.sh(i), &self.u[i]); s.ranged || (s.can_shoot && s.int > 4 && (v.hp as f64) < v.max as f64 * 0.35) }
    /// Works out where `i` can go. Does nothing when nothing that matters has changed since the last look.
    fn look(&mut self, i: usize) {
        let mut key = std::mem::take(&mut self.key_buf);
        key.clear();
        let me = &self.u[i];
        key.extend([i as i32, me.mv, (me.safe || (me.slip && me.bon)) as i32, me.hp, self.sid, self.u.iter().map(|v| v.st.len() as i32).sum()]);
        for v in &self.u { key.extend([v.x, v.y, v.n, v.dead as i32 * 2 + (v.react > 0) as i32]); }
        if key == self.look_key { self.key_buf = key; return; }
        let (cells, _) = self.flood(i, self.u[i].mv, false, None);
        let here = self.here(i);
        self.dangers(i, &cells);
        let occ = &self.occ;
        self.reach.clear();
        self.reach.extend(cells.iter().filter(|&&p| p as usize == here || occ[p as usize] == 0));
        self.spots.clear();
        self.score.fill(f64::NAN);
        self.keep = self.wary(i);
        let plan = self.u[i].plan;
        self.seen_far = plan.map_or(0.0, |b| b.far);
        let team = self.u[i].team;
        self.seen = (0..self.u.len()).filter(|&e| self.u[e].team != team && self.on(e)).map(|e| {
            let (s, v) = (self.sh(e), &self.u[e]);
            let bites = self.keep && s.reach > 0 && self.can_act(e);
            Seen { x: v.x, y: v.y, n: v.n, reach: if bites { s.reach } else { -1 }, run: if bites && self.seen_far != 0.0 { s.reach + self.speed(e) * 5 } else { -1 }, pen: 2.0 + s.threat * 0.3 }
        }).collect();
        self.key_buf = std::mem::replace(&mut self.look_key, key);
    }
    /// How good a square is to end up on.
    fn place(&mut self, i: usize, p: usize) -> f64 {
        let s = self.score[p];
        if !s.is_nan() { return s; }
        let ((x, y), n, sh) = (self.xy(p), self.u[i].n, self.sh(i));
        let mut s = -(self.cost[p] as f64) * 0.03 - self.risk[p];
        let mut near = 99;
        for e in &self.seen {
            let d = Self::dist(x, y, n, e.x, e.y, e.n);
            if d < near { near = d; }
            if d <= e.reach { s -= e.pen; } else if d <= e.run { s -= e.pen * self.seen_far; }
        }
        if self.keep { s += near.min(40) as f64 * 0.06; }
        if self.m.ground[p] == 4 && sh.fly == 0 && sh.imm >> self.m.hazard.1 & 1 == 0 { s -= 12.0; }
        self.score[p] = s;
        s
    }
    /// Best reachable square from which somebody at (x, y) is within range and in sight.
    fn spot(&mut self, i: usize, t: usize, range: i32) -> Option<Spot> {
        let (x, y, n) = (self.u[t].x, self.u[t].y, self.u[t].n);
        let k = range as i64 * 1_000_000 + y as i64 * 5000 + x as i64 * 10 + n as i64;
        if let Some(q) = self.spots.iter().find(|q| q.0 == k) { return q.1; }
        let mut b = None;
        let (un, mv) = (self.u[i].n, self.u[i].mv);
        if Self::dist(self.u[i].x, self.u[i].y, un, x, y, n) - mv * 5 <= range {
            let mut bs = -1e9;
            for r in 0..self.reach.len() {
                let p = self.reach[r] as usize;
                let (px, py) = self.xy(p);
                let d = Self::dist(px, py, un, x, y, n);
                if d > range { continue; }
                let s0 = self.place(i, p);
                if s0 <= bs { continue; }
                let c = self.see(px, py, un, x, y, n);
                if c == 1 { continue; }
                let s = s0 - if c == 3 { 1.0 } else { 0.0 };
                if s > bs { bs = s; b = Some(Spot { p, s, cov: c, d }); }
            }
        }
        self.spots.push((k, b));
        b
    }

    /* --- conditions --- */
    fn immune(&self, t: usize, e: &Effect) -> bool { let s = self.sh(t); s.rank > e.max_rank || s.cond_imm & e.conds != 0 }
    fn add_status(&mut self, src: usize, t: usize, st: Status) -> bool {
        if let Some(old) = self.u[t].st.iter_mut().find(|s| s.key == st.key) { old.left = old.left.max(st.left); old.src = src; return false; }
        self.sid += 1;
        self.u[t].st.push(Status { src, born: self.tick, ..st });
        true
    }
    fn add_effect(&mut self, src: usize, t: usize, e: &Effect, save: (usize, i32)) -> bool {
        if self.immune(t, e) { return false; }
        // Refreshing something already there counts as one round unless it says otherwise; a new one lasts ten.
        let known = self.u[t].st.iter().any(|s| s.key == e.key);
        let left = if e.rounds != 0 { e.rounds } else if known { 1 } else { 10 };
        self.add_status(src, t, Status { key: e.key, conds: e.conds, left, stand: e.stand, save: if e.save_ends { Some(save) } else { None }, escape: e.escape, bound: e.bound, ..PLAIN })
    }
    /// Takes away one effect, found by its name.
    fn remove(&mut self, u: usize, key: u16) {
        if let Some(i) = self.u[u].st.iter().position(|s| s.key == key) { self.u[u].st.remove(i); self.say(Ev::Cond, u); }
    }
    fn remove_where(&mut self, u: usize, f: impl Fn(&Self, &Status) -> bool) {
        let keys: Vec<u16> = self.u[u].st.iter().map(|s| s.key).collect();
        for k in keys { if let Some(s) = self.u[u].st.iter().find(|s| s.key == k).copied() { if f(self, &s) { self.remove(u, k); } } }
    }

    /* --- damage and saves --- */
    fn factor(&self, t: usize, ty: u8, magical: bool) -> f64 {
        let (s, b) = (self.sh(t), 1u32 << ty);
        let m = if b & PHYSICAL != 0 && !magical { b | NONMAGICAL } else { b };
        if s.imm & m != 0 { return 0.0; }
        (if s.res & m != 0 { 0.5 } else { 1.0 }) * if s.vuln & b != 0 { 2.0 } else { 1.0 }
    }
    fn hurt(&mut self, src: usize, t: usize, parts: &[(i32, u8)], magical: bool, crit: bool) {
        if self.u[t].dead { return; }
        let sh = self.sh(t);
        let (mut total, mut radiant) = (0, false);
        for &(amt, ty) in parts {
            let f = self.factor(t, ty, magical);
            let v = (amt.max(0) as f64 * f).floor() as i32;
            if f < 1.0 && src != NONE { self.u[src].s.resisted += amt - v; }
            total += v;
            if v > 0 { if sh.regen > 0 && sh.regen_stop >> ty & 1 == 1 { self.u[t].stop_regen = true; } if ty == RADIANT { radiant = true; } }
        }
        let before = self.u[t].hp;
        let eff = before.min(total);
        self.u[t].hp -= total;
        self.u[t].s.taken += eff;
        if src != NONE { self.u[t].hit_tick = self.tick; let s = &mut self.u[src].s; s.dmg += eff; s.over += total - eff; }
        if self.u[t].hp <= 0 {
            if sh.undead_fort && !radiant && !crit && self.r.die(20) + sh.saves[CON] >= 5 + total { self.u[t].hp = 1; self.ev(Ev::Dmg, t, NONE, total, &[]); return; }
            if sh.relentless && !self.u[t].relentless { self.u[t].relentless = true; self.u[t].hp = 1; self.ev(Ev::Dmg, t, NONE, total, &[]); return; }
            self.u[t].hp = 0;
            if src != NONE { self.u[src].s.kills += 1; }
            self.ev(Ev::Dmg, t, NONE, total, &[]);
            self.die(t);
            return;
        }
        self.ev(Ev::Dmg, t, NONE, total, &[]);
    }
    fn die(&mut self, t: usize) {
        self.u[t].dead = true;
        self.u[t].hp = 0;
        for v in 0..self.u.len() { self.remove_where(v, |_, s| s.src == t && s.conds & cond::GRAPPLED != 0); }
        for v in 0..self.u.len() { self.remove_where(v, |_, s| s.src == t && (s.bound || s.conds & cond::CHARMED != 0)); }
        self.u[t].st.clear();
        self.say(Ev::Dead, t);
    }
    fn heal(&mut self, u: usize, amt: i32) {
        let v = &mut self.u[u];
        let h = amt.min(v.max - v.hp);
        v.hp += h;
        v.s.heal += h;
        if h > 0 { self.ev(Ev::Heal, u, NONE, h, &[]); }
    }
    /// Pushed aside when it cannot stay where it is.
    fn settle(&mut self, u: usize) {
        if !self.on(u) || self.free(u, self.u[u].x, self.u[u].y) { return; }
        let (x, y) = (self.u[u].x, self.u[u].y);
        for r in 1..6 { for dy in -r..=r { for dx in -r..=r {
            if self.fits(u, x + dx, y + dy) && self.free(u, x + dx, y + dy) { self.u[u].x += dx; self.u[u].y += dy; return; }
        } } }
    }
    fn save_adv(&self, t: usize, stat: usize, conds: u32, magic: bool) -> i32 {
        let s = self.sh(t);
        let mut a = ((magic && s.magic_res) || s.save_adv & conds != 0 || (stat == DEX && self.u[t].st.iter().any(|s| s.dex_adv))) as i32;
        if stat == DEX && self.has(t, cond::RESTRAINED) { a -= 1; }
        a
    }
    fn save_chance(&self, t: usize, stat: usize, dc: i32) -> f64 {
        if (stat == STR || stat == DEX) && self.has(t, cond::HELPLESS) { return 0.0; }
        let p = clamp((21 - dc + self.sh(t).saves[stat]) as f64 / 20.0, 0.0, 1.0);
        twice(p, self.save_adv(t, stat, 0, false))
    }
    fn save(&mut self, t: usize, stat: usize, dc: i32, conds: u32, magic: bool) -> bool {
        if (stat == STR || stat == DEX) && self.has(t, cond::HELPLESS) { return false; }
        let a = self.save_adv(t, stat, conds, magic);
        let mut d = self.r.die(20);
        if a != 0 { let e = self.r.die(20); d = if a > 0 { d.max(e) } else { d.min(e) }; }
        d + self.sh(t).saves[stat] >= dc
    }

    /* --- attacks --- */
    fn flank_mate(&self, u: usize, t: usize) -> bool { (0..self.u.len()).any(|v| v != u && self.u[v].team == self.u[u].team && self.can_act(v) && self.ud(v, t) <= 5) }
    /// Above 0 for advantage, below 0 for disadvantage.
    fn edge(&self, u: usize, t: usize, ab: &Ability, d: i32) -> i32 {
        let (mut adv, mut dis, near) = (false, false, d <= 5);
        for s in &self.u[u].st { if s.conds & cond::ATTACKS_BADLY != 0 { dis = true; } if s.adv_atk == 2 || (s.adv_atk == 1 && ab.melee) { adv = true; } }
        for s in &self.u[t].st {
            if s.conds & cond::EASY_TO_HIT != 0 || s.adv_against { adv = true; }
            if s.dis_against { dis = true; }
            if s.conds & cond::PRONE != 0 { if near { adv = true; } else { dis = true; } }
        }
        let (a, b) = (self.sh(u), self.sh(t));
        if a.pack && self.flank_mate(u, t) { adv = true; }
        if ab.vs_grappled && self.has(t, cond::GRAPPLED) { adv = true; }
        if !ab.melee && (0..self.u.len()).any(|v| self.u[v].team != self.u[u].team && self.sh(v).reach > 0 && self.ud(v, u) <= 5 && self.can_act(v)) { dis = true; }
        if ab.long > 0 && d > ab.range { dis = true; }
        if self.m.light == 1 {
            if a.dark < d && a.blind < d { dis = true; }
            if b.dark < d && b.blind < d { adv = true; }
        }
        if self.m.light == 2 && a.sunlight { dis = true; }
        adv as i32 - dis as i32
    }
    fn hit_chance(&self, u: usize, t: usize, ab: &Ability, d: i32, cov: u8) -> f64 {
        let p = clamp((21 - (self.sh(t).ac + if cov == 3 { 2 } else { 0 } - ab.attack)) as f64 / 20.0, 0.05, 0.95);
        twice(p, self.edge(u, t, ab, d))
    }
    /// Extra dice that ride on a weapon hit. The flag marks those that work once a turn.
    fn extra_dice(&self, u: usize, t: usize, ab: &Ability, edge: i32) -> [Option<(Dmg, bool)>; 3] {
        let mut x = [None; 3];
        if !ab.weapon { return x; }
        let (s, base, fresh) = (self.sh(u), ab.dmg.first().map_or(0, |d| d.1), self.u[u].once_tag != self.tick);
        if edge > 0 { if let Some(d) = ab.adv_dmg { x[0] = Some((d, false)); } }
        if let Some(d) = s.sneak { if ab.finesse && fresh && edge >= 0 && (edge > 0 || self.flank_mate(u, t)) { x[1] = Some(((d, base), true)); } }
        if let Some(d) = s.martial { if fresh && self.flank_mate(u, t) { x[2] = Some(((d, base), true)); } }
        x
    }
    fn strike(&mut self, u: usize, t: usize, ab: &'a Ability) {
        let (d, cov, e) = (self.ud(u, t), self.sees(u, t), self.edge(u, t, ab, self.ud(u, t)));
        if let Some(i) = self.u[u].st.iter().position(|s| s.key == KEY_HIDDEN) { self.u[u].st.remove(i); } // attacking gives it away
        let (r1, r2) = (self.r.die(20), self.r.die(20));
        let die = if e > 0 { r1.max(r2) } else if e < 0 { r1.min(r2) } else { r1 };
        let ac = self.sh(t).ac + if cov == 3 { 2 } else { 0 };
        let mut crit = die >= 20;
        let hit = crit || (die != 1 && die + ab.attack >= ac);
        if hit && !crit && d <= 5 && self.has(t, cond::MELEE_CRIT) { crit = true; }
        if !hit { self.ev(Ev::Miss, u, t, 0, &[]); return; }
        if crit { self.u[u].s.crits += 1; }
        self.ev(Ev::Hit, u, t, 0, &[]);
        let extras = self.extra_dice(u, t, ab, e);
        let mut parts: Vec<(i32, u8)> = Vec::with_capacity(6);
        for &(q, ty) in &ab.dmg { parts.push((self.r.roll(q, crit), ty)); }
        for ((q, ty), once) in extras.into_iter().flatten() { parts.push((self.r.roll(q, crit), ty)); if once { self.u[u].once_tag = self.tick; } }
        if let Some((q, dc)) = ab.charge {
            if self.u[u].moved >= 2 && self.u[u].once_tag != self.tick {
                self.u[u].once_tag = self.tick;
                parts.push((self.r.roll(q, crit), ab.dmg.first().map_or(0, |d| d.1)));
                if !self.save(t, STR, dc, 0, false) { self.add_effect(u, t, &Effect { key: KEY_PRONE, conds: cond::PRONE, rounds: 99, stand: true, save_ends: false, escape: 0, bound: false, max_rank: 9 }, (4, 10)); }
            }
        }
        self.hurt(u, t, &parts, ab.magical, crit);
        if let Some(r) = &ab.rider { if !self.u[t].dead { self.ride(u, t, r); } }
    }
    /// What an attack does on top of its damage.
    fn ride(&mut self, u: usize, t: usize, r: &'a Rider) {
        if let Some(e) = &r.effect { if !r.has_dmg && self.immune(t, e) { return; } }
        let conds = r.effect.map_or(0, |e| e.conds);
        let ok = match r.save { Some((stat, dc)) => self.save(t, stat, dc, conds, false), None => false };
        if r.has_dmg && (!ok || r.half) {
            let parts: Vec<(i32, u8)> = r.dmg.iter().map(|&(q, ty)| ((self.r.roll(q, false) as f64 * if ok { 0.5 } else { 1.0 }).floor() as i32, ty)).collect();
            self.hurt(u, t, &parts, true, false);
        }
        if let Some(e) = &r.effect { if !ok && self.on(t) && self.add_effect(u, t, e, (r.end_stat, r.end_dc)) { self.say(Ev::Cond, t); } }
    }

    /* --- judging options --- */
    /// Roughly how many more rounds the fight has in it.
    fn est(&self) -> f64 {
        let (mut a, mut b, team) = (0.0, 0, self.u[self.cur].team);
        for i in 0..self.u.len() { if self.on(i) { if self.u[i].team == team { a += self.sh(i).threat; } else { b += self.u[i].hp; } } }
        clamp(b as f64 / 1f64.max(a * 0.8), 1.0, 5.0)
    }
    /// What the plan adds to hitting each enemy.
    fn aim(&mut self, u: usize) {
        self.pull.clear();
        let Some(b) = self.u[u].plan else { return };
        self.pull.resize(self.u.len(), 0.0);
        let f = self.foes(u);
        let top = f.iter().fold(1.0, |a: f64, &e| a.max(self.sh(e).threat));
        let care: Vec<usize> = if b.guard != 0.0 { (0..self.u.len()).filter(|&m| m != u && self.is_mate(u, m) && self.sh(m).ranged).collect() } else { vec![] };
        for t in f {
            let mut k = 1.0;
            if self.tick - self.u[t].hit_tick <= self.u.len() as i32 { k += b.focus; }
            if b.prey != 0.0 && self.sh(t).ranged { k += b.prey; }
            if b.big != 0.0 { k += b.big * self.sh(t).threat / top; }
            if care.iter().any(|&m| self.ud(m, t) <= self.sh(t).reach.max(5)) { k += b.guard; }
            self.pull[t] = k;
        }
    }
    fn v_dmg(&self, u: usize, t: usize, x: f64) -> f64 {
        if x <= 0.0 { return 0.0; }
        let (plan, threat, hp, max) = (self.u[u].plan, self.sh(t).threat, self.u[t].hp as f64, self.u[t].max as f64);
        let mut v = x.min(hp);
        if self.sh(u).int > 4 {
            v *= 0.75 + 0.5 * clamp(threat / 8f64.max(max) * 1.5, 0.0, 1.0);
            v += v * plan.map_or(0.35, |b| b.wound) * (1.0 - hp / max);
        }
        if plan.is_some() { let k = self.pull.get(t).copied().unwrap_or(0.0); v *= if k != 0.0 { k } else { 1.0 }; }
        if x >= hp { v += threat * plan.map_or(0.8, |b| b.kill); } else if x * 1.5 >= hp { v += threat * 0.35; }
        v
    }
    fn v_status(&self, u: usize, t: usize, e: &Effect, p: f64) -> f64 {
        if self.immune(t, e) || self.u[t].st.iter().any(|s| s.key == e.key) { return 0.0; }
        let mut w = 0f64;
        for (i, &q) in cond::WORTH.iter().enumerate() { if e.conds >> i & 1 == 1 { w = w.max(q); } }
        if e.conds & cond::CHARMED != 0 && w == 0.0 { w = 0.75 / 1.max(self.mates(u)) as f64; }
        if self.has(t, cond::NO_ACT) { w *= 0.15; }
        if w == 0.0 { return 0.0; }
        let mut turns = if e.rounds == 1 { 1.0 } else { self.est() };
        if e.save_ends { turns = turns.min(1.0 / 0.2f64.max(1.0 - p)); }
        if e.escape != 0 { turns = turns.min(2.0); }
        p * w * turns * self.sh(t).threat
    }
    fn exp_hit(&self, u: usize, t: usize, ab: &Ability, d: i32, cov: u8) -> f64 {
        let mut x = 0.0;
        for &(q, ty) in &ab.dmg { x += q.avg() * self.factor(t, ty, ab.magical); }
        for ((q, ty), _) in self.extra_dice(u, t, ab, 0).into_iter().flatten() { x += q.avg() * self.factor(t, ty, ab.magical); }
        0f64.max(x) * self.hit_chance(u, t, ab, d, cov)
    }
    fn range_of(&self, u: usize, ab: &Ability) -> i32 { if self.u[u].far { ab.far() } else { ab.range } }
    fn v_single(&self, u: usize, t: usize, ab: &Ability, d: i32, cov: u8) -> f64 {
        let fails = |r: &Rider| match r.save { Some((stat, dc)) => 1.0 - self.save_chance(t, stat, dc), None => 1.0 };
        if ab.multi {
            let (mut x, mut st) = (0.0, 0f64);
            for &i in &ab.parts {
                let p = &self.sh(u).abilities[i];
                if d > self.range_of(u, p) { continue; }
                x += self.exp_hit(u, t, p, d, cov);
                if let Some(r) = &p.rider { if let Some(e) = &r.effect { st = st.max(self.v_status(u, t, e, self.hit_chance(u, t, p, d, cov) * fails(r))); } }
            }
            let spare = x - self.u[t].hp as f64;
            return self.v_dmg(u, t, x) + st + if spare > 0.0 && (0..self.u.len()).filter(|&v| self.is_foe(u, v)).count() > 1 { spare * 0.4 } else { 0.0 };
        }
        let p = self.hit_chance(u, t, ab, d, cov);
        let mut v = self.v_dmg(u, t, self.exp_hit(u, t, ab, d, cov));
        if let Some(r) = &ab.rider {
            let f = fails(r);
            if r.has_dmg { v += r.dmg.iter().fold(0.0, |a, &(q, ty)| a + q.avg() * self.factor(t, ty, true)) * p * if r.half { (1.0 + f) / 2.0 } else { f }; }
            if let Some(e) = &r.effect {
                v += self.v_status(u, t, e, p * f);
                if e.conds & cond::GRAPPLED != 0 && ab.vs_grappled && !self.has(t, cond::GRAPPLED) && !self.immune(t, e) { v += 5.0 * p; }
            }
        }
        v
    }
    fn best(&mut self, u: usize) -> Option<Opt> {
        self.aim(u);
        let (f, sh, far) = (self.foes(u), self.sh(u), self.u[u].far);
        let mut top: Option<Opt> = None;
        for (i, ab) in sh.abilities.iter().enumerate() {
            if ab.covered || (ab.recharge > 0 && !self.u[u].ready[i]) { continue; }
            let long;
            let ranges: &[i32] = if far { long = [if ab.multi { ab.parts.iter().map(|&p| sh.abilities[p].far()).max().unwrap_or(0) } else { ab.far() }]; &long } else { &ab.ranges };
            for &range in ranges { for &e in &f {
                let Some(s) = self.spot(u, e, range) else { continue };
                let v = self.v_single(u, e, ab, s.d, s.cov);
                if v <= 0.0 { continue; }
                let lazy = if sh.int <= 4 { -(self.ud(u, e) as f64) * 0.05 } else { 0.0 }; // simple creatures go for whoever is close
                let score = v + 0f64.min(s.s) + 0f64.max(s.s) * 0.2 + lazy;
                if score > 0.01 && top.map_or(true, |t| score > t.score) { top = Some(Opt { ab: i, t: e, p: s.p, score }); }
            } }
        }
        top
    }

    /* --- moving --- */
    /// Walks there, taking opportunity attacks on the way. False when something stopped it.
    fn walk(&mut self, u: usize, target: usize) -> bool {
        if target == self.here(u) { return true; }
        let path = self.path_to(target);
        let team = self.u[u].team;
        self.watch = (0..self.u.len()).filter(|&e| self.u[e].team != team && self.u[e].readied != NONE).collect();
        let mut done = 0;
        for i in 1..path.len() {
            let (x, y) = self.xy(path[i] as usize);
            for e in 0..self.u.len() {
                if self.u[u].safe { break; }
                if !self.guards(e, u) { continue; }
                let (es, n) = (self.sh(e), self.u[u].n);
                let (ex, ey, en) = (self.u[e].x, self.u[e].y, self.u[e].n);
                if self.ud(u, e) <= es.reach && Self::dist(x, y, n, ex, ey, en) > es.reach && self.sees(e, u) != 1 {
                    if self.u[u].slip && self.u[u].bon { let v = &mut self.u[u]; v.bon = false; v.slip = false; v.safe = true; self.say(Ev::Buff, u); continue; }
                    if done != i - 1 || i > 1 { self.ev(Ev::Move, u, NONE, 0, &path[done..i]); done = i - 1; }
                    let gap = self.ud(e, u);
                    let w = es.oas.iter().copied().find(|&a| es.abilities[a].range >= gap).unwrap_or(es.oas[0]);
                    self.u[e].react -= 1;
                    self.strike(e, u, &es.abilities[w]);
                    if !self.on(u) || self.has(u, cond::NO_MOVE) { self.settle(u); return false; }
                }
            }
            self.u[u].mv -= (self.cost[path[i] as usize] - self.cost[path[i - 1] as usize]) as i32;
            self.u[u].x = x; self.u[u].y = y; self.u[u].moved += 1;
            if self.enter(u) { self.ev(Ev::Move, u, NONE, 0, &path[done..=i]); self.settle(u); return false; }
            if !self.watch.is_empty() && self.greeted(u, &path, &mut done, i) { self.settle(u); return false; }
        }
        self.ev(Ev::Move, u, NONE, 0, &path[done..]);
        self.search(u);
        true
    }
    /// Somebody steps into the path of a readied attack. True if they cannot go on.
    fn greeted(&mut self, u: usize, path: &[u16], done: &mut usize, i: usize) -> bool {
        for k in 0..self.watch.len() {
            let e = self.watch[k];
            if !self.on(u) || self.u[e].react <= 0 || !self.can_act(e) || self.u[e].readied == NONE || self.u[e].asked == self.tick { continue; }
            let ab = &self.sh(e).abilities[self.u[e].readied];
            if self.ud(e, u) > ab.range || self.sees(e, u) == 1 { continue; }
            if *done != i { self.ev(Ev::Move, u, NONE, 0, &path[*done..=i]); *done = i; }
            let v = &mut self.u[e];
            v.asked = self.tick; v.react -= 1; v.readied = NONE;
            self.say(Ev::Buff, e);
            self.strike(e, u, ab);
        }
        !self.on(u) || self.has(u, cond::NO_MOVE)
    }
    /// Hazards on entry. True when it stops the mover.
    fn enter(&mut self, u: usize) -> bool {
        if self.sh(u).fly == 0 && self.m.ground[self.here(u)] == 4 && self.u[u].burn != self.tick {
            self.u[u].burn = self.tick;
            let d = self.r.roll(self.m.hazard.0, false);
            self.hurt(NONE, u, &[(d, self.m.hazard.1)], true, false);
        }
        !self.on(u) || self.has(u, cond::NO_MOVE)
    }
    fn search(&mut self, u: usize) {
        for v in 0..self.u.len() { if self.u[v].team != self.u[u].team && self.u[v].st.iter().any(|s| s.key == KEY_HIDDEN) && self.sees(u, v) != 1 { self.remove(v, KEY_HIDDEN); } }
    }
    /// Badly hurt and about to be finished: where to fall back to, if there is anywhere to go.
    fn fall_back(&self, u: usize, a: Option<Opt>) -> Option<usize> {
        let (v, b) = (&self.u[u], self.u[u].plan?);
        if b.shy == 0.0 || v.hp as f64 > v.max as f64 * b.shy || v.safe || (v.slip && v.bon) || v.mv <= 0 || self.has(u, cond::NO_MOVE) { return None; }
        let f = self.foes(u);
        let (mut near, mut press) = (false, 0.0);
        for &e in &f { let s = self.sh(e); if self.can_act(e) && s.reach > 0 && self.ud(e, u) <= s.reach { near = true; press += s.threat; } }
        if !near || self.mates(u) < 2 || press < v.hp as f64 { return None; }
        if a.map_or(false, |a| a.score > self.sh(u).threat * 1.1) { return None; }
        let (mut best, mut bd) = (None, 0);
        for &p in &self.reach {
            let (x, y) = self.xy(p as usize);
            let mut d = 999;
            for &e in &f { let (s, q) = (self.sh(e), &self.u[e]); if s.reach > 0 { d = d.min(Self::dist(x, y, v.n, q.x, q.y, q.n) - s.reach - self.speed(e) * 5); } }
            if d > bd { bd = d; best = Some(p as usize); }
        }
        best
    }
    /// After acting: step back and get behind something.
    fn tuck_in(&mut self, u: usize, b: Plan) {
        let f = self.foes(u);
        let mut s: Vec<usize> = f.iter().copied().filter(|&e| self.can_act(e) && self.sh(e).can_shoot).collect();
        s.sort_by(|&x, &y| self.sh(y).threat.partial_cmp(&self.sh(x).threat).unwrap());
        s.truncate(5);
        let sly = b.hide && self.u[u].bon && self.sh(u).nimble && s.len() + f.len() > 0;
        let (here, n, own) = (self.here(u), self.u[u].n, self.sh(u).threat);
        if self.u[u].mv <= 0 || self.has(u, cond::NO_MOVE) { return; }
        let rate = |me: &mut Self, p: usize| {
            let (x, y) = me.xy(p);
            let mut v = me.place(u, p);
            for &e in &s { let c = me.see_unit(x, y, n, e); v += match c { 1 => me.sh(e).threat * b.cover, 3 => me.sh(e).threat * b.cover * 0.35, _ => 0.0 }; }
            if sly && v > -4.0 && f.iter().all(|&e| me.see_unit(x, y, n, e) == 1) { v += own * 0.3; }
            v
        };
        let (mut bp, mut bs) = (here, rate(self, here) + 0.5);
        for k in 0..self.reach.len() {
            let p = self.reach[k] as usize;
            if self.place(u, p) + 6.0 < bs { continue; }
            let v = rate(self, p);
            if v > bs { let (x, y) = self.xy(p); if self.u[u].fought || f.iter().any(|&e| self.see_unit(x, y, n, e) != 1) { bs = v; bp = p; } }
        }
        if bp != here { self.walk(u, bp); }
    }
    fn hide(&mut self, u: usize, b: Plan) {
        if !self.u[u].bon || !b.hide || !self.sh(u).nimble || !self.on(u) { return; }
        let f = self.foes(u);
        if f.iter().any(|&e| self.sees(e, u) != 1) { return; }
        self.u[u].bon = false;
        let sneak = self.r.die(20) + self.sh(u).stealth;
        if f.iter().all(|&e| sneak >= self.sh(e).passive) { self.add_status(u, u, Status { key: KEY_HIDDEN, adv_atk: 2, dis_against: true, left: 2, ..PLAIN }); }
        self.say(Ev::Buff, u);
    }
    /// Walks toward the nearest enemy that can be reached at all.
    fn approach(&mut self, u: usize, budget: i32) -> bool {
        if budget <= 0 { return false; }
        let f = self.foes(u);
        if f.is_empty() { return false; }
        let sh = self.sh(u);
        let want = if sh.ranged { sh.abilities.iter().filter(|a| !a.melee && a.range > 5).fold(60, |m, a| m.min(a.range)).max(5) } else { sh.reach.max(5) };
        let n = self.u[u].n;
        let there = |me: &Self, p: usize| { let (x, y) = me.xy(p); f.iter().any(|&e| { let q = &me.u[e]; Self::dist(x, y, n, q.x, q.y, q.n) <= want && me.see_unit(x, y, n, e) != 1 }) };
        let (_, goal) = self.flood(u, if self.w * self.h > 1600 { 3000 } else { 200 }, true, Some(&there));
        let Some(goal) = goal else { return false };
        let line = self.path_to(goal);
        let old = self.u[u].mv;
        self.u[u].mv = budget;
        self.look(u);
        let rank: Vec<(usize, i32, i32, i32)> = line.iter().enumerate().map(|(i, &p)| { let (x, y) = self.xy(p as usize); (p as usize, x, y, (line.len() - i) as i32) }).collect();
        let (mut pick, mut bc) = (NONE, 1e9);
        for k in 0..self.reach.len() {
            let p = self.reach[k] as usize;
            let (x, y) = self.xy(p);
            let mut r = 1e9;
            for &(q, qx, qy, k) in &rank {
                let d = (qx - x).abs().max((qy - y).abs());
                let v = k as f64 + d as f64 * 1.3;
                if v < r && (d < 2 || self.los(p, q) != 1) { r = v; }
            }
            r -= clamp(self.place(u, p), -20.0, 0.0) * 0.25;
            if r < bc { bc = r; pick = p; }
        }
        let moved = pick != NONE && pick != self.here(u);
        if moved { self.walk(u, pick); }
        self.u[u].mv = 0.max(old.min(self.u[u].mv));
        moved
    }

    /* --- doing --- */
    fn use_option(&mut self, u: usize, o: Opt) {
        if o.p != self.here(u) && !self.walk(u, o.p) { return; }
        if !self.on(u) || self.has(u, cond::NO_ACT) || !self.on(o.t) { return; }
        let ab = &self.sh(u).abilities[o.ab];
        if ab.recharge > 0 { self.u[u].ready[o.ab] = false; }
        if ab.multi { self.volley(u, ab, o.t); } else { self.strike(u, o.t, ab); }
    }
    /// Several attacks in a row; each may pick a new target if the first is down.
    fn volley(&mut self, u: usize, ab: &'a Ability, mut t: usize) {
        for &i in &ab.parts {
            let p = &self.sh(u).abilities[i];
            if !self.on(u) || self.has(u, cond::NO_ACT) { return; }
            let range = self.range_of(u, p);
            if !self.on(t) || self.ud(u, t) > range || self.sees(u, t) == 1 {
                self.look(u);
                let (mut b, mut bs) = (None, 0.0);
                for e in self.foes(u) {
                    let Some(s) = self.spot(u, e, range) else { continue };
                    let v = self.v_single(u, e, p, s.d, s.cov) + 0f64.min(s.s);
                    if v > bs { bs = v; b = Some((e, s.p)); }
                }
                let Some((e, at)) = b else { continue };
                if !self.walk(u, at) { return; }
                t = e;
                if !self.on(t) { continue; }
            }
            self.strike(u, t, p);
        }
    }

    /* --- turns --- */
    /// Nobody can be reached this turn, but they are coming anyway: which weapon to wait with.
    fn wait_for(&self, u: usize) -> Option<usize> {
        let b = self.u[u].plan?;
        if b.rush || self.u[u].react <= 0 || !self.can_act(u) { return None; }
        let sh = self.sh(u);
        let mut top: Option<usize> = None;
        for (i, a) in sh.abilities.iter().enumerate() {
            if !a.can_ready() || top.map_or(false, |t| a.avg <= sh.abilities[t].avg) { continue; }
            let any = (0..self.u.len()).any(|e| {
                if !self.is_foe(u, e) || !self.can_act(e) { return false; }
                let (d, s) = (self.ud(u, e), self.sh(e));
                (s.reach > 0 && !s.ranged && !self.has(e, cond::NO_MOVE) && d > a.range && d - self.speed(e) * 5 <= a.range.min(s.reach)) || (!a.melee && d <= a.range && self.sees(u, e) == 1)
            });
            if any { top = Some(i); }
        }
        top
    }
    fn start_turn(&mut self, u: usize) -> bool {
        self.tick += 1;
        self.cur = u;
        let sh = self.sh(u);
        { let v = &mut self.u[u]; v.moved = 0; v.bon = false; v.slip = false; v.readied = NONE; v.safe = sh.flyby; }
        // Effects that last until this creature's turn comes round.
        for v in 0..self.u.len() {
            let keys: Vec<u16> = self.u[v].st.iter().filter(|s| s.src == u && !s.stand && s.born != self.tick).map(|s| s.key).collect();
            for k in keys { if let Some(s) = self.u[v].st.iter_mut().find(|s| s.key == k) { s.left -= 1; if s.left <= 0 { self.remove(v, k); } } }
        }
        self.u[u].react = 1 + sh.extra_react;
        self.say(Ev::Turn, u);
        for (i, a) in sh.abilities.iter().enumerate() { if a.recharge > 0 && !self.u[u].ready[i] && self.r.die(6) >= a.recharge { self.u[u].ready[i] = true; } }
        if sh.regen > 0 { if !self.u[u].stop_regen { self.heal(u, sh.regen); } self.u[u].stop_regen = false; }
        self.remove_where(u, |me, s| (s.bound || s.conds & cond::GRAPPLED != 0) && (!me.can_act(s.src) || me.ud(u, s.src) > me.sh(s.src).reach.max(5)));
        if sh.fly == 0 && self.m.ground[self.here(u)] == 4 { self.enter(u); }
        self.on(u)
    }
    fn end_turn(&mut self, u: usize) {
        let list = self.u[u].st.clone();
        for s in list { if let Some((stat, dc)) = s.save { if s.born != self.tick && self.on(u) && self.save(u, stat, dc, s.conds, true) { self.remove(u, s.key); } } }
    }
    fn take_turn(&mut self, u: usize) {
        self.u[u].s.turns += 1;
        if self.has(u, cond::NO_ACT) { self.u[u].s.lost += 1; self.say(Ev::Lost, u); return; }
        self.search(u);
        let sh = self.sh(u);
        self.u[u].mv = self.speed(u);
        self.u[u].fought = false;
        if self.u[u].mv > 0 { if let Some(k) = self.u[u].st.iter().find(|s| s.conds & cond::PRONE != 0).map(|s| s.key) { self.u[u].mv /= 2; self.remove(u, k); } }
        self.u[u].bon = true;
        self.u[u].slip = sh.nimble;
        if sh.reckless && !sh.ranged { self.add_status(u, u, Status { key: KEY_RECKLESS, adv_atk: 1, adv_against: true, left: 1, ..PLAIN }); }
        self.carry_on(u);
    }
    fn carry_on(&mut self, u: usize) {
        let sh = self.sh(u);
        let (mut act, mut dashed) = (true, 0.0);
        for _ in 0..10 {
            if !self.on(u) || self.over() || self.has(u, cond::NO_ACT) { break; }
            if !act { break; }
            self.look(u);
            let a = self.best(u);
            if let Some((key, p)) = self.escape_option(u, a) {
                act = false;
                let ok = self.r.next() < p;
                self.say(Ev::Cond, u);
                if ok { self.remove(u, key); }
                continue;
            }
            if let Some(p) = self.fall_back(u, a) { act = false; self.u[u].safe = true; self.say(Ev::Buff, u); self.walk(u, p); self.u[u].mv = 0; continue; }
            if let Some(a) = a { act = false; self.u[u].fought = true; self.use_option(u, a); continue; }
            if self.u[u].bon && dashed == 0.0 && self.u[u].mv > 0 && sh.bonus_dash { self.u[u].bon = false; dashed = 0.5; self.u[u].mv += self.speed(u); continue; }
            if sh.ranged || dashed == 2.0 {
                self.u[u].far = true;                                   // beyond normal range, with disadvantage
                let l = self.best(u);
                if let Some(l) = l { act = false; self.use_option(u, l); }
                self.u[u].far = false;
                if l.is_some() { continue; }
            }
            // Nothing in range: close in, dashing if that is all that is left to do.
            if dashed < 1.0 { dashed = if self.u[u].mv > 0 && self.approach(u, self.u[u].mv) { 1.0 } else { 2.0 }; continue; }
            let extra = self.speed(u);
            if extra <= 0 { break; }
            act = false;
            if let Some(r) = self.wait_for(u) { self.u[u].readied = r; self.say(Ev::Buff, u); self.u[u].mv = 0; continue; }
            self.u[u].mv = extra;
            if self.approach(u, extra) { self.say(Ev::Dash, u); }
            else if !sh.ranged && sh.int > 4 { self.add_status(u, u, Status { key: KEY_DODGING, dis_against: true, dex_adv: true, left: 1, ..PLAIN }); self.say(Ev::Buff, u); }
            self.u[u].mv = 0;
        }
        if !self.on(u) || self.over() { return; }
        if let Some(b) = self.u[u].plan {
            if (b.cover != 0.0 || b.hide) && (self.wary(u) || (self.u[u].bon && sh.nimble && sh.can_shoot)) {
                self.look(u);
                self.tuck_in(u, b);
                if self.on(u) && !act { self.hide(u, b); }
                self.u[u].slip = false;
                return;
            }
        }
        // Step back to a safer square with whatever movement is left.
        if self.u[u].mv <= 0 || self.has(u, cond::NO_MOVE) { return; }
        self.look(u);
        let f = self.foes(u);
        if self.wary(u) {
            let (here, n) = (self.here(u), self.u[u].n);
            let (mut bp, mut bs) = (here, self.place(u, here) + 0.5);
            for k in 0..self.reach.len() {
                let p = self.reach[k] as usize;
                let s = self.place(u, p);
                if s > bs { let (x, y) = self.xy(p); if f.iter().any(|&e| self.see_unit(x, y, n, e) != 1) { bs = s; bp = p; } }
            }
            if bp != here { self.walk(u, bp); }
        } else if !f.iter().any(|&e| self.ud(u, e) <= sh.reach.max(5)) { self.approach(u, self.u[u].mv); }
    }
    /// Breaking free instead of attacking: which effect, and the chance.
    fn escape_option(&self, u: usize, a: Option<Opt>) -> Option<(u16, f64)> {
        let s = self.u[u].st.iter().find(|s| s.escape != 0 && s.conds & cond::NO_MOVE != 0)?;
        let sh = self.sh(u);
        let m = sh.str_mod.max(sh.dex_mod) as f64 + sh.prof as f64 * 0.5;
        let p = clamp(((21 - s.escape) as f64 + m) / 20.0, 0.05, 0.95);
        if a.map_or(true, |a| a.score < sh.threat * 0.45 * p) { Some((s.key, p)) } else { None }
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
        for i in 0..self.u.len() { let d = 1 + (self.r.next() * 20.0) as i32 + self.sh(i).dex_mod; self.u[i].init = d as f64 + self.r.next() * 0.5; }
        let mut order: Vec<usize> = (0..self.u.len()).collect();
        order.sort_by(|&a, &b| self.u[b].init.partial_cmp(&self.u[a].init).unwrap());
        if self.log { for i in 0..self.u.len() { self.u[i].snap = self.snap(i); } }
        while self.round < self.m.max_rounds && !self.over() {
            self.round += 1;
            self.say(Ev::Round, NONE);
            for &u in &order {
                if self.over() { break; }
                if self.u[u].dead { continue; }
                if self.start_turn(u) && !self.over() { self.take_turn(u); if self.on(u) { self.end_turn(u); } }
            }
        }
        let winner = match (self.standing(0), self.standing(1)) { (true, false) => 0, (false, true) => 1, _ => -1 };
        self.say(Ev::End, NONE);
        let mut totals = vec![winner, self.round];
        for v in &self.u { let s = &v.s; totals.extend([v.hp.max(0), v.dead as i32, s.dmg, s.taken, s.over, s.resisted, s.kills, s.crits, s.turns, s.lost, s.heal]); }
        Some(Outcome { winner, rounds: self.round, totals, trace: self.trace })
    }
}
/// The chance of an event with probability `p` given two tries (or needing both).
fn twice(p: f64, edge: i32) -> f64 { if edge > 0 { 1.0 - (1.0 - p) * (1.0 - p) } else if edge < 0 { p * p } else { p } }
