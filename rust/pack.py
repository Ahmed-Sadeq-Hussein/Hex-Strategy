"""Puts the WebAssembly build into js/rust-engine.js, so that the app also works when index.html is opened straight from a folder."""
import base64
from pathlib import Path

HERE = Path(__file__).resolve().parent
wasm = (HERE / "target/wasm32-unknown-unknown/release/hex_engine.wasm").read_bytes()
(HERE.parent / "js" / "rust-engine.js").write_text("/* The Rust engine from rust/src as WebAssembly, in base64. Made by rust/pack.py on GitHub; do not edit. */\nconst RUST_ENGINE = \"" + base64.b64encode(wasm).decode() + "\";\n", "utf-8", newline="\n")
print(len(wasm), "bytes of WebAssembly")
