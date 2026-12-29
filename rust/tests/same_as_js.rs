//! Fights recorded from js/engine.js, replayed here. A fingerprint covers every event, position, hit point and total.

use hex_engine::{hash, Engine, HASH_START};

#[test]
fn recorded_fights_play_out_the_same() {
    let text = include_str!("../fixtures/fights.txt");
    let (mut engine, mut name, mut n, mut wrong) = (None, "", 0, vec![]);
    for line in text.lines() {
        let (kind, rest) = line.split_once(' ').unwrap_or((line, ""));
        match kind {
            "name" => name = rest,
            "setup" => { let v: Vec<f64> = rest.split(' ').map(|x| x.parse().unwrap()).collect(); engine = Some(Engine::new(&v).unwrap_or_else(|| panic!("{name}: the setup was refused"))); }
            "fight" => {
                let v: Vec<u32> = rest.split(' ').map(|x| x.parse().unwrap()).collect();
                let o = engine.as_ref().unwrap().fight(v[0], true).expect("room for everybody");
                n += 1;
                if (o.trace.len() as u32, hash(&o.totals, hash(&o.trace, HASH_START))) != (v[1], v[2]) { wrong.push(format!("{name}, seed {}: {} numbers instead of {}", v[0], o.trace.len(), v[1])); }
            }
            _ => {}
        }
    }
    assert!(n > 100, "only {n} fights in the fixtures");
    assert!(wrong.is_empty(), "{} of {n} fights differ:\n{}", wrong.len(), wrong[..wrong.len().min(8)].join("\n"));
}

#[test]
fn nonsense_is_refused() {
    assert!(Engine::new(&[]).is_none());
    assert!(Engine::new(&[1.0, 5.0, 5.0]).is_none());
    assert!(Engine::new(&[3.0; 500]).is_none());
}
