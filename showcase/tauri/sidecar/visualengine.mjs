// Catalaize v3.2.1 — Zero-Latency Real-Time Visual Explanation & Scientific Drawing Engine.
// Compiles accurate 3D models, annotated diagrams, flowcharts, timelines, math XY function plots
// (sin(x), cos(x), tan(x), x^2, x^3, log(x), e^x, sqrt(x), 1/x, polynomials), statistical charts
// (pie charts, histograms, scatter plots, bar charts), trees/graphs, and tables on pure CPU (<15ms,
// 0 GPU VRAM, 0 web search delay) paired with rich synchronized spoken narration!

const VISUAL_TRIGGER_RE = /\b(draw|visuali[sz]e|sketch|plot|graph|chart|diagram|flowchart|timeline|mind\s*map|pie\s*chart|scatter\s*plot|histogram|bar\s*chart|3d|2d|model|explain|how\s+does|how\s+do|what\s+is|show\s+me\s+how|animate|illustrate|compare|table|matrix|tree|nodes?\s+and\s+edges?|vertex|vertices)\b/i;

// Safe, pure-JS math expression evaluator for XY plotting (zero eval / Function injection!).
const MATH_TOKENS_RE = /\s*(sin|cos|tan|sec|csc|cot|asin|acos|atan|sqrt|abs|log|ln|exp|pi|e|\d+(?:\.\d+)?|[x()+\-*/^])\s*/gi;

function tokenizeMath(expr) {
  const s = String(expr || '').toLowerCase().replace(/²/g, '^2').replace(/³/g, '^3').replace(/π/g, 'pi').replace(/×/g, '*').replace(/÷/g, '/');
  const out = [];
  let idx = 0;
  MATH_TOKENS_RE.lastIndex = 0;
  let m;
  while ((m = MATH_TOKENS_RE.exec(s)) !== null) {
    if (m.index !== idx) return null; // invalid token
    idx = MATH_TOKENS_RE.lastIndex;
    out.push(m[1]);
  }
  if (idx !== s.length || !out.length) return null;
  // Insert implicit multiplication: "2x" -> "2*x", "2sin(x)" -> "2*sin(x)", ")(" -> ")*(", "x(" -> "x*("
  const expanded = [];
  const isVal = (t) => t === 'x' || t === 'pi' || t === 'e' || /^\d/.test(t) || t === ')';
  const isStart = (t) => t === 'x' || t === 'pi' || t === 'e' || t === '(' || /^(sin|cos|tan|sec|csc|cot|asin|acos|atan|sqrt|abs|log|ln|exp)$/.test(t);
  for (let i = 0; i < out.length; i++) {
    if (i > 0 && isVal(out[i - 1]) && isStart(out[i])) expanded.push('*');
    expanded.push(out[i]);
  }
  return expanded;
}

