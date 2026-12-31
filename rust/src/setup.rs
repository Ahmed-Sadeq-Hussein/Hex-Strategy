//! Reading a prepared fight from the flat list of numbers that `js/rust-bridge.js` writes.

#[derive(Clone, Copy, Debug)]
pub struct Dice { pub n: i32, pub faces: i32, pub flat: i32 }
impl Dice {
    pub fn avg(&self) -> f64 { self.flat as f64 + self.n as f64 * (self.faces as f64 + 1.0) / 2.0 }
    pub fn negative(&self) -> bool { self.n < 0 || (self.n == 0 && self.flat < 0) }
}
/// A dice roll and the kind of damage it does.
pub type Dmg = (Dice, u8);

/// What a lasting effect changes while it is on.
#[derive(Clone, Copy, Debug, Default)]
pub struct Mods {
    pub atk: i32, pub atk_dice: Option<Dice>, pub saves: i32, pub dex_save: i32, pub save_dice: Option<Dice>, pub ac: i32,
    /// Below 0 when it leaves speed alone.
    pub speed: f64,
    /// 0 no, 1 melee only, 2 always.
    pub adv_atk: u8, pub dis_atk: bool, pub adv_against: bool, pub dis_against: bool, pub save_adv: u32,
    pub dmg: Option<Dice>, pub dmg_type: u8, pub melee_only: bool, pub resist: u32, pub mark: Option<Dice>,
    pub haste: bool, pub one_attack: bool, pub no_react: bool, pub no_cast: bool, pub no_heal: bool,
    /// What touching it costs. Only the rules themselves hand this out.
    pub scorch: Option<Dmg>,
}
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Until { SrcStart, Stand, TgtEnd, Hurt, Aura }
/// A lasting effect as an ability describes it, before it lands on anyone. `save_ends` and `save_hurt`: 0 no, 1 the usual save, 2 and up a particular one.
#[derive(Clone, Debug)]
pub struct StatusDef {
    pub key: u16, pub conds: u32, pub m: Mods, pub rounds: i32, pub has_until: bool, pub until: Until, pub save_ends: i32, pub save_hurt: i32, pub save_stat: Option<usize>, pub dc: i32,
    pub end_on_dmg: bool, pub shrug: bool, pub wake: bool, pub escape: i32, pub dot: Option<Dmg>, pub once: bool, pub bound: bool, pub temp: Option<Dice>, pub temp_turn: i32, pub worsen: Option<Box<StatusDef>>,
    pub cap: i32, pub max_rank: i32, pub max_hp: i32, pub only: Option<u32>, pub not: u32, pub charm: bool, pub aura: bool,
    /// `crash`: whoever it leaves loses a turn. `brute`: only strength gets out of it.
    pub crash: bool, pub brute: bool,
    /// `frail`: attacking or casting ends it. `images`: copies that can take a hit instead.
    pub frail: bool, pub images: i32,
}
impl StatusDef {
    fn plain(key: u16, conds: u32, rounds: i32, until: Option<Until>, m: Mods) -> StatusDef {
        StatusDef { key, conds, m, rounds, has_until: until.is_some(), until: until.unwrap_or(Until::SrcStart), save_ends: 0, save_hurt: 0, save_stat: None, dc: 0, end_on_dmg: false, shrug: false, wake: false, escape: 0, dot: None, once: false, bound: false,
            temp: None, temp_turn: 0, worsen: None, cap: 0, max_rank: 9, max_hp: 0, only: None, not: 0, charm: false, aura: false, crash: false, brute: false, frail: false, images: 0 }
    }
}
/// Effects the rules themselves hand out. Their numbers are fixed in `js/rust-bridge.js`.
pub struct Common { pub prone: StatusDef, pub reckless: StatusDef, pub dodging: StatusDef, pub hidden: StatusDef, pub shield: StatusDef, pub stunned: StatusDef, pub hurled: StatusDef, pub lethargic: StatusDef, pub aiming: StatusDef, pub hellfire: StatusDef }
/// The key of the Rage status, set aside by the bridge like those of the shared statuses.
pub const RAGE: u16 = 6;
pub const HIDDEN: u16 = 3;

