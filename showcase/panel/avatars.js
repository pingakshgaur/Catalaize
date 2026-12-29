// Catalaize v3.3.1 — 20 Procedural Techy Aesthetic 256x256 Profile Avatars (zero external assets, crisp SVG data URIs).
// Every avatar renders identically at 256x256 and scales cleanly down to the bottom-left Account badge.
(function (root) {
  const PRESETS = [
    { id: 'cyber-core', name: 'Cyber Core', bg: '#0d0f17', c1: '#ffd644', c2: '#ff8a2b', shape: 'core' },
    { id: 'neon-samurai', name: 'Neon Samurai', bg: '#0c101b', c1: '#55b6ff', c2: '#38f2d5', shape: 'visor' },
    { id: 'matrix-grid', name: 'Matrix Grid', bg: '#09140f', c1: '#3ef28b', c2: '#19a966', shape: 'grid' },
    { id: 'orbital-ring', name: 'Orbital Ring', bg: '#120e1b', c1: '#c678ff', c2: '#55b6ff', shape: 'orbit' },
    { id: 'quantum-prism', name: 'Quantum Prism', bg: '#0e131e', c1: '#58d8ff', c2: '#ff6fb5', shape: 'prism' },
    { id: 'synth-horizon', name: 'Synth Horizon', bg: '#170d1a', c1: '#ff5ea8', c2: '#ffd644', shape: 'sun' },
    { id: 'neural-pulse', name: 'Neural Pulse', bg: '#0c1218', c1: '#42e098', c2: '#58b8ff', shape: 'neural' },
    { id: 'obsidian-fox', name: 'Obsidian Fox', bg: '#151014', c1: '#ff8e3c', c2: '#ffd644', shape: 'fox' },
    { id: 'laser-owl', name: 'Laser Owl', bg: '#0d111a', c1: '#70c8ff', c2: '#ffd644', shape: 'owl' },
    { id: 'glitch-mask', name: 'Glitch Mask', bg: '#130e16', c1: '#ff4f79', c2: '#3bf0ff', shape: 'mask' },
    { id: 'plasma-orb', name: 'Plasma Orb', bg: '#100d1c', c1: '#9f7bff', c2: '#ff6fb5', shape: 'orb' },
    { id: 'hex-shield', name: 'Hex Shield', bg: '#0b1416', c1: '#2de2d6', c2: '#6cf5a6', shape: 'hex' },
    { id: 'holo-astro', name: 'Holo Astro', bg: '#0c101a', c1: '#e6f1ff', c2: '#55b6ff', shape: 'astro' },
    { id: 'circuit-eye', name: 'Circuit Eye', bg: '#14110b', c1: '#ffd644', c2: '#42e098', shape: 'eye' },
    { id: 'starlight-wolf', name: 'Starlight Wolf', bg: '#0d111c', c1: '#7fa8ff', c2: '#c678ff', shape: 'wolf' },
    { id: 'pixel-ghost', name: 'Pixel Ghost', bg: '#120f1a', c1: '#ff6fb5', c2: '#7be3ff', shape: 'ghost' },
    { id: 'hyper-cube', name: 'Hyper Cube', bg: '#0c1414', c1: '#3cf2c2', c2: '#ffd644', shape: 'cube' },
    { id: 'void-cat', name: 'Void Cat', bg: '#130f18', c1: '#d18cff', c2: '#ffd644', shape: 'cat' },
    { id: 'solar-titan', name: 'Solar Titan', bg: '#18100c', c1: '#ff6b3d', c2: '#ffe066', shape: 'titan' },
    { id: 'apex-catalyst', name: 'Apex Catalyst', bg: '#0d0f14', c1: '#ffd644', c2: '#55b6ff', shape: 'catalyst' },
  ];

  function glyph(p) {
    const { c1, c2 } = p;
    switch (p.shape) {
      case 'core':
        return `<circle cx="128" cy="128" r="68" fill="none" stroke="${c1}" stroke-width="6" stroke-dasharray="14 8"/><circle cx="128" cy="128" r="44" fill="${c1}" fill-opacity="0.18" stroke="${c2}" stroke-width="5"/><circle cx="128" cy="128" r="18" fill="${c1}"/>`;
      case 'visor':
        return `<polygon points="128,44 200,96 184,194 72,194 56,96" fill="${c1}" fill-opacity="0.14" stroke="${c1}" stroke-width="6"/><rect x="74" y="106" width="108" height="24" rx="4" fill="${c2}"/><rect x="88" y="114" width="80" height="8" fill="#0c101b"/><path d="M92 160 L128 174 L164 160" fill="none" stroke="${c1}" stroke-width="5"/>`;
      case 'grid':
        return `<g fill="${c1}">${[0,1,2,3,4].flatMap((r)=>[0,1,2,3,4].map((c)=>((r+c)%2===0||r===2)?`<rect x="${56+c*30}" y="${56+r*30}" width="22" height="22" rx="3" fill="${(r===2&&c===2)?c2:c1}" fill-opacity="${(r===2||c===2)?0.95:0.45}"/>`:'')).join('')}</g>`;
      case 'orbit':
        return `<ellipse cx="128" cy="128" rx="86" ry="34" transform="rotate(-28 128 128)" fill="none" stroke="${c2}" stroke-width="6"/><ellipse cx="128" cy="128" rx="86" ry="34" transform="rotate(28 128 128)" fill="none" stroke="${c1}" stroke-width="6"/><circle cx="128" cy="128" r="28" fill="${c1}"/><circle cx="192" cy="90" r="10" fill="${c2}"/>`;
      case 'prism':
        return `<polygon points="128,44 208,188 48,188" fill="${c1}" fill-opacity="0.16" stroke="${c1}" stroke-width="6"/><polygon points="128,78 178,172 78,172" fill="${c2}" fill-opacity="0.28" stroke="${c2}" stroke-width="4"/><line x1="34" y1="138" x2="108" y2="122" stroke="#ffffff" stroke-width="4"/><line x1="150" y1="122" x2="222" y2="104" stroke="${c2}" stroke-width="5"/><line x1="152" y1="132" x2="222" y2="146" stroke="${c1}" stroke-width="5"/>`;
      case 'sun':
        return `<circle cx="128" cy="116" r="58" fill="${c2}"/><rect x="52" y="122" width="152" height="8" fill="${p.bg}"/><rect x="52" y="138" width="152" height="10" fill="${p.bg}"/><rect x="52" y="156" width="152" height="12" fill="${p.bg}"/><path d="M36 184 L220 184 M58 202 L198 202" stroke="${c1}" stroke-width="5"/>`;
      case 'neural':
        return `<g stroke="${c2}" stroke-width="4" opacity="0.8"><line x1="64" y1="76" x2="128" y2="128"/><line x1="64" y1="180" x2="128" y2="128"/><line x1="192" y1="76" x2="128" y2="128"/><line x1="192" y1="180" x2="128" y2="128"/><line x1="64" y1="76" x2="192" y2="76"/><line x1="64" y1="180" x2="192" y2="180"/></g><circle cx="64" cy="76" r="14" fill="${c1}"/><circle cx="64" cy="180" r="14" fill="${c1}"/><circle cx="192" cy="76" r="14" fill="${c2}"/><circle cx="192" cy="180" r="14" fill="${c2}"/><circle cx="128" cy="128" r="24" fill="${c1}" stroke="#fff" stroke-width="4"/>`;
      case 'fox':
        return `<polygon points="62,60 104,104 68,144" fill="${c1}"/><polygon points="194,60 152,104 188,144" fill="${c1}"/><polygon points="68,108 188,108 128,198" fill="${c1}" fill-opacity="0.92"/><polygon points="96,126 128,198 160,126" fill="${c2}" fill-opacity="0.35"/><rect x="92" y="124" width="18" height="10" fill="#101016"/><rect x="146" y="124" width="18" height="10" fill="#101016"/><polygon points="118,176 138,176 128,192" fill="#101016"/>`;
      case 'owl':
        return `<polygon points="74,64 106,86 150,86 182,64 190,152 128,200 66,152" fill="${c1}" fill-opacity="0.18" stroke="${c1}" stroke-width="6"/><circle cx="102" cy="124" r="22" fill="none" stroke="${c2}" stroke-width="6"/><circle cx="154" cy="124" r="22" fill="none" stroke="${c2}" stroke-width="6"/><circle cx="102" cy="124" r="8" fill="${c2}"/><circle cx="154" cy="124" r="8" fill="${c2}"/><polygon points="118,150 138,150 128,172" fill="${c1}"/>`;
      case 'mask':
        return `<rect x="64" y="64" width="128" height="128" rx="18" fill="${c1}" fill-opacity="0.18" stroke="${c1}" stroke-width="6"/><rect x="72" y="72" width="128" height="128" rx="18" fill="none" stroke="${c2}" stroke-width="3" opacity="0.7"/><rect x="86" y="106" width="32" height="16" fill="${c2}"/><rect x="138" y="106" width="32" height="16" fill="${c1}"/><rect x="96" y="152" width="64" height="10" fill="#ffffff"/>`;
      case 'orb':
        return `<circle cx="128" cy="128" r="72" fill="${c1}" fill-opacity="0.22"/><circle cx="128" cy="128" r="52" fill="${c2}" fill-opacity="0.35"/><circle cx="128" cy="128" r="32" fill="${c1}"/><circle cx="114" cy="112" r="10" fill="#ffffff" fill-opacity="0.85"/>`;
      case 'hex':
        return `<polygon points="128,42 198,82 198,174 128,214 58,174 58,82" fill="${c1}" fill-opacity="0.14" stroke="${c1}" stroke-width="6"/><polygon points="128,74 172,99 172,157 128,182 84,157 84,99" fill="none" stroke="${c2}" stroke-width="5"/><circle cx="128" cy="128" r="16" fill="${c2}"/>`;
      case 'astro':
        return `<circle cx="128" cy="126" r="68" fill="${c1}" fill-opacity="0.16" stroke="${c1}" stroke-width="6"/><rect x="76" y="96" width="104" height="58" rx="22" fill="${c2}" fill-opacity="0.88"/><path d="M92 112 Q128 96 164 112" fill="none" stroke="#ffffff" stroke-width="5" opacity="0.75"/>`;
      case 'eye':
        return `<path d="M40 128 Q128 56 216 128 Q128 200 40 128 Z" fill="${c1}" fill-opacity="0.16" stroke="${c1}" stroke-width="6"/><circle cx="128" cy="128" r="34" fill="none" stroke="${c2}" stroke-width="6"/><circle cx="128" cy="128" r="16" fill="${c1}"/>`;
      case 'wolf':
        return `<polygon points="66,54 96,104 62,156 128,202 194,156 160,104 190,54 146,90 110,90" fill="${c1}" fill-opacity="0.2" stroke="${c1}" stroke-width="6"/><polygon points="94,126 116,134 102,142" fill="${c2}"/><polygon points="162,126 140,134 154,142" fill="${c2}"/><polygon points="118,166 138,166 128,180" fill="${c1}"/>`;
      case 'ghost':
        return `<path d="M72 192 V112 A56 56 0 0 1 184 112 V192 L162 174 L140 192 L128 174 L116 192 L94 174 Z" fill="${c1}" fill-opacity="0.86" stroke="${c2}" stroke-width="5"/><rect x="96" y="106" width="18" height="22" rx="3" fill="#0d0f17"/><rect x="142" y="106" width="18" height="22" rx="3" fill="#0d0f17"/>`;
      case 'cube':
        return `<rect x="64" y="64" width="94" height="94" fill="none" stroke="${c1}" stroke-width="6"/><rect x="98" y="98" width="94" height="94" fill="${c2}" fill-opacity="0.14" stroke="${c2}" stroke-width="6"/><line x1="64" y1="64" x2="98" y2="98" stroke="${c1}" stroke-width="4"/><line x1="158" y1="64" x2="192" y2="98" stroke="${c1}" stroke-width="4"/><line x1="64" y1="158" x2="98" y2="192" stroke="${c1}" stroke-width="4"/><line x1="158" y1="158" x2="192" y2="192" stroke="${c1}" stroke-width="4"/>`;
      case 'cat':
        return `<polygon points="68,62 102,102 154,102 188,62 192,162 128,198 64,162" fill="${c1}" fill-opacity="0.22" stroke="${c1}" stroke-width="6"/><circle cx="102" cy="134" r="12" fill="${c2}"/><circle cx="154" cy="134" r="12" fill="${c2}"/><rect x="100" y="126" width="4" height="16" fill="#0d0f17"/><rect x="152" y="126" width="4" height="16" fill="#0d0f17"/>`;
      case 'titan':
        return `<circle cx="128" cy="128" r="54" fill="${c1}" fill-opacity="0.22" stroke="${c2}" stroke-width="6"/>${[0,45,90,135,180,225,270,315].map((a)=>`<line x1="128" y1="42" x2="128" y2="62" stroke="${c1}" stroke-width="6" transform="rotate(${a} 128 128)"/>`).join('')}<circle cx="128" cy="128" r="22" fill="${c2}"/>`;
      default:
        return `<polygon points="128,44 196,178 156,178 128,118 100,178 60,178" fill="${c1}"/><circle cx="128" cy="166" r="18" fill="${c2}"/><circle cx="128" cy="128" r="88" fill="none" stroke="${c2}" stroke-width="4" stroke-dasharray="10 10"/>`;
    }
  }

  function renderAvatarDataUri(id) {
    const p = PRESETS.find((x) => x.id === id) || PRESETS[0];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><rect width="256" height="256" rx="28" fill="${p.bg}"/><g opacity="0.16" stroke="${p.c1}" stroke-width="1"><line x1="0" y1="64" x2="256" y2="64"/><line x1="0" y1="128" x2="256" y2="128"/><line x1="0" y1="192" x2="256" y2="192"/><line x1="64" y1="0" x2="64" y2="256"/><line x1="128" y1="0" x2="128" y2="256"/><line x1="192" y1="0" x2="192" y2="256"/></g>${glyph(p)}<rect x="6" y="6" width="244" height="244" rx="24" fill="none" stroke="${p.c1}" stroke-opacity="0.45" stroke-width="4"/></svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }

  const api = {
    PRESETS,
    renderAvatarDataUri,
    list: () => PRESETS.map((p) => ({ ...p, src: renderAvatarDataUri(p.id) })),
  };
  root.CatalaizeAvatars = api;
})(typeof window !== 'undefined' ? window : globalThis);
