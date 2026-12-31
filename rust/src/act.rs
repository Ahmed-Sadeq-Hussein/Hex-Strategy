//! Moving, casting, and how a creature spends its turn.

use crate::fight::*;
use crate::setup::*;
use crate::think::Opt;
use std::rc::Rc;

/// Somewhere to go, and what it is worth.
type Goal = (usize, usize, f64);

impl<'a> Fight<'a> {
    /* --- moving --- */
    /// Walks there, taking opportunity attacks on the way. False when something stopped it.
    pub(crate) fn walk(&mut self, u: usize, target: usize) -> bool {
        if target == self.here(u) { return true; }
        let path = self.path_to(target);
        let steps: Vec<i32> = path.iter().map(|&p| self.cost[p as usize] as i32).collect();
        let team = self.u[u].team;
        let watch: Vec<usize> = (0..self.u.len()).filter(|&e| self.u[e].team != team && (self.u[e].readied.is_some() || !self.sh(e).rx(When::Enter).is_empty())).collect();
        let mut done = 0;
        for i in 1..path.len() {
            let (x, y) = self.xy(path[i] as usize);
            for e in 0..self.u.len() {
                let dog = self.sh(e).dogged && !self.sh(u).flyby;                // a sentinel does not care that you disengaged
                if (self.u[u].safe && !dog) || !self.guards(e, u) { continue; }
                let (es, n) = (self.sh(e), self.u[u].n);
                if self.ud(u, e) <= es.reach && self.from(x, y, n, e) > es.reach && self.sees(e, u) != 1 {
                    if !dog && self.u[u].slip && self.u[u].bon { let v = &mut self.u[u]; v.bon = false; v.slip = false; v.safe = true; self.say(Ev::Buff, u); continue; }
                    if done != i - 1 || i > 1 { self.ev(Ev::Move, u, NONE, 0, 0, &path[done..i]); done = i - 1; }
                    let gap = self.ud(e, u);
                    let mute = self.mod_any(e, |m| m.no_cast);
                    let w = es.slips.iter().copied().find(|&a| es.abilities[a].range >= gap && !(mute && es.abilities[a].spell.is_some())).unwrap_or(es.oas[0]);
                    self.u[e].react -= 1;
                    let mut landed = false;
                    for _ in 0..es.abilities[w].count.max(1) { if self.on(u) && self.on(e) { landed |= self.strike(e, u, &es.abilities[w], 0, false); } }
                    if landed && self.sh(e).pin && self.on(u) { self.u[u].mv = 0; self.say(Ev::Cond, u); self.settle(u); return false; }
                    if !self.on(u) || self.has(u, cond::NO_MOVE) { self.settle(u); return false; }
                }
            }
            let was: Vec<i32> = watch.iter().map(|&e| self.ud(e, u)).collect();
            self.u[u].mv -= steps[i] - steps[i - 1];
            self.u[u].x = x; self.u[u].y = y; self.u[u].moved += 1;
            if self.enter(u) { self.ev(Ev::Move, u, NONE, 0, 0, &path[done..=i]); self.settle(u); return false; }
            if !watch.is_empty() && self.greeted(u, &watch, &was, &path, &mut done, i) { self.settle(u); return false; }
        }
        self.ev(Ev::Move, u, NONE, 0, 0, &path[done..]);
        self.search(u);
        true
    }
    /// Somebody steps into reach of a braced weapon, or into the path of a readied attack. True if they cannot go on.
    fn greeted(&mut self, u: usize, watch: &[usize], was: &[i32], path: &[u16], done: &mut usize, i: usize) -> bool {
        for (&e, &before) in watch.iter().zip(was) {
            if !self.on(u) || !self.can_react(e) { continue; }
            let (d, s, readied) = (self.ud(e, u), self.sh(e), self.u[e].readied);
            let held = readied.filter(|a| self.u[e].asked != self.tick && d <= a.range && self.sees(e, u) != 1);
            let waiting = held.is_some();
            let ab = if let Some(a) = held { a } else {
                let Some(w) = s.oa() else { continue };
                if s.rx(When::Enter).is_empty() || before <= s.reach || d > s.reach || self.sees(e, u) == 1 || self.ready(e, When::Enter).is_none() { continue; }
                &s.abilities[w]
            };
            if self.has(u, cond::INVISIBLE) && s.blind == 0 { continue; }
            if *done != i { self.ev(Ev::Move, u, NONE, 0, 0, &path[*done..=i]); *done = i; }
            self.u[e].react -= 1;
            if waiting { self.u[e].asked = self.tick; self.u[e].readied = None; }
            self.say(Ev::Buff, e);
            self.strike(e, u, ab, 0, true);
        }
        !self.on(u) || self.has(u, cond::NO_MOVE)
    }
    /// Areas and hazards on entry. True when they stop the mover.
    pub(crate) fn enter(&mut self, u: usize) -> bool {
        if self.sh(u).fly == 0 && self.m.ground[self.here(u)] == 4 && self.u[u].burn != self.tick {
            self.u[u].burn = self.tick;
            let d = self.r.roll(self.m.hazard.0, false);
            self.hurt(NONE, u, &[(d, self.m.hazard.1)], MAGIC);
        }
        if !self.zones.is_empty() { for z in self.zones.clone() {
            let q = &self.z[z];
            if self.on(u) && self.bites(z) && self.zone_hits(z, u) && !q.def.start_only && (q.def.step || q.hit[u] != self.tick) && self.zone_on(z, u) { self.zone_bite(z, u); }
        } }
        !self.on(u) || self.has(u, cond::NO_MOVE)
    }
    pub(crate) fn zone_bite(&mut self, z: usize, u: usize) {
        self.z[z].hit[u] = self.tick;
        let q = &self.z[z];
        let (d, src, up, conc, innate): (&'a ZoneDef, usize, _, _, _) = (q.def, q.src, q.up, q.conc, q.innate);
        if let Some(s) = &d.status { if !d.has_dmg && (self.immune(u, s, None) || self.has_key(u, s.key)) { return; } }
        let conds = d.status.as_ref().map_or(0, |s| s.conds);
        let ok = !self.u[u].down && d.save.map_or(false, |s| self.save(u, s.stat, s.dc, SaveBy { magic: !innate, conds, severe: conds & cond::NO_ACT != 0, ..SaveBy::default() }));
        if d.has_dmg && (!ok || d.half) {
            let parts: Vec<(i32, u8)> = d.dmg.iter().enumerate().map(|(i, &(q, ty))| {
                let mut n = self.r.roll(q, false);
                if let (0, Some((e, k))) = (i, up) { n += self.r.rolls(e, k, 0); }
                ((n as f64 * if ok { 0.5 } else { 1.0 }).floor() as i32, ty)
            }).collect();
            let lost = self.hurt(src, u, &parts, magic(d.key));
            if self.z[z].pool != 0 { self.z[z].pool -= lost; if self.z[z].pool <= 0 { if let Some(k) = self.zones.iter().position(|&q| q == z) { self.drop_zone(k); } } }
        }
        if ok && d.immune_on_save && !self.z[z].memo.contains(&u) { self.z[z].memo.push(u); }
        if let Some(s) = &d.status { if !ok && self.on(u) && self.add_status(src, u, s, conc, d.save.map(|s| s.stat), d.save.map_or(0, |s| s.dc), !innate) { self.say(Ev::Cond, u); } }
    }
    /// Everyone standing in a new or moved area feels it at once.
    fn bite_all(&mut self, z: usize, fresh: bool) { for t in 0..self.u.len() { if (self.on(t) || (fresh && self.u[t].down && self.z[z].def.has_dmg)) && self.zone_hits(z, t) && (fresh || self.z[z].hit[t] != self.tick) && self.zone_on(z, t) { self.zone_bite(z, t); } } }
    fn shift(&mut self, z: usize, c: usize) {
        let (x, y) = self.xy(c);
        if let Some(a) = self.z[z].area { self.z[z].cells = Some(Rc::new(self.area_cells(&a, x as f64, y as f64, 0.0, 0.0))); }
        self.z[z].c = c as i32;
        self.rezone();
    }
    /// Clouds move away from whoever made them.
    pub(crate) fn drift(&mut self, z: usize) {
        let (src, (x, y)) = (self.z[z].src, self.xy(self.z[z].c as usize));
        let (dx, dy, k) = ((x - self.u[src].x) as f64, (y - self.u[src].y) as f64, self.z[z].def.drift as f64 / 5.0);
        let l = match hypot(dx, dy) { l if l == 0.0 => 1.0, l => l };
        let (nx, ny) = (round(x as f64 + dx / l * k), round(y as f64 + dy / l * k));
        if nx < 0 || ny < 0 || nx >= self.w || ny >= self.h || self.m.ground[(ny * self.w + nx) as usize] == 1 { return; }
        self.shift(z, (ny * self.w + nx) as usize);
        self.say(Ev::Zone, src);
    }
    fn steer(&mut self, u: usize) -> bool {
        let Some(&z) = self.zones.iter().find(|&&z| self.z[z].src == u && self.z[z].def.steer > 0) else { return false };
        let q = &self.z[z];
        let (Some(area), Some(now), true) = (q.area, &q.cells, q.c >= 0) else { return false };
        let worth = |c: &Cells| (0..self.u.len()).filter(|&t| self.on(t) && self.inside(c, t)).fold(0.0, |v, t| v + self.v_zone(u, t, q.def, q.up) * if self.u[t].team == self.u[u].team { -1.4 } else { 1.0 });
        let (at, (cx, cy)) = (q.c as usize, self.xy(q.c as usize));
        let (mut b, mut bv) = (None, worth(now) * 0.6 + 1.0);
        for e in self.foes(u) {
            let (x, y, c) = (self.u[e].x, self.u[e].y, self.here(e));
            if Self::dist(cx, cy, 1, x, y, 1) > q.def.steer || self.m.ground[c] == 1 || self.los(at, c) == 1 { continue; }
            let v = worth(&self.area_cells(&area, x as f64, y as f64, 0.0, 0.0));
            if v > bv { bv = v; b = Some(c); }
        }
        let Some(c) = b else { return false };
        self.shift(z, c);
        self.say(Ev::Zone, u);
        self.bite_all(z, false);
        true
    }
    /// Fire eats webs.
    fn scorch(&mut self, cells: &Cells) {
        for z in self.zones.clone() {
            if !self.z[z].def.burns || !self.zones.contains(&z) { continue; }
            let Some(old) = self.z[z].cells.clone() else { continue };
            let mut left = (*old).clone();
            for y in old.y0..old.y0 + old.h { for x in old.x0..old.x0 + old.w { if old.has(x, y) && cells.has(x, y) { left.set(x, y, false); } } }
            let rest = left.len();
            if rest == old.len() { continue; }
            let inside: Vec<usize> = (0..self.u.len()).filter(|&t| self.on(t) && self.inside(&old, t) && self.inside(cells, t)).collect();
            self.z[z].cells = Some(Rc::new(left));
            if rest == 0 { self.zones.retain(|&q| q != z); }
            self.rezone();
            self.say(Ev::Zone, NONE);
            for t in inside {
                if let Some(s) = &self.z[z].def.status { let k = s.key; self.remove_where(t, |_, q| q.def.key == k); }
                let n = self.r.roll(Dice { n: 2, faces: 4, flat: 0 }, false);
                self.hurt(NONE, t, &[(n, FIRE)], MAGIC);
            }
        }
    }
    /// A teleport: to get out of trouble, or to reach an enemy it could not walk to.
    /// `leg`: as a legendary action.
    fn blink(&mut self, u: usize, act: bool, stuck: bool, leg: bool) -> bool {
        let (f, sh, n) = (self.foes(u), self.sh(u), self.u[u].n);
        let near = f.iter().any(|&e| self.can_act(e) && self.sh(e).reach > 0 && self.ud(e, u) <= self.sh(e).reach);
        let away = self.keep && near;
        if !away && !stuck && !(near && self.has(u, cond::NO_MOVE)) { return false; }
        let (hp, max) = (self.u[u].hp as f64, self.u[u].max as f64);
        let pick = sh.abilities.iter().enumerate().find_map(|(k, a)| {
            let time = if leg { a.cost == Cost::Legendary && a.legend <= self.u[u].leg && !(a.once_round && self.u[u].leg_done.contains(&k)) } else { match a.cost { Cost::Bonus => self.u[u].bon, Cost::Action => act && (stuck || (away && hp < max * 0.35 && self.u[u].plan.is_some())), _ => false } };
            if a.teleport == 0 || !time || (a.slot > 0 && (self.u[u].cast || (act && hp > max * 0.5))) { return None; }
            self.pick_slot(u, k).map(|s| (k, s))
        });
        let Some((k, slot)) = pick else { return false };
        let (ab, keep) = (self.ab(u, k), self.keep);
        let rate = |x: i32, y: i32| {
            let (mut far, mut seen, mut danger) = (999, false, 0.0);
            for &e in &f {
                let (d, s) = (self.from(x, y, n, e), self.sh(e));
                far = far.min(d);
                if keep && !seen && self.see_unit(x, y, n, e) != 1 { seen = true; }
                if s.reach > 0 && d <= s.reach { danger += s.threat; }
            }
            if keep { far.min(60) as f64 - danger * 3.0 + if seen { 15.0 } else { 0.0 } } else { -(0.max(far - sh.reach) as f64) - danger * 0.2 }
        };
        let (ux, uy, r) = (self.u[u].x, self.u[u].y, ab.teleport / 5);
        let ground = self.m.terrain[crate::setup::slot(n, sh.fly > 0)].as_ref().unwrap();
        let (mut bs, mut b) = (rate(ux, uy) + 10.0, None);
        for y in 0.max(uy - r)..=(self.h - 1).min(uy + r) { for x in 0.max(ux - r)..=(self.w - 1).min(ux + r) {
            let g = ground[(y * self.w + x) as usize];
            if (x, y) == (ux, uy) || (g != 1 && g != 2) || !self.free(u, x, y) || !self.gap(n, x, y) { continue; }
            let s = rate(x, y);
            if s > bs && self.see_unit(x, y, n, u) != 1 { bs = s; b = Some((x, y)); }
        } }
        let Some((x, y)) = b else { return false };
        self.spend(u, ab, slot);
        if ab.slot > 0 { self.u[u].cast = true; }
        if leg { self.u[u].leg -= ab.legend; } else if ab.cost == Cost::Bonus { self.u[u].bon = false; } else { self.u[u].gave = true; }
        self.say(Ev::Cast, u);
        if self.counter(u, ab, if slot > 0 { slot } else { ab.spell.unwrap_or(0) }) { return true; }
        if let Some((radius, dmg)) = &ab.leave {
            for t in 0..self.u.len() { if t != u && self.on(t) && self.ud(u, t) <= *radius { let parts: Vec<(i32, u8)> = dmg.iter().map(|&(q, ty)| (self.r.roll(q, false), ty)).collect(); self.hurt(u, t, &parts, magic(ab.key)); } }
        }
        self.u[u].x = x; self.u[u].y = y;
        self.slip_free(u);
        self.say(Ev::Blink, u);
        self.enter(u);
        self.search(u);
        true
    }
    /// Badly hurt and about to be finished: where to fall back to, if there is anywhere to go.
    fn fall_back(&self, u: usize, a: Option<&Opt>) -> Option<usize> {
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
            let d = f.iter().filter(|&&e| self.sh(e).reach > 0).fold(999, |d, &e| d.min(self.from(x, y, v.n, e) - self.sh(e).reach - self.speed(e) * 5));
            if d > bd { bd = d; best = Some(p as usize); }
        }
        best
    }
    /// After acting: step back and get behind something.
    fn tuck_in(&mut self, u: usize, b: Plan) {
        let f = self.foes(u);
        let mut s: Vec<usize> = f.iter().copied().filter(|&e| self.can_act(e) && (self.sh(e).can_shoot || self.sh(e).has_area)).collect();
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
        if !self.u[u].bon || !b.hide || !self.sh(u).nimble || !self.on(u) || self.has(u, cond::INVISIBLE) { return; }
        let f = self.foes(u);
        if f.iter().any(|&e| self.sees(e, u) != 1) { return; }
        self.u[u].bon = false;
        let sneak = self.r.die(20) + self.sh(u).stealth;
        if f.iter().all(|&e| sneak >= self.sh(e).passive) { self.add_status(u, u, &self.m.common.hidden, 0, None, 0, false); }
        self.say(Ev::Buff, u);
    }
    /// Walks toward the nearest enemy that can be reached at all.
    fn approach(&mut self, u: usize, budget: i32) -> bool {
        if budget <= 0 { return false; }
        let f = self.foes(u);
        if f.is_empty() { return false; }
        let sh = self.sh(u);
        let want = if sh.ranged { sh.abilities.iter().filter(|a| !a.melee && a.cost == Cost::Action && a.side == Side::Foe && a.range > 5).fold(60, |m, a| m.min(a.range)).max(5) } else { sh.reach.max(5) };
        let (n, blind) = (self.u[u].n, sh.blind);
        let there = |me: &Self, p: usize| { let (x, y) = me.xy(p); f.iter().any(|&e| me.from(x, y, n, e) <= want && me.see(x, y, n, me.body(e), blind) != 1) };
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
    /// Runs as far from every enemy as it can.
    pub(crate) fn flee(&mut self, u: usize) {
        self.u[u].mv = self.speed(u) * 2;
        if self.u[u].mv <= 0 { return; }
        let (cells, _) = self.flood(u, self.u[u].mv, false, None);
        let (f, n) = (self.foes(u), self.u[u].n);
        let (mut b, mut bs) = (None, -1);
        for p in cells {
            let (x, y) = self.xy(p as usize);
            if !self.free(u, x, y) { continue; }
            let d = f.iter().fold(i32::MAX, |d, &e| d.min(self.from(x, y, n, e)));
            if d > bs { bs = d; b = Some(p as usize); }
        }
        if let Some(p) = b { self.walk(u, p); }
    }

    /* --- doing --- */
    fn targets_in(&self, u: usize, ab: &Ability, cells: Option<&Cells>, slot: i32) -> Vec<usize> {
        let (Some(a), (x, y, n)) = (&ab.area, self.body(u)) else { return vec![] };
        let mut l: Vec<usize> = (0..self.u.len()).filter(|&t| {
            if self.u[t].dead { return false; }
            let inside = match cells { Some(c) => self.inside(c, t), None => t != u && self.ud(u, t) <= a.size && self.see(x, y, n, self.body(t), THROUGH) != 1 };
            inside && if self.u[t].team == self.u[u].team { !a.selective } else { !self.u[t].down || (ab.has_dmg && a.max == 0) }   // a blast hurts the dying as well
        }).collect();
        if a.max > 0 && l.len() > a.max as usize {
            let mut v: Vec<(f64, usize)> = l.iter().map(|&t| (self.v_single(u, t, ab, slot, 30, 2), t)).collect();
            v.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap());
            l = v.into_iter().take(a.max as usize).map(|q| q.1).collect();
        }
        l
    }
    fn use_option(&mut self, u: usize, o: Opt) {
        let (ab, sh) = (self.ab(u, o.ab), self.sh(u));
        self.carry_out(u, sh, ab, o);
        if ab.spell.is_none() || !self.on(u) { return; }
        if self.sh(u).hellfire && ab.dmg.iter().any(|q| q.1 == FIRE) { self.add_status(u, u, &self.m.common.hellfire, 0, None, 0, false); }
        self.punish(u);
    }
    /// `sh`: the sheet the ability is on. A creature beaten out of its shape on the way still finishes what it started.
    fn carry_out(&mut self, u: usize, sh: &'a Sheet, ab: &'a Ability, o: Opt) {
        if o.p != self.here(u) && !self.walk(u, o.p) { return; }
        if !self.on(u) || self.has(u, cond::NO_ACT) || (o.t != NONE && !self.on(o.t)) { return; }
        self.spend(u, ab, o.slot);
        if ab.cost == Cost::Action && (ab.multi || ab.weapon) { self.u[u].struck = true; }
        if ab.slot > 0 { self.u[u].cast = true; }
        if !ab.multi && ab.attack.is_none() { self.s[u].used(ab.key); }
        if ab.multi { self.volley(u, sh, ab, o.t); return; }
        let up = if o.slot > ab.slot { o.slot - ab.slot } else { 0 };
        let aura = ab.area.filter(|a| a.shape == Shape::Aura && o.cells.is_none()).map(|a| a.size);
        if ab.attack.is_none() || ab.spell.is_some() {
            let n = if !self.log { 0 } else if let Some(c) = &o.cells { c.len() } else if let Some(r) = aura { self.aura_cells(u, r).len() } else { 0 };
            self.ev(Ev::Cast, u, o.t, 0, n, &[]);
        }
        if self.counter(u, ab, if o.slot > 0 { o.slot } else { ab.spell.unwrap_or(0) }) { return; }
        if ab.spell.is_some() { self.reveal(u); }
        let mut conc = 0;
        if ab.conc { self.drop_conc(u); self.sid += 1; conc = self.sid; self.u[u].conc = Some((conc, ab.key)); self.u[u].conc_level = match ab.spell { Some(l) if l > 0 => if o.slot > 0 { o.slot } else { l }, _ => 0 }; }
        if let Some(g) = &ab.grants { self.add_status(u, u, g, conc, None, 0, false); }
        if o.form != NONE { self.become_form(u, o.form); return; }
        if ab.special == Special::Dispel { if let Some(q) = o.undo { self.dispel(u, ab, if o.slot > 0 { o.slot } else { ab.spell.unwrap_or(0) }, o.t, q); } return; }
        if ab.summon.is_some() { self.summon(u, ab, if o.slot > 0 { o.slot } else { ab.slot }, conc); self.end_conc(u, conc); return; }
        if ab.side != Side::Foe {
            for t in o.ts {
                if ab.raise { if self.u[t].dead { self.revive(t); } continue; }
                if let Some(q) = ab.heal { let mut n = self.r.roll(q, false); if let Some(e) = ab.up_heal { n += self.r.rolls(e, up, 0); } self.heal(u, t, n); }
                if let Some(s) = &ab.status { self.add_status(u, t, s, conc, None, 0, false); }
                if ab.cure != 0 { self.remove_where(t, |_, s| s.def.conds & ab.cure != 0); }
            }
            if ab.status.is_some() { self.say(Ev::Buff, u); }
            self.end_conc(u, conc);
            return;
        }
        if ab.special == Special::Sleep {
            let (Some(st), Some(q)) = (&ab.status, ab.pool) else { return };
            let mut pool = self.r.roll(q, false);
            if up > 0 { pool += self.r.roll(Dice { n: up * 2, faces: 8, flat: 0 }, false); }
            let mut l = self.targets_in(u, ab, o.cells.as_deref(), o.slot);
            l.retain(|&t| t != u && self.on(t) && !self.immune(t, st, None) && !self.has_key(t, st.key));
            l.sort_by_key(|&t| self.u[t].hp);
            for t in l { if self.u[t].hp > pool { break; } pool -= self.u[t].hp; self.add_status(u, t, st, 0, None, 0, false); self.say(Ev::Cond, t); }
            return;
        }
        if let Some(d) = &ab.zone {
            let cells = if d.follow { None } else { Some(o.cells.clone().unwrap_or_else(|| Rc::new(self.aura_cells(u, ab.area.map_or(0, |a| a.size))))) };
            if let (2, Some(c)) = (d.solid, &cells) { let w = self.w; self.cracks.retain(|q| !c.has(q.0 as i32 % w, q.0 as i32 / w)); }
            let z = self.z.len();
            self.z.push(Zone { def: d, up: Self::zone_up(ab, o.slot), src: u, left: d.left, hit: vec![-1; self.u.len()], conc, cells, c: if d.follow { -1 } else { o.c }, area: ab.area, pool: d.pool, innate: false, memo: vec![] });
            self.zones.push(z);
            self.rezone();
            if d.follow { self.say(Ev::Zone, u); } else if self.bites(z) && !d.start_only && !d.late && !d.step { self.bite_all(z, true); }
            if !ab.has_dmg && (ab.area.is_none() || ab.status.is_none()) { return; }
        }
        if let Some(a) = &ab.area {
            if ab.dmg.iter().any(|q| q.1 == FIRE) && self.zones.iter().any(|&z| self.z[z].def.burns) { let c = o.cells.clone().unwrap_or_else(|| Rc::new(self.aura_cells(u, a.size))); self.scorch(&c); }
            let hits = self.targets_in(u, ab, o.cells.as_deref(), o.slot);
            let n = hits.iter().filter(|&&t| self.u[t].team != self.u[u].team && self.on(t)).count() as i32;
            { let s = &mut self.s[u]; s.aoe_casts += 1; s.aoe_hits += n; }
            let rolled = self.roll_cast(u, ab, up);
            let from = if !a.own && o.c >= 0 { let (x, y) = self.xy(o.c as usize); Some((x, y, 1)) } else { None };
            for t in hits { if ab.attack.is_some() { if self.on(u) && self.on(t) { self.strike(u, t, ab, 0, false); } } else { self.resolve_save(u, t, ab, &rolled, conc, from, 0); } }
        } else if ab.attack.is_some() {
            for _ in 0..ab.count + up * ab.up_count {
                if !self.on(u) { break; }
                let mut t = o.t;
                if !self.on(t) {
                    let mut l: Vec<(f64, usize)> = self.foes(u).into_iter().filter(|&e| self.ud(u, e) <= ab.range && self.sees(u, e) != 1).map(|e| (self.v_single(u, e, ab, 0, self.ud(u, e), 2), e)).collect();
                    l.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap());
                    match l.first() { Some(q) => t = q.1, None => break }
                }
                self.strike(u, t, ab, up, false);
            }
        } else if ab.slay > 0 {
            let v = &self.u[o.t];
            if v.hp <= ab.slay { let n = v.hp + v.temp; self.hurt(u, o.t, &[(n, FORCE)], Blow { raw: true, ..magic(ab.key) }); if !self.u[o.t].dead { self.die(o.t); } } else { self.say_to(Ev::Miss, u, o.t); }
            return;
        } else {
            let rolled = self.roll_cast(u, ab, up);
            let (x, y) = (self.u[u].x, self.u[u].y);
            let others = self.also(u, ab, o.slot, o.t, x, y);
            self.resolve_save(u, o.t, ab, &rolled, conc, None, if ab.darts > 0 { ab.darts + up } else { 0 });
            for (_, t) in others { if self.on(t) { self.resolve_save(u, t, ab, &rolled, conc, None, 0); } }
        }
        self.end_conc(u, conc);
    }
    /// Dispel Magic: `q` is the concentration to end, who holds it, and the area to clear if it is not on a creature.
    fn dispel(&mut self, u: usize, ab: &Ability, slot: i32, t: usize, q: (i32, usize, usize)) {
        let (id, by, z) = q;
        let l = if self.u[by].conc.map_or(false, |c| c.0 == id) { self.u[by].conc_level } else { 0 };
        if l == 0 { return; }
        let ok = ab.sure || slot >= l || self.r.die(20) + ab.modifier >= 10 + l;
        if !ok { self.say(Ev::Miss, u); return; }
        if z != NONE { if let Some(k) = self.zones.iter().position(|&i| i == z) { self.drop_zone(k); } } else { self.remove_where(t, |_, s| s.conc == id); }
        self.end_conc(by, id);
        self.say(Ev::Conc, by);
    }
    /// The best enemy for one attack of several, and where to make it from.
    fn hunt(&mut self, u: usize, p: &Ability) -> Option<(usize, usize)> {
        let (range, mut b, mut bs) = (self.range_of(u, p), None, 0.0);
        for e in self.foes(u) {
            let at = self.body(e);
            let Some(s) = self.spot(u, at, range) else { continue };
            let v = self.v_single(u, e, p, 0, s.d, s.cov) + 0f64.min(s.s);
            if v > bs { bs = v; b = Some((e, s.p)); }
        }
        b
    }
    /// Several attacks in a row; each may pick a new target if the first is down.
    fn volley(&mut self, u: usize, sh: &'a Sheet, ab: &'a Ability, mut t: usize) {
        let mut tally = vec![0; self.u.len()];
        let n = if self.mod_any(u, |m| m.one_attack) { 1 } else { ab.parts.len() };
        for &i in ab.parts.iter().take(n) {
            let mut p = &sh.abilities[i];
            if !self.on(u) || self.has(u, cond::NO_ACT) { return; }
            if t == NONE || !self.on(t) || self.ud(u, t) > self.range_of(u, p) || self.sees(u, t) == 1 {
                self.look(u);
                let mut b = self.hunt(u, p);
                if let (None, Some(k)) = (b, ab.alt) { p = &sh.abilities[k]; b = self.hunt(u, p); } // nobody left in reach: throw or shoot instead
                let Some((e, at)) = b else { continue };
                if !self.walk(u, at) { return; }
                t = e;
                if !self.on(t) { continue; }
            }
            if p.attack.is_some() {
                let hit = self.strike(u, t, p, 0, false);
                let (true, Some(c)) = (hit, &ab.combo) else { continue };
                tally[t] += 1;
                if tally[t] == 2 && self.on(t) && self.on(u) && c.not >> self.sh(t).kind & 1 == 0 { self.ride(u, t, c, ab.key); } // two hits on the same target
            } else {
                self.say_to(Ev::Cast, u, t);
                let rolled = p.dmg.iter().map(|&(q, ty)| (self.r.roll(q, false), ty)).collect::<Vec<_>>();
                self.resolve_save(u, t, p, &rolled, 0, None, 0);
            }
        }
    }

    /* --- turns --- */
    /// Nobody can be reached this turn, but they are coming anyway: which weapon to wait with.
    fn wait_for(&self, u: usize) -> Option<&'a Ability> {
        let b = self.u[u].plan?;
        if b.rush || !self.can_react(u) { return None; }
        let sh = self.sh(u);
        let mut top: Option<&'a Ability> = None;
        for a in &sh.abilities {
            if !a.can_ready() || top.map_or(false, |t| a.avg <= t.avg) { continue; }
            let any = (0..self.u.len()).any(|e| {
                if !self.is_foe(u, e) || !self.can_act(e) { return false; }
                let (d, s) = (self.ud(u, e), self.sh(e));
                (s.reach > 0 && !s.ranged && !self.has(e, cond::NO_MOVE) && d > a.range && d - self.speed(e) * 5 <= a.range.min(s.reach)) || (!a.melee && d <= a.range && self.sees(u, e) == 1)
            });
            if any { top = Some(a); }
        }
        top
    }
    /// One extra weapon attack, from being hasted.
    fn quick_hit(&mut self, u: usize) -> Option<(&'a Ability, usize, usize)> {
        let (sh, mut b, mut bs) = (self.sh(u), None, 0.0);
        for a in &sh.abilities {
            if !a.weapon || a.area.is_some() || a.multi || a.cost != Cost::Action || a.daily { continue; }
            for e in self.foes(u) {
                let at = self.body(e);
                let Some(s) = self.spot(u, at, a.range) else { continue };
                let v = self.v_single(u, e, a, 0, s.d, s.cov);
                if v > bs { bs = v; b = Some((a, e, s.p)); }
            }
        }
        b
    }
    /// Breaking free instead of attacking: which effect, and the chance.
    fn escape_option(&self, u: usize, a: Option<&Opt>) -> Option<(i32, f64)> {
        let s = self.u[u].st.iter().find(|s| s.def.escape != 0 && (s.def.dot.is_some() || s.def.conds & cond::NO_MOVE != 0))?;
        let sh = self.sh(u);
        let m = (if s.def.brute { sh.str_mod } else { sh.str_mod.max(sh.dex_mod) }) as f64 + sh.prof as f64 * 0.5;
        let q = clamp(((21 - s.def.escape) as f64 + m) / 20.0, 0.05, 0.95);
        let p = if sh.squirm && s.def.conds & cond::GRAPPLED != 0 { 1.0 - (1.0 - q) * (1.0 - q) } else { q };
        if a.map_or(true, |a| a.score < sh.threat * 0.45 * p) { Some((s.id, p)) } else { None }
    }
    /// A sleeping friend close enough to shake awake.
    fn wake_option(&mut self, u: usize) -> Option<Goal> {
        let mut b: Option<Goal> = None;
        for t in 0..self.u.len() {
            if t == u || !self.is_mate(u, t) || !self.u[t].st.iter().any(|s| s.def.wake) { continue; }
            let at = self.body(t);
            if let Some(s) = self.spot(u, at, 5) { let v = self.sh(t).threat * 1.1 + 0f64.min(s.s); if b.map_or(true, |b| v > b.2) { b = Some((t, s.p, v)); } }
        }
        b
    }
    fn wake(&mut self, u: usize, (t, p, _): Goal) {
        if !self.walk(u, p) { return; }
        for s in self.u[t].st.clone() { if s.def.wake { self.say(Ev::Cond, u); self.remove(t, s.id); } }
    }
    /* --- legendary actions --- */
    /// Nobody close enough to hit, and free to go to them.
    fn can_close_in(&self, l: usize) -> bool { !self.has(l, cond::NO_MOVE) && !(0..self.u.len()).any(|e| self.is_foe(l, e) && self.ud(l, e) <= self.sh(l).reach.max(5)) }
    /// How far this option lets it move first.
    fn gait(&self, l: usize, a: &Ability) -> i32 { if a.step_feet > 0 { a.step_feet / 5 } else { (self.speed(l) as f64 * a.step).floor() as i32 } }
    fn legend_from(&mut self, l: usize, mv: i32, safe: bool, only: impl Fn(&Ability) -> bool) -> Option<Opt> {
        self.u[l].mv = mv;
        self.u[l].safe = safe;
        self.look(l);
        self.best(l, Cost::Legendary, only)
    }
    /// What the great ones do at the end of somebody else's turn.
    pub(crate) fn legends(&mut self, u: usize) {
        let mut l = 0;
        while l < self.u.len() { if l != u && self.sh(l).legendary > 0 && self.u[l].leg > 0 && self.can_act(l) && !self.over() { self.legend(l); self.acting = u; } l += 1; }
    }
    fn legend(&mut self, l: usize) {
        self.acting = NONE;
        self.cur = l;
        let (sh, keep, safe) = (self.sh(l), self.u[l].mv, self.u[l].safe);
        let fly = sh.flyby;
        self.u[l].cast = false;
        // Standing still first, then the options that let it move and strike.
        let steps = |a: &Ability| a.step > 0.0 || a.step_feet > 0;
        let mut o = self.legend_from(l, 0, fly, |a| !steps(a));
        let (mut m, mut s, mut tried) = (0, fly, vec![]);
        for a in &sh.abilities {
            if a.cost != Cost::Legendary || !steps(a) { continue; }
            let k = (self.gait(l, a), a.step_safe);
            if tried.contains(&k) { continue; }
            tried.push(k);
            let speed = self.speed(l);
            let far = |b: &Ability| if b.step_feet > 0 { b.step_feet / 5 } else { (speed as f64 * b.step).floor() as i32 };
            let q = self.legend_from(l, k.0, fly || k.1, |b| steps(b) && far(b) == k.0 && b.step_safe == k.1);
            if let Some(q) = q { if o.as_ref().map_or(true, |o| q.score > o.score) { o = Some(q); m = k.0; s = fly || k.1; } }
        }
        self.u[l].mv = m;
        self.u[l].safe = s;
        self.look(l);
        if let Some(o) = o {
            let a = self.ab(l, o.ab);
            self.u[l].leg -= a.legend;
            self.u[l].leg_done.push(o.ab);
            self.use_option(l, o);
            if a.after > 0.0 && self.on(l) && !self.over() && self.can_close_in(l) {
                let far = (self.speed(l) as f64 * a.after).floor() as i32;
                self.u[l].mv = far;
                self.u[l].safe = fly || a.step_safe;
                self.approach(l, far);
            }
        } else if !(sh.blinks && self.blink(l, false, true, true)) {
            // Nobody in reach: spend one on closing the distance, if it has an option for that.
            let d = sh.abilities.iter().enumerate().find(|(k, a)| a.dash > 0.0 && a.cost == Cost::Legendary && a.legend <= self.u[l].leg && !(a.once_round && self.u[l].leg_done.contains(k)));
            if let Some((k, d)) = d.filter(|_| self.can_close_in(l)) {
                self.u[l].leg -= d.legend;
                self.u[l].leg_done.push(k);
                self.u[l].safe = fly || d.step_safe;
                self.say(Ev::Buff, l);
                let far = (self.speed(l) as f64 * d.dash).floor() as i32;
                self.u[l].mv = far;
                self.approach(l, far);
            }
        }
        self.u[l].mv = keep;
        self.u[l].safe = safe;
    }
    /// The rest of a turn. `first` is a move already decided on.
    /// Would Sneak Attack work with this attack from that square?
    fn surprises(&self, u: usize, o: &Opt) -> bool {
        let (ab, (x, y), v) = (self.ab(u, o.ab), self.xy(o.p), &self.u[o.t]);
        let q = if ab.multi { match ab.parts.first() { Some(&i) => self.ab(u, i), None => return false } } else { ab };
        if !q.finesse { return false; }
        let e = self.edge(u, o.t, q, Self::dist(x, y, self.u[u].n, v.x, v.y, v.n));
        e > 0 || (e == 0 && self.flank_mate(u, o.t))
    }
    /// Before attacking: slip out of everyone's sight and hide, with the movement left to step out and strike with advantage.
    /// Only for those who live off Sneak Attack, and only when nothing else would set one up.
    fn stalk(&mut self, u: usize) {
        let sh = self.sh(u);
        let hidden = self.m.common.hidden.key;
        if sh.sneak.is_none() || !sh.nimble || !self.u[u].bon || !self.u[u].plan.map_or(false, |b| b.hide) || self.has(u, cond::NO_MOVE | cond::INVISIBLE) || self.u[u].st.iter().any(|s| s.def.key == hidden) { return; }
        self.u[u].slip = false;
        self.look(u);
        let (f, a, here, n) = (self.foes(u), self.best(u, Cost::Action, |_| true), self.here(u), self.u[u].n);
        let far = sh.abilities.iter().filter(|q| q.weapon && q.finesse && q.attack.is_some()).map(|q| q.range).max().unwrap_or(0);
        if f.is_empty() || far == 0 || a.map_or(false, |a| a.t != NONE && self.surprises(u, &a)) { self.u[u].slip = true; return; }
        let (mut b, mut bs) = (None, self.place(u, here) - 4.0);
        for k in 0..self.reach.len() {
            let p = self.reach[k] as usize;
            let s = self.place(u, p);
            if s <= bs { continue; }
            let ((x, y), left) = (self.xy(p), self.u[u].mv - self.cost[p] as i32);
            if left < 1 || f.iter().any(|&e| self.see_unit(x, y, n, e) != 1) { continue; }
            let out = self.reach.iter().any(|&q| {
                let (qx, qy) = self.xy(q as usize);
                (qx - x).abs().max((qy - y).abs()) <= left && f.iter().any(|&e| { let v = &self.u[e]; Self::dist(qx, qy, n, v.x, v.y, v.n) <= far && self.see_unit(qx, qy, n, e) != 1 })
            });
            if out { b = Some(p); bs = s; }
        }
        if let Some(p) = b {
            if p != here { self.walk(u, p); }
            if self.on(u) { if let Some(plan) = self.u[u].plan { self.hide(u, plan); } }
        }
        self.u[u].slip = true;
    }
    /// Take Aim: stand still and spend the bonus action for advantage on the next attack.
    fn take_aim(&mut self, u: usize, a: Option<&Opt>) -> bool {
        let sh = self.sh(u);
        if !sh.aim || !self.u[u].bon || self.u[u].plan.is_none() || self.u[u].mv < self.speed(u) || self.u[u].st.iter().any(|s| s.def.m.adv_atk != 0) { return false; }
        if a.map_or(false, |a| a.t != NONE && self.surprises(u, a)) { return false; }
        let keep = self.u[u].mv;
        self.u[u].mv = 0;
        self.look(u);
        let (mut b, sneak, f) = (0f64, sh.sneak.map_or(0.0, |q| q.avg()), self.foes(u));
        for q in sh.abilities.iter().filter(|q| q.weapon && q.finesse && q.attack.is_some() && q.cost == Cost::Action) {
            for &t in &f {
                let d = self.ud(u, t);
                let c = if d <= q.range { self.sees(u, t) } else { 1 };
                if c == 1 || self.edge(u, t, q, d) != 0 { continue; }
                let h = self.hit_chance(u, t, q, d, c);
                b = b.max((self.u[t].hp as f64 + 5.0).min(q.avg + sneak) * (1.0 - (1.0 - h) * (1.0 - h)));
            }
        }
        if b <= a.map_or(0.0, |a| a.score) { self.u[u].mv = keep; return false; }
        self.u[u].bon = false;
        self.u[u].slip = false;
        self.add_status(u, u, &self.m.common.aiming, 0, None, 0, false);
        self.say(Ev::Buff, u);
        true
    }
    /// No way round: hack at the stone.
    fn batter(&mut self, u: usize) -> bool {
        self.look(u);
        let (sh, f, un) = (self.sh(u), self.foes(u), self.u[u].n);
        let mut best: Option<&'a Ability> = None;
        for a in &sh.abilities {
            if a.cost == Cost::Action && !a.daily && matches!(a.limit, Limit::None) && a.avg > 0.0 && a.side != Side::Ally && a.needs.map_or(true, |k| self.has_key(u, k)) && best.map_or(true, |b| a.avg > b.avg) { best = Some(a); }
        }
        let Some(a) = best else { return false };
        if f.is_empty() { return false; }
        let far = a.range.max(5);
        let (mut at, mut bs) = (None, i32::MAX);
        for c in 0..(self.w * self.h) as usize {
            if !self.solid.as_ref().map_or(false, |s| s[c]) { continue; }
            let (x, y) = self.xy(c);
            let s = f.iter().map(|&e| self.from(x, y, 1, e)).min().unwrap_or(0) + self.from(x, y, 1, u);
            if s >= bs { continue; }
            let p = self.reach.iter().map(|&p| p as usize).find(|&p| { let (px, py) = self.xy(p); Self::dist(px, py, un, x, y, 1) <= far && self.los(p, c) != 1 });
            if let Some(p) = p { bs = s; at = Some((c, p)); }
        }
        let Some((c, p)) = at else { return false };
        if !self.walk(u, p) { return true; }
        let blows: Vec<&'a Ability> = if a.parts.is_empty() { vec![a; a.count.max(1) as usize] } else { a.parts.iter().map(|&k| &sh.abilities[k]).collect() };
        let mut d = 0;
        for q in blows { if q.save.is_some() || self.r.die(20) + q.attack.unwrap_or(0) >= 15 { for &(dice, _) in &q.dmg { d += self.r.roll(dice, false); } } }
        let k = match self.cracks.iter().position(|q| q.0 == c) { Some(k) => k, None => { self.cracks.push((c, 0)); self.cracks.len() - 1 } };
        self.cracks[k].1 += d;
        if self.cracks[k].1 >= 90 {                                         // a hole as wide as whoever made it
            let (cx, cy) = self.xy(c);
            for z in self.zones.clone() {
                if self.z[z].def.solid != 2 { continue; }
                let Some(mut cells) = self.z[z].cells.as_deref().filter(|q| q.has(cx, cy)).cloned() else { continue };
                for y in cells.y0..cells.y0 + cells.h { for x in cells.x0..cells.x0 + cells.w { if Self::dist(x, y, 1, cx, cy, 1) / 5 < un { cells.set(x, y, false); } } }
                self.z[z].cells = Some(Rc::new(cells));
            }
            self.redraw();
        }
        self.say(Ev::Door, u);
        true
    }
    /// The Dodge action. Dwarven Fortitude spends a hit die on it as well.
    fn dodge(&mut self, u: usize) {
        self.add_status(u, u, &self.m.common.dodging, 0, None, 0, false);
        self.say(Ev::Buff, u);
        if let Some((q, n)) = self.sh(u).fort { if self.u[u].once.fort < n && self.u[u].hp < self.u[u].max { self.u[u].once.fort += 1; let x = self.r.roll(q, false).max(1); self.heal(u, u, x); } }
    }
    /// Badly hurt, and better off healing behind a dodge than with anything else on offer.
    fn digs_in(&self, u: usize, a: Option<&Opt>) -> bool {
        let v = &self.u[u];
        self.sh(u).fort.map_or(false, |(q, n)| !self.trial && v.plan.is_some() && v.once.fort < n.min(2) && v.hp as f64 <= v.max as f64 * 0.35 && q.avg() * 1.6 > a.map_or(0.0, |a| a.score))
    }
    pub(crate) fn carry_on(&mut self, u: usize, left: Rest, first: Option<Opt>) {
        let (mut act, Rest { mut more, mut quick, mut surge, mut dashed }) = (true, left);
        let slowed = self.mod_any(u, |m| m.one_attack);
        let fresh = first.is_none();
        if let Some(o) = first { act = false; if self.ab(u, o.ab).side != Side::Own { self.u[u].fought = true; } self.use_option(u, o); }
        if act && fresh && !self.trial { self.stalk(u); }
        for _ in 0..10 {
            if !self.on(u) || self.over() || self.has(u, cond::NO_ACT) { break; }
            if !act && more > 0 { more -= 1; act = true; dashed = 0.0; }
            let sh = self.sh(u);                                            // it may have changed shape
            self.look(u);
            let mut b = if self.u[u].bon && !(slowed && !act) { self.best(u, Cost::Bonus, |_| true) } else { None };
            // Buffs come before attacks.
            if b.as_ref().map_or(false, |b| { let a = self.ab(u, b.ab); a.side != Side::Foe || a.status.is_some() || !act }) { self.u[u].bon = false; self.use_option(u, b.take().unwrap()); continue; }
            if act {
                let a = self.best(u, Cost::Action, |_| true);
                if !self.trial && self.take_aim(u, a.as_ref()) { continue; }
                self.look(u);
                let w = self.wake_option(u);
                let x = self.escape_option(u, a.as_ref());
                // One big spell, or a bonus-action attack spell plus something that needs no slot? Only one levelled spell fits in a turn.
                if let Some(big) = a.as_ref().filter(|a| self.ab(u, a.ab).slot > 0 && self.u[u].plan.is_some() && self.u[u].bon && !self.u[u].cast) {
                    if let Some(c) = self.best(u, Cost::Bonus, |q| q.slot > 0 && q.side == Side::Foe) {
                        let plain = self.best(u, Cost::Action, |q| q.slot == 0).map_or(0.0, |p| p.score);
                        if plain + c.score * if self.ab(u, c.ab).grants.is_some() { self.est().min(3.0) } else { 1.0 } > big.score * 1.05 { self.u[u].bon = false; self.use_option(u, c); continue; }
                    }
                }
                if sh.blinks && self.blink(u, act, a.is_none(), false) { if self.u[u].gave { act = false; self.u[u].gave = false; } continue; }
                if let Some((id, p)) = x { act = false; let ok = self.r.next() < p; self.say(Ev::Cond, u); if ok { self.remove(u, id); } continue; }
                if self.digs_in(u, a.as_ref()) { act = false; self.dodge(u); continue; }
                if let Some(p) = self.fall_back(u, a.as_ref()) { act = false; self.u[u].safe = true; self.say(Ev::Buff, u); self.walk(u, p); self.u[u].mv = 0; continue; }
                if let Some(w) = w { if a.as_ref().map_or(true, |a| w.2 > a.score) { act = false; self.wake(u, w); continue; } }
                let a = match (a, self.u[u].plan.and_then(|b| b.think)) { (Some(a), Some(b)) if !self.trial => Some(self.ponder(u, a, b, Rest { more, quick, surge, dashed })), (a, _) => a };
                if let Some(a) = a { act = false; if self.ab(u, a.ab).side != Side::Own { self.u[u].fought = true; } self.use_option(u, a); continue; }
                if self.u[u].bon && dashed == 0.0 && self.u[u].mv > 0 && (sh.bonus_dash || (sh.ki_dash && self.u[u].pools[KI] > 0)) { if !sh.bonus_dash { self.u[u].pools[KI] -= 1; } self.u[u].bon = false; dashed = 0.5; self.u[u].mv += self.speed(u); continue; }
                if sh.ranged || dashed == 2.0 {
                    self.u[u].far = true;                                   // beyond normal range, with disadvantage
                    if let Some(l) = self.best(u, Cost::Action, |_| true).filter(|l| l.t != NONE) { act = false; self.use_option(u, l); self.u[u].far = false; continue; }
                    self.u[u].far = false;
                }
            }
            if b.is_none() && self.u[u].bon && !self.zones.is_empty() && self.steer(u) { self.u[u].bon = false; continue; }
            if quick { if let Some((a, t, p)) = self.quick_hit(u) { quick = false; if self.walk(u, p) && self.on(t) { self.strike(u, t, a, 0, false); } continue; } }
            if !act && surge > 0 && self.u[u].once.surge < surge {
                if self.best(u, Cost::Action, |_| true).map_or(false, |a| a.score > sh.threat * 0.4) { self.u[u].once.surge += 1; surge = 0; act = true; self.say(Ev::Buff, u); continue; }
            }
            if !act && self.u[u].bon && sh.quicken && self.u[u].pools[SORCERY] >= 2 { // Quickened Spell: one levelled spell and one cantrip
                let cast = self.u[u].cast;
                if let Some(a) = self.best(u, Cost::Action, |_| true).filter(|a| self.ab(u, a.ab).spell.map_or(false, |s| if cast { s == 0 } else { s > 0 }) && b.as_ref().map_or(true, |b| a.score > b.score)) {
                    self.u[u].bon = false; self.u[u].pools[SORCERY] -= 2; self.say(Ev::Buff, u); self.use_option(u, a); continue;
                }
            }
            if let Some(b) = b { self.u[u].bon = false; self.use_option(u, b); continue; }
            if !act { break; }
            // Nothing in range: close in, dashing if that is all that is left to do.
            if dashed < 1.0 {
                if self.u[u].mv > 0 && self.approach(u, self.u[u].mv) { dashed = 1.0; continue; }
                if self.solid.is_some() && self.best(u, Cost::Action, |_| true).is_none() && self.batter(u) { act = false; self.u[u].fought = true; continue; }
                dashed = 2.0;                                               // cannot get any closer
                continue;
            }
            let extra = self.speed(u);
            if extra <= 0 { break; }
            act = false;
            if let Some(r) = self.wait_for(u) { self.u[u].readied = Some(r); self.say(Ev::Buff, u); self.u[u].mv = 0; continue; }
            let from = self.u[u].moved;
            self.u[u].mv = extra;
            if self.approach(u, extra) { self.say(Ev::Dash, u); if self.u[u].moved - from >= 2 { self.u[u].rushed = self.tick; } }
            else if !sh.ranged && sh.int > 4 { self.dodge(u); }
            self.u[u].mv = 0;
        }
        if !self.on(u) { return; }
        if !act && self.sh(u).blinks && self.u[u].bon && !self.over() { self.look(u); self.blink(u, false, false, false); }
        if !self.on(u) || self.over() { return; }
        let sh = self.sh(u);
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
        if self.wary(u) || self.zones.iter().any(|&z| self.zone_hits(z, u) && self.zone_on(z, u)) {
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
}