#[derive(Clone, Copy, Debug)]
pub struct Save { pub stat: usize, pub dc: i32, pub half: bool }
#[derive(Clone, Debug)]
pub struct ZoneDef {
    pub key: u16, pub any: bool, pub late: bool, pub difficult: bool, pub obscure: bool, pub burns: bool, pub ground: bool, pub step: bool, pub start_only: bool, pub no_cast: bool, pub follow: bool, pub immune_on_save: bool, pub half: bool,
    pub radius: i32, pub steer: i32, pub drift: i32, pub left: i32, pub pool: i32,
    /// 2: stone, which nobody can walk or see through until it is broken.
    pub solid: i32, pub save: Option<Save>, pub has_dmg: bool, pub dmg: Vec<Dmg>, pub status: Option<StatusDef>, pub ally: Option<StatusDef>,
}
#[derive(Clone, Debug)]
pub struct Rider { pub save: Option<Save>, pub has_dmg: bool, pub dmg: Vec<Dmg>, pub half: bool, pub status: Option<StatusDef>, pub not: u32 }
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Shape { Sphere, Cube, Cone, Line, Wall, Aura }
#[derive(Clone, Copy, Debug)]
pub struct Area { pub shape: Shape, pub size: i32, pub own: bool, pub selective: bool, pub max: i32, pub width: i32 }
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Cost { Action, Bonus, Reaction, Legendary }
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Side { Foe, Ally, Own }
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Special { None, Sleep, Counterspell, Shield, Parry, Cut, Dispel, Reroll, Fade }
/// `Recharge` and `Per` start with the place where the use is written down. A beast shape shares those places with whoever wears it.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Limit { None, Recharge(usize, i32), Pool(usize, i32), Per(usize, i32) }

/// Calling in allies. `list`: which sheet, how many, and the spell slot it needs. `corpse`: the kinds of dead body it can raise.
#[derive(Clone, Debug)]
pub struct Summon { pub range: i32, pub rounds: i32, pub max: i32, pub corpse: Option<u32>, pub list: Vec<(usize, i32, i32)> }
#[derive(Clone, Debug)]
pub struct Ability {
    pub cost: Cost, pub multi: bool, pub attack: Option<i32>, pub weapon: bool, pub melee: bool, pub covered: bool, pub passive: bool, pub side: Side, pub spell: Option<i32>, pub slot: i32, pub grows: bool, pub daily: bool,
    pub range: i32, pub long: i32, pub avg: f64, pub magical: bool, pub finesse: bool, pub vs_grappled: bool, pub innate: bool, pub conc: bool, pub follow: bool, pub not_self: bool, pub needs: Option<u16>, pub key: u16, pub limit: Limit,
    pub count: i32, pub targets: i32, pub has_dmg: bool, pub dmg: Vec<Dmg>, pub parts: Vec<usize>, pub ranges: Vec<i32>, pub alt: Option<usize>, pub adv_dmg: Option<Dmg>, pub crit_dmg: Option<Dmg>, pub charge: Option<(Dice, i32)>,
    pub rider: Option<Rider>, pub combo: Option<Rider>, pub save: Option<Save>, pub status: Option<StatusDef>, pub heal: Option<Dice>,
    pub up_dmg: Option<Dice>, pub up_heal: Option<Dice>, pub up_zone: Option<Dice>, pub up_targets: i32, pub up_count: i32,
    pub area: Option<Area>, pub zone: Option<ZoneDef>, pub grants: Option<StatusDef>, pub special: Special, pub pool: Option<Dice>, pub destroy: f64, pub eager: f64, pub lifesteal: f64, pub corrode: bool, pub half_at: bool, pub held: i32,
    pub teleport: i32, pub leave: Option<(i32, Vec<Dmg>)>, pub cure: u32,
    // reactions
    pub die: Option<Dice>, pub bonus: i32, pub any: bool, pub ally: bool, pub far_only: bool, pub own: bool, pub near: i32, pub only: bool, pub halves: bool, pub take: bool, pub dire: bool, pub types: u32, pub counter: bool, pub modifier: i32,
    /// Legendary actions: what it costs, once a round only, and how much it lets the creature move first or afterwards.
    pub legend: i32, pub once_round: bool, pub step: f64, pub step_feet: i32, pub step_safe: bool, pub after: f64, pub dash: f64,
    /// Squares it pushes whoever fails, hits that each test concentration on their own, and whether cover is no help.
    pub push: i32, pub darts: i32, pub no_cover: bool,
    /// Brings back the dead, kills outright at this many hit points, and for Dispel Magic: only on friends, and never fails.
    pub raise: bool, pub slay: i32, pub mine: bool, pub sure: bool,
    /// Feats: only after a dash, only to get rid of somebody who is too close, comes from an item, and what a critical hit adds.
    pub on_dash: bool, pub crowd: bool, pub item: bool, pub crit_status: Option<StatusDef>,
    /// Sheets of the shapes it can take.
    pub forms: Vec<usize>, pub summon: Option<Summon>,
}
impl Ability {
    pub fn far(&self) -> i32 { if self.long > 0 { self.long } else { self.range } }
    pub fn can_ready(&self) -> bool { self.weapon && self.attack.is_some() && self.area.is_none() && !self.multi && self.cost == Cost::Action && !self.daily && self.limit == Limit::None && !self.passive }
    pub fn magic(&self) -> bool { self.magical || self.spell.is_some() }
    pub fn conds(&self) -> u32 { self.status.as_ref().map_or(0, |s| s.conds) }
}

