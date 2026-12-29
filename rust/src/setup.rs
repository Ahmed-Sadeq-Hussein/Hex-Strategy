//! Reading a prepared fight from the flat list of numbers that `web/bridge.js` writes.

#[derive(Clone, Copy, Debug)]
pub struct Dice { pub n: i32, pub faces: i32, pub flat: i32 }
impl Dice {
    pub fn avg(&self) -> f64 { self.flat as f64 + self.n as f64 * (self.faces as f64 + 1.0) / 2.0 }
}
/// A dice roll and the kind of damage it does.
pub type Dmg = (Dice, u8);

/// A lasting effect as an attack describes it, before it lands on anyone.
#[derive(Clone, Copy, Debug)]
pub struct Effect { pub key: u16, pub conds: u32, pub rounds: i32, pub stand: bool, pub save_ends: bool, pub escape: i32, pub bound: bool, pub max_rank: i32 }

#[derive(Clone, Debug)]
pub struct Rider { pub save: Option<(usize, i32)>, pub end_stat: usize, pub end_dc: i32, pub dmg: Vec<Dmg>, pub has_dmg: bool, pub half: bool, pub effect: Option<Effect> }

#[derive(Clone, Debug)]
pub struct Ability {
    pub multi: bool, pub attack: i32, pub weapon: bool, pub melee: bool, pub covered: bool, pub range: i32, pub long: i32, pub avg: f64,
    pub magical: bool, pub finesse: bool, pub vs_grappled: bool, pub recharge: i32, pub dmg: Vec<Dmg>, pub parts: Vec<usize>, pub ranges: Vec<i32>,
    pub adv_dmg: Option<Dmg>, pub charge: Option<(Dice, i32)>, pub rider: Option<Rider>,
}
impl Ability {
    pub fn far(&self) -> i32 { if self.long > 0 { self.long } else { self.range } }
    pub fn can_ready(&self) -> bool { self.weapon && !self.multi && self.recharge == 0 }
}

#[derive(Clone, Debug)]
pub struct Sheet {
    pub n: i32, pub rank: i32, pub ac: i32, pub hp: i32, pub speed: i32, pub fly: i32, pub reach: i32, pub threat: f64, pub ranged: bool, pub can_shoot: bool,
    pub int: i32, pub str_mod: i32, pub dex_mod: i32, pub prof: i32, pub stealth: i32, pub passive: i32, pub saves: [i32; 6], pub dark: i32, pub blind: i32,
    pub res: u32, pub imm: u32, pub vuln: u32, pub cond_imm: u32,
    pub pack: bool, pub flyby: bool, pub nimble: bool, pub bonus_dash: bool, pub reckless: bool, pub undead_fort: bool, pub relentless: bool, pub magic_res: bool, pub sunlight: bool,
    pub extra_react: i32, pub save_adv: u32, pub regen: i32, pub regen_stop: u32, pub sneak: Option<Dice>, pub martial: Option<Dice>,
    pub abilities: Vec<Ability>, pub oas: Vec<usize>,
}

/// How a side thinks. `None` in a setup is the basic plan.
#[derive(Clone, Copy, Debug)]
pub struct Plan { pub focus: f64, pub guard: f64, pub far: f64, pub prey: f64, pub big: f64, pub shy: f64, pub cover: f64, pub hide: bool, pub wound: f64, pub kill: f64, pub rush: bool }

/// Everywhere one step can lead from each square: `to[at[p]..at[p + 1]]`, in the order the JavaScript engine tries them.
pub struct Steps { pub at: Vec<u32>, pub to: Vec<(u16, u8)> }

pub struct Setup {
    pub w: i32, pub h: i32, pub light: i32, pub hazard: Dmg, pub ground: Vec<u8>, pub max_rounds: i32,
    pub plans: [Option<Plan>; 2], pub sheets: Vec<Sheet>, pub teams: Vec<usize>,
    /// Per size and way of moving: 0 cannot stand here, 1 normal, 2 slow, 3 hazard.
    pub terrain: Vec<Option<Vec<u8>>>, pub steps: Vec<Option<Steps>>,
}

