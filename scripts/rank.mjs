// Builds an edition without AI. Groups headlines that cover the same story,
// scores each story by how many separate outlets carry it, filters out soft
// news, and fills each section with its best distinct stories.

const STOP = new Set(
  `a an the and or but of to in on at by for from with without as is are was were be been being has have had do does did will would
  can could may might should must it its this that these those he she they his her their our your we you i who what when where why how
  after before over under into out up down off about against amid among between during than then there here more most new news latest
  says say said tell told get set make take live update first last year day week month time people one two three not no yes all also just
  now still back via per vs report analysis watch video exclusive breaking us uk`.split(/\s+/)
);

// "BBC Politics" and "BBC" are one newsroom, so they count once.
const FAMILIES = [
  [/bbc/i, "BBC"], [/guardian/i, "The Guardian"], [/sky/i, "Sky News"], [/npr/i, "NPR"], [/cnbc/i, "CNBC"],
  [/politico/i, "Politico"], [/the verge/i, "The Verge"], [/techcrunch/i, "TechCrunch"], [/^(ft|financial times)$/i, "FT"],
  [/france ?24/i, "France 24"], [/marketwatch/i, "MarketWatch"],
];
export const outlet = (source = "") => FAMILIES.find(([re]) => re.test(source))?.[1] || source.trim();

