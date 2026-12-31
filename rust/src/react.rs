//! Attacks, saving throws against abilities, and everything a creature can do when it is not its turn.

use crate::fight::*;
use crate::setup::*;

fn sum(parts: &[(i32, u8)]) -> i32 { parts.iter().map(|p| p.0).sum() }
/// Takes up to `k` off the damage. Both say how much came off.
fn trim(parts: &mut [(i32, u8)], mut k: i32) -> i32 { let mut c = 0; for p in parts { let q = p.0.min(k); p.0 -= q; k -= q; c += q; } c }
fn halve(parts: &mut [(i32, u8)]) -> i32 { let mut c = 0; for p in parts { let h = p.0.div_euclid(2); c += p.0 - h; p.0 = h; } c }
/// Damage dice, the kind of damage, whether they come only once a turn, and who gets the credit when it is somebody else's doing.
type Extra = (Dice, u8, bool, usize);

impl<'a> Fight<'a> {
    /* --- resources --- */
    /// The lowest usable slot, 0 when none is needed, `None` when the ability is not available.
    pub(crate) fn pick_slot(&self, u: usize, k: usize) -> Option<i32> {
        let (ab, v) = (self.ab(u, k), &self.u[u]);
        if ab.on_dash && v.rushed != self.tick { return None; }
        if ab.slot > 0 { return (ab.slot..=9).find(|&l| v.pools[l as usize] > 0); }
        let ok = match ab.limit { Limit::None => true, Limit::Recharge(i, _) => v.used[i] == 0, Limit::Pool(p, n) => v.pools[p] >= n, Limit::Per(g, n) => v.used[g] < n };
        if ok { Some(0) } else { None }
    }
    pub(crate) fn spend(&mut self, u: usize, ab: &Ability, slot: i32) {
        let v = &mut self.u[u];
        if slot > 0 { v.pools[slot as usize] -= 1; return; }
        match ab.limit { Limit::None => {} Limit::Recharge(i, _) => v.used[i] = 1, Limit::Pool(p, n) => v.pools[p] -= n, Limit::Per(g, _) => v.used[g] += 1 }
    }

    /* --- chances --- */
    pub(crate) fn flank_mate(&self, u: usize, t: usize) -> bool { (0..self.u.len()).any(|v| v != u && self.u[v].team == self.u[u].team && self.ud(v, t) <= 5 && self.can_act(v)) }
    /// Above 0 for advantage, below 0 for disadvantage.
    pub(crate) fn edge(&self, u: usize, t: usize, ab: &Ability, d: i32) -> i32 {
        let (mut adv, mut dis, near, watchful) = (false, false, d <= 5, self.sh(t).watchful);
        for s in &self.u[u].st {
            let (c, m) = (s.def.conds, &s.def.m);
            if c & cond::ATTACKS_BADLY != 0 || m.dis_atk { dis = true; }
            if (c & cond::INVISIBLE != 0 && !watchful) || ((m.adv_atk == 2 || (m.adv_atk == 1 && ab.melee)) && !(watchful && s.def.key == HIDDEN)) { adv = true; }
        }
        for s in &self.u[t].st {
            let (c, m) = (s.def.conds, &s.def.m);
            if c & cond::EASY_TO_HIT != 0 || m.adv_against { adv = true; }
            if c & cond::INVISIBLE != 0 || m.dis_against { dis = true; }
            if c & (cond::PRONE | cond::UNCONSCIOUS) != 0 { if near { adv = true; } else { dis = true; } }
        }
        if self.u[t].down && near { adv = true; }
        let (a, b) = (self.sh(u), self.sh(t));
        if a.pack && self.flank_mate(u, t) { adv = true; }
        if a.frenzy != 0 && self.u[t].hp < self.u[t].max && (ab.melee || a.frenzy > 1) { adv = true; }
        if ab.vs_grappled && self.has(t, cond::GRAPPLED) { adv = true; }
        if !ab.melee && !a.close_shot && (0..self.u.len()).any(|v| self.u[v].team != self.u[u].team && self.sh(v).reach > 0 && self.ud(v, u) <= 5 && self.can_act(v)) { dis = true; }
        if ab.long > 0 && d > ab.range { dis = true; }
        if self.m.light == 1 {
            if a.dark < d && a.blind < d { dis = true; }
            if !watchful && b.dark < d && b.blind < d { adv = true; }
        }
        if self.m.light == 2 && a.sunlight { dis = true; }
        if adv && b.elusive && self.can_act(t) { adv = false; }
        adv as i32 - dis as i32
    }
    /// Whose doing it is that an attack has advantage or disadvantage (`edge` says which). The last effect that gives it counts. Comes with that effect's number.
    fn edge_from(&self, u: usize, t: usize, ab: &Ability, d: i32, edge: i32) -> (usize, i32) {
        let (near, mut who, watchful) = (d <= 5, (NONE, 0), self.sh(t).watchful);
        let (us, ts) = (&self.u[u].st, &self.u[t].st);
        if edge > 0 {
            for s in us { if s.def.conds & cond::INVISIBLE != 0 && !watchful { who = (s.src, s.id); } }
            for s in ts { if s.def.conds & cond::EASY_TO_HIT != 0 || (near && s.def.conds & cond::PRONE != 0) { who = (s.src, s.id); } }
            for s in us { if (s.def.m.adv_atk == 2 || (s.def.m.adv_atk == 1 && ab.melee)) && !(watchful && s.def.key == HIDDEN) { who = (s.src, s.id); } }
            for s in ts { if s.def.m.adv_against { who = (s.src, s.id); } }
        } else if edge < 0 {
            for s in us { if s.def.conds & cond::ATTACKS_BADLY != 0 { who = (s.src, s.id); } }
            for s in ts { if s.def.conds & cond::INVISIBLE != 0 || (!near && s.def.conds & (cond::PRONE | cond::UNCONSCIOUS) != 0) { who = (s.src, s.id); } }
            for s in us { if s.def.m.dis_atk { who = (s.src, s.id); } }
            for s in ts { if s.def.m.dis_against { who = (s.src, s.id); } }
        }
        who
    }
    /// Elven Accuracy: a third die when there is advantage, for anything that does not lean on Strength.
    fn keen(&self, u: usize, ab: &Ability) -> bool { self.sh(u).keen_eye && (ab.finesse || ab.spell.is_some()) }
    /// Dice of spells that never roll low: Elemental Adept counts a 1 as 2, Hellfire Caster rolls it again.
    pub(crate) fn low_of(&self, u: usize, ab: &Ability, ty: u8) -> i32 { let s = self.sh(u); if ab.spell.is_none() { 0 } else if s.pierce >> ty & 1 == 1 { 2 } else if s.hellfire && ty == FIRE { -1 } else { 0 } }
    pub(crate) fn hit_chance(&self, u: usize, t: usize, ab: &Ability, d: i32, cov: u8) -> f64 {
        let mut b = self.mod_sum(u, |m| m.atk) as f64;
        for s in &self.u[u].st { if !s.def.once { if let Some(q) = s.def.m.atk_dice { b += q.avg(); } } }
        let p = clamp((21.0 - ((self.ac(t) + if cov == 3 && !ab.no_cover { 2 } else { 0 } - ab.attack.unwrap_or(0)) as f64 - b)) / 20.0, 0.05, 0.95);
        odds(p, self.edge(u, t, ab, d), self.keen(u, ab))
    }
    /// Extra dice that ride on a weapon hit.
    pub(crate) fn extra_dice(&self, u: usize, t: usize, ab: &Ability, edge: i32) -> Vec<Extra> {
        let mut x = vec![];
        if !ab.weapon { return x; }
        let (s, base, fresh) = (self.sh(u), ab.dmg.first().map_or(BLUDGEONING, |d| d.1), self.u[u].once_tag != self.tick);
        if edge > 0 { if let Some((q, ty)) = ab.adv_dmg { x.push((q, ty, false, NONE)); } }
        if let Some(q) = s.sneak { if ab.finesse && fresh && edge >= 0 && (edge > 0 || self.flank_mate(u, t)) { x.push((q, base, true, NONE)); } }
        if let Some(q) = s.martial { if fresh && self.flank_mate(u, t) { x.push((q, base, true, NONE)); } }
        if let Some((q, ty)) = s.divine_strike { if fresh { x.push((q, ty, true, NONE)); } }
        if let Some(q) = s.improved_smite { if ab.melee { x.push((q, RADIANT, false, NONE)); } }
        if let Some(q) = s.hit_die { if fresh && (!s.hurt_only || self.u[t].hp < self.u[t].max) { x.push((q, base, true, NONE)); } }
        for s in &self.u[u].st { if let Some(q) = s.def.m.dmg { if !s.def.m.melee_only || ab.melee { x.push((q, if s.def.m.dmg_type == 99 { base } else { s.def.m.dmg_type }, false, s.src)); } } }
        for s in &self.u[t].st { if let Some(q) = s.def.m.mark { if s.src == u { x.push((q, base, false, NONE)); } } }
        x
    }