struct Reader<'a> { v: &'a [f64], i: usize, bad: bool }
impl Reader<'_> {
    fn num(&mut self) -> f64 { let r = self.v.get(self.i).copied(); self.i += 1; r.unwrap_or_else(|| { self.bad = true; 0.0 }) }
    fn int(&mut self) -> i32 { self.num() as i32 }
    fn bits(&mut self) -> u32 { self.num() as u32 }
    fn yes(&mut self) -> bool { self.num() != 0.0 }
    /// A length or an index. Anything longer than the list itself is nonsense.
    fn len(&mut self) -> usize { let n = self.num(); if n < 0.0 || n > self.v.len() as f64 { self.bad = true; 0 } else { n as usize } }
    fn dice(&mut self) -> Dice { Dice { n: self.int(), faces: self.int(), flat: self.int() } }
    fn dmg(&mut self) -> Dmg { let d = self.dice(); (d, self.num() as u8) }
    fn dmgs(&mut self) -> Vec<Dmg> { let n = self.len(); (0..n).map(|_| self.dmg()).collect() }
    fn maybe<T>(&mut self, f: impl Fn(&mut Self) -> T) -> Option<T> { if self.yes() { Some(f(self)) } else { None } }

    fn ability(&mut self) -> Ability {
        Ability {
            multi: self.yes(), attack: self.int(), weapon: self.yes(), melee: self.yes(), covered: self.yes(), range: self.int(), long: self.int(), avg: self.num(),
            magical: self.yes(), finesse: self.yes(), vs_grappled: self.yes(), recharge: self.int(), dmg: self.dmgs(),
            parts: { let n = self.len(); (0..n).map(|_| self.len()).collect() },
            ranges: { let n = self.len(); (0..n).map(|_| self.int()).collect() },
            adv_dmg: self.maybe(|r| r.dmg()),
            charge: self.maybe(|r| (r.dice(), r.int())),
            rider: self.maybe(|r| {
                let (has, stat, dc) = (r.yes(), r.len(), r.int());
                Rider {
                    save: if has { Some((stat, dc)) } else { None }, end_stat: stat, end_dc: dc, dmg: r.dmgs(), has_dmg: r.yes(), half: r.yes(),
                    effect: r.maybe(|r| Effect { key: r.num() as u16, conds: r.bits(), rounds: r.int(), stand: r.yes(), save_ends: r.yes(), escape: r.int(), bound: r.yes(), max_rank: r.int() }),
                }
            }),
        }
    }
    fn sheet(&mut self) -> Sheet {
        Sheet {
            n: self.int(), rank: self.int(), ac: self.int(), hp: self.int(), speed: self.int(), fly: self.int(), reach: self.int(), threat: self.num(), ranged: self.yes(), can_shoot: self.yes(),
            int: self.int(), str_mod: self.int(), dex_mod: self.int(), prof: self.int(), stealth: self.int(), passive: self.int(),
            saves: [self.int(), self.int(), self.int(), self.int(), self.int(), self.int()], dark: self.int(), blind: self.int(),
            res: self.bits(), imm: self.bits(), vuln: self.bits(), cond_imm: self.bits(),
            pack: self.yes(), flyby: self.yes(), nimble: self.yes(), bonus_dash: self.yes(), reckless: self.yes(), undead_fort: self.yes(), relentless: self.yes(), magic_res: self.yes(), sunlight: self.yes(),
            extra_react: self.int(), save_adv: self.bits(), regen: self.int(), regen_stop: self.bits(), sneak: self.maybe(|r| r.dice()), martial: self.maybe(|r| r.dice()),
            abilities: { let n = self.len(); (0..n).map(|_| self.ability()).collect() },
            oas: { let n = self.len(); (0..n).map(|_| self.len()).collect() },
        }
    }
}