/// What sets a reaction off, in the bridge's order.
#[derive(Clone, Copy)]
pub enum When { Hit, Swap, Ward, Soak, Guard, Brace, Rebuke, Slip, Avenge, Missed, Breaker, Enter, Counterspell }

#[derive(Clone, Debug)]
pub struct Sheet {
    pub n: i32, pub rank: i32, pub pc: bool, pub ac: i32, pub hp: i32, pub temp: i32, pub speed: i32, pub fly: i32, pub reach: i32, pub threat: f64, pub ranged: bool, pub can_shoot: bool, pub soft: bool, pub has_area: bool, pub metal: bool, pub rusts: bool, pub blinks: bool,
    pub one_hit: f64, pub attacks: i32, pub has_multi: bool, pub has_levelled: bool, pub has_spell: bool, pub cr: f64, pub kind: u32, pub undead: bool, pub fiend: bool, pub construct: bool,
    pub int: i32, pub str_mod: i32, pub dex_mod: i32, pub prof: i32, pub stealth: i32, pub passive: i32, pub saves: [i32; 6], pub dark: i32, pub blind: i32, pub res: u32, pub imm: u32, pub vuln: u32, pub cond_imm: u32, pub bonus_dash: bool,
    pub pack: bool, pub flyby: bool, pub nimble: bool, pub reckless: bool, pub undead_fort: bool, pub relentless: bool, pub magic_res: bool, pub sunlight: bool, pub lucky: bool, pub war_caster: bool, pub danger_sense: bool, pub evasion: bool, pub courage: bool, pub uncanny: bool,
    pub elusive: bool, pub stroke_of_luck: bool, pub retaliation: bool, pub multi_defense: bool, pub smite: bool, pub quicken: bool, pub pin: bool, pub cleave: bool, pub great_weapon: bool, pub savage: bool, pub heavy_swing: bool, pub long_shot: bool, pub prowess: bool, pub no_crit: bool,
    // feats
    pub close_shot: bool, pub keen_eye: bool, pub bountiful: bool, pub mage_slayer: bool, pub shield_wall: bool, pub mobile: bool, pub crusher: bool, pub piercer: bool, pub watchful: bool, pub athlete: bool, pub skulker: bool, pub squirm: bool, pub hellfire: bool, pub orc_fury: bool, pub charmed: bool, pub dogged: bool, pub grip: bool,
    /// Temporary hit points for its friends before a fight, damage types whose resistance its magic ignores, and what a dodge heals and how often.
    pub inspire: i32, pub pierce: u32, pub fort: Option<(Dice, i32)>,
    pub extra_react: i32, pub extra_act: i32, pub init: i32, pub init_adv: i32, pub surge: i32, pub crit_range: i32, pub brutal: i32, pub indomitable: i32, pub second: i32, pub save_aura: i32, pub survivor: i32, pub stun_strike: i32, pub kill_temp: i32, pub plate: i32, pub legendary: i32, pub leg_res: i32,
    pub save_adv: u32, pub save_stat_adv: u32, pub regen: i32, pub regen_stop: u32, pub hurt_only: bool, pub ki_dash: bool, pub wide_aura: bool, pub relentless_rage: bool, pub aim: bool, pub devotion: bool, pub frenzy: i32, pub absorb: i32, pub own_luck: Option<Dice>, pub hurl: Option<(u16, Dice)>, pub foe_slayer: Option<(i32, u32)>, pub sneak: Option<Dice>, pub martial: Option<Dice>, pub improved_smite: Option<Dice>, pub hit_die: Option<Dice>, pub deflect: Option<Dice>,
    pub divine_strike: Option<Dmg>, pub retaliate: Option<Dmg>, pub stone: Option<(Dice, i32)>, pub burst: Option<(i32, Ability)>, pub pools: Vec<(usize, i32)>,
    pub abilities: Vec<Ability>, pub used: usize, pub oas: Vec<usize>, pub slips: Vec<usize>, pub rx: Vec<Vec<usize>>, pub always: Vec<StatusDef>, pub innate: Vec<ZoneDef>,
}
impl Sheet {
    pub fn rx(&self, w: When) -> &[usize] { &self.rx[w as usize] }
    pub fn oa(&self) -> Option<usize> { self.oas.first().copied() }
}