    /* --- reactions: one a round --- */
    pub(crate) fn can_react(&self, v: usize) -> bool { self.u[v].react > 0 && self.can_act(v) && !self.mod_any(v, |m| m.no_react) }
    fn reactors(&self, team: usize, w: When, not: usize) -> Vec<usize> { (0..self.u.len()).filter(|&v| v != not && self.u[v].team == team && !self.sh(v).rx(w).is_empty() && self.can_react(v)).collect() }
    /// The first reaction of this kind that `v` can use right now.
    pub(crate) fn ready(&self, v: usize, w: When) -> Option<usize> { let l = self.sh(v).rx(w); if l.is_empty() || !self.can_react(v) { None } else { l.iter().copied().find(|&a| self.pick_slot(v, a).is_some()) } }
    fn took(&mut self, v: usize, a: usize, slot: i32, t: usize) { self.spend(v, self.ab(v, a), slot); self.u[v].react -= 1; self.say_to(Ev::Cast, v, t); }

    /// Turning a hit into a miss: the target first, then allies who can put the attacker off. Returns how much harder the target got to hit.
    fn react_shield(&mut self, t: usize, total: i32, ab: &Ability, u: usize) -> i32 {
        let mut who = if !self.sh(t).rx(When::Hit).is_empty() && self.can_react(t) { vec![t] } else { vec![] };
        who.extend(self.reactors(self.u[t].team, When::Hit, t));
        for v in who {
            let gap = total - self.ac(t);
            let pick = self.sh(v).rx(When::Hit).iter().copied().find_map(|k| {
                let (a, slot) = (self.ab(v, k), self.pick_slot(v, k)?);
                let ok = match a.special {
                    Special::Cut => (gap as f64) < a.die.map_or(0.0, |q| q.avg()) * 2.0 - 1.0 && (v == t || (a.range > 0 && self.ud(v, u) <= a.range && self.sees(v, u) != 1)),
                    Special::Parry => a.bonus > gap && (v == t || (a.ally && self.ud(v, t) <= a.range)) && if a.far_only { !ab.melee } else { ab.melee || a.any },
                    Special::Shield => v == t && gap < 5,
                    _ => false,
                };
                if ok { Some((k, slot)) } else { None }
            });
            let Some((k, slot)) = pick else { continue };
            let a = self.ab(v, k);
            self.spend(v, a, if a.special == Special::Cut { 0 } else { slot });
            self.u[v].react -= 1;
            return match a.special {
                Special::Shield => { self.add_status(v, v, &self.m.common.shield, 0, None, 0, false); self.say(Ev::Cast, v); 5 }
                Special::Parry => { self.say(Ev::Cast, v); if a.counter && v == t { self.u[t].counter = true; } a.bonus }
                _ => { let x = a.die.map_or(0, |q| self.r.roll(q, false)); self.say(Ev::Cast, v); x }
            };
        }
        0
    }
    /// Making an attacker roll again: a halfling's second chance, or a lucky target's luck. Returns the die that now counts.
    fn unlucky(&mut self, u: usize, t: usize, ab: &Ability, die: i32, crit: bool) -> i32 {
        if !(crit || ab.avg >= 9.0 || ab.avg >= self.u[t].hp as f64) { return die; }
        if self.can_react(t) {
            if let Some(k) = self.sh(t).rx(When::Hit).iter().copied().find(|&k| self.ab(t, k).special == Special::Reroll && self.pick_slot(t, k).is_some()) {
                self.spend(t, self.ab(t, k), 0);
                self.u[t].react -= 1;
                return self.d20(u);
            }
        }
        if self.sh(t).charmed && self.second(t) { return die.min(self.d20(u)); }
        die
    }
    /// Pulling somebody else into the way of an attack. Returns who gets it.
    fn redirect(&mut self, u: usize, t: usize, ab: &Ability) -> usize {
        let Some(k) = self.ready(t, When::Swap) else { return t };
        let bound = |me: &Self, v: usize| me.u[v].st.iter().any(|s| s.def.bound);
        if bound(self, t) || self.ud(u, t) > self.range_of(u, ab) { return t; }
        let r = match self.ab(t, k).range { 0 => 5, r => r };
        let mut near: Vec<usize> = (0..self.u.len()).filter(|&v| v != t && v != u && self.u[v].team == self.u[t].team && self.on(v) && self.u[v].n == self.u[t].n && self.ud(v, t) <= r && !bound(self, v)).collect();
        near.sort_by(|&x, &y| self.sh(x).threat.partial_cmp(&self.sh(y).threat).unwrap().then(self.u[x].hp.cmp(&self.u[y].hp)));
        let Some(&v) = near.first() else { return t };
        if self.sh(v).threat * self.u[v].max as f64 > self.sh(t).threat * self.u[t].max as f64 { return t; }
        self.took(t, k, 0, v);
        let (a, b) = ((self.u[t].x, self.u[t].y), (self.u[v].x, self.u[v].y));
        self.u[t].x = b.0; self.u[t].y = b.1; self.u[v].x = a.0; self.u[v].y = a.1;
        self.look_key.clear();
        self.say(Ev::Blink, t);
        v
    }
    /// A shield held in front of a friend, or a trick that startles the attacker: the attack has disadvantage. Returns who did it.
    fn warded(&mut self, u: usize, t: usize, ab: &Ability, edge: i32) -> Option<usize> {
        if edge < 0 { return None; }
        for v in self.reactors(self.u[t].team, When::Ward, NONE) {
            let Some(k) = self.ready(v, When::Ward) else { continue };
            let a = self.ab(v, k);
            if if v == t { !a.own || (a.near > 0 && self.ud(t, u) > a.near) } else { a.only || self.ud(v, t) > a.range } { continue; }
            if (a.far_only && ab.melee) || self.sees(v, u) == 1 || ab.avg < 3.0 { continue; }
            self.took(v, k, 0, t);
            if let Some(s) = a.save { if self.save(u, s.stat, s.dc, SaveBy::default()) { self.say(Ev::Save, u); continue; } }
            return Some(v);
        }
        None
    }
    /// Making a hit hurt less: the target's own tricks, then an ally stepping in.
    fn soak(&mut self, u: usize, t: usize, ab: &Ability, parts: &mut Vec<(i32, u8)>) {
        #[derive(Clone, Copy)]
        enum How { Deflect(Dice), Uncanny, Stone(Dice), Trick(usize) }
        let sh = self.sh(t);
        let (mut deflect, mut uncanny, mut stone, mut tricks) = (false, false, false, vec![]);
        while self.u[t].react > 0 && self.can_act(t) {
            let all = sum(parts);
            if all <= 0 { return; }
            let mut how = None;
            if let Some(q) = sh.deflect { if !ab.melee && ab.weapon && !deflect { how = Some(How::Deflect(q)); } }
            if how.is_none() && sh.uncanny && !uncanny { how = Some(How::Uncanny); }
            if how.is_none() { if let Some((q, n)) = sh.stone { if !stone && self.u[t].once.stone < n && all >= 8 { how = Some(How::Stone(q)); } } }
            if how.is_none() && self.can_react(t) {
                how = sh.rx(When::Soak).iter().copied().find(|&k| {
                    let a = self.ab(t, k);
                    let little = (all as f64) < if a.halves { 8.0 } else { 5f64.max(a.die.map_or(0.0, |q| q.avg()) * 0.6) } && all < self.u[t].hp;
                    !tricks.contains(&k) && !(a.melee && !ab.melee) && !little && self.pick_slot(t, k).is_some()
                }).map(How::Trick);
            }
            let Some(how) = how else { break };
            self.u[t].react -= 1;
            let c = match how {
                How::Deflect(q) => { deflect = true; let n = self.r.roll(q, false); let c = trim(parts, n); self.say(Ev::Cast, t); c }
                How::Uncanny => { uncanny = true; halve(parts) }
                How::Stone(q) => { stone = true; self.u[t].once.stone += 1; let n = self.r.roll(q, false); trim(parts, n) }
                How::Trick(k) => {
                    tricks.push(k);
                    let a = self.ab(t, k);
                    self.spend(t, a, 0);
                    let c = if a.halves { halve(parts) } else if let Some(q) = a.die { let n = self.r.roll(q, false); trim(parts, n) } else { 0 };
                    self.say(Ev::Cast, t);
                    c
                }
            };
            self.s[t].prevented += c.min(self.u[t].hp) as f64;
        }
        for v in self.reactors(self.u[t].team, When::Guard, t) {
            let Some(k) = self.ready(v, When::Guard) else { continue };
            let (a, all, hp) = (self.ab(v, k), sum(parts), self.u[t].hp);
            if all <= 0 || self.ud(v, t) > a.range || self.u[t].down || (a.dire && all < hp) { continue; }
            if !if a.dire { self.sh(v).threat <= sh.threat } else { all as f64 >= 8f64.min(4f64.max(hp as f64 * 0.3)) && !(a.take && self.u[v].hp < all) } { continue; }
            if a.take {
                let (mut share, mut c) = (vec![], 0);
                for p in parts.iter_mut() { let h = if a.dire { 0 } else { p.0.div_euclid(2) }; share.push((p.0 - h, p.1)); c += p.0 - h; p.0 = h; }
                self.took(v, k, 0, t);
                self.s[v].prevented += c.min(hp) as f64;
                self.hurt(u, v, &share, magic(ab.key));
            } else {
                let n = if a.halves { (all + 1).div_euclid(2) } else { a.die.map_or(0, |q| self.r.roll(q, false)) };
                let c = trim(parts, n);
                self.took(v, k, 0, t);
                self.s[v].prevented += c.min(hp) as f64;
            }
        }
    }
    /// Bracing against fire, cold and the like. `None` when it does not.
    pub(crate) fn braced(&mut self, t: usize, parts: &[(i32, u8)]) -> Option<Vec<(i32, u8)>> {
        let k = self.ready(t, When::Brace)?;
        let types = self.ab(t, k).types;
        let x: f64 = parts.iter().filter(|p| types >> p.1 & 1 == 1).fold(0.0, |s, p| s + p.0 as f64 * self.factor(t, p.1, true, true));
        if x < 1.0 || self.u[t].down || !(x >= 8.0 || x >= self.u[t].hp as f64) { return None; }
        self.took(t, k, 0, NONE);
        self.s[t].prevented += self.u[t].hp.min((x / 2.0).ceil() as i32) as f64;
        Some(parts.iter().map(|&(n, ty)| (if types >> ty & 1 == 1 { n.div_euclid(2) } else { n }, ty)).collect())
    }
    /// Hitting back once hurt, getting away, or an ally making the attacker pay.
    fn answer(&mut self, u: usize, t: usize, near: bool) {
        if self.u[t].spite { // refusing to fall, and striking back for it
            self.u[t].spite = false;
            if self.on(t) && self.on(u) && self.can_react(t) {
                let (sh, d) = (self.sh(t), self.ud(t, u));
                if let Some(w) = sh.abilities.iter().find(|a| a.weapon && a.attack.is_some() && !a.multi && !a.item && !a.passive && d <= a.range) { self.u[t].react -= 1; self.strike(t, u, w, 0, true); }
            }
        }
        if self.on(t) && self.can_react(t) {
            let (sh, d) = (self.sh(t), self.ud(u, t));
            let back = self.on(u) && sh.retaliation && near && d <= 5 && sh.oa().is_some();
            let mut pick = None;
            if !back && self.on(u) {
                pick = sh.rx(When::Rebuke).iter().copied().find_map(|k| { let a = self.ab(t, k); let s = self.pick_slot(t, k)?; if d <= a.range && !(a.melee && !near) && self.sees(t, u) != 1 { Some((k, s)) } else { None } });
            }
            if !back && pick.is_none() {
                pick = sh.rx(When::Slip).iter().copied().find_map(|k| {
                    let (s, away) = (self.pick_slot(t, k)?, self.ab(t, k).teleport > 0);
                    if (away || !self.has(t, cond::INVISIBLE)) && ((self.u[t].hp as f64) < self.u[t].max as f64 * if away { 0.5 } else { 0.75 } || (sh.soft && near)) { Some((k, s)) } else { None }
                });
            }
            if back { self.u[t].react -= 1; self.say(Ev::Buff, t); self.strike(t, u, self.ab(t, sh.oas[0]), 0, false); }
            else if let Some((k, slot)) = pick {
                let a = self.ab(t, k);
                if a.teleport > 0 { self.flit(t, k); }
                else if a.special == Special::Fade { self.took(t, k, 0, NONE); if let Some(s) = &a.status { self.add_status(t, t, s, 0, None, 0, false); } }
                else {
                    let up = if slot > a.slot { slot - a.slot } else { 0 };
                    self.took(t, k, slot, u);
                    let rolled = self.roll_all(t, a, up);
                    if a.attack.is_some() { self.strike(t, u, a, 0, true); } else { self.resolve_save(t, u, a, &rolled, 0, None, 0); }
                }
            }
        }
        if !self.on(u) { return; }
        for v in self.reactors(self.u[t].team, When::Avenge, t) {
            if !self.on(u) { break; }
            let (Some(k), Some(w)) = (self.ready(v, When::Avenge), self.sh(v).oa()) else { continue };
            if self.ud(v, u) > self.sh(v).reach || self.sees(v, u) == 1 { continue; }
            self.took(v, k, 0, u);
            self.strike(v, u, self.ab(v, w), 0, true);
        }
    }
    /// An ability's damage, rolled one part after another; a bigger slot adds to the first part.
    pub(crate) fn roll_all(&mut self, u: usize, a: &Ability, up: i32) -> Vec<(i32, u8)> {
        a.dmg.iter().enumerate().map(|(i, &(q, ty))| { let low = self.low_of(u, a, ty); let mut n = self.r.roll_low(q, false, low); if i == 0 && up > 0 { if let Some(e) = a.up_dmg { n += self.r.rolls(e, up, low); } } (n, ty) }).collect()
    }
    /// The same for a spell cast on its own turn, where the bigger slot's dice come after all the others.
    pub(crate) fn roll_cast(&mut self, u: usize, a: &Ability, up: i32) -> Vec<(i32, u8)> {
        let mut v = self.roll_all(u, a, 0);
        if let (true, Some(e), Some(p)) = (up > 0, a.up_dmg, v.first_mut()) { let low = self.low_of(u, a, p.1); p.0 += self.r.rolls(e, up, low); }
        v
    }
    /// Slips out of anything that holds on.
    pub(crate) fn slip_free(&mut self, u: usize) { self.remove_where(u, |_, s| s.def.bound || s.def.conds & cond::GRAPPLED != 0); }
    /// Appear on the square within range that is farthest from every enemy.
    fn flit(&mut self, t: usize, k: usize) {
        let (f, r, n) = (self.foes(t), (self.ab(t, k).teleport + 4) / 5, self.u[t].n);
        let (tx, ty) = (self.u[t].x, self.u[t].y);
        let (mut b, mut bs) = (None, -1);
        for y in 0.max(ty - r)..=(self.h - n).min(ty + r) { for x in 0.max(tx - r)..=(self.w - n).min(tx + r) {
            if !self.fits(t, x, y) || !self.free(t, x, y) || self.see_unit(x, y, n, t) == 1 { continue; }
            let s = f.iter().fold(60, |m, &e| m.min(self.from(x, y, n, e)));
            if s > bs { bs = s; b = Some((x, y)); }
        } }
        let Some((x, y)) = b else { return };
        self.took(t, k, 0, NONE);
        self.u[t].x = x; self.u[t].y = y;
        self.look_key.clear();
        self.slip_free(t);
        self.say(Ev::Blink, t);
        self.enter(t);
    }
    /// Making the most of an enemy's miss.
    fn riposte(&mut self, u: usize, t: usize, d: i32) {
        let (Some(k), Some(w)) = (self.ready(t, When::Missed), self.sh(t).oa()) else { return };
        if !self.on(u) || d > self.sh(t).reach { return; }
        self.took(t, k, 0, u);
        let a = self.ab(t, k);
        if a.save.is_some() { self.resolve_save(t, u, a, &[], 0, None, 0); } else { self.strike(t, u, self.ab(t, w), 0, true); }
    }
    /// Somebody casts a spell next to a creature trained to punish it.
    pub(crate) fn punish(&mut self, u: usize) {
        for e in 0..self.u.len() {
            if self.u[e].team == self.u[u].team || self.sh(e).rx(When::Breaker).is_empty() || !self.on(u) || !self.can_react(e) { continue; }
            let Some(w) = self.sh(e).oa() else { continue };
            if self.ud(e, u) > self.sh(e).reach || self.sees(e, u) == 1 { continue; }
            let Some(k) = self.ready(e, When::Breaker) else { continue };
            self.took(e, k, 0, u);
            self.strike(e, u, self.ab(e, w), 0, true);
        }
    }
    /// Stopping a spell as it is cast.
    pub(crate) fn counter(&mut self, u: usize, ab: &Ability, slot: i32) -> bool {
        if ab.spell.map_or(true, |s| s < 1) || ab.innate { return false; }
        for e in 0..self.u.len() {
            if self.u[e].team == self.u[u].team || !self.can_react(e) { continue; }
            let Some(k) = self.sh(e).abilities.iter().position(|a| a.special == Special::Counterspell) else { continue };
            if slot < 2 || self.ud(e, u) > 60 || self.sees(e, u) == 1 || (self.has(e, cond::BLINDED) && self.sh(e).blind == 0) { continue; }
            let Some(sl) = self.pick_slot(e, k) else { continue };
            self.u[e].react -= 1;
            self.spend(e, self.ab(e, k), sl);
            let ok = sl >= slot || self.r.die(20) + self.ab(e, k).modifier >= 10 + slot;
            self.say(Ev::Cast, e);
            if ok { self.s[e].prevented += ab.avg.max(6.0); return true; }
        }
        false
    }

