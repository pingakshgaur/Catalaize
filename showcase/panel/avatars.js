// Catalaize v3.3.4 — 12 Studio-Rendered Techy Aesthetic 256x256 Profile Avatars.
// Stored as crisp 256x256 JPEGs in showcase/panel/avatars/ (zero stretch, 1:1 square).
(function (root) {
  const PRESETS = [
    { id: 'apex-catalyst', name: 'Apex Catalyst', file: 'avatars/apex-catalyst.jpg' },
    { id: 'holo-astro', name: 'Holo Astro', file: 'avatars/holo-astro.jpg' },
    { id: 'obsidian-fox', name: 'Obsidian Fox', file: 'avatars/obsidian-fox.jpg' },
    { id: 'starlight-wolf', name: 'Starlight Wolf', file: 'avatars/starlight-wolf.jpg' },
    { id: 'laser-owl', name: 'Laser Owl', file: 'avatars/laser-owl.jpg' },
    { id: 'void-cat', name: 'Void Cat', file: 'avatars/void-cat.jpg' },
    { id: 'glitch-mask', name: 'Glitch Mask', file: 'avatars/glitch-mask.jpg' },
    { id: 'orbital-ring', name: 'Orbital Ring', file: 'avatars/orbital-ring.jpg' },
    { id: 'plasma-orb', name: 'Plasma Orb', file: 'avatars/plasma-orb.jpg' },
    { id: 'neural-pulse', name: 'Neural Pulse', file: 'avatars/neural-pulse.jpg' },
    { id: 'hex-shield', name: 'Hex Shield', file: 'avatars/hex-shield.jpg' },
    { id: 'synth-horizon', name: 'Synth Horizon', file: 'avatars/synth-horizon.jpg' },
  ];

  function resolveAvatar(id) {
    return PRESETS.find((x) => x.id === id) || PRESETS[0];
  }

  function renderAvatarDataUri(id) {
    return resolveAvatar(id).file;
  }

  const api = {
    PRESETS,
    resolveAvatar,
    renderAvatarDataUri,
    list: () => PRESETS.map((p) => ({ ...p, src: p.file })),
  };
  root.CatalaizeAvatars = api;
})(typeof window !== 'undefined' ? window : globalThis);