/// How a side thinks. `None` in a setup is the basic plan.
#[derive(Clone, Copy, Debug)]
pub struct Plan { pub focus: f64, pub guard: f64, pub far: f64, pub spread: f64, pub prey: f64, pub big: f64, pub shy: f64, pub cover: f64, pub hide: bool, pub swap: bool, pub wound: f64, pub kill: f64, pub rush: bool,
    /// Plays its best few moves out before choosing.
    pub think: Option<Think> }
/// How many moves to compare, how many rounds to play on, how close to the best a move has to look, and how sure to be before changing its mind.
#[derive(Clone, Copy, Debug)]
pub struct Think { pub moves: usize, pub rounds: f64, pub floor: f64, pub sure: f64 }

/// Everywhere one step can lead from each square: `to[at[p]..at[p + 1]]`, in the order the JavaScript engine tries them.
pub struct Steps { pub at: Vec<u32>, pub to: Vec<(u16, u8)> }

pub struct Setup {
    pub w: i32, pub h: i32, pub light: i32, pub hazard: Dmg, pub ground: Vec<u8>, pub max_rounds: i32,
    pub plans: [Option<Plan>; 2],
    /// Everybody there from the start, one for each entry in `teams`, then the sheets that can turn up later.
    pub sheets: Vec<Sheet>, pub teams: Vec<usize>,
    /// Per size and way of moving: 0 cannot stand here, 1 normal, 2 slow, 3 hazard.
    pub terrain: Vec<Option<Vec<u8>>>, pub steps: Vec<Option<Steps>>, pub common: Common,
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