/** Compiles a safe pure-JS math expression into `(x) => number | null` without eval(). */
export function compileMathFn(expr) {
  const tokens = tokenizeMath(expr);
  if (!tokens) return null;
  return (xVal) => {
    let pos = 0;
    const peek = () => tokens[pos];
    const next = () => tokens[pos++];
    function parseExpr() {
      let left = parseTerm();
      while (peek() === '+' || peek() === '-') {
        const op = next();
        const right = parseTerm();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    }
    function parseTerm() {
      let left = parsePower();
      while (peek() === '*' || peek() === '/') {
        const op = next();
        const right = parsePower();
        left = op === '*' ? left * right : left / right;
      }
      return left;
    }
    function parsePower() {
      let base = parseUnary();
      if (peek() === '^') {
        next();
        const exp = parsePower();
        return Math.pow(base, exp);
      }
      return base;
    }
    function parseUnary() {
      if (peek() === '-') { next(); return -parseUnary(); }
      if (peek() === '+') { next(); return parseUnary(); }
      return parsePrimary();
    }
    function parsePrimary() {
      const t = next();
      if (t == null) return NaN;
      if (t === '(') {
        const v = parseExpr();
        if (peek() === ')') next();
        return v;
      }
      if (t === 'x') return xVal;
      if (t === 'pi') return Math.PI;
      if (t === 'e') return Math.E;
      if (/^\d/.test(t)) return Number(t);
      const arg = peek() === '(' ? (next(), (() => { const v = parseExpr(); if (peek() === ')') next(); return v; })()) : parseUnary();
      switch (t) {
        case 'sin': return Math.sin(arg);
        case 'cos': return Math.cos(arg);
        case 'tan': return Math.tan(arg);
        case 'sec': return 1 / Math.cos(arg);
        case 'csc': return 1 / Math.sin(arg);
        case 'cot': return 1 / Math.tan(arg);
        case 'asin': return Math.asin(arg);
        case 'acos': return Math.acos(arg);
        case 'atan': return Math.atan(arg);
        case 'sqrt': return arg >= 0 ? Math.sqrt(arg) : NaN;
        case 'abs': return Math.abs(arg);
        case 'log': return arg > 0 ? Math.log10(arg) : NaN;
        case 'ln': return arg > 0 ? Math.log(arg) : NaN;
        case 'exp': return Math.exp(arg);
        default: return NaN;
      }
    }
    try {
      const v = parseExpr();
      return Number.isFinite(v) ? v : null;
    } catch {
      return null;
    }
  };
}

/** Samples a math function cleanly on [xMin, xMax], splitting automatically across vertical asymptotes (e.g. tan(x), 1/x). */
export function sampleMathPlots(expr, { xMin = -6.28, xMax = 6.28, yClip = 6, steps = 110, tone = 'accent', label } = {}) {
  const fn = compileMathFn(expr);
  if (!fn) return [];
  const segments = [];
  let cur = [];
  const dx = (xMax - xMin) / steps;
  let prevY = null;
  for (let i = 0; i <= steps; i++) {
    const x = xMin + i * dx;
    const y = fn(x);
    const outOfRange = y == null || Math.abs(y) > yClip;
    const jump = !outOfRange && prevY != null && Math.abs(y - prevY) > yClip * 0.9;
    if (outOfRange || jump) {
      if (cur.length >= 2) segments.push(cur);
      cur = [];
      prevY = null;
      if (!outOfRange) {
        cur.push([+x.toFixed(3), +y.toFixed(3)]);
        prevY = y;
      }
    } else {
      cur.push([+x.toFixed(3), +y.toFixed(3)]);
      prevY = y;
    }
  }
  if (cur.length >= 2) segments.push(cur);
  // Respect draw.mjs max 4 plots per graph card: pick the clearest central branches!
  const chosen = segments.length <= 4 ? segments : segments.slice(Math.floor((segments.length - 4) / 2), Math.floor((segments.length - 4) / 2) + 4);
  return chosen.map((points, idx) => ({
    points,
    tone,
    ...(idx === 0 ? { label: label || `y = ${expr}` } : {}),
  }));
}

/** Detects explicit math function plotting requests (sin(x), tan(x), cos(x), x^2, log(x), e^x, 1/x, etc.). */
export function matchMathPlotScene(rawText) {
  const text = String(rawText || '').trim();
  if (!/\b(sin|cos|tan|sec|csc|cot|sqrt|log|ln|exp|parabola|cubic|sine|cosine|tangent|xy\s*plane|plot|graph)\b|x\s*\^\s*\d|1\s*\/\s*x|e\s*\^\s*x/i.test(text)) return null;
  if (!/\b(plot|graph|draw|visuali[sz]e|show|explain|how\s+does|curve|wave|xy\s*plane|function)\b/i.test(text)) return null;

  // Normalize spoken forms ("sine x", "tan x", "x squared", "e to the x")
  const normalized = text
    .replace(/\bsine\s*(?:of\s*)?x\b/gi, 'sin(x)')
    .replace(/\bcosine\s*(?:of\s*)?x\b/gi, 'cos(x)')
    .replace(/\btangent\s*(?:of\s*)?x\b/gi, 'tan(x)')
    .replace(/\b(sin|cos|tan|log|ln|sqrt)\s+x\b/gi, '$1(x)')
    .replace(/\bx\s*squared\b/gi, 'x^2')
    .replace(/\bx\s*cubed\b/gi, 'x^3')
    .replace(/\bparabola\b/gi, 'x^2')
    .replace(/\be\s+to\s+the\s+(?:power\s+(?:of\s+)?)?x\b/gi, 'exp(x)');

  const exprRe = /(?:(?:\d+\s*\*?\s*)?(?:sin|cos|tan|sec|csc|cot|sqrt|abs|log|ln|exp)\s*\([^)]{1,24}\)|(?:(?:\d+\s*\*?\s*)?x\s*\^\s*\d+(?:\s*[+-]\s*\d+\s*\*?\s*x?)?(?:\s*[+-]\s*\d+)?)|1\s*\/\s*x)/gi;
  const found = [...new Set((normalized.match(exprRe) || []).map((e) => e.replace(/\s+/g, '')))].slice(0, 2);
  if (!found.length) return null;

  const isTan = found.some((f) => /tan|sec|csc|cot|1\/x/i.test(f));
  const isLog = found.every((f) => /log|ln|sqrt/i.test(f));
  const isTrig = found.some((f) => /sin|cos|tan|sec|csc|cot/i.test(f));
  const xMin = isLog ? 0.05 : isTan ? -4.5 : isTrig ? -6.28 : -5;
  const xMax = isLog ? 10 : isTan ? 4.5 : isTrig ? 6.28 : 5;
  const yClip = isTan ? 5 : isTrig ? 1.5 : 12;
  const tones = ['accent', 'coral', 'teal', 'amber'];

  const plots = [];
  const dots = [];
  found.forEach((expr, i) => {
    const segs = sampleMathPlots(expr, { xMin, xMax, yClip, tone: tones[i % tones.length], label: `y = ${expr}` });
    for (const s of segs) if (plots.length < 4) plots.push(s);
    const fn = compileMathFn(expr);
    if (fn) {
      const y0 = fn(0);
      if (y0 != null && Math.abs(y0) <= yClip) dots.push({ x: 0, y: +y0.toFixed(2), label: `(0, ${+y0.toFixed(2)})` });
      if (/^sin\(x\)$/i.test(expr)) {
        dots.push({ x: 1.57, y: 1, label: 'Peak (π/2, 1)' }, { x: 3.14, y: 0, label: 'Zero (π, 0)' });
      } else if (/^cos\(x\)$/i.test(expr)) {
        dots.push({ x: 1.57, y: 0, label: 'Zero (π/2, 0)' }, { x: 3.14, y: -1, label: 'Trough (π, -1)' });
      } else if (/^tan\(x\)$/i.test(expr)) {
        dots.push({ x: 0.79, y: 1, label: '(π/4, 1)' });
      }
    }
  });
  if (!plots.length) return null;

  const yVals = plots.flatMap((p) => p.points.map((pt) => pt[1]));
  const yMin = isTrig && !isTan ? -1.4 : Math.max(-yClip, Math.floor(Math.min(-1, ...yVals)));
  const yMax = isTrig && !isTan ? 1.4 : Math.min(yClip, Math.ceil(Math.max(1, ...yVals)));

  const summary = found.includes('tan(x)')
    ? 'Plotting y = tan(x) on the XY plane. It repeats every pi radians, crosses zero at multiples of pi, and shoots toward infinity at vertical asymptotes like plus or minus pi over 2 where cos(x) hits zero.'
    : found.includes('sin(x)') && found.includes('cos(x)')
      ? 'Plotting sin(x) and cos(x) together on the XY plane. Both are smooth periodic waves oscillating between minus 1 and 1 every 2 pi, with cos(x) leading sin(x) by a quarter cycle.'
      : found.includes('sin(x)')
        ? 'Plotting y = sin(x) on the XY plane. It starts at zero, rises smoothly to a peak of 1 at pi over 2, returns to zero at pi, and repeats every 2 pi radians.'
        : `Plotting ${found.map((f) => `y = ${f}`).join(' and ')} on the XY coordinate plane with key points marked.`;

  const steps = found.map((f) => {
    if (/^sin\(x\)$/i.test(f)) return { tex: 'y = \\sin(x), T = 2\\pi', note: 'Smooth periodic wave in [-1, 1]; passes through (0, 0)' };
    if (/^cos\(x\)$/i.test(f)) return { tex: 'y = \\cos(x), T = 2\\pi', note: 'Shifted π/2 left of sin(x); starts at (0, 1)' };
    if (/^tan\(x\)$/i.test(f)) return { tex: 'y = \\tan(x) = \\frac{\\sin x}{\\cos x}, T = \\pi', note: 'Vertical asymptotes at x = ±π/2, ±3π/2' };
    if (/x\^2/i.test(f)) return { tex: `y = ${f}`, note: 'Symmetric U-shaped parabola; slope grows linearly' };
    return { tex: `y = ${f}`, note: `Evaluated across x ∈ [${xMin}, ${xMax}]` };
  });

  return {
    id: `math-plot:${found.join(',')}`,
    title: `XY Graph: ${found.join(' & ')}`,
    narration: summary,
    beats: [
      {
        say: summary,
        marks: [
          { kind: 'graph', title: `XY Plane · ${found.join(', ')}`, x_range: [xMin, xMax], y_range: [yMin, yMax], plots, dots: dots.slice(0, 6) },
          { kind: 'math', title: 'Function Properties', steps },
        ],
      },
    ],
  };
}