    /* --- attacks --- */
    /// One attack. `up`: slots above the lowest, for spells. `rx`: made outside the usual run of a turn. True when it hits.
    pub(crate) fn strike(&mut self, u: usize, t: usize, ab: &'a Ability, up: i32, rx: bool) -> bool {
        let t = if !rx && !self.sh(t).rx(When::Swap).is_empty() { self.redirect(u, t, ab) } else { t };
        let (s, ts, tick) = (self.sh(u), self.sh(t), self.tick);
        let (d, cov) = (self.ud(u, t), self.sees(u, t));
        let mut e = self.edge(u, t, ab, d);
        // Who gets the credit if the advantage or disadvantage makes the difference.
        let (mut lift, mut drag) = if self.trial || e == 0 { ((NONE, 0), NONE) } else { let w = self.edge_from(u, t, ab, d, e); if e > 0 { (w, NONE) } else { ((NONE, 0), w.0) } };
        if let Some(v) = self.warded(u, t, ab, e) { e -= 1; lift = (NONE, 0); drag = if e < 0 { v } else { NONE }; }
        let hidden = self.m.common.hidden.key;
        let unseen = self.u[u].st.iter().position(|s| s.def.key == hidden).map(|i| self.u[u].st.remove(i)); // attacking gives it away
        self.reveal(u);
        let (r1, r2) = (self.d20(u), self.d20(u));
        let keen = e > 0 && self.keen(u, ab);
        let r3 = if keen { self.d20(u) } else { 0 };
        let mut die = if e > 0 { r1.max(r2).max(r3) } else if e < 0 { r1.min(r2) } else { r1 };
        self.u[t].st.retain(|s| !(s.def.once && s.def.m.adv_against));
        self.u[u].st.retain(|s| !(s.def.once && (s.def.m.dis_atk || (s.def.m.adv_atk != 0 && s.def.m.dmg.is_none()))));
        let mut b = ab.attack.unwrap_or(0) + self.mod_sum(u, |m| m.atk);
        let ac = self.ac(t) + if cov == 3 && !ab.no_cover { 2 } else { 0 } + if ts.multi_defense && self.u[t].hit_by == (u, tick) { 4 } else { 0 };
        let mut helper = NONE;
        for i in 0..self.u[u].st.len() { let d = self.u[u].st[i].def; if let (Some(q), false) = (d.m.atk_dice, d.once) { let x = self.r.roll(q, false); if x > 0 && die + b < ac && die + b + x >= ac { helper = self.u[u].st[i].src; } b += x; } }
        if let Some(i) = self.u[t].st.iter().position(|s| s.images > 0) { // Mirror Image: the blow may land on a copy
            let n = self.u[t].st[i].images;
            if s.blind == 0 && !self.has(u, cond::BLINDED) && self.r.die(20) >= [11, 8, 6][n as usize - 1] {
                if die == 20 || (die != 1 && die + b >= 10 + ts.dex_mod) { self.u[t].st[i].images -= 1; }
                self.say_to(Ev::Miss, u, t);
                if self.u[t].st[i].images == 0 { let id = self.u[t].st[i].id; self.remove(t, id); }
                return false;
            }
        }
        let mut heavy = 0; // trading accuracy for weight, when the numbers favour it
        if ab.weapon && ab.rider.as_ref().map_or(true, |r| r.save.is_none() && !r.has_dmg) && if ab.melee { s.heavy_swing && !ab.finesse } else { s.long_shot } {
            let p = clamp((21 + b - ac) as f64 / 20.0, 0.05, 0.95);
            let q = clamp(p - 0.25, 0.05, 0.95);
            // Everything a miss would waste counts, and nothing past the last hit point.
            let w = self.extra_dice(u, t, ab, e).iter().fold(ab.avg, |n, x| n + x.0.avg());
            let left = (self.u[t].hp + self.u[t].temp) as f64;
            if odds(q, e, keen) * left.min(w + 10.0) > odds(p, e, keen) * left.min(w) { heavy = 10; b -= 5; }
        }
        let from = if ab.weapon && s.crit_range > 0 { s.crit_range } else { 20 };
        let mut total = die + b;
        let mut crit = die >= from;
        let mut hit = crit || (die != 1 && total >= ac);
        // Foe Slayer: on the attack if that turns a miss into a hit, otherwise on the damage.
        let mut slay = match s.foe_slayer { Some((n, kinds)) if u == self.cur && !rx && ab.attack.is_some() && self.u[u].slay != tick && kinds >> ts.kind & 1 == 1 => n, _ => 0 };
        if slay != 0 && !hit && die != 1 && total + slay >= ac { self.u[u].slay = tick; total += slay; slay = 0; hit = true; self.say(Ev::Buff, u); }
        let insp = if !hit && die != 1 { self.u[u].st.iter().find(|s| s.def.once && s.def.m.atk_dice.map_or(false, |q| !q.negative() && total as f64 + q.avg() * 2.0 - 1.0 >= ac as f64)).map(|s| (s.id, s.def.m.atk_dice.unwrap(), s.src)) } else { None };
        if !hit && s.stroke_of_luck && !self.u[u].once.luck { self.u[u].once.luck = true; hit = true; self.say(Ev::Buff, u); }
        if !hit && s.prowess && ab.weapon && self.u[u].prowess != tick { self.u[u].prowess = tick; hit = true; self.say(Ev::Buff, u); }
        if !hit && insp.is_none() && ab.avg >= 4.0 && self.second(u) { let x = self.d20(u); self.say(Ev::Buff, u); die = x; crit = x >= from; total = x + b; hit = crit || (x != 1 && total >= ac); }
        if let Some((id, q, src)) = insp { total += self.r.roll(q, false); self.remove(u, id); if total >= ac { hit = true; helper = src; } }
        if hit && !crit && ab.attack.is_some() { let n = self.react_shield(t, total, ab, u); if n != 0 && total < ac + n { hit = false; self.s[t].prevented += ab.avg; } }
        if hit && ab.attack.is_some() && (ts.charmed || !ts.rx(When::Hit).is_empty()) {
            let x = self.unlucky(u, t, ab, die, crit);
            if x != die { total += x - die; die = x; crit = x >= from; hit = crit || (x != 1 && total >= ac); if !hit { self.s[t].prevented += ab.avg; } }
        }
        if s.mobile && ab.melee && u == self.cur { self.u[t].brushed = (u, tick); }
        if hit && !crit && d <= 5 && (self.has(t, cond::MELEE_CRIT) || self.u[t].down) { crit = true; }
        self.s[u].used(ab.key);
        if !hit {
            if let (Some(q), true) = (unseen, s.skulker && !ab.melee && self.on(u)) { self.u[u].st.push(q); }
            let wall = self.u[t].st.iter().find(|s| s.def.m.ac > 0).map(|s| (s.src, s.def.m.ac));
            match wall { Some((v, n)) if total >= ac - n && die != 1 => self.s[v].prevented += ab.avg, _ => if drag != NONE && drag != u && r1.max(r2) + b >= ac { self.s[drag].prevented += ab.avg; } }
            self.say_to(Ev::Miss, u, t);
            if self.u[t].counter { self.u[t].counter = false; if let Some(w) = ts.oa() { if self.on(u) && d <= ts.reach { self.strike(t, u, self.ab(t, w), 0, true); } } }
            if !self.sh(t).rx(When::Missed).is_empty() && ab.melee { self.riposte(u, t, d); }
            return false;
        }
        if ts.no_crit { crit = false; }
        if crit { self.s[u].crits += 1; }
        self.u[t].hit_by = (u, tick);
        self.say_to(Ev::Hit, u, t);
        let extras = self.extra_dice(u, t, ab, e);
        let mut parts: Vec<(i32, u8)> = Vec::with_capacity(8);
        for (i, &(q, ty)) in ab.dmg.iter().enumerate() {
            let low = if ab.melee && ab.weapon && s.great_weapon { 3 } else { self.low_of(u, ab, ty) };
            let (sharp, faces) = (s.piercer && ab.weapon && i == 0 && ty == PIERCING, if q.n == 0 { 4 } else { q.faces });
            let mut n = if sharp && self.u[u].pierced != tick { self.u[u].pierced = tick; self.r.roll_best(q, crit, low) } else { self.r.roll_low(q, crit, low) };
            if sharp && crit { n += self.r.die(faces); }
            if i == 0 { if let Some(e) = ab.up_dmg { for _ in 0..up { n += self.r.roll_low(e, crit, low); } } }
            parts.push((n, ty));
        }
        if let (Some(&(q, _)), true) = (ab.dmg.first(), ab.weapon) {
            if s.orc_fury && !self.u[u].once.orc_fury { self.u[u].once.orc_fury = true; parts[0].0 += self.r.die(if q.n == 0 { 4 } else { q.faces }); }
            if s.savage && self.u[u].savage != tick { self.u[u].savage = tick; let n = self.r.roll(q, crit); parts[0].0 = parts[0].0.max(n); }
            parts[0].0 += heavy;
            if crit && ab.melee && s.brutal > 0 { parts[0].0 += self.r.roll(Dice { n: s.brutal, faces: if q.n == 0 { 4 } else { q.faces }, flat: 0 }, false); }
        }
        if slay != 0 { if let Some(p) = parts.first_mut() { self.u[u].slay = tick; p.0 += slay; } }
        if ab.half_at && self.u[u].hp * 2 <= self.u[u].max { if let Some(p) = parts.first_mut() { p.0 = p.0.div_euclid(2); } }
        for (q, ty, once, src) in extras { let n = self.r.roll(q, crit); parts.push((n, ty)); if src != NONE && src != u { self.s[src].assist += n as f64; } if once { self.u[u].once_tag = tick; } }
        if let (Some((q, ty)), true) = (ab.crit_dmg, crit && !ts.undead && !ts.construct) { parts.push((self.r.roll(q, crit), ty)); }
        if s.smite && ab.weapon && ab.melee && self.u[t].hp > 8 {
            if let Some(l) = (1..=5).rev().find(|&l| self.u[u].pools[l] > 0) {
                self.u[u].pools[l] -= 1;
                let n = 5.min(l as i32 + 1) + (ts.undead || ts.fiend) as i32;
                parts.push((self.r.roll(Dice { n, faces: 8, flat: 0 }, crit), RADIANT));
                self.say(Ev::Cast, u);
            }
        }
        if let Some((q, dc)) = ab.charge {
            if self.u[u].moved >= 2 && self.u[u].once_tag != tick {
                self.u[u].once_tag = tick;
                parts.push((self.r.roll(q, crit), ab.dmg.first().map_or(BLUDGEONING, |d| d.1)));
                if !self.save(t, STR, dc, SaveBy::default()) { self.add_status(u, t, &self.m.common.prone, 0, None, 0, false); }
            }
        }
        // Knocking somebody down again makes it the attacker's doing.
        let lift = self.u[t].st.iter().chain(&self.u[u].st).find(|s| s.id == lift.1).map_or(lift.0, |s| s.src);
        if ts.plate > 0 && ab.weapon && !ab.magical { if let Some(p) = parts.iter_mut().find(|p| 1u32 << p.1 & PIERCING_SLASHING_BLUDGEONING != 0) { p.0 = 0.max(p.0 - ts.plate); } }
        self.soak(u, t, ab, &mut parts);
        let dealt = self.hurt(u, t, &parts, Blow { magical: ab.magic(), weapon: ab.weapon || ab.spell.is_none(), crit, raw: false, name: ab.key as u32, darts: 0 });
        if helper != NONE && helper != u { self.s[helper].assist += dealt as f64; }
        else if lift != NONE && lift != u && self.u[lift].team == self.u[u].team && r1.min(r2) != 20 && r1 + b < ac { self.s[lift].assist += dealt as f64; }
        let ts = self.sh(t);                                                // it may have been beaten out of its shape
        if ab.lifesteal > 0.0 && dealt != 0 { self.heal(u, u, (dealt as f64 * ab.lifesteal).floor() as i32); }
        if let Some((q, ty)) = ts.retaliate { if d <= 5 && ab.melee && self.on(u) { let n = self.r.roll(q, false); self.hurt(t, u, &[(n, ty)], Blow { name: TOUCHING, ..MAGIC }); } }
        if ab.melee && d <= 5 && self.on(u) { if let Some((q, ty)) = self.u[t].st.iter().find_map(|s| s.def.m.scorch) { let n = self.r.roll(q, false); self.hurt(t, u, &[(n, ty)], Blow { name: TOUCHING, ..MAGIC }); } }
        if ab.corrode && ts.metal && self.ac(t) > 10 && !self.u[t].dead { self.u[t].ac_loss += 1; self.say(Ev::Cond, t); }
        if !self.u[t].dead {
            if let Some(r) = &ab.rider { self.ride(u, t, r, ab.key); }
        }
        if let (true, Some(q)) = (crit && self.on(t), &ab.crit_status) { self.add_status(u, t, q, 0, None, 0, false); }
        if s.crusher && ab.weapon && u == self.cur && self.on(t) && ab.dmg.first().map_or(false, |q| q.1 == BLUDGEONING) && self.u[u].crushed != tick { self.u[u].crushed = tick; self.u[u].crush = Some(t); }
        if !self.u[t].dead && ab.rider.is_none() {
            if let Some(st) = &ab.status { if !self.u[t].down { let c = if ab.conc { self.u[u].conc.map_or(0, |c| c.0) } else { 0 }; self.add_status(u, t, st, c, None, 0, ab.magic()); } }
        }
        self.answer(u, t, ab.melee || d <= 5);
        if s.cleave && (crit || !self.on(t)) && ab.melee && u == self.cur && self.u[u].bon && self.on(u) && !rx {
            let n = self.foes(u).into_iter().filter(|&f| self.ud(u, f) <= ab.range && self.sees(u, f) != 1).min_by_key(|&f| self.u[f].hp);
            if let Some(n) = n { self.u[u].bon = false; self.say(Ev::Buff, u); self.strike(u, n, ab, 0, true); }
        }
        if !self.on(u) { return true; }
        if let Some((k, q)) = self.sh(u).hurl { // Hurl Through Hell: any hit will do
            if !self.u[u].once.hurl && self.on(t) && self.u[t].hp > 20 && !self.sh(t).fiend {
                self.u[u].once.hurl = true;
                self.s[u].used(k);
                self.say(Ev::Cast, u);
                let n = self.r.roll(q, false);
                self.hurt(u, t, &[(n, PSYCHIC)], Blow { name: k as u32, ..MAGIC });
                if self.on(t) { self.add_status(u, t, &self.m.common.hurled, 0, None, 0, false); }
                if !self.on(u) { return true; }
            }
        }
        let (s, ts) = (self.sh(u), self.sh(t));
        if s.stun_strike > 0 && ab.melee && ab.weapon && self.on(t) && self.u[u].pools[KI] > 0 && !self.has(t, cond::NO_ACT) && self.u[u].stun_tag != tick && ts.threat > 6.0 {
            self.u[u].pools[KI] -= 1;
            self.u[u].stun_tag = tick;
            if !self.save(t, CON, s.stun_strike, SaveBy { severe: true, conds: cond::STUNNED, ..SaveBy::default() }) && self.add_status(u, t, &self.m.common.stunned, 0, None, 0, false) { self.say(Ev::Cond, t); }
        }
        true
    }
    /// What an attack does on top of its damage.
    pub(crate) fn ride(&mut self, u: usize, t: usize, r: &'a Rider, key: u16) {
        let conds = r.status.as_ref().map_or(0, |s| s.conds);
        if let Some(st) = &r.status { if self.u[t].down || (!r.has_dmg && self.immune(t, st, Some(u))) { return; } }
        let ok = match r.save { Some(s) => self.save(t, s.stat, s.dc, SaveBy { severe: conds & cond::NO_ACT != 0, conds, ..SaveBy::default() }), None => false };
        if r.has_dmg && (!ok || r.half) {
            let parts: Vec<(i32, u8)> = r.dmg.iter().map(|&(q, ty)| ((self.r.roll(q, false) as f64 * if ok { 0.5 } else { 1.0 }).floor() as i32, ty)).collect();
            self.hurt(u, t, &parts, magic(key));
        }
        if let Some(st) = &r.status { if !ok && self.on(t) && self.add_status(u, t, st, 0, r.save.map(|s| s.stat), r.save.map_or(0, |s| s.dc), false) { self.say(Ev::Cond, t); } }
    }
    /// Pushed straight away, until something is in the way.
    pub(crate) fn shove(&mut self, u: usize, t: usize, squares: i32) {
        let ((x0, y0, n), (ux, uy, un)) = (self.body(t), self.body(u));
        let (dx, dy) = (x0 as f64 + (n - 1) as f64 / 2.0 - ux as f64 - (un - 1) as f64 / 2.0, y0 as f64 + (n - 1) as f64 / 2.0 - uy as f64 - (un - 1) as f64 / 2.0);
        let l = dx.abs().max(dy.abs());
        if l == 0.0 { return; }
        for i in 1..=squares {
            let (x, y) = (round(x0 as f64 + dx / l * i as f64), round(y0 as f64 + dy / l * i as f64));
            if !self.fits(t, x, y) || !self.free(t, x, y) { break; }
            self.u[t].x = x; self.u[t].y = y;
        }
        if self.u[t].x != x0 || self.u[t].y != y0 { self.say(Ev::Move, t); self.enter(t); }
    }
    /// An ability that calls for a saving throw, or that simply works. The damage has been rolled already.
    /// `from` is where it comes from, for cover: the caster (None), or the point an area spreads from.
    pub(crate) fn resolve_save(&mut self, u: usize, t: usize, ab: &'a Ability, rolled: &[(i32, u8)], conc: i32, from: Option<(i32, i32, i32)>, darts: i32) {
        let (base, conds) = (sum(rolled), ab.conds());
        if let Some(st) = &ab.status { if !ab.has_dmg && self.immune(t, st, Some(u)) { self.say_to(Ev::Miss, u, t); return; } }
        let mut ok = false;
        if let Some(s) = ab.save {
            let v = &self.u[t];
            let severe = conds & cond::NO_ACT != 0 || ab.status.as_ref().map_or(false, |s| s.m.one_attack) || base as f64 > v.max as f64 * 0.25 || (base > 0 && base >= v.hp + v.temp);
            let down = v.down;
            let mut cover = 0;
            if s.stat == DEX && !ab.no_cover && t != u { let (x, y, n) = from.unwrap_or(self.body(u)); if self.see(x, y, n, self.body(t), THROUGH) == 3 { cover = 2; } }   // half cover
            if s.stat == DEX && ab.area.is_none() && ab.targets <= 1 && t != u && self.sh(t).shield_wall && self.can_act(t) { cover += 2; }
            let close = ab.spell.is_some() && t != u && self.ud(u, t) <= 5;
            ok = !down && self.save(t, s.stat, s.dc, SaveBy { cover, close, magic: ab.magic(), conds, severe, worth: base as f64 / 2.0, ..SaveBy::default() });
            self.say(Ev::Save, t);
            if let (true, Some(st)) = (ok, &ab.status) { if st.shrug { self.u[t].proof.push((u, st.key)); } }
        }
        let ts = self.sh(t);
        if !ok && ab.destroy >= 0.0 && ts.cr >= 0.0 && ts.cr <= ab.destroy && ts.undead { let n = self.u[t].hp + self.u[t].temp; self.hurt(u, t, &[(n, RADIANT)], magic(ab.key)); return; }
        if !rolled.is_empty() {
            let mut k = if !ok { 1.0 } else if ab.save.map_or(false, |s| s.half) { 0.5 } else { 0.0 };
            if ts.evasion && ab.save.map_or(false, |s| s.half && s.stat == DEX) { k = if ok { 0.0 } else { 0.5 }; }
            else if ts.shield_wall && ok && t != u && base >= 8 && ab.save.map_or(false, |s| s.half && s.stat == DEX) && self.can_react(t) { self.u[t].react -= 1; k = 0.0; self.s[t].prevented += self.u[t].hp.min(base / 2) as f64; }
            if k > 0.0 {
                let parts: Vec<(i32, u8)> = rolled.iter().map(|&(v, ty)| ((v as f64 * k).floor() as i32, ty)).collect();
                self.hurt(u, t, &parts, Blow { darts, ..magic(ab.key) });
                let ts = self.sh(t);
                if self.u[u].team != self.u[t].team && base > 0 && !(ts.rx(When::Rebuke).is_empty() && ts.rx(When::Slip).is_empty() && !self.u[t].spite) { self.answer(u, t, false); }
            }
        }
        if ab.push > 0 && !ok && self.on(t) { self.shove(u, t, ab.push); }
        if let Some(st) = &ab.status { if !ok && self.on(t) && self.add_status(u, t, st, conc, ab.save.map(|s| s.stat), ab.save.map_or(0, |s| s.dc), ab.magic()) { self.say(Ev::Cond, t); } }
        if ab.lifesteal > 0.0 && !ok { self.heal(u, u, (base as f64 * ab.lifesteal).floor() as i32); }
    }
}