pub fn slot(n: i32, fly: bool) -> usize { (n as usize - 1) * 2 + fly as usize }

impl Setup {
    pub fn read(v: &[f64]) -> Option<Setup> {
        let mut r = Reader { v, i: 0, bad: false };
        if r.int() != 1 { return None; }
        let (w, h, light) = (r.int(), r.int(), r.int());
        if !(1..=180).contains(&w) || !(1..=180).contains(&h) { return None; }
        let hazard = r.dmg();
        let ground: Vec<u8> = (0..w * h).map(|_| r.num() as u8).collect();
        let max_rounds = r.int();
        let mut plan = || {
            let on = r.yes();
            let p = Plan { focus: r.num(), guard: r.num(), far: r.num(), prey: r.num(), big: r.num(), shy: r.num(), cover: r.num(), hide: r.yes(), wound: r.num(), kill: r.num(), rush: r.yes() };
            if on { Some(p) } else { None }
        };
        let plans = [plan(), plan()];
        let (mut sheets, mut teams) = (vec![], vec![]);
        for t in 0..2 { let n = r.len(); for _ in 0..n { if r.bad { return None; } sheets.push(r.sheet()); teams.push(t); } }
        if r.bad || r.i != v.len() { return None; }
        for s in &sheets {
            let n = s.abilities.len();
            if !(1..=4).contains(&s.n) || s.oas.iter().chain(s.abilities.iter().flat_map(|a| a.parts.iter())).any(|&i| i >= n) { return None; }
        }
        let mut out = Setup { w, h, light, hazard, ground, max_rounds, plans, sheets, teams, terrain: (0..8).map(|_| None).collect(), steps: (0..16).map(|_| None).collect() };
        let kinds: Vec<(i32, bool)> = out.sheets.iter().map(|s| (s.n, s.fly > 0)).collect();
        for (n, fly) in kinds {
            let k = slot(n, fly);
            if out.terrain[k].is_some() { continue; }
            let g = out.make_terrain(n, fly);
            for ok in 0..2 { out.steps[k * 2 + ok] = Some(out.make_steps(&g, ok == 1)); }
            out.terrain[k] = Some(g);
        }
        Some(out)
    }
    fn make_terrain(&self, n: i32, fly: bool) -> Vec<u8> {
        let (w, h) = (self.w, self.h);
        let mut a = vec![0u8; (w * h) as usize];
        for y in 0..=(h - n) { for x in 0..=(w - n) {
            let mut v = 1;
            'body: for i in 0..n { for j in 0..n {
                let g = self.ground[((y + i) * w + x + j) as usize];
                if g == 1 || (g == 5 && !fly) { v = 0; break 'body; }
                if !fly && g == 4 { v = 3; } else if !fly && (g == 2 || g == 3) && v < 2 { v = 2; }
            } }
            a[(y * w + x) as usize] = v;
        } }
        a
    }
    fn make_steps(&self, g: &[u8], hazard_ok: bool) -> Steps {
        let (w, h) = (self.w, self.h);
        let (mut at, mut to) = (vec![0u32], vec![]);
        for p in 0..w * h {
            let (px, py) = (p % w, p / w);
            for dy in -1..=1 { for dx in -1..=1 {
                let (x, y) = (px + dx, py + dy);
                if (dx == 0 && dy == 0) || x < 0 || y < 0 || x >= w || y >= h { continue; }
                let k = g[(y * w + x) as usize];
                if k == 0 || (k == 3 && !hazard_ok) { continue; }
                if dx != 0 && dy != 0 && (g[(py * w + x) as usize] == 0 || g[(y * w + px) as usize] == 0) { continue; } // no cutting wall corners
                to.push(((y * w + x) as u16, if k == 2 { 2 } else { 1 }));
            } }
            at.push(to.len() as u32);
        }
        Steps { at, to }
    }
}