    fn list<T>(&mut self, f: impl Fn(&mut Self) -> T) -> Vec<T> { let n = self.len(); let mut v = vec![]; for _ in 0..n { if self.bad { break; } v.push(f(self)); } v }
    fn mods(&mut self) -> Mods {
        Mods {
            atk: self.int(), atk_dice: self.maybe(|r| r.dice()), saves: self.int(), dex_save: self.int(), save_dice: self.maybe(|r| r.dice()), ac: self.int(), speed: self.num(), adv_atk: self.int() as u8, dis_atk: self.yes(), adv_against: self.yes(), dis_against: self.yes(), save_adv: self.bits(),
            dmg: self.maybe(|r| r.dice()), dmg_type: self.int() as u8, melee_only: self.yes(), resist: self.bits(), mark: self.maybe(|r| r.dice()), haste: self.yes(), one_attack: self.yes(), no_react: self.yes(), no_cast: self.yes(), no_heal: self.yes(), scorch: None,
        }
    }
    fn status(&mut self) -> StatusDef {
        StatusDef {
            key: self.num() as u16, conds: self.bits(), m: self.mods(), rounds: self.int(), has_until: self.yes(),
            until: match self.int() { 0 => Until::SrcStart, 1 => Until::Stand, 2 => Until::TgtEnd, 3 => Until::Hurt, _ => Until::Aura },
            save_ends: self.int(), save_hurt: self.int(), save_stat: { let k = self.int(); if (0..6).contains(&k) { Some(k as usize) } else { None } }, dc: self.int(), end_on_dmg: self.yes(), shrug: self.yes(), wake: self.yes(), escape: self.int(), dot: self.maybe(|r| r.dmg()),
            once: self.yes(), bound: self.yes(), temp: self.maybe(|r| r.dice()), temp_turn: self.int(), worsen: if self.yes() { if self.i >= self.v.len() { self.bad = true; None } else { Some(Box::new(self.status())) } } else { None },
            cap: self.int(), max_rank: self.int(), max_hp: self.int(), only: { let (on, m) = (self.yes(), self.bits()); if on { Some(m) } else { None } }, not: self.bits(), charm: self.yes(), aura: self.yes(), crash: self.yes(), brute: self.yes(), frail: self.yes(), images: self.int(),
        }
    }
    fn save(&mut self) -> Save { let (stat, dc, half) = (self.len(), self.int(), self.yes()); if stat > 5 { self.bad = true; } Save { stat: stat.min(5), dc, half } }
    fn zone(&mut self) -> ZoneDef {
        ZoneDef {
            key: self.num() as u16, any: self.yes(), late: self.yes(), difficult: self.yes(), obscure: self.yes(), burns: self.yes(), ground: self.yes(), step: self.yes(), start_only: self.yes(), no_cast: self.yes(), follow: self.yes(), immune_on_save: self.yes(), half: self.yes(),
            radius: self.int(), steer: self.int(), drift: self.int(), left: self.int(), pool: self.int(), solid: self.int(), save: self.maybe(|r| r.save()), has_dmg: self.yes(), dmg: self.dmgs(), status: self.maybe(|r| r.status()), ally: self.maybe(|r| r.status()),
        }
    }
    fn rider(&mut self) -> Rider { Rider { save: self.maybe(|r| r.save()), has_dmg: self.yes(), dmg: self.dmgs(), half: self.yes(), status: self.maybe(|r| r.status()), not: self.bits() } }
    fn area(&mut self) -> Area {
        let shape = match self.int() { 0 => Shape::Sphere, 1 => Shape::Cube, 2 => Shape::Cone, 3 => Shape::Line, 4 => Shape::Wall, _ => Shape::Aura };
        Area { shape, size: self.int(), own: self.yes(), selective: self.yes(), max: self.int(), width: self.int() }
    }
    fn ability(&mut self) -> Ability {
        Ability {
            cost: match self.int() { 0 => Cost::Action, 1 => Cost::Bonus, 2 => Cost::Reaction, _ => Cost::Legendary }, multi: self.yes(), attack: { let (has, a) = (self.yes(), self.int()); if has { Some(a) } else { None } }, weapon: self.yes(), melee: self.yes(), covered: self.yes(), passive: self.yes(),
            side: match self.int() { 0 => Side::Foe, 1 => Side::Ally, _ => Side::Own }, spell: { let k = self.int(); if k < 0 { None } else { Some(k) } }, slot: self.int().clamp(0, 9), grows: self.yes(), daily: self.yes(), range: self.int(), long: self.int(), avg: self.num(),
            magical: self.yes(), finesse: self.yes(), vs_grappled: self.yes(), innate: self.yes(), conc: self.yes(), follow: self.yes(), not_self: self.yes(), needs: { let k = self.num(); if k < 0.0 { None } else { Some(k as u16) } }, key: self.num() as u16,
            limit: { let (k, a, b) = (self.int(), self.int(), self.int()); match k { 1 => Limit::Recharge(a.max(0) as usize, b), 2 => { if !(0..32).contains(&a) { self.bad = true; } Limit::Pool(a.clamp(0, 31) as usize, b) } 3 => Limit::Per(a.max(0) as usize, b), _ => Limit::None } },
            count: self.int(), targets: self.int(), has_dmg: self.yes(), dmg: self.dmgs(), parts: self.list(|r| r.len()), ranges: self.list(|r| r.int()), alt: { let k = self.int(); if k < 0 { None } else { Some(k as usize) } },
            adv_dmg: self.maybe(|r| r.dmg()), crit_dmg: self.maybe(|r| r.dmg()), charge: self.maybe(|r| (r.dice(), r.int())), rider: self.maybe(|r| r.rider()), combo: self.maybe(|r| r.rider()), save: self.maybe(|r| r.save()), status: self.maybe(|r| r.status()), heal: self.maybe(|r| r.dice()),
            up_dmg: self.maybe(|r| r.dice()), up_heal: self.maybe(|r| r.dice()), up_zone: self.maybe(|r| r.dice()), up_targets: self.int(), up_count: self.int(), area: self.maybe(|r| r.area()), zone: self.maybe(|r| r.zone()), grants: self.maybe(|r| r.status()),
            special: match self.int() { 1 => Special::Sleep, 2 => Special::Counterspell, 3 => Special::Shield, 4 => Special::Parry, 5 => Special::Cut, 6 => Special::Dispel, 7 => Special::Reroll, 8 => Special::Fade, _ => Special::None }, pool: self.maybe(|r| r.dice()),
            destroy: self.num(), eager: self.num(), lifesteal: self.num(), corrode: self.yes(), half_at: self.yes(), held: self.int(), teleport: self.int(), leave: self.maybe(|r| (r.int(), r.dmgs())), cure: self.bits(),
            die: self.maybe(|r| r.dice()), bonus: self.int(), any: self.yes(), ally: self.yes(), far_only: self.yes(), own: self.yes(), near: self.int(), only: self.yes(), halves: self.yes(), take: self.yes(), dire: self.yes(), types: self.bits(), counter: self.yes(), modifier: self.int(),
            legend: self.int(), once_round: self.yes(), step: self.num(), step_feet: self.int(), step_safe: self.yes(), after: self.num(), dash: self.num(), push: self.int(), darts: self.int(), no_cover: self.yes(), raise: self.yes(), slay: self.int(), mine: self.yes(), sure: self.yes(), on_dash: self.yes(), crowd: self.yes(), item: self.yes(), crit_status: self.maybe(|r| r.status()), forms: self.list(|r| r.len()),
            summon: self.maybe(|r| Summon { range: r.int(), rounds: r.int(), max: r.int(), corpse: { let (on, m) = (r.yes(), r.bits()); if on { Some(m) } else { None } }, list: r.list(|r| (r.len(), r.int(), r.int())) }),
        }
    }
    fn sheet(&mut self) -> Sheet {
        Sheet {
            n: self.int(), rank: self.int(), pc: self.yes(), ac: self.int(), hp: self.int(), temp: self.int(), speed: self.int(), fly: self.int(), reach: self.int(), threat: self.num(), ranged: self.yes(), can_shoot: self.yes(), soft: self.yes(), has_area: self.yes(), metal: self.yes(), rusts: self.yes(), blinks: self.yes(),
            one_hit: self.num(), attacks: self.int(), has_multi: self.yes(), has_levelled: self.yes(), has_spell: self.yes(), cr: self.num(), kind: self.bits() & 31, undead: self.yes(), fiend: self.yes(), construct: self.yes(),
            int: self.int(), str_mod: self.int(), dex_mod: self.int(), prof: self.int(), stealth: self.int(), passive: self.int(), saves: [self.int(), self.int(), self.int(), self.int(), self.int(), self.int()], dark: self.int(), blind: self.int(), res: self.bits(), imm: self.bits(), vuln: self.bits(), cond_imm: self.bits(), bonus_dash: self.yes(),
            pack: self.yes(), flyby: self.yes(), nimble: self.yes(), reckless: self.yes(), undead_fort: self.yes(), relentless: self.yes(), magic_res: self.yes(), sunlight: self.yes(), lucky: self.yes(), war_caster: self.yes(), danger_sense: self.yes(), evasion: self.yes(), courage: self.yes(), uncanny: self.yes(),
            elusive: self.yes(), stroke_of_luck: self.yes(), retaliation: self.yes(), multi_defense: self.yes(), smite: self.yes(), quicken: self.yes(), pin: self.yes(), cleave: self.yes(), great_weapon: self.yes(), savage: self.yes(), heavy_swing: self.yes(), long_shot: self.yes(), prowess: self.yes(), no_crit: self.yes(),
            close_shot: self.yes(), keen_eye: self.yes(), bountiful: self.yes(), mage_slayer: self.yes(), shield_wall: self.yes(), mobile: self.yes(), crusher: self.yes(), piercer: self.yes(), watchful: self.yes(), athlete: self.yes(), skulker: self.yes(), squirm: self.yes(), hellfire: self.yes(), orc_fury: self.yes(), charmed: self.yes(), dogged: self.yes(), grip: self.yes(),
            extra_react: self.int(), extra_act: self.int(), init: self.int(), init_adv: self.int(), surge: self.int(), crit_range: self.int(), brutal: self.int(), indomitable: self.int(), second: self.int(), save_aura: self.int(), survivor: self.int(), stun_strike: self.int(), kill_temp: self.int(), plate: self.int(), legendary: self.int(), leg_res: self.int(), inspire: self.int(),
            save_adv: self.bits(), save_stat_adv: self.bits(), regen: self.int(), regen_stop: self.bits(), hurt_only: self.yes(), ki_dash: self.yes(), wide_aura: self.yes(), relentless_rage: self.yes(), aim: self.yes(), devotion: self.yes(), frenzy: self.int(), absorb: self.int(), own_luck: self.maybe(|r| r.dice()), hurl: self.maybe(|r| (r.num() as u16, r.dice())), foe_slayer: self.maybe(|r| (r.int(), r.bits())), pierce: self.bits(), fort: self.maybe(|r| (r.dice(), r.int())), sneak: self.maybe(|r| r.dice()), martial: self.maybe(|r| r.dice()), improved_smite: self.maybe(|r| r.dice()), hit_die: self.maybe(|r| r.dice()), deflect: self.maybe(|r| r.dice()),
            divine_strike: self.maybe(|r| r.dmg()), retaliate: self.maybe(|r| r.dmg()), stone: self.maybe(|r| (r.dice(), r.int())),
            burst: self.maybe(|r| { let radius = r.int(); let mut a = blank(); a.key = r.num() as u16; a.dmg = r.dmgs(); a.has_dmg = true; a.magical = true; a.save = Some(r.save()); a.status = r.maybe(|r| r.status()); (radius, a) }),
            pools: self.list(|r| (r.len(), r.int())), abilities: self.list(|r| r.ability()), used: self.len(), oas: self.list(|r| r.len()), slips: self.list(|r| r.len()), rx: (0..13).map(|_| self.list(|r| r.len())).collect(), always: self.list(|r| r.status()), innate: self.list(|r| r.zone()),
        }
    }
}
/// An ability that does nothing, to fill in.
fn blank() -> Ability {
    Ability { cost: Cost::Action, multi: false, attack: None, weapon: false, melee: false, covered: false, passive: false, side: Side::Foe, spell: None, slot: 0, grows: false, daily: false, range: 5, long: 0, avg: 0.0, magical: false, finesse: false, vs_grappled: false, innate: false, conc: false, follow: false, not_self: false,
        needs: None, key: 0, limit: Limit::None, count: 1, targets: 1, has_dmg: false, dmg: vec![], parts: vec![], ranges: vec![5], alt: None, adv_dmg: None, crit_dmg: None, charge: None, rider: None, combo: None, save: None, status: None, heal: None, up_dmg: None, up_heal: None, up_zone: None, up_targets: 0, up_count: 0,
        area: None, zone: None, grants: None, special: Special::None, pool: None, destroy: -1.0, eager: 0.0, lifesteal: 0.0, corrode: false, half_at: false, held: 0, teleport: 0, leave: None, cure: 0, die: None, bonus: 0, any: false, ally: false, far_only: false, own: false, near: 0, only: false, halves: false, take: false, dire: false, types: 0, counter: false, modifier: 0,
        legend: 1, once_round: false, step: 0.0, step_feet: 0, step_safe: false, after: 0.0, dash: 0.0, push: 0, darts: 0, no_cover: false, raise: false, slay: 0, mine: false, sure: false, on_dash: false, crowd: false, item: false, crit_status: None, forms: vec![], summon: None }
}
fn common() -> Common {
    let m = Mods { speed: -1.0, dmg_type: 99, ..Mods::default() };
    Common {
        prone: StatusDef::plain(0, 1 << 7, 99, Some(Until::Stand), m),
        reckless: StatusDef::plain(1, 0, 1, None, Mods { adv_atk: 1, adv_against: true, ..m }),
        dodging: StatusDef::plain(2, 0, 1, None, Mods { dis_against: true, save_adv: 1 << 1, ..m }),
        hidden: StatusDef::plain(3, 0, 2, None, Mods { adv_atk: 2, dis_against: true, ..m }),
        shield: StatusDef::plain(4, 0, 1, None, Mods { ac: 5, ..m }),
        stunned: StatusDef::plain(5, 1 << 9, 1, Some(Until::SrcStart), m),
        hurled: StatusDef::plain(7, 1 << 3, 1, Some(Until::SrcStart), m),
        lethargic: StatusDef::plain(8, 1 << 3 | 1 << 14, 1, Some(Until::TgtEnd), m),
        aiming: StatusDef { once: true, ..StatusDef::plain(9, 0, 1, None, Mods { adv_atk: 2, ..m }) },
        hellfire: StatusDef::plain(10, 0, 1, Some(Until::TgtEnd), Mods { scorch: Some((Dice { n: 1, faces: 4, flat: 0 }, 5)), ..m }),
    }
}