// Newsrooms whose headlines and descriptions are reliable enough to lead with.
const TRUSTED = /^(BBC|The Guardian|Sky News|NPR|CNBC|Politico|Politico Europe|FT|France 24|DW|Euronews|Al Jazeera|The National|Arab News|Reuters|AP News|Associated Press|Bloomberg(\.com)?|MarketWatch|The Verge|TechCrunch|Ars Technica|MIT Tech Review|OilPrice|Utility Week|Current.?|The Wall Street Journal|The Economist|Barron's|The New York Times)$/i;

const SOFT =
  /\b(quiz|recipe|horoscope|celebrit|concerts?|festival|box office|movies?|films?|tv (show|series)|netflix|album|singer|actor|actress|fashion|football|premier league|cricket|rugby|tennis|golf|f1|nfl|nba|olympic|world cup|best (of|cars|films|books|gadgets|laptops)|top \d+|top picks|gift guide|things to (do|know)|how to|review|deals?:|podcast|rest in peace|tribute|photos?|in pictures|lottery|harry potter|royal family|dating|recap|crossword|what is an?|all you need to know|you need to know|explained|remembers)\b/i;
const OPINION = /^(opinion|comment|editorial|letters?|watch|video|listen|poll|fact check|analysis|podcast|in pictures|the papers|the year|this year,|why|how)\b|\b(i|i[’']m|i[’']ve|my|cartoonists?)\b|\?$/i;
const PROMO = /\b(showcases?|end-to-end|solutions?|award|webinar|sponsored|press release|announces? partnership|launches new platform|market size|cagr|stock price target|should you buy|shares to buy)\b/i;

const TOPIC = {
  us: /\b(u\.?s\.?|america\w*|trump|congress|senat\w+|white house|washington|pentagon|supreme court|democrat\w*|republican\w*|federal|fbi|new york|california|texas|florida|governor)\b/i,
  uk: /\b(uk|u\.k\.|brit\w+|england|english|scot\w+|wales|welsh|northern ireland|london|westminster|downing street|mps?|labour|tor(y|ies)|nhs|ofgem|ofcom|hmrc|bank of england|met office|king charles)\b/i,
  europe: /\b(eu|europe\w*|brussels|german\w*|berlin|french|france|paris|macron|ital\w+|spain|spanish|poland|polish|ukrain\w+|kyiv|russia\w*|putin|moscow|nato|dutch|netherlands|belgi\w+|swed\w+|norw\w+|denmark|danish|greenland|finland|finnish|hungar\w+|greece|greek|portug\w+|romania\w*|serbia\w*|swiss|switzerland|austria\w*|ecb|eurozone|ireland|irish|czech|bulgaria\w*)\b/i,
  middle_east: /\b(middle east|gulf|gcc|saudi\w*|riyadh|uae|emirat\w+|dubai|abu dhabi|qatar\w*|doha|kuwait\w*|bahrain\w*|oman\w*|iran\w*|tehran|iraq\w*|israel\w*|gaza|palestin\w+|west bank|leban\w+|hezbollah|hamas|syria\w*|yemen\w*|houthis?|jordan\w*|egypt\w*|turkey|turkish|hormuz|red sea)\b/i,
  energy: /\b(energy|power (grid|station|plant|cut|supply)|grid|electricity|neso|ofgem|national grid|substation|transmission|interconnector|offshore wind|wind farm|solar|batter(y|ies)|nuclear (power|plant|reactor)|renewables?|oil|gas|lng|opec|crude|brent|pipeline|blackouts?|hydrogen|net zero)\b/i,
  ai: /\b(ai|a\.i\.|artificial intelligence|openai|anthropic|claude|chatgpt|gemini|deepmind|llms?|chatbots?|nvidia|data cent(re|er)s?|machine learning|copilot)\b/i,
  tech: /\b(tech\w*|apple|google|microsoft|meta|amazon|tesla|spacex|samsung|chips?|semiconductor\w*|software|cyber\w*|hack\w*|smartphones?|iphone|android|app|apps|social media|tiktok|x|robot\w*|satellites?|rocket|broadband|internet|online|computer\w*|quantum|startup|data)\b/i,
  markets: /\b(stocks?|shares|markets?|wall street|ftse|nasdaq|s&p|dow|bonds?|yields?|gilts?|inflation|interest rates?|rate (cut|hike|rise)s?|central banks?|fed|bank of england|ecb|gdp|econom\w+|recession|earnings|profits?|ipo|merger|takeover|acquisition|tariffs?|dollar|sterling|pound|euro|gold|oil|bitcoin|investors?|retail\w*|jobs|unemployment)\b/i,
};

const FINANCIAL =
  /\b(econom\w+|inflation|interest rates?|gdp|budget|tax(es)?|tariffs?|trade (deal|war|talks)|exports?|stocks?|shares|investors?|bank(s|ing)?|profits?|jobs|unemployment|wages?|administration for|insolven\w+|retailer|takeover|merger|ipo|billion|bn|energy bills|prices?|funding|central bank|sovereign wealth)\b/i;
const POLITICAL =
  /\b(government|president|prime minister|minister|parliament|congress|senat\w+|election\w*|vot(e|es|ers|ing)|polic(y|ies)|party|trump|putin|starmer|burnham|diplomat\w*|sanctions?|ceasefire|truce|peace|war|strikes? (on|against|hit)|airstrikes?|air strikes?|military|troops|missiles?|drones?|nato|summit|court|law|bill|mps?|treaty|nuclear deal|un|u\.n\.|security council)\b/i;
const ECONOMY = /\b(inflation|interest rates?|rate (cut|hike|rise)s?|central banks?|fed|federal reserve|bank of england|ecb|gdp|econom\w+|recession|unemployment|jobs|wages?|tariffs?|budget|tax(es)?)\b/i;
const COMPANIES = /\b(earnings|profits?|ipo|merger|takeover|acqui\w+|ceo|deal|administration|retailer|company|firm|plc|inc|layoffs|job cuts)\b/i;

const stem = (w) => w.replace(/(’s|'s)$/, "").replace(/(ies)$/, "y").replace(/(ing|ed|es|s)$/, (m, _g, i) => (i > 3 ? "" : m));
function words(text) {
  return (text || "")
    .toLowerCase()
    .replace(/\bu\.s\.?/g, "us")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9'’]+/)
    .map((w) => w.replace(/^['’]+|['’]+$/g, ""))
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem)
    .filter((w) => w.length > 1);
}

function vectorise(items) {
  const docs = items.map((it) => ({ title: new Set(words(it.title)), desc: new Set(words(it.desc)) }));
  const df = new Map();
  for (const d of docs) for (const w of new Set([...d.title, ...d.desc])) df.set(w, (df.get(w) || 0) + 1);
  return docs.map((d) => {
    const v = new Map();
    const add = (w, k) => v.set(w, (v.get(w) || 0) + k * Math.log(1 + items.length / df.get(w)));
    d.title.forEach((w) => add(w, 1));
    d.desc.forEach((w) => add(w, 0.35));
    const norm = Math.hypot(...v.values()) || 1;
    for (const [w, x] of v) v.set(w, x / norm);
    return v;
  });
}

const cosine = (a, b) => {
  if (a.size > b.size) [a, b] = [b, a];
  let s = 0;
  for (const [w, x] of a) if (b.has(w)) s += x * b.get(w);
  return s;
};

// Average-link grouping: a story only joins a group it resembles as a whole,
// which stops a big running story from swallowing everything that mentions it.
export function groupStories(items, threshold = 0.12) {
  const vecs = vectorise(items);
  let groups = items.map((_, i) => [i]);
  const sim = items.map((_, i) => items.map((__, j) => (i === j ? 1 : j < i ? 0 : cosine(vecs[i], vecs[j]))));
  for (let i = 0; i < items.length; i++) for (let j = 0; j < i; j++) sim[i][j] = sim[j][i];
  const link = sim.map((row) => row.slice()); // summed similarity between groups
  const alive = new Set(groups.keys());
  for (;;) {
    let best = threshold;
    let pair = null;
    const ids = [...alive];
    for (let x = 0; x < ids.length; x++)
      for (let y = x + 1; y < ids.length; y++) {
        const a = ids[x];
        const b = ids[y];
        if (link[a][b] === 0) continue;
        const s = link[a][b] / (groups[a].length * groups[b].length);
        if (s > best) [best, pair] = [s, [a, b]];
      }
    if (!pair) break;
    const [a, b] = pair;
    groups[a] = groups[a].concat(groups[b]);
    alive.delete(b);
    for (const k of alive) if (k !== a) link[a][k] = link[k][a] = link[a][k] + link[b][k];
  }
  return [...alive].map((id) => ({ ids: groups[id], sim }));
}

const SECTIONS = ["us", "uk", "europe", "middle_east", "markets", "energy", "ai", "tech"];
const WORLD = new Set(["us", "uk", "europe", "middle_east"]);

function quality(it) {
  let q = 0;
  if (TRUSTED.test(outlet(it.source))) q += 1.5;
  if (it.desc) q += 1;
  if (OPINION.test(it.title)) q -= 3;
  if (SOFT.test(it.title)) q -= 2.5;
  if (PROMO.test(it.title)) q -= 2;
  if (it.title.length > 130) q -= 0.5;
  if (/\bpage \d+$/i.test(it.title)) q -= 5; // an index page, not a story
  return q;
}

function tidySummary(desc, title) {
  let s = (desc || "").trim();
  if (!s || s.toLowerCase() === title.toLowerCase()) return "";
  if (s.length >= 215 && !/[.!?]["'”’]?$/.test(s)) {
    const end = Math.max(s.lastIndexOf(". "), s.lastIndexOf("? "), s.lastIndexOf("! "));
    s = end > 70 ? s.slice(0, end + 1) : `${s.slice(0, s.lastIndexOf(" ")).replace(/[,;:–—-]+$/, "")}…`;
  }
  return s;
}

function category(section, text) {
  if (section === "markets") return ECONOMY.test(text) ? "economy" : COMPANIES.test(text) ? "companies" : "markets";
  if (!WORLD.has(section)) return section;
  if (/\b(interest rates?|inflation|gdp|central bank|bank of england|ecb)\b/i.test(text)) return "financial";
  if (FINANCIAL.test(text) && !/\b(strikes?|missiles?|killed|war)\b/i.test(text)) return "financial";
  return POLITICAL.test(text) ? "political" : "notable";
}

export function rankStories(items, now = Date.now()) {
  const stories = groupStories(items).map(({ ids, sim }) => {
    const members = ids.map((i) => items[i]);
    const outlets = new Set(members.map((m) => outlet(m.source)));
    const newest = Math.max(...members.map((m) => Date.parse(m.published || "") || 0));
    const age = newest ? (now - newest) / 3600000 : 24;
    const q = members.map(quality).sort((a, b) => b - a);
    const best = q[0];
    const typical = q[q.length >> 1];
    return {
      ids, sim, members, outlets,
      score: 2.2 * Math.log2(1 + outlets.size) + best * 0.6 + typical * 0.8 + Math.max(0, 1 - age / 30),
      best,
    };
  });

  const options = [];
  for (const story of stories) {
    if (story.best < 0) continue; // nothing but soft news, opinion or promotion
    for (const section of SECTIONS) {
      const own = story.members.filter((m) => m.section === section);
      if (!own.length) continue;
      const text = own.map((m) => `${m.title}. ${m.desc || ""}`).join(" ");
      const titles = own.map((m) => m.title).join(". ");
      const inTitle = TOPIC[section].test(titles);
      // World feeds such as DW and Al Jazeera carry global news, so a story
      // must actually be about the section it is filed under.
      if (!inTitle && !TOPIC[section].test(text) && section !== "uk" && section !== "us") continue;
      const share = own.length / story.members.length;
      options.push({
        story, section, own,
        score: story.score + share * 1.5 + (inTitle ? 1.5 : 0),
        category: category(section, titles),
      });
    }
  }
  options.sort((a, b) => b.score - a.score);

  const picked = Object.fromEntries(SECTIONS.map((s) => [s, []]));
  const used = new Set();
  const alike = (a, b) => Math.max(...a.ids.flatMap((i) => b.ids.map((j) => a.sim[i][j])));
  for (const opt of options) {
    const list = picked[opt.section];
    if (used.has(opt.story) || list.length >= 3) continue;
    if (WORLD.has(opt.section) && list.filter((p) => p.category === opt.category).length >= 2) continue;
    if (list.some((p) => alike(p.story, opt.story) > 0.3)) continue;
    used.add(opt.story);
    list.push(opt);
  }

  const order = (m) => quality(m) + Math.max(0, 1 - (now - (Date.parse(m.published || "") || 0)) / 86400000);
  const toStory = ({ story, own, category: cat }) => {
    const lead = [...own].sort((a, b) => order(b) - order(a))[0];
    const described = lead.desc ? lead : [...story.members].filter((m) => m.desc).sort((a, b) => order(b) - order(a))[0];
    const rest = story.members.filter((m) => m !== lead).sort((a, b) => order(b) - order(a));
    return {
      category: cat,
      headline: lead.title,
      summary: tidySummary(described?.desc, lead.title),
      item_ids: [lead, ...rest].map((m) => m.id),
    };
  };
  const out = Object.fromEntries(SECTIONS.map((s) => [s, picked[s].map(toStory)]));
  const top = SECTIONS.flatMap((s) => picked[s]).sort((a, b) => b.score - a.score)[0];
  return { sections: out, top: top ? toStory(top).headline : "" };
}

// Two plain sentences on the last session, straight from the price data.
export function sessionSummary(snapshots) {
  const find = (sym) => Object.values(snapshots).flat().find((a) => a.symbol === sym && !a.error && a.d1 != null);
  const move = (a, name) => `${name} ${Math.abs(a.d1) < 0.05 ? "was flat" : `${a.d1 > 0 ? "rose" : "fell"} ${Math.abs(a.d1).toFixed(1)}%`}`;
  const join = (parts) => (parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0]);
  const list = (pairs) => pairs.map(([sym, name]) => [find(sym), name]).filter(([a]) => a).map(([a, name]) => move(a, name));
  const indices = list([["^GSPC", "the S&P 500"], ["^IXIC", "the Nasdaq"], ["^FTSE", "the FTSE 100"]]);
  const other = list([["BZ=F", "Brent crude"], ["GC=F", "gold"], ["GBPUSD=X", "the pound against the dollar"]]);
  const sentence = (parts) => (parts.length ? `${join(parts).replace(/^./, (c) => c.toUpperCase())}.` : "");
  return [sentence(indices), sentence(other)].filter(Boolean).join(" ");
}

export function curateByCoverage({ items, snapshots }) {
  const { sections: s, top } = rankStories(items);
  return {
    draft: {
      headline_of_day: top,
      markets: { summary: sessionSummary(snapshots), stories: s.markets, asset_notes: [], mover_notes: [], calendar: [] },
      world: { us: s.us, uk: s.uk, europe: s.europe, middle_east: s.middle_east },
      energy_tech: { energy: s.energy, ai: s.ai, tech: s.tech },
    },
  };
}