/** Detects statistical visual requests: Pie Chart, Histogram, Scatter Plot, Bar Chart. */
export function matchStatChartScene(rawText) {
  const text = String(rawText || '').trim();
  if (!/\b(pie\s*chart|donut\s*chart|histogram|scatter\s*plot|bar\s*chart|normal\s+distribution|bell\s+curve|correlation)\b/i.test(text)) return null;
  if (!/\b(draw|show|make|create|plot|visuali[sz]e|explain|example|what\s+is)\b/i.test(text)) return null;

  // Parse user-supplied label:value pairs like "Chrome 65, Edge 15, Safari 20"
  const pairs = [];
  const pairRe = /([A-Za-z][A-Za-z0-9 _-]{1,20})\s*[:=]?\s*(\d+(?:\.\d+)?)\s*%?/g;
  const cleaned = text.replace(/^.*?\b(?:of|for|with|showing)\b/i, '');
  let pm;
  while ((pm = pairRe.exec(cleaned)) !== null && pairs.length < 8) {
    const lbl = pm[1].trim();
    const val = Number(pm[2]);
    if (lbl && !/^(a|an|the|and|or|to|in|on|pie|bar|chart|plot|histogram|scatter|with|of)$/i.test(lbl) && Number.isFinite(val) && val > 0) {
      pairs.push({ label: lbl, value: val });
    }
  }
  const tones = ['accent', 'teal', 'amber', 'coral', 'lilac', 'sky', 'lime'];

  if (/\b(pie\s*chart|donut\s*chart)\b/i.test(text)) {
    const slices = (pairs.length >= 2 ? pairs : [
      { label: 'Core Work', value: 42 },
      { label: 'Learning', value: 24 },
      { label: 'Meetings', value: 18 },
      { label: 'Rest & Fun', value: 16 },
    ]).map((s, i) => ({ ...s, tone: tones[i % tones.length] }));
    const total = slices.reduce((a, b) => a + b.value, 0);
    const narration = `Here is a live pie chart breaking down ${slices.length} slices totaling ${total}. Each wedge shows its exact share of the whole so you can spot the largest slice at a glance.`;
    return {
      id: 'stat-pie',
      title: 'Pie Chart',
      narration,
      beats: [{ say: narration, marks: [{ kind: 'pie', title: pairs.length >= 2 ? 'Custom Pie Chart' : 'Proportion Breakdown', slices }] }],
    };
  }

  if (/\bscatter\s*plot|correlation\b/i.test(text)) {
    const dots = [
      { x: 1, y: 2.1, label: 'Low' }, { x: 2, y: 3.4 }, { x: 2.7, y: 4.1 },
      { x: 3.5, y: 5.0 }, { x: 4.2, y: 5.6 }, { x: 5.0, y: 6.8 },
      { x: 5.8, y: 7.2 }, { x: 6.6, y: 8.5 }, { x: 7.4, y: 9.1, label: 'High' },
    ];
    const trend = [{ points: [[0.8, 1.8], [7.8, 9.6]], tone: 'coral', label: 'Trend line (r ≈ +0.97)' }];
    const narration = 'Here is a scatter plot showing strong positive correlation. Each dot represents one paired X-Y observation, and the glowing trend line reveals how Y rises steadily as X increases.';
    return {
      id: 'stat-scatter',
      title: 'Scatter Plot',
      narration,
      beats: [{ say: narration, marks: [{ kind: 'graph', title: 'Scatter Plot · Correlation', x_range: [0, 8.5], y_range: [0, 10.5], plots: trend, dots }] }],
    };
  }

  if (/\b(histogram|normal\s+distribution|bell\s+curve)\b/i.test(text)) {
    const bars = [
      { label: '0-20', value: 4, tone: 'sky' },
      { label: '20-40', value: 14, tone: 'teal' },
      { label: '40-60', value: 36, tone: 'accent' },
      { label: '60-80', value: 29, tone: 'accent' },
      { label: '80-90', value: 12, tone: 'teal' },
      { label: '90-100', value: 5, tone: 'sky' },
    ];
    const narration = 'Here is a frequency histogram showing how values cluster into bins. Most observations peak around the 40 to 80 center forming a classic bell-shaped distribution, with fewer values in the outer tails.';
    return {
      id: 'stat-histogram',
      title: 'Histogram',
      narration,
      beats: [{ say: narration, marks: [{ kind: 'bars', title: 'Frequency Histogram', bars, unit: '%' }] }],
    };
  }

  if (/\bbar\s*chart\b/i.test(text) && pairs.length >= 2) {
    const bars = pairs.map((p, i) => ({ ...p, tone: tones[i % tones.length] }));
    const narration = `Here is your bar chart comparing ${bars.map((b) => `${b.label} at ${b.value}`).join(', ')}.`;
    return {
      id: 'stat-bars',
      title: 'Bar Chart',
      narration,
      beats: [{ say: narration, marks: [{ kind: 'bars', title: 'Comparison Bar Chart', bars }] }],
    };
  }
  return null;
}