pub fn slot(n: i32, fly: bool) -> usize { (n as usize - 1) * 2 + fly as usize }

impl Setup {
    pub fn read(v: &[f64]) -> Option<Setup> {
        let mut r = Reader { v, i: 0, bad: false };
        if r.int() != 8 { return None; }
        let (w, h, light) = (r.int(), r.int(), r.int());
        if !(1..=180).contains(&w) || !(1..=180).contains(&h) { return None; }
        let hazard = r.dmg();
        let ground: Vec<u8> = (0..w * h).map(|_| r.num() as u8).collect();
        let max_rounds = r.int();
        let mut plan = || {
            let on = r.yes();
            let p = Plan { focus: r.num(), guard: r.num(), far: r.num(), spread: r.num(), prey: r.num(), big: r.num(), shy: r.num(), cover: r.num(), hide: r.yes(), swap: r.yes(), wound: r.num(), kill: r.num(), rush: r.yes(), think: r.maybe(|r| Think { moves: r.len(), rounds: r.num(), floor: r.num(), sure: r.num() }) };
            if on { Some(p) } else { None }
        };
        let plans = [plan(), plan()];
        let (mut sheets, mut teams) = (vec![], vec![]);
        for t in 0..2 { let n = r.len(); for _ in 0..n { if r.bad { return None; } sheets.push(r.sheet()); teams.push(t); } }
        while r.yes() { if r.bad { return None; } sheets.push(r.sheet()); }
        if r.bad || r.i != v.len() { return None; }
        for s in &sheets {
            let n = s.abilities.len();
            if !(1..=4).contains(&s.n) || s.oas.iter().chain(s.slips.iter()).chain(s.abilities.iter().flat_map(|a| a.parts.iter().chain(a.alt.iter()))).chain(s.rx.iter().flatten()).any(|&i| i >= n) || s.pools.iter().any(|p| p.0 > 31) || s.abilities.iter().any(|a| matches!(a.limit, Limit::Per(k, _) | Limit::Recharge(k, _) if k >= s.used) || a.forms.iter().chain(a.summon.iter().flat_map(|m| m.list.iter().map(|l| &l.0))).any(|&k| k >= sheets.len())) { return None; }
        }
        let mut out = Setup { w, h, light, hazard, ground, max_rounds, plans, sheets, teams, terrain: (0..8).map(|_| None).collect(), steps: (0..16).map(|_| None).collect(), common: common() };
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
