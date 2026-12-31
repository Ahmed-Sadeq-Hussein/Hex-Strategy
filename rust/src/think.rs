//! How creatures judge squares, targets and abilities, and pick what to do.

use crate::fight::*;
use crate::setup::*;
use std::rc::Rc;

/// Something a creature could do: which ability, with which slot, at whom or where, and from which square.
#[derive(Clone)]
pub(crate) struct Opt { pub ab: usize, pub slot: i32, pub t: usize, pub ts: Vec<usize>, pub cells: Option<Rc<Cells>>, pub c: i32, pub p: usize, pub form: usize, pub score: f64,
    /// What Dispel Magic would end: a concentration, who holds it, and the area to clear or `NONE`.
    pub undo: Option<(i32, usize, usize)> }

impl<'a> Fight<'a> {
    /* --- where to stand --- */
    /// Can `e` strike `u` when `u` leaves its reach?
    pub(crate) fn guards(&self, e: usize, u: usize) -> bool {
        self.u[e].brushed != (u, self.tick) && self.u[e].team != self.u[u].team && self.u[e].react > 0 && !self.sh(e).oas.is_empty() && !self.fond(e, u) && self.can_react(e) && !(self.has(u, cond::INVISIBLE) && self.sh(e).blind == 0)
    }
    /// The expected cost of opportunity attacks and harmful areas along the route to each square.
    fn dangers(&mut self, i: usize, cells: &[u16]) {
        for &p in cells { self.risk[p as usize] = 0.0; }
        let n = self.u[i].n;
        let harm: Vec<(usize, f64)> = self.zones.iter().copied().filter(|&z| { let q = &self.z[z]; self.bites(z) && !q.def.start_only && self.zone_hits(z, i) && (q.def.step || q.hit[i] != self.tick) })
            .map(|z| { let q = &self.z[z]; (z, if q.def.has_dmg { self.zone_avg(i, q.def, q.up) * 0.75 } else if q.def.status.as_ref().map_or(false, |s| self.immune(i, s, None)) { 0.0 } else { 3.0 }) }).filter(|q| q.1 != 0.0).collect();
        if !harm.is_empty() {
            for &p in cells {
                let p = p as usize;
                if self.prev[p] < 0 { continue; }
                let q = self.prev[p] as usize;
                let ((x, y), (qx, qy)) = (self.xy(p), self.xy(q));
                let mut r = self.risk[q];
                for &(z, v) in &harm { if self.zone_at(z, x, y, n) && (self.z[z].def.step || !self.zone_at(z, qx, qy, n)) { r += v; } }
                self.risk[p] = r;
            }
        }
        let me = &self.u[i];
        let (calm, wing) = (me.safe || (me.slip && me.bon), self.sh(i).flyby);
        let dog = |e: usize| self.sh(e).dogged && !wing;
        if calm && !(0..self.u.len()).any(|e| self.u[e].team != me.team && dog(e)) { return; }
        let g: Vec<(i32, i32, i32, i32, f64)> = (0..self.u.len()).filter(|&e| self.u[e].team != me.team && self.ud(e, i) - me.mv * 5 <= self.sh(e).reach && self.guards(e, i) && (!calm || dog(e))).take(30)
            .map(|e| { let s = self.sh(e); (self.u[e].x, self.u[e].y, self.u[e].n, s.reach, s.abilities[s.oas[0]].avg) }).collect();
        if g.is_empty() { return; }
        let burn: Option<Vec<f64>> = if harm.is_empty() { None } else { Some(cells.iter().map(|&p| self.risk[p as usize]).collect()) };
        let care = 0.55 * if (me.hp as f64) < me.max as f64 * 0.4 { 1.8 } else { 1.0 } * if self.sh(i).int <= 4 { 0.4 } else { 1.0 };
        for &p in cells { // cheapest first, so the square before is always done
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
        if let Some(b) = burn { for (&p, v) in cells.iter().zip(b) { if self.prev[p as usize] >= 0 { self.risk[p as usize] += v; } } }
    }
    /// Somebody worth pushing away: next to the one who asks, or to a friend who should not be in melee.
    fn crowds(&self, u: usize, e: usize, my: &[usize]) -> bool { self.u[e].n <= 3 && !self.has(e, cond::GRAPPLED) && (self.ud(u, e) <= 5 || my.iter().any(|&m| m != u && self.sh(m).soft && self.ud(m, e) <= 5)) }
    /// Who would rather keep their distance.
    pub(crate) fn wary(&self, i: usize) -> bool { let (s, v) = (self.sh(i), &self.u[i]); s.ranged || (s.can_shoot && s.int > 4 && (v.hp as f64) < v.max as f64 * 0.35) }
    /// Works out where `i` can go. Does nothing when nothing that matters has changed since the last look.
    pub(crate) fn look(&mut self, i: usize) {
        let mut key = std::mem::take(&mut self.key_buf);
        key.clear();
        let me = &self.u[i];
        let held = self.u.iter().map(|v| v.st.len() as i32).sum::<i32>() + self.zones.iter().map(|&z| self.z[z].memo.len() as i32 * 1000).sum::<i32>();
        key.extend([i as i32, me.mv, (me.safe || (me.slip && me.bon)) as i32, me.hp, self.sid, self.zones.len() as i32, held]);
        for v in &self.u { key.extend([v.x, v.y, v.n, if v.down { 4 } else if v.dead { 2 } else { 0 } + (v.react > 0) as i32]); }
        if key == self.look_key { self.key_buf = key; return; }
        let (cells, _) = self.flood(i, self.u[i].mv, false, None);
        let (here, n, team) = (self.here(i), self.u[i].n, self.u[i].team);
        self.dangers(i, &cells);
        // The frightened will not step closer to what scares them.
        let fear: Vec<(usize, i32)> = self.u[i].st.iter().filter(|s| s.def.conds & cond::FRIGHTENED != 0 && s.src != i && self.on(s.src)).map(|s| (s.src, self.ud(i, s.src))).collect();
        let mut reach = std::mem::take(&mut self.reach);
        reach.clear();
        reach.extend(cells.iter().filter(|&&p| { let p = p as usize; p == here || (self.occ[p] == 0 && (fear.is_empty() || { let (x, y) = self.xy(p); !fear.iter().any(|&(e, d)| self.from(x, y, n, e) < d) })) }));
        self.reach = reach;
        self.spots.clear();
        self.spot_at.fill(0);
        self.score.fill(f64::NAN);
        self.keep = self.wary(i);
        self.gaze = self.sh(i).innate.iter().filter(|z| z.start_only && z.status.is_some() && z.radius >= 20).map(|z| z.radius).max().unwrap_or(0);
        self.seen_plan = self.u[i].plan;
        let far = self.seen_plan.map_or(0.0, |b| b.far);
        self.seen = (0..self.u.len()).filter(|&e| self.u[e].team != team && self.on(e)).map(|e| {
            let (s, v) = (self.sh(e), &self.u[e]);
            let bites = self.keep && s.reach > 0 && self.can_act(e);
            Seen { x: v.x, y: v.y, n: v.n, reach: if bites { s.reach } else { -1 }, run: if bites && far != 0.0 { s.reach + self.speed(e) * 5 } else { -1 }, pen: 2.0 + s.threat * 0.3, area: s.has_area }
        }).collect();
        self.seen_mates = (0..self.u.len()).filter(|&m| m != i && self.is_mate(i, m)).map(|m| self.body(m)).collect();
        self.seen_zones = self.zones.iter().copied().filter(|&z| self.zone_hits(z, i)).collect();
        self.key_buf = std::mem::replace(&mut self.look_key, key);
    }
    /// How good a square is to end up on.
    pub(crate) fn place(&mut self, i: usize, p: usize) -> f64 {
        let s = self.score[p];
        if !s.is_nan() { return s; }
        let ((x, y), n, sh) = (self.xy(p), self.u[i].n, self.sh(i));
        let mut s = -(self.cost[p] as f64) * 0.03 - self.risk[p];
        let (mut near, mut crowd) = (99, None);
        for e in &self.seen {
            let d = Self::dist(x, y, n, e.x, e.y, e.n);
            if d < near { near = d; }
            if d <= self.gaze { s += 4.0; }                                 // close enough to meet its eyes
            if d <= e.reach { s -= e.pen; } else if d <= e.run { s -= e.pen * self.seen_plan.map_or(0.0, |b| b.far); }
            if e.area && *crowd.get_or_insert_with(|| self.seen_mates.iter().any(|m| Self::dist(x, y, n, m.0, m.1, m.2) <= 10)) { s -= self.seen_plan.map_or(0.25, |b| 0.25 + b.spread); }
        }
        if self.keep { s += near.min(40) as f64 * 0.06; }
        for &z in &self.seen_zones {
            let q = &self.z[z];
            if !q.def.step && (self.bites(z) || (q.def.no_cast && self.keep)) && self.zone_at(z, x, y, n) { s -= if q.def.has_dmg { self.zone_avg(i, q.def, q.up) * 0.7 } else { 4.0 }; }
        }
        if self.m.ground[p] == 4 && sh.fly == 0 && sh.imm >> self.m.hazard.1 & 1 == 0 { s -= 12.0; }
        self.score[p] = s;
        s
    }
    /// Best reachable square from which something at `at` (corner and size) is within range and in sight.
    pub(crate) fn spot(&mut self, i: usize, at: (i32, i32, i32), range: i32) -> Option<Spot> {
        let (x, y, n) = at;
        let k = range as i64 * 1_000_000 + y as i64 * 5000 + x as i64 * 10 + n as i64;
        let mut h = (k as u64).wrapping_mul(0x9E37_79B9_7F4A_7C15) as usize >> (usize::BITS - 12);
        while self.spot_at[h] != 0 { let q = &self.spots[self.spot_at[h] as usize - 1]; if q.0 == k { return q.1; } h = (h + 1) & 4095; }
        let mut b = None;
        let (un, mv, blind) = (self.u[i].n, self.u[i].mv, self.sh(i).blind);
        if self.near_enough(i, at, mv, range) {
            let mut bs = -1e9;
            for r in 0..self.reach.len() {
                let p = self.reach[r] as usize;
                let (px, py) = self.xy(p);
                let d = Self::dist(px, py, un, x, y, n);
                if d > range { continue; }
                let s0 = self.place(i, p);
                if s0 <= bs { continue; }
                let c = self.see(px, py, un, at, blind);
                if c == 1 { continue; }
                let s = s0 - if c == 3 { 1.0 } else { 0.0 };
                if s > bs { bs = s; b = Some(Spot { p, s, cov: c, d }); }
            }
        }
        self.spots.push((k, b));
        if self.spots.len() < 3000 { self.spot_at[h] = self.spots.len() as u16; }
        b
    }
    fn near_enough(&self, i: usize, at: (i32, i32, i32), mv: i32, range: i32) -> bool { let v = &self.u[i]; Self::dist(v.x, v.y, v.n, at.0, at.1, at.2) - mv * 5 <= range }

    /* --- areas --- */
    /// The squares an area covers when it starts at (ox, oy) and points along (dx, dy).
    pub(crate) fn area_cells(&self, a: &Area, ox: f64, oy: f64, dx: f64, dy: f64) -> Cells {
        let r = a.size as f64 / 5.0;
        let len = match hypot(dx, dy) { l if l == 0.0 => 1.0, l => l };
        let (dx, dy, far) = (dx / len, dy / len, r + 2.0);
        let from = (round(oy) * self.w + round(ox)) as usize;
        let mut c = Cells::new(0.max((ox - far).floor() as i32), 0.max((oy - far).floor() as i32), self.w.min((ox + far).ceil() as i32 + 1), self.h.min((oy + far).ceil() as i32 + 1));
        for y in c.y0..c.y0 + c.h { for x in c.x0..c.x0 + c.w {
            let (vx, vy) = (x as f64 - ox, y as f64 - oy);
            let hit = match a.shape {
                Shape::Wall => (vx * dx + vy * dy).abs() <= r / 2.0 && (vx * dy - vy * dx).abs() <= if dx != 0.0 && dy != 0.0 { 0.72 } else { 0.5 },
                Shape::Sphere => hypot(vx, vy) <= r + 0.01,
                Shape::Cube => vx.abs().max(vy.abs()) <= (r - 1.0) / 2.0 + 0.01,
                _ => {
                    let (along, side) = (vx * dx + vy * dy, (vx * dy - vy * dx).abs());
                    along > 0.4 && along <= r + 0.5 && if a.shape == Shape::Cone { side <= along / 2.0 + 0.3 && hypot(vx, vy) <= r + 0.5 } else { side <= a.width as f64 / 10.0 + 0.05 }
                }
            };
            let p = (y * self.w + x) as usize;
            if hit && self.m.ground[p] != 1 && self.los(from, p) != 1 { c.set(x, y, true); }
        } }
        c
    }
    pub(crate) fn aura_cells(&self, u: usize, r: i32) -> Cells {
        let (v, k) = (&self.u[u], (r + 4).div_euclid(5) + 1);
        let mut c = Cells::new(0.max(v.x - k), 0.max(v.y - k), self.w.min(v.x + v.n + k), self.h.min(v.y + v.n + k));
        for y in c.y0..c.y0 + c.h { for x in c.x0..c.x0 + c.w { if self.m.ground[(y * self.w + x) as usize] != 1 && self.from(x, y, 1, u) <= r { c.set(x, y, true); } } }
        c
    }
    pub(crate) fn inside(&self, c: &Cells, t: usize) -> bool { let v = &self.u[t]; c.touch(v.x, v.y, v.n) }

    /* --- judging options --- */
    /// Roughly how many more rounds the fight has in it.
    pub(crate) fn est(&self) -> f64 {
        let (mut a, mut b, team) = (0.0, 0, self.u[self.cur].team);
        for i in 0..self.u.len() { if self.on(i) { if self.u[i].team == team { a += self.sh(i).threat; } else { b += self.u[i].hp; } } }
        clamp(b as f64 / 1f64.max(a * 0.8), 1.0, 5.0)
    }
    /// What the plan adds to hitting each enemy.
    pub(crate) fn aim(&mut self, u: usize) {
        self.pull.clear();
        let Some(b) = self.u[u].plan else { return };
        self.pull.resize(self.u.len(), 0.0);
        let f = self.foes(u);
        let top = f.iter().fold(1.0, |a: f64, &e| a.max(self.sh(e).threat));
        let care: Vec<usize> = if b.guard != 0.0 { (0..self.u.len()).filter(|&m| m != u && self.is_mate(u, m) && self.sh(m).soft).collect() } else { vec![] };
        for t in f {
            let mut k = 1.0;
            if self.tick - self.u[t].hit_tick <= self.u.len() as i32 { k += b.focus; }
            if b.prey != 0.0 && self.sh(t).soft { k += b.prey; }
            if b.big != 0.0 { k += b.big * self.sh(t).threat / top; }
            if care.iter().any(|&m| self.ud(m, t) <= self.sh(t).reach.max(5)) { k += b.guard; }
            self.pull[t] = k;
        }
    }
    fn friend_up(&self, t: usize) -> bool { (0..self.u.len()).any(|f| f != t && self.u[f].team == self.u[t].team && self.can_act(f)) }
    fn v_dmg(&self, u: usize, t: usize, x: f64) -> f64 {
        if x <= 0.0 { return 0.0; }
        let (v0, plan, threat) = (&self.u[t], self.u[u].plan, self.sh(t).threat);
        if v0.down { return -x * 0.2; }
        let (hp, max) = (v0.hp as f64, v0.max as f64);
        let mut v = x.min((v0.hp + v0.temp) as f64);
        if self.sh(u).int > 4 {
            v *= 0.75 + 0.5 * clamp(threat / 8f64.max(max) * 1.5, 0.0, 1.0);
            v += v * plan.map_or(0.35, |b| b.wound) * (1.0 - hp / max);
            if v0.conc.is_some() { v *= 1.25; }
        }
        if plan.is_some() { let k = self.pull.get(t).copied().unwrap_or(0.0); v *= if k != 0.0 { k } else { 1.0 }; }
        if x >= hp { v += threat * plan.map_or(0.8, |b| b.kill); } else if x * 1.5 >= hp { v += threat * 0.35; }
        if x < hp && !v0.st.is_empty() {
            if v0.st.iter().any(|s| s.def.end_on_dmg) && self.friend_up(t) { v -= threat * 1.2; }
            if v0.st.iter().any(|s| s.def.save_hurt != 0 && self.u[s.src].team == self.u[u].team) && self.friend_up(t) { v -= threat * 0.3; }
        }
        v
    }
    /// What the spell this creature is concentrating on is still worth.
    fn held_worth(&self, u: usize) -> f64 {
        let Some((id, _)) = self.u[u].conc else { return 0.0 };
        let mut v = 0.0;
        for t in 0..self.u.len() {
            if !self.on(t) { continue; }
            if self.u[t].from == id { v += self.sh(t).threat * self.est() * 0.75; }
            for s in &self.u[t].st {
                if s.conc != id { continue; }
                let mut d = s.def.clone();
                d.rounds = s.left; d.save_ends = s.save.is_some() as i32; d.save_hurt = 0; d.dot = None; d.temp = None; d.once = false;
                v += if self.u[t].team == self.u[u].team { self.v_buff(u, t, &d, true) } else { self.v_status(u, t, &d, 1.0, true) };
            }
        }
        for &z in &self.zones { let q = &self.z[z]; if q.conc == id { for t in self.foes(u) { if self.zone_on(z, t) || (q.def.follow && self.ud(u, t) <= q.def.radius + 25) { v += self.v_zone(u, t, q.def, q.up); } } } }
        v
    }
    fn v_status(&self, u: usize, t: usize, d: &StatusDef, p: f64, held: bool) -> f64 {
        if self.u[t].down || (!held && (self.immune(t, d, Some(u)) || self.has_key(t, d.key))) { return 0.0; }
        let (m, s, mut w) = (&d.m, self.sh(t), 0f64);
        for (i, &q) in cond::WORTH.iter().enumerate() { if d.conds >> i & 1 == 1 { w = w.max(q); } }
        if d.conds & cond::CHARMED != 0 && w == 0.0 { w = 0.75 / 1.max(self.mates(u)) as f64; }
        if m.atk_dice.is_some() { w += 0.15; }
        if m.ac < 0 { w += 0.12; }
        if m.speed >= 0.0 && m.speed < 1.0 { w += if s.ranged || s.fly > 0 { 0.1 } else { 0.2 }; }
        if m.no_react { w += 0.05; }
        if m.save_dice.map_or(false, |q| q.negative()) { w += 0.05; }
        if m.no_cast && s.has_levelled { w += 0.6; }
        if m.one_attack && s.has_multi { w += 0.35; }
        if m.adv_against { w += 0.45; }
        if m.dis_atk { w += 0.3; }
        if !held && self.has(t, cond::NO_ACT) { w *= 0.15; }
        if d.conds & cond::BANISHED != 0 { // it only puts the fight off, so it is best while plenty of others are left to beat
            let x = (self.foes(u).len() as f64 - 1.0) / (0..self.u.len()).filter(|&v| self.u[v].team != self.u[u].team && self.on(v)).count() as f64;
            w *= (x * x).max(0.05);
        }
        if w == 0.0 && m.mark.is_none() && d.dot.is_none() { return 0.0; }
        let mut turns = if d.rounds == 1 { 1.0 } else { self.est() };
        if d.save_ends != 0 { turns = turns.min(1.0 / 0.2f64.max(1.0 - p)); }
        if d.end_on_dmg { turns *= 0.75; }
        if d.save_hurt != 0 { turns = turns.min(1.5 / 0.3f64.max(1.0 - p)); }
        if d.escape != 0 { turns = turns.min(2.0); }
        let mut v = p * w * turns * s.threat;
        if self.sh(u).grip && !held && d.conds & cond::GRAPPLED != 0 && !self.has(t, cond::GRAPPLED) { v += p * 0.35 * turns.min(2.0) * self.sh(u).threat; }   // every attack on it gets better
        if let Some((q, ty)) = d.dot { v += p * (q.avg() * self.factor(t, ty, true, false) * turns.min(3.0)).min(self.u[t].hp as f64) * 0.9; }
        if let Some(q) = m.mark { v += q.avg() * 0.65 * turns * 1.max(self.sh(u).attacks) as f64; }
        if self.u[t].leg_res > 0 && w >= 0.9 { v *= 0.35; }                  // it would simply shrug this off
        v
    }
    fn v_buff(&self, u: usize, t: usize, d: &StatusDef, held: bool) -> f64 {
        if !held && (self.banished(t) || self.has_key(t, d.key)) { return 0.0; }
        let (m, s) = (&d.m, self.sh(t));
        let n = if d.rounds == 1 || d.frail { 1.0 } else { 1.5f64.max(self.est()) };
        let press = self.foes(u).iter().fold(0.0, |a, &f| a + self.sh(f).threat) / 1.max(self.mates(u)) as f64 * if s.ranged { 0.6 } else { 1.2 };
        let mut v = 0.0;
        if let Some(q) = m.atk_dice { v += q.avg() / 13.0 * s.threat * if d.once { 1.0 } else { n }; }
        if m.atk != 0 { v += m.atk as f64 / 13.0 * s.threat * n; }
        if m.save_dice.is_some() { v += 0.8 * n; }
        if m.ac != 0 { v += m.ac as f64 * 0.075 * press * n; }
        if let Some(q) = m.dmg { if !(m.melee_only && s.ranged) { v += q.avg() * 0.65 * 1.max(s.attacks) as f64 * n; } }
        if m.resist != 0 { v += 0.4 * press * n * if m.resist & (ANY_TYPE | 1 << BLUDGEONING) != 0 { 1.0 } else { 0.35 }; }
        if m.adv_atk != 0 && d.once { // Help: only against an enemy beside the helper
            let far = if s.can_shoot { 30 } else { s.reach + self.speed(t) * 5 };
            if self.foes(u).iter().any(|&e| self.ud(u, e) <= 5 && self.ud(t, e) <= far) && !self.u[t].st.iter().any(|q| q.def.m.adv_atk != 0) { v += 0.3 * s.one_hit; }
        }
        else if m.adv_atk != 0 { v += 0.3 * s.threat * n; }
        if m.dis_against || d.conds & cond::INVISIBLE != 0 { v += 0.32 * press * n + if d.conds != 0 { 0.3 * s.threat * n } else { 0.0 }; if d.frail { v *= 0.5; } }
        if m.haste { v += if s.one_hit != 0.0 { s.one_hit } else { s.threat * 0.5 } * 0.65 * n; }
        if let Some(q) = d.temp { v += 0f64.max(q.avg() - self.u[t].temp as f64) * 0.7; }
        if d.temp_turn != 0 { v += d.temp_turn as f64 * 0.6 * n; }
        if d.images > 0 { v += 0.45 * press * n.min(2.0); }
        v
    }
    /// What it is worth to be rid of a condition.
    fn v_cure(&self, u: usize, t: usize, cure: u32) -> f64 {
        if self.banished(t) { return 0.0; }
        let mut v = 0.0;
        for s in &self.u[t].st {
            if s.def.conds & cure == 0 { continue; }
            let mut d = s.def.clone();
            d.rounds = s.left; d.save_ends = s.save.is_some() as i32; d.save_hurt = 0; d.dot = None;
            v += self.v_status(u, t, &d, 1.0, true);
        }
        v
    }
    /// Some spells reach more creatures with a bigger slot: the best others in range.
    pub(crate) fn also(&self, u: usize, ab: &Ability, slot: i32, t: usize, x: i32, y: i32) -> Vec<(f64, usize)> {
        let n = ab.targets + if slot > ab.slot { (slot - ab.slot) * ab.up_targets } else { 0 } - 1;
        if n < 1 || ab.attack.is_some() || ab.multi || ab.area.is_some() { return vec![]; }
        let (un, blind) = (self.u[u].n, self.sh(u).blind);
        let mut l: Vec<(f64, usize)> = self.foes(u).into_iter().filter(|&e| e != t && self.from(x, y, un, e) <= ab.range && self.see(x, y, un, self.body(e), blind) != 1).map(|e| (self.v_single(u, e, ab, slot, ab.range, 2), e)).filter(|q| q.0 > 0.0).collect();
        l.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap());
        l.truncate(n as usize);
        l
    }
    /// Dispel Magic: the enemy concentration spell most worth ending, as (worth, what to end, on whom, from where).
    fn undo(&mut self, u: usize, ab: &Ability, slot: i32) -> Option<(f64, (i32, usize, usize), usize, usize)> {
        let mut b: Option<(f64, (i32, usize, usize), usize, usize)> = None;
        for e in 0..self.u.len() {
            if self.u[e].team == self.u[u].team || !self.on(e) { continue; }
            let (Some((id, _)), l) = (self.u[e].conc, self.u[e].conc_level) else { continue };
            if l == 0 || self.u.iter().any(|v| v.from == id && !v.dead) { continue; }
            let zones: Vec<usize> = self.zones.iter().copied().filter(|&z| self.z[z].conc == id).collect();
            let has = |me: &Self, t: usize| me.u[t].st.iter().any(|s| s.conc == id);
            let n = (0..self.u.len()).filter(|&t| has(self, t)).count() + zones.len();
            let on: Vec<usize> = (0..self.u.len()).filter(|&t| self.on(t) && !self.banished(t) && (!ab.mine || self.u[t].team == self.u[u].team) && has(self, t)).collect();
            let v = self.held_worth(e) / n.max(1) as f64 * if ab.sure || slot >= l { 1.0 } else { clamp((11 + ab.modifier - l) as f64 / 20.0, 0.0, 1.0) };
            let mut places: Vec<(usize, usize, Option<(i32, i32, i32)>)> = on.into_iter().map(|t| (t, NONE, if t == u { None } else { Some(self.body(t)) })).collect();
            if !ab.mine {
                for z in zones {
                    let q = &self.z[z];
                    if q.def.follow { if !self.banished(e) { places.push((e, z, Some(self.body(e)))); } }
                    else if q.c >= 0 { let (x, y) = self.xy(q.c as usize); places.push((NONE, z, Some((x, y, 1)))); }
                }
            }
            for (t, z, at) in places {
                let (p, s) = match at { None => (self.here(u), 0.0), Some(at) => match self.spot(u, at, ab.range) { Some(s) => (s.p, s.s), None => continue } };
                let w = v + 0f64.min(s);
                if w > b.as_ref().map_or(0.01, |b| b.0) { b = Some((w, (id, e, z), t, p)); }
            }
        }
        b
    }
    fn v_heal(&self, t: usize, amt: f64) -> f64 {
        let (v, max) = (&self.u[t], self.u[t].max as f64);
        if v.dead || self.banished(t) { return 0.0; }
        if v.down { return self.sh(t).threat * 1.6 + 8.0 + v.df as f64 * 6.0 + amt.min(max) * 0.3; }
        let (h, hp) = (amt.min(max - v.hp as f64), v.hp as f64);
        if h < 4.0 { 0.0 } else { h * if hp < max * 0.35 { 0.95 } else if hp < max * 0.6 { 0.5 } else { 0.12 } }
    }
    fn up_dmg(ab: &Ability, slot: i32) -> f64 { match ab.up_dmg { Some(q) if slot > ab.slot => q.avg() * (slot - ab.slot) as f64, _ => 0.0 } }
    fn exp_hit(&self, u: usize, t: usize, ab: &Ability, d: i32, cov: u8) -> f64 {
        let (mut x, s, ts) = (0.0, self.sh(u), self.sh(t));
        for &(q, ty) in &ab.dmg { x += q.avg() * self.factor(t, ty, ab.magic(), ab.weapon || ab.spell.is_none()); }
        let edge = if ab.weapon && (s.sneak.is_some() || ab.adv_dmg.is_some()) { self.edge(u, t, ab, d) } else { 0 };
        for (q, ty, ..) in self.extra_dice(u, t, ab, edge) { x += q.avg() * self.factor(t, ty, ab.magical, true); }
        if ab.melee && ab.weapon && s.metal && ts.rusts { x -= 3.0; }
        let back = match ts.retaliate { Some((q, ty)) if ab.melee && d <= 5 => q.avg() * self.factor(u, ty, true, false) * 0.8, _ => 0.0 };
        0f64.max(x - back) * if ab.attack.is_some() { self.hit_chance(u, t, ab, d, cov) } else { self.landed(t, ab, true) }
    }
    /// How much of a saving-throw ability gets through: the chance to fail, or the average share of the damage.
    fn landed(&self, t: usize, ab: &Ability, dmg: bool) -> f64 {
        let Some(s) = ab.save else { return 1.0 };
        let f = 1.0 - self.save_chance(t, s.stat, s.dc, SaveBy { magic: ab.spell.is_some(), conds: ab.conds(), ..SaveBy::default() });
        if dmg && s.half { (1.0 + f) / 2.0 } else { f }
    }
    fn fails(&self, t: usize, s: Option<Save>) -> f64 { s.map_or(1.0, |s| 1.0 - self.save_chance(t, s.stat, s.dc, SaveBy::default())) }
    pub(crate) fn range_of(&self, u: usize, ab: &Ability) -> i32 { if self.u[u].far { ab.far() } else { ab.range } }
    pub(crate) fn v_single(&self, u: usize, t: usize, ab: &Ability, slot: i32, d: i32, cov: u8) -> f64 {
        if ab.slay > 0 { return if self.u[t].hp > ab.slay { 0.0 } else { self.v_dmg(u, t, (self.u[t].hp + self.u[t].temp) as f64) + self.sh(t).threat * 2.0 }; }
        // Swallowing needs a creature already held.
        if ab.held != 0 && !self.u[t].st.iter().any(|s| s.src == u && s.def.conds & cond::GRAPPLED != 0) && !(ab.held == 2 && self.has(t, cond::RESTRAINED | cond::NO_ACT)) { return 0.0; }
        let (lost, hp) = ((self.u[u].max - self.u[u].hp) as f64, (self.u[t].hp, self.u[t].temp));
        if ab.multi {
            let (mut x, mut st) = (0.0, 0f64);
            let part = |i: usize| self.ab(u, i);
            for &i in &ab.parts {
                let p = part(i);
                if d > self.range_of(u, p) { continue; }
                x += self.exp_hit(u, t, p, d, cov);
                if let Some(r) = p.rider.as_ref().filter(|r| r.has_dmg) {
                    let f = self.fails(t, r.save);
                    x += r.dmg.iter().fold(0.0, |a, &(q, ty)| a + q.avg() * self.factor(t, ty, true, true)) * self.hit_chance(u, t, p, d, cov) * if r.half { (1.0 + f) / 2.0 } else { f };
                }
                if let Some((r, e)) = p.rider.as_ref().and_then(|r| r.status.as_ref().map(|e| (r, e))) { st = st.max(self.v_status(u, t, e, self.hit_chance(u, t, p, d, cov) * self.fails(t, r.save), false)); }
                else if let (None, Some(e)) = (p.attack, &p.status) { st = st.max(self.v_status(u, t, e, self.landed(t, p, false), false)); }
            }
            if let (Some(r), Some(&i)) = (&ab.combo, ab.parts.iter().find(|&&i| part(i).attack.is_some())) {
                let p = self.hit_chance(u, t, part(i), d, cov);
                let two = if ab.parts.len() > 2 { p * p * (3.0 - 2.0 * p) } else { p * p };
                if let Some(e) = &r.status { st += self.v_status(u, t, e, two * self.fails(t, r.save), false); }
            }
            if lost > 0.0 { if let Some(&i) = ab.parts.iter().find(|&&i| part(i).lifesteal > 0.0) { let q = part(i); st += lost.min(q.avg * self.hit_chance(u, t, q, d, cov) * q.lifesteal) * 0.6; } }
            if self.mod_any(u, |m| m.one_attack) { x /= ab.parts.len() as f64; }
            let spare = x - hp.0 as f64 - hp.1 as f64;                     // attacks left over go to somebody else
            return self.v_dmg(u, t, x) + st + if spare > 0.0 && (0..self.u.len()).filter(|&v| self.is_foe(u, v)).count() > 1 { spare * 0.4 } else { 0.0 };
        }
        let up = if slot > ab.slot { slot - ab.slot } else { 0 };
        if ab.attack.is_some() {
            let p = self.hit_chance(u, t, ab, d, cov);
            let mut v = self.v_dmg(u, t, self.exp_hit(u, t, ab, d, cov) * (ab.count + up * ab.up_count) as f64 + Self::up_dmg(ab, slot) * p);
            if let Some(r) = &ab.rider {
                let f = self.fails(t, r.save);
                if r.has_dmg { v += r.dmg.iter().fold(0.0, |a, &(q, ty)| a + q.avg() * self.factor(t, ty, true, true)) * p * if r.half { (1.0 + f) / 2.0 } else { f }; }
                if let Some(e) = &r.status {
                    v += self.v_status(u, t, e, p * f, false);
                    // Grab first when the follow-up attacks are better against a held target.
                    if e.conds & cond::GRAPPLED != 0 && ab.vs_grappled && !self.has(t, cond::GRAPPLED) && !self.immune(t, e, None) { v += 5.0 * p; }
                }
            }
            if let Some(e) = &ab.status { v += self.v_status(u, t, e, p, false); }
            if ab.lifesteal > 0.0 && lost > 0.0 { v += lost.min(ab.avg * p * ab.lifesteal) * 0.6; }
            if ab.corrode && self.sh(t).metal && self.ac(t) > 10 { v += 4.0 * p; }
            return v;
        }
        let dm = ab.dmg.iter().fold(0.0, |a, &(q, ty)| a + q.avg() * self.factor(t, ty, true, false)) + Self::up_dmg(ab, slot);
        let f = self.landed(t, ab, false);
        let mut v = self.v_dmg(u, t, dm * if ab.save.map_or(false, |s| s.half) { (1.0 + f) / 2.0 } else { f });
        if let Some(e) = &ab.status { v += self.v_status(u, t, e, f, false); }
        v
    }
    pub(crate) fn v_zone(&self, u: usize, t: usize, z: &ZoneDef, up: Option<(Dice, i32)>) -> f64 {
        let (mut v, s) = (0.0, self.sh(t));
        if z.has_dmg { let f = self.fails(t, z.save); v += self.v_dmg(u, t, self.zone_avg(t, z, up) * if z.half { (1.0 + f) / 2.0 } else { f }) * if z.follow { self.est().min(3.0) } else { 1.5 }; }
        if let Some(e) = &z.status { v += self.v_status(u, t, e, self.fails(t, z.save), false); }
        if z.step { v *= if s.ranged { 0.8 } else { 2.0 }; }                 // hurts for every step taken inside
        if z.difficult && !s.ranged && s.fly == 0 { v += 1.0; }
        if z.obscure && (s.ranged || s.can_shoot) { v += s.threat * 0.5 * (0..self.u.len()).filter(|&m| self.is_mate(u, m) && !self.sh(m).ranged).count() as f64 / 1.max(self.mates(u)) as f64; }
        if z.obscure && s.ranged && (self.u[u].hp as f64) < self.u[u].max as f64 * 0.5 { v += s.threat * 0.4; }
        if z.no_cast && s.has_spell { v += s.threat * 0.7; }
        v
    }
    /// The extra dice of the area an ability leaves behind when it is cast with this slot.
    pub(crate) fn zone_up(ab: &Ability, slot: i32) -> Option<(Dice, i32)> { if slot > ab.slot { ab.up_zone.map(|q| (q, slot - ab.slot)) } else { None } }
    /// What an area is worth when cast from square `p`. `cells` is `None` for one that spreads around the caster.
    fn v_area(&self, u: usize, ab: &Ability, slot: i32, cells: Option<&Cells>, p: usize, foes: &[usize], all: &[usize]) -> f64 {
        let (Some(a), (px, py), n) = (&ab.area, self.xy(p), self.u[u].n) else { return 0.0 };
        let inside = |t: usize, x: i32, y: i32| match cells { Some(c) => c.touch(x, y, self.u[t].n), None => t != u && Self::dist(px, py, n, x, y, self.u[t].n) <= a.size };
        let at = |t: usize| (self.u[t].x, self.u[t].y);
        let mut v = 0.0;
        if ab.special == Special::Sleep {
            let (Some(st), Some(q)) = (&ab.status, ab.pool) else { return 0.0 };
            let mut pool = q.avg() + if slot > ab.slot { 9.0 * (slot - ab.slot) as f64 } else { 0.0 };
            let mut l: Vec<usize> = foes.iter().chain(all).copied().filter(|&t| t != u && self.on(t) && inside(t, at(t).0, at(t).1) && !self.immune(t, st, None) && !self.has_key(t, st.key)).collect();
            l.sort_by_key(|&t| self.u[t].hp);
            for t in l { let hp = self.u[t].hp as f64; if hp > pool { break; } pool -= hp; v += self.sh(t).threat * 1.6 * if self.u[t].team == self.u[u].team { -1.2 } else { 1.0 }; }
            return v;
        }
        let one = |t: usize| (if ab.zone.is_some() && !ab.has_dmg && ab.status.is_none() { 0.0 } else { self.v_single(u, t, ab, slot, 30, 2) }) + ab.zone.as_ref().map_or(0.0, |z| self.v_zone(u, t, z, Self::zone_up(ab, slot)));
        let mut l: Vec<f64> = foes.iter().filter(|&&t| inside(t, at(t).0, at(t).1)).map(|&t| one(t)).collect();
        if l.is_empty() { return 0.0; }
        l.sort_by(|a, b| b.partial_cmp(a).unwrap());
        for q in l.iter().take(if a.max > 0 { a.max as usize } else { 99 }) { v += q; }
        if !a.selective { for &t in all { let (x, y) = if t == u { (px, py) } else { at(t) }; if inside(t, x, y) { v -= if self.u[t].down { 12.0 } else { 2f64.max(one(t)) * 1.4 }; } } }
        v
    }