// High-accuracy instant multi-beat scientific & conceptual scenes (0 web search, <15ms compile, ALL 4 pillars!).
const INSTANT_SCENES = [
  {
    id: 'black-hole',
    re: /\bblack\s*holes?\b/i,
    build: () => ({
      id: 'black-hole',
      title: 'Anatomy of a Black Hole',
      narration: 'A black hole forms when massive gravity collapses matter into a singularity surrounded by an event horizon where even light cannot escape. Superheated gas spirals into a glowing accretion disk, bends light around the photon sphere, and fires twin relativistic jets from the poles.',
      beats: [
        {
          say: 'Here is a live 3D black hole: dark event horizon at the center, glowing photon sphere, spinning accretion disk, and twin relativistic jets.',
          marks: [
            {
              kind: 'model',
              title: '3D Black Hole Structure',
              parts: [
                { shape: 'sphere', at: [0, 0, 0], size: [1.35, 1.35, 1.35], tone: 'white', label: 'Event Horizon', motion: { do: 'pulse', secs: 3.2 } },
                { shape: 'torus', at: [0, 0, 0], size: [1.85, 1.85, 0.25], rot: [1.35, 0.2, 0], tone: 'amber', label: 'Photon Sphere', motion: { do: 'spin', axis: 'y', secs: 4.5 } },
                { shape: 'torus', at: [0, 0, 0], size: [3.2, 3.2, 0.35], rot: [1.35, 0.2, 0], tone: 'coral', label: 'Accretion Disk', motion: { do: 'spin', axis: 'y', secs: 7.0 } },
                { shape: 'torus', at: [0, 0, 0], size: [2.4, 2.4, 0.18], rot: [0.15, 0, 0], tone: 'sky', label: 'Gravitational Lensing', motion: { do: 'spin', axis: 'z', secs: 10.0 } },
                { shape: 'cone', at: [0, 2.15, 0], size: [0.55, 2.2, 0.55], rot: [0, 0, 0], tone: 'accent', label: 'Relativistic Jet (N)', motion: { do: 'pulse', secs: 2.2 } },
                { shape: 'cone', at: [0, -2.15, 0], size: [0.55, 2.2, 0.55], rot: [3.14, 0, 0], tone: 'accent', label: 'Relativistic Jet (S)', motion: { do: 'pulse', secs: 2.2 } },
              ],
            },
            {
              kind: 'table',
              title: 'Key Regions of a Black Hole',
              columns: ['Region', 'Physics', 'What Happens'],
              rows: [
                ['Singularity', 'Infinite density core', 'Spacetime curvature diverges'],
                ['Event Horizon', 'r_s = 2GM / c²', 'Point of no return for light'],
                ['Photon Sphere', '1.5 × r_s orbit', 'Light orbits in unstable rings'],
                ['Accretion Disk', 'Superheated plasma', 'Emits X-rays & bright glow'],
                ['Relativistic Jets', 'Magnetic polar beams', 'Particles flung near light speed'],
              ],
            },
          ],
        },
        {
          say: 'The event horizon radius grows directly with mass via the Schwarzschild formula, while intense gravity bends background starlight into a luminous halo.',
          marks: [
            {
              kind: 'math',
              title: 'Schwarzschild Radius',
              steps: [
                { tex: 'r_s = \\frac{2 G M}{c^2}', note: 'Escape velocity equals speed of light c' },
                { tex: '\\text{Sun Mass} \\to r_s \\approx 3 \\text{ km}', note: 'Entire Sun squeezed to 3 km radius' },
              ],
            },
          ],
        },
      ],
    }),
  },
  {
    id: 'photosynthesis',
    re: /\bphotosynthesis\b/i,
    build: () => ({
      id: 'photosynthesis',
      title: 'Photosynthesis — How Plants Turn Light Into Energy',
      narration: 'Photosynthesis is how plants turn sunlight, water, and carbon dioxide into sugar and oxygen. Roots pull water up through the stem, leaves catch sunlight in green chloroplasts, and two stages—Light Reactions and the Calvin Cycle—produce glucose and release fresh oxygen.',
      beats: [
        {
          say: 'Sunlight strikes the canopy leaves while roots absorb water and minerals upward through the trunk.',
          marks: [
            {
              kind: 'model',
              title: '3D Tree & Sunlight Diagram',
              parts: [
                { shape: 'sphere', at: [2.4, 2.3, 0], size: [1.0, 1.0, 1.0], tone: 'amber', label: 'Sunlight (Photons)', motion: { do: 'pulse', secs: 2.5 } },
                { shape: 'sphere', at: [0, 1.35, 0], size: [2.3, 1.7, 2.3], tone: 'lime', label: 'Leaves (Chloroplasts + CO₂)', motion: { do: 'pulse', secs: 4.0 } },
                { shape: 'cylinder', at: [0, -0.35, 0], size: [0.55, 2.1, 0.55], tone: 'coral', label: 'Stem / Xylem (H₂O up)' },
                { shape: 'cone', at: [0, -1.65, 0], size: [2.1, 0.9, 2.1], rot: [3.14, 0, 0], tone: 'teal', label: 'Roots (H₂O + Minerals)' },
              ],
            },
            {
              kind: 'flow',
              title: 'Photosynthesis Energy Flow',
              flow: true,
              animate: true,
              nodes: [
                { id: 'sun', text: 'Sunlight + Leaves', shape: 'round', tone: 'amber' },
                { id: 'roots', text: 'Roots absorb H₂O', shape: 'round', tone: 'sky' },
                { id: 'light', text: 'Light Reactions (Thylakoid)', shape: 'box', tone: 'lime' },
                { id: 'calvin', text: 'Calvin Cycle (+ CO₂)', shape: 'box', tone: 'teal' },
                { id: 'out', text: 'Glucose (C₆H₁₂O₆) + O₂', shape: 'round', tone: 'accent' },
              ],
              links: [
                { from: 'sun', to: 'light', label: 'Photons', flow: true },
                { from: 'roots', to: 'light', label: 'H₂O splits → O₂', flow: true },
                { from: 'light', to: 'calvin', label: 'ATP + NADPH', flow: true },
                { from: 'calvin', to: 'out', label: 'Sugar made', flow: true },
              ],
            },
          ],
        },
        {
          say: 'Six carbon dioxide and six water molecules combine with light energy to build one glucose molecule and release six oxygen molecules.',
          marks: [
            {
              kind: 'math',
              title: 'Photosynthesis Equation',
              steps: [
                { tex: '6\\text{CO}_2 + 6\\text{H}_2\\text{O} + \\text{Light} \\to \\text{C}_6\\text{H}_{12}\\text{O}_6 + 6\\text{O}_2', note: 'Inputs: Carbon Dioxide + Water + Sunlight -> Outputs: Glucose + Oxygen' },
              ],
            },
          ],
        },
      ],
    }),
  },
  {
    id: 'llm-transformer',
    re: /\b(how\s+(?:does|do)\s+(?:an?\s+)?llm|large\s+language\s+model|transformer|neural\s+network|attention\s+mechanism)\b/i,
    build: () => ({
      id: 'llm-transformer',
      title: 'How an LLM & Neural Network Works',
      narration: 'An LLM breaks your text into numeric tokens, turns them into high-dimensional embedding vectors, and multiplies Query, Key, and Value matrices inside Transformer Attention layers so every word sees the full context. Finally, a softmax layer predicts the highest-probability next token, one by one.',
      beats: [
        {
          say: 'Watch the live pipeline: your prompt is tokenized, embedded into vectors, multiplied through Self-Attention matrices, and decoded into the next token.',
          marks: [
            {
              kind: 'flow',
              title: 'LLM & Transformer Neural Pipeline',
              flow: true,
              animate: true,
              nodes: [
                { id: 'in', text: 'Input Text', shape: 'round', tone: 'sky' },
                { id: 'tok', text: 'Tokenizer → IDs', shape: 'box', tone: 'teal' },
                { id: 'emb', text: 'Vector Embeddings', shape: 'box', tone: 'amber' },
                { id: 'att', text: 'Matrix Attention (Q·Kᵀ)', shape: 'diamond', tone: 'accent' },
                { id: 'ffn', text: 'Neural MLP Layers', shape: 'box', tone: 'lilac' },
                { id: 'out', text: 'Softmax → Next Token', shape: 'round', tone: 'lime' },
              ],
              links: [
                { from: 'in', to: 'tok', label: 'Split', flow: true },
                { from: 'tok', to: 'emb', label: 'Lookup', flow: true },
                { from: 'emb', to: 'att', label: 'Matrix Multiply', flow: true },
                { from: 'att', to: 'ffn', label: 'Context Weights', flow: true },
                { from: 'ffn', to: 'out', label: 'Probabilities', flow: true },
              ],
            },
            {
              kind: 'model',
              title: '3D Tensor & Matrix Layers',
              parts: [
                { shape: 'box', at: [-2.2, 0, 0], size: [0.6, 2.2, 1.4], tone: 'sky', label: 'Input Embeddings', motion: { do: 'pulse', secs: 2.8 } },
                { shape: 'box', at: [-0.7, 0, 0], size: [0.7, 2.5, 1.8], tone: 'accent', label: 'Attention Q·Kᵀ', motion: { do: 'spin', axis: 'y', secs: 6 } },
                { shape: 'box', at: [0.8, 0, 0], size: [0.7, 2.5, 1.8], tone: 'lilac', label: 'MLP Weights W', motion: { do: 'spin', axis: 'y', secs: 6 } },
                { shape: 'sphere', at: [2.2, 0, 0], size: [0.9, 0.9, 0.9], tone: 'lime', label: 'Output Token', motion: { do: 'pulse', secs: 2.0 } },
              ],
            },
          ],
        },
        {
          say: 'At the heart of every layer is scaled dot-product matrix attention, which scores how strongly each word relates to every other word.',
          marks: [
            {
              kind: 'math',
              title: 'Matrix Self-Attention Formula',
              steps: [
                { tex: '\\text{Attention}(Q, K, V) = \\text{softmax}\\left(\\frac{Q K^T}{\\sqrt{d_k}}\\right) V', note: 'Dot-product matrix multiplication weighs relevant context tokens' },
              ],
            },
          ],
        },
      ],
    }),
  },
  {
    id: 'time-loop',
    re: /\btime\s*loops?\b/i,
    build: () => ({
      id: 'time-loop',
      title: 'How a Time Loop Works',
      narration: 'A time loop—called a Closed Timelike Curve in physics—bends cause and effect into a repeating cycle where an ending event triggers its own beginning. Depending on the model, events either repeat identically, keep memories across resets, or branch into a new timeline once a break condition is met.',
      beats: [
        {
          say: 'In a time loop, spacetime curves back onto itself so the outcome at the reset point feeds straight back into the origin.',
          marks: [
            {
              kind: 'model',
              title: '3D Closed Timelike Curve',
              parts: [
                { shape: 'torus', at: [0, 0, 0], size: [2.6, 2.6, 0.45], rot: [1.1, 0.3, 0], tone: 'accent', label: 'Spacetime Loop', motion: { do: 'spin', axis: 'y', secs: 6.5 } },
                { shape: 'sphere', at: [1.3, 0, 0], size: [0.55, 0.55, 0.55], tone: 'amber', label: 'Origin Event T₀', motion: { do: 'orbit', around: [0, 0, 0], secs: 4.5 } },
                { shape: 'sphere', at: [-1.3, 0, 0], size: [0.45, 0.45, 0.45], tone: 'coral', label: 'Reset Trigger', motion: { do: 'pulse', secs: 2.2 } },
              ],
            },
            {
              kind: 'flow',
              title: 'Causal Time Loop Cycle',
              flow: true,
              animate: true,
              nodes: [
                { id: 't0', text: 'T₀: Loop Begins', shape: 'round', tone: 'sky' },
                { id: 'act', text: 'Events Unfold', shape: 'box', tone: 'teal' },
                { id: 'chk', text: 'Break Condition?', shape: 'diamond', tone: 'amber' },
                { id: 'rst', text: 'Reset → Jump to T₀', shape: 'box', tone: 'coral' },
                { id: 'esc', text: 'New Timeline Freed', shape: 'round', tone: 'lime' },
              ],
              links: [
                { from: 't0', to: 'act', label: 'Forward', flow: true },
                { from: 'act', to: 'chk', label: 'Reach end', flow: true },
                { from: 'chk', to: 'rst', label: 'No', flow: true },
                { from: 'rst', to: 't0', label: 'Loop back', flow: true },
                { from: 'chk', to: 'esc', label: 'Yes', flow: true },
              ],
            },
          ],
        },
        {
          say: 'Compare the three classic time-loop theories side by side: Fixed Bootstrap loops, Memory-Retaining Reset loops, and Multiverse Branching.',
          marks: [
            {
              kind: 'table',
              title: 'Time Loop Models Compared',
              columns: ['Model', 'Can Change Past?', 'Example'],
              rows: [
                ['Novikov Fixed Loop', 'No', 'Dark / Predestination'],
                ['Memory Reset Loop', 'Yes (learns)', 'Groundhog Day / Edge of Tomorrow'],
                ['Multiverse Branch', 'Spawns branch', 'Many-Worlds Quantum Split'],
              ],
            },
          ],
        },
      ],
    }),
  },
  {
    id: 'matrix-multiplication',
    re: /\bmatrix\s+(?:multiplication|calculations?|product)\b/i,
    build: () => ({
      id: 'matrix-multiplication',
      title: 'Matrix Multiplication Explained Visually',
      narration: 'Matrix multiplication combines every row of the first matrix with every column of the second by multiplying matching pairs and summing them up. An m-by-n matrix times an n-by-p matrix always produces an m-by-p result—the exact core operation behind 3D graphics and AI neural networks.',
      beats: [
        {
          say: 'Take Row i of Matrix A and Column j of Matrix B, multiply corresponding elements, and add them to get cell C(i, j).',
          marks: [
            {
              kind: 'flow',
              title: 'Row × Column Dot Product',
              flow: true,
              animate: true,
              nodes: [
                { id: 'r', text: 'Row 1 of A: [1, 2]', shape: 'box', tone: 'sky' },
                { id: 'c', text: 'Col 1 of B: [5, 7]', shape: 'box', tone: 'amber' },
                { id: 'm', text: '(1×5) + (2×7)', shape: 'diamond', tone: 'accent' },
                { id: 'o', text: 'Cell C₁₁ = 19', shape: 'round', tone: 'lime' },
              ],
              links: [
                { from: 'r', to: 'm', label: 'Row', flow: true },
                { from: 'c', to: 'm', label: 'Column', flow: true },
                { from: 'm', to: 'o', label: 'Sum = 19', flow: true },
              ],
            },
            {
              kind: 'math',
              title: 'Worked 2×2 Matrix Product',
              steps: [
                { tex: 'C_{ij} = \\sum_{k=1}^{n} A_{ik} B_{kj}', note: 'Inner dimensions (n) must match' },
                { tex: 'C_{11} = 1(5) + 2(7) = 19, C_{12} = 1(6) + 2(8) = 22', note: 'First row of result matrix' },
                { tex: 'C_{21} = 3(5) + 4(7) = 43, C_{22} = 3(6) + 4(8) = 50', note: 'Second row of result matrix' },
              ],
            },
          ],
        },
      ],
    }),
  },
  {
    id: 'binary-tree-graph',
    re: /\b(binary\s+(?:search\s+)?tree|graph\s+theory|nodes?\s+and\s+edges?)\b/i,
    build: () => ({
      id: 'binary-tree-graph',
      title: 'Tree & Graph Structure (Nodes & Edges)',
      narration: 'A graph connects vertices—called nodes—using edges. In a binary search tree, every left child is smaller than its parent and every right child is larger, letting you find any item in logarithmic O of log N time.',
      beats: [
        {
          say: 'Each circle is a vertex or node, and each arrow is a directed edge splitting smaller values left and larger values right.',
          marks: [
            {
              kind: 'flow',
              title: 'Binary Search Tree (Nodes & Edges)',
              flow: true,
              animate: true,
              nodes: [
                { id: 'n50', text: 'Root: 50', shape: 'round', tone: 'accent' },
                { id: 'n30', text: '30', shape: 'round', tone: 'sky' },
                { id: 'n70', text: '70', shape: 'round', tone: 'amber' },
                { id: 'n20', text: '20', shape: 'round', tone: 'teal' },
                { id: 'n40', text: '40', shape: 'round', tone: 'teal' },
                { id: 'n60', text: '60', shape: 'round', tone: 'lime' },
                { id: 'n80', text: '80', shape: 'round', tone: 'lime' },
              ],
              links: [
                { from: 'n50', to: 'n30', label: '< 50', flow: true },
                { from: 'n50', to: 'n70', label: '> 50', flow: true },
                { from: 'n30', to: 'n20', label: '< 30' },
                { from: 'n30', to: 'n40', label: '> 30' },
                { from: 'n70', to: 'n60', label: '< 70' },
                { from: 'n70', to: 'n80', label: '> 70' },
              ],
            },
          ],
        },
      ],
    }),
  },
];

