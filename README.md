<div align="center">

<img src="docs/art/jarvis-orb.gif" width="160" alt="Catalaize glowing LED AI orb">

<h1>Catalaize</h1>

<p><strong>A living, cursor-floating AI desktop companion that sees, speaks, draws 2D &amp; 3D visuals, and operates your computer — while keeping you in control.</strong></p>

<p>
  <a href="https://github.com/pingakshgaur/Catalaize/releases/latest">
    <img alt="Download Windows EXE" src="https://img.shields.io/badge/Download-Windows%20EXE-ffd644?style=for-the-badge&logo=windows&logoColor=161619">
  </a>
  <img alt="Platforms" src="https://img.shields.io/badge/Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-desktop-1f883d?style=for-the-badge">
  <img alt="Offline Speech" src="https://img.shields.io/badge/Offline%20Speech-Kokoro%20%2B%20Whisper-58b8ff?style=for-the-badge">
  <img alt="License" src="https://img.shields.io/badge/License-MIT-9a9aa8?style=for-the-badge">
</p>

<p>
  <a href="#install">Install</a> ·
  <a href="#highlights">Highlights</a> ·
  <a href="#voice-commands">Voice Commands</a> ·
  <a href="#build-from-source">Build</a> ·
  <a href="PRIVACY.md">Privacy</a>
</p>

</div>

---

## Preview

<p align="center">
  <img src="docs/art/catalaize-avatars.png" width="49%" alt="Catalaize charcoal theme with 6 colored AI avatars and Pixel Squares / Pixel Dots toggle">
  <img src="docs/art/catalaize-home.png" width="49%" alt="Catalaize live golden JARVIS orb, spoken bubble, and Home panel">
</p>

<p align="center">
  <img src="docs/art/jarvis-shows-you-how.gif" width="49%" alt="Catalaize circling elements directly on screen">
  <img src="docs/art/jarvis-explains.gif" width="49%" alt="Catalaize drawing live visual explanations">
</p>

---

## Install

**Windows (Direct EXE Installer)** — grab `Catalaize-windows-x64-setup.exe` from the **[Releases page](https://github.com/pingakshgaur/Catalaize/releases/latest)**, or install in one line via PowerShell:

```powershell
curl.exe -fsSL https://raw.githubusercontent.com/pingakshgaur/Catalaize/main/get.ps1 | powershell -NoProfile -ExecutionPolicy Bypass -Command -
```

**macOS & Linux**:

```bash
curl -fsSL https://raw.githubusercontent.com/pingakshgaur/Catalaize/main/get.sh | bash
```

---

## Highlights

| Capability | What Catalaize Gives You |
| :--- | :--- |
| **Floating Cursor Companion** | Floats transparently over your desktop, docks beside your cursor when called, reacts to clicks & typing, and glides calmly to the bottom-left corner (over the taskbar) or upper-center edge when told to rest. |
| **6 Colored Avatars, One Unified Brain** | Switch between **JARVIS** (gold), **Ultren** (electric blue), **GlayOS** (amber-orange), **Sarah** (rose-pink), **Adrian** (emerald), and **Rita X** (violet). All avatars share one memory, session, and brain while each keeps its own wake word, voice, and customizable persona (tone, emotion, word speed, sentence style, grammar/vocab). |
| **Pixel Squares ↔ Pixel Dots + Dynamic Ink** | Toggle LED aesthetics live between techy **Pixel Squares** and **Pixel Dots**. Every highlight, ring, flowchart, graph, and rotating WebGL **3D model** matches your active avatar's color. |
| **Free Offline Speech + Custom APIs** | Ships with **Kokoro Multi-Lang v1.0** (TTS) + **Sherpa-ONNX Whisper Small** (STT) — free, unlimited, `<100ms` local CPU latency, **zero Ollama required**. Add/remove any custom Model API or custom Voice/Live Speech API key anytime. |
| **1 FPS Screen Vision + Human-in-the-Loop Safety** | Optional **1 FPS Skydive Vision** (RAM-only, deduplicated, auto-skips password managers & banking windows) lets Catalaize see & operate your PC fast — while critical payments, account deletions, publishing, and security actions **always** require your explicit approval. |
| **Self-Evolving Brain** | Locally learns your speaking, writing, and decision style, retains self-correction lessons, and deterministically verifies math calculations so Catalaize improves every day (`Memory → Evolution`). |

---

## Voice Commands

Say your active avatar's name (`Hey Jarvis`, `Hey Ultren`, `Hey Sarah`, … — never `"Catalaize"`) or hold **`Ctrl + Alt`** (`⌃ + ⌥` on macOS):

- **Visualize in 2D / 3D**: *"Draw a 3D Saturn"*, *"Draw a flowchart of how HTTPS works"*, *"Circle the export button"*
- **Privacy (all phrases customizable in `Listening → Privacy`)**: *"Mute me"* / *"Mute my mic"*, *"Mute yourself"*, *"Hide screen"*, *"Show screen"*
- **Presence**: *"Go away"* / *"Keep quiet"* / *"Dock top center"* → rests calmly at the screen edge · *"Come back"* / *"Follow my cursor"* → glides right back to you

---

## Build from Source

Requires **Node.js 22+**, **Rust**, and [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/).

```bash
git clone https://github.com/pingakshgaur/Catalaize.git
cd Catalaize/showcase/tauri
(cd sidecar && npm ci && npm test)
JARVIS_BUNDLE_LOCAL_SPEECH=1 ./build.sh
```

## Credits & Shoutout

Big shoutout and heartfelt credit to **[@EricTechPro](https://github.com/EricTechPro)** and the original **[EricTechPro/jarvis](https://github.com/EricTechPro/jarvis)** repository for building the original base architecture and desktop shell that **Catalaize** was forked and evolved from.

---

## License & Docs

Licensed under the [MIT License](LICENSE) — free and open for everyone to use, learn from, and build upon. See [PRIVACY.md](PRIVACY.md), [SECURITY.md](SECURITY.md), [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), and starter configs ([classic](docs/settings.classic.example.json) · [live](docs/settings.live.example.json)).