    /* --- choosing --- */
    fn price(ab: &Ability, slot: i32) -> f64 { if slot > 0 { slot as f64 * 0.35 + if slot > ab.slot { (slot - ab.slot) as f64 * 0.8 } else { 0.0 } } else if ab.daily { 0.2 } else { 0.0 } }
    /// What turning into this would be worth.
    fn v_form(&self, u: usize, f: &Sheet) -> f64 {
        let v = &self.u[u];
        let slots = (1..=9).any(|l| v.pools[l] > 0);
        let n = 1.5f64.max(self.est());
        let press = self.foes(u).iter().fold(0.0, |a, &e| a + self.sh(e).threat) / 1.max(self.mates(u)) as f64;
        let can = v.sh.threat * if slots { 1.0 } else { 0.45 };
        (f.hp as f64).min(press * n * 1.2) * if (v.hp as f64) < v.max as f64 * 0.5 { 0.9 } else { 0.6 } + (f.threat - can) * n * 0.8
    }
    /// The best thing to do with an action or a bonus action, among the abilities that pass `only`.
    pub(crate) fn best(&mut self, u: usize, cost: Cost, only: impl Fn(&Ability) -> bool) -> Option<Opt> { self.options(u, cost, only, false).pop() }
    /// A spell aimed at one enemy needs to see it.
    fn sightless(&self, u: usize, ab: &Ability) -> bool { ab.spell.is_some() && ab.attack.is_none() && ab.area.is_none() && ab.zone.is_none() && ab.side == Side::Foe && self.has(u, cond::BLINDED) && self.sh(u).blind == 0 }
    /// Does a line of stone stand between these two bodies?
    fn crosses(&self, cells: &Cells, a: usize, b: usize) -> bool {
        let mid = |q: (i32, i32, i32)| (q.0 as f64 + (q.2 - 1) as f64 / 2.0, q.1 as f64 + (q.2 - 1) as f64 / 2.0);
        let ((ax, ay), (bx, by)) = (mid(self.body(a)), mid(self.body(b)));
        let n = 1f64.max(((bx - ax).abs().max((by - ay).abs()) * 3.0).ceil());
        (0..=n as i32).any(|i| cells.has(round(ax + (bx - ax) * i as f64 / n), round(ay + (by - ay) * i as f64 / n)))
    }
    fn closest(&self, t: usize, l: &[usize]) -> usize { l.iter().copied().fold(NONE, |b, m| if b == NONE || self.ud(t, m) < self.ud(t, b) { m } else { b }) }
    /// Walls that stop movement: worth it when they split the enemy, so part of it can be beaten first.
    fn walls(&mut self, u: usize, ab: &Ability, area: &Area, f: &[usize], my: &[usize]) -> Vec<(f64, Cells, i32, usize)> {
        let mut out = vec![];
        if f.len() < 2 || my.is_empty() { return out; }
        let n = self.est().min(3.0);
        for &e in f.iter().take(8) {
            let m = self.closest(e, my);
            if self.ud(e, m) < 15 { continue; }
            let ((ex, ey, en), (mx, my_, _)) = (self.body(e), self.body(m));
            let (dx, dy, k) = ((mx - ex) as f64, (my_ - ey) as f64, (en - 1) as f64 / 2.0);
            let (cx, cy) = (round(ex as f64 + k + dx * 0.4), round(ey as f64 + k + dy * 0.4));
            let d = [(0.0, 1.0), (1.0, -1.0), (1.0, 0.0), (1.0, 1.0)][round(dy.atan2(dx) * 4.0 / std::f64::consts::PI).rem_euclid(4) as usize];
            let c = cy * self.w + cx;
            if self.m.ground[c as usize] == 1 { continue; }
            let cells = self.area_cells(area, cx as f64, cy as f64, d.0, d.1);
            if self.u.iter().any(|v| !v.dead && v.x >= 0 && cells.touch(v.x, v.y, v.n)) { continue; }
            let Some(s) = self.spot(u, (cx, cy, 1), ab.range) else { continue };
            let (x, y) = self.xy(s.p);
            if cells.touch(x, y, self.u[u].n) { continue; }
            let (mut v, mut open) = (0.0, false);
            for &q in f { let t = self.sh(q); if self.crosses(&cells, q, self.closest(q, my)) { v += t.threat * 0.5 * n * if t.fly > 0 || t.blinks { 0.2 } else { 1.0 }; } else { open = true; } }
            for &q in my { if self.crosses(&cells, q, self.closest(q, f)) { v -= self.sh(q).threat * 0.5 * n; } }
            if !open { v *= 0.3; }
            out.push((v + 0f64.min(s.s), cells, c, s.p));
        }
        out
    }
    /// The best option on its own, or with `all` every one that is worth anything, in the order they were found.
    fn options(&mut self, u: usize, cost: Cost, only: impl Fn(&Ability) -> bool, all_of_them: bool) -> Vec<Opt> {
        self.aim(u);
        let (f, sh, here, un, far) = (self.foes(u), self.sh(u), self.here(u), self.u[u].n, self.u[u].far);
        let my: Vec<usize> = (0..self.u.len()).filter(|&v| self.is_mate(u, v)).collect();
        let all: Vec<usize> = (0..self.u.len()).filter(|&v| self.u[v].team == self.u[u].team && !self.u[v].dead).collect();
        let (mute, hush) = (self.mod_any(u, |m| m.no_cast), self.zones.iter().any(|&z| self.z[z].def.no_cast));
        let (mut top, mut held) = (Vec::<Opt>::new(), -1.0);
        // The score to beat, or None when this option does not.
        let better = |me: &Self, ab: &Ability, p: usize, mut score: f64, top: &[Opt]| -> Option<f64> {
            if score <= 0.01 || score.is_nan() || (hush && ab.spell.is_some() && !ab.innate && me.quiet_at(p, un)) { return None; }
            score += ab.eager;
            if all_of_them || top.last().map_or(true, |t| score > t.score) { Some(score) } else { None }
        };
        let put = |top: &mut Vec<Opt>, o: Opt| { if !all_of_them { top.clear(); } top.push(o); };
        for (i, ab) in sh.abilities.iter().enumerate() {
            if ab.cost != cost || ab.passive || (ab.covered && cost == Cost::Action) || ab.teleport > 0 || ab.dash > 0.0 || self.sightless(u, ab) || !only(ab) || (mute && ab.spell.is_some() && !ab.innate) { continue; }
            if cost == Cost::Legendary && (ab.legend > self.u[u].leg || (ab.once_round && self.u[u].leg_done.contains(&i))) { continue; }
            if !ab.forms.is_empty() {
                if self.u[u].base.is_some() || self.pick_slot(u, i).is_none() { continue; }
                for &k in &ab.forms {
                    let f = &self.m.sheets[k];
                    let v = self.v_form(u, f);
                    if v <= 0.0 || self.room(u, f.n).is_none() { continue; }
                    if let Some(score) = better(self, ab, here, v - Self::price(ab, 0), &top) { put(&mut top, Opt { ab: i, slot: 0, t: NONE, ts: vec![], cells: None, c: -1, p: here, form: k, score, undo: None }); }
                }
                continue;
            }
            let busy = ab.conc && self.u[u].conc.is_some();
            if busy {
                if !self.u[u].plan.map_or(false, |b| b.swap) || self.u[u].conc.map(|c| c.1) == Some(ab.key) { continue; }
                if held < 0.0 { held = self.held_worth(u) * 1.25 + 2.0; }
            }
            if (ab.follow && !self.u[u].struck) || ab.needs.map_or(false, |k| !self.has_key(u, k)) || ab.grants.as_ref().map_or(false, |g| self.has_key(u, g.key)) || (ab.slot > 0 && self.u[u].cast) { continue; }
            let Some(lo) = self.pick_slot(u, i) else { continue };
            let hi = if ab.slot > 0 && ab.grows { (ab.slot + 1..=9).rev().find(|&l| self.u[u].pools[l as usize] > 0).unwrap_or(ab.slot) } else { lo };
            let slots = [lo, hi];
            for &slot in &slots[..if hi == lo { 1 } else { 2 }] {
                let pr = Self::price(ab, slot) + if busy { held } else { 0.0 };
                let up = if ab.slot > 0 && slot > ab.slot { slot - ab.slot } else { 0 };
                let opt = |score: f64, p: usize| Opt { ab: i, slot, t: NONE, ts: vec![], cells: None, c: -1, p, form: NONE, score, undo: None };
                if ab.summon.is_some() {
                    if let Some((_, _, v)) = self.pick_summon(u, ab, if slot > 0 { slot } else { ab.slot }) { if let Some(s) = better(self, ab, here, v - pr, &top) { put(&mut top, opt(s, here)); } }
                    continue;
                }
                if ab.special == Special::Dispel {
                    if let Some((v, q, t, p)) = self.undo(u, ab, slot) { if let Some(s) = better(self, ab, p, v - pr, &top) { put(&mut top, Opt { t, undo: Some(q), ..opt(s, p) }); } }
                    continue;
                }
                if ab.side != Side::Foe {
                    let amt = ab.heal.map(|q| q.avg() + if up > 0 { ab.up_heal.map_or(0.0, |e| e.avg() * up as f64) } else { 0.0 });
                    let (own, dead) = ([u], if ab.raise { self.fallen(u) } else { vec![] });
                    let pool: &[usize] = if ab.side == Side::Own { &own } else if ab.raise { &dead } else if amt.is_some() { &all } else { &my };
                    let mut l: Vec<(f64, usize)> = pool.iter().filter(|&&t| !(ab.not_self && t == u)).map(|&t| (if ab.raise { self.sh(t).threat * 1.6 + 10.0 } else if amt.is_none() && ab.cure != 0 { self.v_cure(u, t, ab.cure) } else { match (amt, &ab.status) { (Some(a), _) => self.v_heal(t, a), (None, Some(d)) => self.v_buff(u, t, d, false), _ => 0.0 } }, t)).filter(|q| q.0 > 0.0).collect();
                    if l.is_empty() { continue; }
                    l.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap());
                    if ab.side == Side::Own { if let Some(s) = better(self, ab, here, l[0].0 - pr, &top) { put(&mut top, Opt { ts: vec![u], ..opt(s, here) }); } continue; }
                    let (p, s) = if l[0].1 == u { (here, self.place(u, here)) } else { let at = self.body(l[0].1); match self.spot(u, at, ab.range) { Some(s) => (s.p, s.s), None => continue } };
                    let (x, y) = self.xy(p);
                    l.retain(|q| q.1 == u || self.from(x, y, un, q.1) <= ab.range);
                    l.truncate((ab.targets + up * ab.up_targets) as usize);
                    if let Some(s) = better(self, ab, p, l.iter().fold(0.0, |a, q| a + q.0) + 0f64.min(s) - pr, &top) { put(&mut top, Opt { ts: l.iter().map(|q| q.1).collect(), ..opt(s, p) }); }
                    continue;
                }
                if let (Some(a), true) = (ab.area, ab.zone.as_ref().map_or(false, |z| z.solid > 0)) {
                    for (v, cells, c, p) in self.walls(u, ab, &a, &f, &my) { if let Some(v) = better(self, ab, p, v - pr, &top) { put(&mut top, Opt { cells: Some(Rc::new(cells)), c, ..opt(v, p) }); } }
                    continue;
                }
                if let Some(a) = ab.area.filter(|a| ab.special == Special::Sleep || !a.own) { // thrown at a point
                    let mut pts: Vec<usize> = vec![];
                    let mut add = |x: i32, y: i32| { let c = (y * self.w + x) as usize; if !pts.contains(&c) { pts.push(c); } };
                    let q: Vec<(i32, i32, i32)> = f.iter().map(|&e| self.body(e)).collect();
                    for e in &q { add(e.0 + (e.2 >> 1), e.1 + (e.2 >> 1)); }
                    for i in 0..q.len().min(8) { for j in i + 1..q.len().min(8) { let k = (q[i].2 - 1) as f64 / 2.0; add(round((q[i].0 + q[j].0) as f64 / 2.0 + k), round((q[i].1 + q[j].1) as f64 / 2.0 + k)); } }
                    let ways: &[(f64, f64)] = if a.shape == Shape::Wall { &[(1.0, 0.0), (0.0, 1.0), (1.0, 1.0), (1.0, -1.0)] } else { &[(0.0, 0.0)] };
                    for c in pts {
                        if self.m.ground[c] == 1 { continue; }
                        let (cx, cy) = self.xy(c);
                        let Some(s) = self.spot(u, (cx, cy, 1), ab.range) else { continue };
                        for &(dx, dy) in ways {
                            let cells = self.area_cells(&a, cx as f64, cy as f64, dx, dy);
                            let v = self.v_area(u, ab, slot, Some(&cells), s.p, &f, &all) + 0f64.min(s.s) - pr;
                            if let Some(v) = better(self, ab, s.p, v, &top) { put(&mut top, Opt { cells: Some(Rc::new(cells)), c: c as i32, ..opt(v, s.p) }); }
                        }
                    }
                    continue;
                }
                if let Some(a) = ab.area { // starts at the caster
                    let mut cand = vec![here];
                    for &e in &f { let at = self.body(e); if let Some(s) = self.spot(u, at, 5.max(a.size.min(15))) { if !cand.contains(&s.p) { cand.push(s.p); } } }
                    for p in cand {
                        let (x, y) = self.xy(p);
                        if a.shape == Shape::Aura {
                            let v = self.v_area(u, ab, slot, None, p, &f, &all) + 0f64.min(self.place(u, p)) - pr;
                            if let Some(v) = better(self, ab, p, v, &top) { put(&mut top, opt(v, p)); }
                            continue;
                        }
                        for &e in &f {
                            let (ex, ey, en) = self.body(e);
                            let (dx, dy) = (ex as f64 + en as f64 / 2.0 - x as f64 - un as f64 / 2.0, ey as f64 + en as f64 / 2.0 - y as f64 - un as f64 / 2.0);
                            if hypot(dx, dy) * 5.0 > (a.size + 15) as f64 { continue; }
                            let (m, k) = ((un - 1) as f64 / 2.0, match dx.abs().max(dy.abs()) { k if k == 0.0 => 1.0, k => k });
                            let cells = self.area_cells(&a, x as f64 + m + dx / k * m, y as f64 + m + dy / k * m, dx, dy);
                            let v = self.v_area(u, ab, slot, Some(&cells), p, &f, &all) + 0f64.min(self.place(u, p)) - pr;
                            if let Some(v) = better(self, ab, p, v, &top) { put(&mut top, Opt { cells: Some(Rc::new(cells)), ..opt(v, p) }); }
                        }
                    }
                    continue;
                }
                if let Some(z) = ab.zone.as_ref().filter(|z| z.follow) {
                    if self.zones.iter().any(|&q| self.z[q].src == u && self.z[q].def.key == z.key) { continue; }
                    let mut v = 0.0;
                    if let Some(d) = &z.ally { for &m in &my { if self.ud(u, m) <= z.radius { v += self.v_buff(u, m, d, false); } } }
                    else { for &e in &f { let d = self.ud(u, e); if d <= z.radius + 25 { v += self.v_zone(u, e, z, Self::zone_up(ab, slot)) * if d <= z.radius { 1.0 } else { 0.5 }; } } }
                    if let Some(v) = better(self, ab, here, v - pr, &top) { put(&mut top, opt(v, here)); }
                    continue;
                }
                let long;
                let ranges: &[i32] = if far { long = [if ab.multi { ab.parts.iter().map(|&p| sh.abilities[p].far()).max().unwrap_or(0) } else { ab.far() }]; &long } else { &ab.ranges };
                for &range in ranges { for &e in &f { // one enemy
                    let at = self.body(e);
                    let Some(s) = self.spot(u, at, range) else { continue };
                    let mut v = if !ab.crowd { self.v_single(u, e, ab, slot, s.d, s.cov) } else if s.p == here && self.crowds(u, e, &my) { 1.0 + self.sh(e).threat * 0.1 * ab.save.map_or(0.0, |q| 1.0 - self.save_chance(e, q.stat, q.dc, SaveBy::default())) } else { 0.0 };
                    if v <= 0.0 { continue; }
                    let (x, y) = self.xy(s.p);
                    for q in self.also(u, ab, slot, e, x, y) { v += q.0; }
                    let lazy = if sh.int <= 4 { -(self.ud(u, e) as f64) * 0.05 } else { 0.0 }; // simple creatures go for whoever is close
                    if let Some(v) = better(self, ab, s.p, v + 0f64.min(s.s) + 0f64.max(s.s) * 0.2 + lazy - pr, &top) { put(&mut top, Opt { t: e, ..opt(v, s.p) }); }
                } }
            }
        }
        top
    }
    /* --- thinking ahead: plays the most promising moves out a few times each and keeps the one that leaves its side best off --- */
    pub(crate) fn ponder(&mut self, u: usize, a: Opt, b: Think, left: Rest) -> Opt {
        let mut l = self.options(u, Cost::Action, |_| true, true);
        l.sort_by(|x, y| y.score.partial_cmp(&x.score).unwrap());
        let mut pick: Vec<Opt> = vec![];
        for o in l {
            if o.score < a.score * b.floor { break; }                       // clearly worse: not worth the time
            if pick.iter().any(|q| q.ab == o.ab && q.slot == o.slot && q.t == o.t && q.ts == o.ts) { continue; }
            pick.push(o);
            if pick.len() >= b.moves { break; }
        }
        if pick.len() < 2 { return a; }
        let s = self.save_all();
        let mut got: Vec<Vec<f64>> = vec![vec![]; pick.len()];
        self.trial = true;
        let kept = std::mem::take(&mut self.s);                                // what happens in its head is not counted
        self.s = vec![Stats::default(); self.u.len()];
        // The first move is what quick thinking would do. Another has to beat it by more than luck explains.
        let lead = |got: &[Vec<f64>], i: usize| {
            let n = got[i].len() as f64;
            let d: Vec<f64> = got[i].iter().zip(&got[0]).map(|(v, w)| v - w).collect();
            let m = d.iter().fold(0.0, |x, y| x + y) / n;
            let sd = (d.iter().fold(0.0, |x, y| x + (y - m) * (y - m)) / 1f64.max(n - 1.0)).sqrt();
            (m, m / (sd / n.sqrt() + 0.002))
        };
        let tries = ((30.0 / self.order.len() as f64 + 0.5).floor() as u32).clamp(2, 4);
        for go in 0..tries { for i in 0..pick.len() { let v = self.imagine(&s, u, left, pick[i].clone(), b.rounds, go); got[i].push(v); } }
        let (mut top, mut tm) = (0, 0.0);
        for i in 1..pick.len() { let m = lead(&got, i).0; if m > tm { tm = m; top = i; } }
        if top > 0 {
            for go in tries..tries * 3 { for i in [0, top] { let v = self.imagine(&s, u, left, pick[i].clone(), b.rounds, go); got[i].push(v); } }
            if lead(&got, top).1 < b.sure { top = 0; }
        }
        self.load_all(&s);
        self.trial = false;
        self.s = kept;
        self.look(u);
        self.aim(u);
        pick.swap_remove(top)
    }
}