/**
 * Compiles an instant zero-latency visual explanation (<15ms, 0 LLM tokens, 0 web search)
 * when the prompt asks to explain/draw/plot a supported scientific, mathematical, or statistical visual.
 */
export function matchInstantVisual(rawText) {
  const text = String(rawText || '').trim();
  if (!text || text.length > 260) return null;
  if (!VISUAL_TRIGGER_RE.test(text)) return null;
  // Don't hijack explicit code/file editing or web-news requests
  if (/\b(write\s+(?:python|js|javascript|code|script)|in\s+my\s+file|latest\s+news|today'?s)\b/i.test(text)) return null;

  const mathScene = matchMathPlotScene(text);
  if (mathScene) return mathScene;

  const statScene = matchStatChartScene(text);
  if (statScene) return statScene;

  for (const sc of INSTANT_SCENES) {
    if (sc.re.test(text)) return sc.build(text);
  }
  return null;
}

/** Returns true when ANY arbitrary user request asks for visual drawing/explanation so the LLM Director kicks in. */
export function wantsVisualExplanation(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return false;
  return /\b(draw|visuali[sz]e|sketch|plot|pie\s*chart|scatter\s*plot|histogram|bar\s*chart|flowchart|timeline|diagram|mind\s*map|3d\s+model|2d\s+figure|show\s+me\s+(?:how|visually)|explain\s+(?:with\s+a\s+)?(?:diagram|visual|graph|chart|drawing|how))\b/i.test(text);
}

/** Strong directive injected for ANY arbitrary visual request so the LLM NEVER returns a silent/lazy stub. */
export function visualDirectorPrompt(avatarName = 'JARVIS') {
  return [
    `[REAL-TIME VISUAL DIRECTOR (${avatarName})]`,
    'The user wants a complete, accurate VISUAL + SPOKEN explanation right on screen:',
    '1. DO NOT waste time searching Google for standard scientific, math, or conceptual diagrams — draw directly immediately.',
    '2. Call the `draw` tool with rich, accurate multi-part visuals (`model` for 3D animated structures, `flow` with `flow: true, animate: true` for processes/nodes & edges, `graph` for XY plots & scatter plots, `pie` for pie charts, `bars` for bar charts/histograms, `timeline` for events, `mindmap` for trees, `table` for comparisons, `math` for formulas).',
    '3. ALWAYS pair the drawing with clear, engaging spoken narration explaining EVERY labeled part (NEVER stop after drawing with "Oh this is fine for you" or a blank reply!).',
  ].join('\n');
}

/** Parallel Speculative Visual Pre-Compiler: compiles scenes in RAM while the user is still mid-sentence! */
export function createVisualPrecompiler() {
  let cached = null; // { text, scene, at }
  return {
    feedInterim(partial) {
      const t = String(partial || '').trim();
      if (t.length < 10) return null;
      const scene = matchInstantVisual(t);
      if (scene) cached = { text: t, scene, at: Date.now() };
      return scene;
    },
    consume(finalText) {
      const direct = matchInstantVisual(finalText);
      if (cached && Date.now() - cached.at <= 12_000 && direct && direct.id === cached.scene?.id) {
        const hit = cached.scene;
        cached = null;
        return hit;
      }
      cached = null;
      return direct;
    },
    clear() { cached = null; },
  };
}
