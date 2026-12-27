// The chosen sidekick: the LED matrix dither blob, without the drips, with the agent layer on top.
// Each look gets its own signature colour palette (Jarvis yellow orb, Ultren electric blue, Sarah rose, etc.).
Jarvis.register(Jarvis.ditherKit({
  id: 'sidekick', label: 'Sidekick', matrix: true, pixel: 1.3, glow: 0.55, speed: 80, perLookColor: true,
  pal: Jarvis.LOOK_PALETTES?.jarvis ?? [[24, 18, 4], [128, 86, 8], [228, 168, 22], [255, 214, 68], [255, 248, 204]],
  plugin: (kit) => Jarvis.agentPlugin?.(kit) ?? null,
}));
