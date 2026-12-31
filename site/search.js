/* BTL Patterns: finding a pattern or toy from a description in everyday words.
 *
 * "a small beam of light that travels and changes colour as it goes, leaving a trail of sparkles" should find
 * the comet, even though nobody wrote it up in those words. So a search isn't matched letter for letter:
 *   1. filler words are dropped ("a", "of", "that", "light", "pattern"...),
 *   2. words are cut back to their root ("travels", "travelling" -> "travel"),
 *   3. words that mean the same thing here count as one idea (beam = comet = streak; sparkle = twinkle),
 *   4. each pattern scores by how many of the ideas it has and where (its name counts most), with rare
 *      ideas worth more than common ones, and the best matches come first.
 * Everything runs in the page: nothing typed here is sent anywhere. The same file runs in Node for the tests.
 *
 * What gets searched comes from the catalogue: the name, the "looks" line, the description, the tags, the
 * words the checker measured (travels, sparkles, leaves a trail...) and the colours it saw. */
(function (root) {
  "use strict";

  const STOP = new Set(("a an and are as at be but by for from had has have i in into is it its just like my no not of on or so some such that the " +
    "their them then there these they this to up was we were what when which while who will with would you your can do does want looking look something " +
    "anything thing things kind sort one ones go goes going get gets make makes made show shows light lights led leds strip pattern patterns effect effects " +
    "across along through over out off very really also maybe please where behind it's goes as").split(/\s+/));

  // Groups of words that mean the same idea here. The first word is the idea's name.
  const GROUPS = [
    "beam comet streak dot ball blob point bolt shot meteor bullet pixel spot orb projectile",
    "travel move run race fly glide slide chase shoot sweep scroll zoom dart roll drift march wander cross travels",
    "trail tail wake afterglow streamer leaving leave leaves",
    "sparkle spark glitter twinkle shimmer glint star firefly glimmer dust speck confetti",
    "change shift cycle morph step turn fade-through",
    "colour color hue tint shade",
    "rainbow multicolour multicolor colourful colorful spectrum many-coloured prism",
    "pulse breathe throb swell heartbeat pulsing breathing",
    "fire flame candle ember coal campfire burn lava torch fireplace",
    "water ocean sea wave rain drop drip river tide surf aqua-flow",
    "calm relax soothing gentle soft mellow cozy cosy chill peaceful quiet sleepy bedtime",
    "christmas xmas holiday festive noel yuletide advent",
    "slow lazy unhurried",
    "fast quick rapid speedy energetic frantic",
    "bounce rebound ricochet back-and-forth ping pingpong",
    "flash strobe blink police siren emergency",
    "flicker waver flutter",
    "music sound audio beat song bass reactive react rhythm dance musical",
    "hourglass timer sandglass sand egg-timer",
    "game play toy arcade",
    "orange amber warm",
    "cyan teal turquoise aqua",
    "purple violet indigo lilac",
    "pink magenta rose",
    "yellow gold golden",
    "red crimson scarlet",
    "blue navy",
    "green emerald lime",
    "white pale",
    "few small tiny little single lone sparse",
    "fill whole entire full all everywhere",
    "still steady static solid constant",
    "stack pile heap tower",
    "fall falling drop-down rain-down",
    "night dark midnight",
    "aurora northern borealis",
    "burst explode explosion pop firework fireworks blast",
  ];

  // "travelling", "travels", "travelled" -> "travel". Rough on purpose: it only has to be the same for the
  // words typed and the words in the catalogue.
  function stem(w) {
    if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
    else if (w.length > 4 && w.endsWith("ies")) w = w.slice(0, -3) + "y";
    else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
    else if (w.length > 4 && w.endsWith("es")) w = w.slice(0, -2);
    else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
    if (w.length > 4 && w.endsWith("ly")) w = w.slice(0, -2);
    if (w.length > 3 && w[w.length - 1] === w[w.length - 2] && !/[aeiouls]/.test(w[w.length - 1])) w = w.slice(0, -1);   // "runn" -> "run"
    if (w.length > 3 && w.endsWith("e")) w = w.slice(0, -1);                                                           // "sparkle" = "sparkl(ing)"
    return w;
  }
  const IDEA = new Map();
  for (const g of GROUPS) { const ws = g.split(" "); for (const w of ws) IDEA.set(stem(w.replace(/-/g, "")), ws[0]); }

  // Text -> its words as [idea, root]: the idea is what the word means here, the root is the word itself
  function words(text) {
    const out = [];
    for (const raw of String(text || "").toLowerCase().normalize("NFKD").replace(/[^ -~]/g, "").split(/[^a-z0-9]+/)) {
      if (raw.length < 2 || STOP.has(raw)) continue;
      const s = stem(raw);
      if (STOP.has(s)) continue;
      out.push([IDEA.get(s) || IDEA.get(raw) || s, s]);
    }
    return out;
  }
  const ideas = (text) => words(text).map(w => w[0]);

  // How much a match counts, by where it was found
  const FIELDS = [["name", 4], ["looks", 3], ["tags", 3], ["seen", 3], ["colours", 2.5], ["description", 2], ["author", 1]];

  /* entries: [{ name, looks, description, tags, seen, colours, author, ... }] (anything else is carried along).
   * Returns an index to search many times. */
  function build(entries) {
    const docs = entries.map(e => {
      const where = new Map(), said = new Set();     // idea -> the best weight it was found at; the actual words used
      for (const [f, w] of FIELDS) {
        const v = e[f];
        for (const [id, root] of words(Array.isArray(v) ? v.join(" ") : v)) { if ((where.get(id) || 0) < w) where.set(id, w); said.add(root); }
      }
      return { entry: e, where, said };
    });
    const seenIn = new Map();
    for (const d of docs) for (const id of d.where.keys()) seenIn.set(id, (seenIn.get(id) || 0) + 1);
    return { docs, seenIn, n: docs.length };
  }

  /* The entries that fit the words typed, best first: [{ entry, score, matched: [ideas], missed: [ideas] }].
   * An empty search returns nothing (the caller shows its normal list). */
  function search(index, query) {
    const typed = new Map();                         // idea -> the roots of the words typed for it
    for (const [id, root] of words(query)) { if (!typed.has(id)) typed.set(id, []); typed.get(id).push(root); }
    const want = [...typed.keys()];
    if (!want.length) return [];
    const last = String(query || "").toLowerCase().trim().split(/[^a-z0-9]+/).pop() || "";   // still being typed
    const out = [];
    for (const d of index.docs) {
      let score = 0; const matched = [], missed = [];
      for (const id of want) {
        let w = d.where.get(id) || 0;
        // a word that's only half typed ("spar") still finds "sparkle", a little weaker
        if (!w && id.length >= 3 && id === stem(last)) for (const [k, kw] of d.where) if (k.startsWith(id) && kw * 0.6 > w) w = kw * 0.6;
        if (w) {
          const rare = Math.log(1 + index.n / (index.seenIn.get(id) || 1));        // an idea few patterns have says more
          // the very word that was typed ("comet") says more than a word that means the same ("ball")
          const exact = typed.get(id).some(r => d.said.has(r)) ? 1.5 : 1;
          score += w * (0.6 + rare) * exact; matched.push(id);
        } else missed.push(id);
      }
      if (!matched.length) continue;
      score *= 0.5 + 0.5 * matched.length / want.length;                         // having most of the ideas beats having one, strongly
      out.push({ entry: d.entry, score, matched, missed });
    }
    out.sort((a, b) => b.score - a.score || String(a.entry.name).localeCompare(String(b.entry.name)));
    // a long list of weak, one-word matches isn't an answer: keep what's reasonably close to the best
    const best = out.length ? out[0].score : 0;
    return out.filter(r => r.score >= best * 0.3);
  }

  const API = { build, search, ideas, stem };
  root.BTLSearch = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof self !== "undefined" ? self : globalThis);
