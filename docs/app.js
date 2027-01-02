(() => {
  "use strict";

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "#");

  const state = { index: null, edition: null, tab: "today" };

  // ---------- formatting ----------
  const dir = (v) => (v == null || Number.isNaN(v) ? "flat" : v > 0 ? "up" : v < 0 ? "down" : "flat");
  const pctText = (v) => (v == null || Number.isNaN(v) ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(2)}%`);
  const fmtPct = (v, cls = "") => `<span class="${dir(v)} ${cls}">${pctText(v)}</span>`;
  const fmtNum = (v, digits) => {
    if (v == null) return "—";
    const d = digits ?? (Math.abs(v) >= 1000 ? 0 : Math.abs(v) >= 2 ? 2 : 4);
    return v.toLocaleString("en-GB", { minimumFractionDigits: d, maximumFractionDigits: d });
  };
  const arrow = (v) => (v > 0 ? "▲" : v < 0 ? "▼" : "■");

  function sparkline(values, { w = 96, h = 26, cls = "spark", ref } = {}) {
    if (!values || values.length < 2) return "";
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const pts = values
      .map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${(h - 2 - ((v - min) / span) * (h - 4)).toFixed(1)}`)
      .join(" ");
    const trend = ref ?? values.at(-1) - values[0];
    const colour = trend >= 0 ? "var(--up)" : "var(--down)";
    return `<svg class="${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline fill="none" stroke="${colour}" stroke-width="1.4" stroke-linejoin="round" vector-effect="non-scaling-stroke" points="${pts}"/></svg>`;
  }

  // A yield's move is quoted in basis points, not as a percentage of itself.
  const isYield = (a) => a.symbol === "^TNX";
  const change = (a, key) => {
    const v = a[key];
    if (v == null) return null;
    return isYield(a) ? (a.price - a.price / (1 + v / 100)) * 100 : v;
  };
  const changeText = (a, key) => {
    const v = change(a, key);
    if (v == null) return "—";
    return isYield(a) ? `${v > 0 ? "+" : ""}${Math.round(v)}bp` : pctText(v);
  };
  const fmtChange = (a, key, cls = "") => `<span class="${dir(change(a, key))} ${cls}">${changeText(a, key)}</span>`;
  const priceText = (a) => (isYield(a) ? `${fmtNum(a.price, 2)}%` : fmtNum(a.price));

  // ---------- building blocks ----------
  const TAGS = {
    political: "Politics", financial: "Finance", notable: "Notable",
    markets: "Markets", economy: "Economy", companies: "Companies",
    energy: "Energy", ai: "AI", tech: "Tech",
  };
  const SECTIONS = { us: "United States", uk: "United Kingdom", europe: "Europe", middle_east: "Middle East", markets: "Markets", energy: "Energy and power", ai: "AI", tech: "Tech" };

  const outletNames = (s) => [...new Set((s.sources || []).map((x) => x.source))];

  function sourcesHtml(s) {
    const names = outletNames(s);
    if (!names.length) return "";
    const link = (src) => `href="${esc(safeUrl(src.link))}" target="_blank" rel="noopener"`;
    if (names.length === 1) return `<div class="srcs"><a ${link(s.sources[0])}>${esc(names[0])}</a></div>`;
    const shown = names.slice(0, 3).join(", ") + (names.length > 3 ? ` and ${names.length - 3} more` : "");
    return `<details class="srcs"><summary>${esc(shown)}</summary><ul>${s.sources
      .map((src) => `<li><a ${link(src)}><b>${esc(src.source)}</b> ${esc(src.title)}</a></li>`)
      .join("")}</ul></details>`;
  }

  // The headline opens the first source; the list under it has the rest.
  const headlineHtml = (s) =>
    s.sources?.length ? `<a href="${esc(safeUrl(s.sources[0].link))}" target="_blank" rel="noopener">${esc(s.headline)}</a>` : esc(s.headline);

  function storyHtml(s, { label, level = 3 } = {}) {
    const tag = label ?? (state.edition.mode === "fallback" ? "" : TAGS[s.category] || s.category);
    return `<article class="story">
      ${tag ? `<div class="tag ${esc(s.category)}">${esc(tag)}</div>` : ""}
      <h${level}>${headlineHtml(s)}</h${level}>
      ${s.summary ? `<p>${esc(s.summary)}</p>` : ""}
      ${sourcesHtml(s)}
    </article>`;
  }

  function panel(title, body, { meta = "", cls = "", foot = "" } = {}) {
    return `<section class="panel ${cls}">
      <h2 class="panel-head"><span>${title}</span>${meta ? `<span class="dim">${meta}</span>` : ""}</h2>
      ${body}
      ${foot ? `<div class="panel-foot">${foot}</div>` : ""}
    </section>`;
  }

  // One row per section: its name on the left, its stories side by side.
  function storyRow(title, stories) {
    return `<section class="row span-2">
      <h2>${title}</h2>
      ${stories?.length ? `<div class="row-stories">${stories.map((s) => storyHtml(s)).join("")}</div>` : '<p class="empty">Nothing significant this morning.</p>'}
    </section>`;
  }

  function notesFoot(assets) {
    return (assets || [])
      .filter((a) => a.note && !a.error)
      .map((a) => `<div><b>${esc(a.label)}</b> — ${esc(a.note)}</div>`)
      .join("");
  }

  function assetTable(assets, { cols = ["w1", "ytd", "spark"] } = {}) {
    const showW1 = cols.includes("w1");
    const rows = (assets || [])
      .map((a) => {
        if (a.error) return `<tr><td><span class="name">${esc(a.label)}</span></td><td colspan="6" class="dim">unavailable</td></tr>`;
        const sub = [isYield(a) ? "" : a.unit, a.sub].filter(Boolean).join(", ");
        return `<tr>
          <td><span class="name">${esc(a.label)}</span>${sub ? `<span class="sub">${esc(sub)}</span>` : ""}</td>
          <td>${priceText(a)}</td>
          <td>${fmtChange(a, "d1", "d1")}</td>
          ${showW1 ? `<td class="hide-sm">${fmtChange(a, "w1")}</td>` : ""}
          <td>${fmtChange(a, "m1")}</td>
          <td class="hide-sm">${fmtChange(a, "ytd")}</td>
          <td class="hide-sm">${sparkline(a.spark, { ref: a.m1 ?? undefined })}</td>
        </tr>`;
      })
      .join("");
    return `<div class="scroll-x"><table class="mkt"><thead><tr><th>Name</th><th>Last</th><th>1D</th>${
      showW1 ? '<th class="hide-sm">1W</th>' : ""
    }<th>1M</th><th class="hide-sm">YTD</th><th class="hide-sm">1M chart</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function tilesHtml(e) {
    const want = ["^GSPC", "SPUS", "^IXIC", "^FTSE"];
    const all = e.markets.indices || [];
    const tiles = want
      .map((sym) => all.find((a) => a.symbol === sym && !a.error))
      .filter(Boolean)
      .map(
        (a) => `<div class="tile">
          <div class="tile-top"><span class="tile-name">${esc(a.label)}</span>${a.ytd == null ? "" : `<span class="tile-ytd">YTD ${fmtPct(a.ytd)}</span>`}</div>
          <div class="tile-px"><span class="px">${fmtNum(a.price)}</span><span class="chg ${dir(a.d1)}">${arrow(a.d1)} ${pctText(a.d1)}</span></div>
          ${sparkline(a.spark, { cls: "", ref: a.d1 })}
          <div class="tile-foot">One month${a.sub ? `, ${esc(a.sub)}` : ""}</div>
        </div>`
      )
      .join("");
    return tiles ? `<section class="tiles span-2" aria-label="Key indices">${tiles}</section>` : "";
  }

  function moverList(list, max, { pence = false } = {}) {
    if (!list?.length) return '<div class="empty">—</div>';
    return list
      .map((m) => {
        const w = Math.max(4, Math.round((Math.abs(m.d1 || 0) / max) * 100));
        const price = m.price == null ? "" : pence ? `${fmtNum(m.price, m.price >= 100 ? 0 : 1)}p` : `$${fmtNum(m.price, 2)}`;
        return `<div class="mover">
          <div class="mover-row"><span class="t">${esc(m.ticker)}${
            m.shariah ? '<span class="shariah" title="Shariah-compliant (SPUS holding)">☪</span>' : ""
          }</span><span class="n">${esc(m.name)}</span><span class="p">${price}</span><span class="d ${dir(m.d1)}">${pctText(m.d1)}</span></div>
          <div class="bar"><i class="${dir(m.d1)}" style="width:${w}%"></i></div>
          ${m.note ? `<div class="mover-note">${esc(m.note)}</div>` : ""}
        </div>`;
      })
      .join("");
  }

  function moversPanel(title, idx, opts = {}) {
    if (!idx) return panel(title, '<div class="panel-body"><div class="empty">Movers unavailable this morning.</div></div>');
    const max = Math.max(1, ...[...(idx.gainers || []), ...(idx.losers || [])].map((m) => Math.abs(m.d1 || 0)));
    const meta = opts.legend ? "☪ Shariah-compliant" : "";
    return panel(
      title,
      `<div class="movers">
        <div><h3>Gainers</h3>${moverList(idx.gainers, max, opts)}</div>
        <div><h3>Losers</h3>${moverList(idx.losers, max, opts)}</div>
      </div>`,
      { meta }
    );
  }

  function calendarHtml(cal) {
    return `<ul class="cal">${cal
      .map((c) => {
        const m = /^(\w{3})\w*\s+(\d{1,2})\b/.exec(c.when || "");
        const date = m
          ? `<div class="cal-date"><small>${esc(m[1])}</small><strong>${esc(m[2])}</strong></div>`
          : `<div class="cal-date text">${esc(c.when)}</div>`;
        return `<li>${date}<div class="cal-event">${esc(c.event)}</div></li>`;
      })
      .join("")}</ul>`;
  }

  // ---------- tabs ----------
  const allStories = (e) => [
    ...Object.entries(e.world || {}).flatMap(([k, v]) => v.map((s) => ({ ...s, section: k }))),
    ...(e.markets.stories || []).map((s) => ({ ...s, section: "markets" })),
    ...Object.entries(e.energyTech || {}).flatMap(([k, v]) => v.map((s) => ({ ...s, section: k }))),
  ];

  // The most widely covered stories, taking at most two from any one section.
  function topStories(e, n) {
    const taken = {};
    const seen = new Set();
    return allStories(e)
      .map((s, i) => ({ s, i, n: outletNames(s).length }))
      .sort((a, b) => b.n - a.n || a.i - b.i)
      .filter(({ s }) => {
        if (seen.has(s.headline) || (taken[s.section] || 0) >= 2) return false;
        seen.add(s.headline);
        taken[s.section] = (taken[s.section] || 0) + 1;
        return true;
      })
      .slice(0, n)
      .map(({ s }) => s);
  }

  const closeDate = (e) => {
    const asOf = e.markets.indices?.find((a) => a.asOf)?.asOf;
    return asOf ? new Date(`${asOf}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "";
  };

  function glanceHtml(e) {
    const m = e.markets;
    const all = [...(m.indices || []), ...(m.commodities || []), ...(m.rates_fx || [])];
    const rows = ["^GSPC", "SPUS", "^IXIC", "^FTSE", "^TASI.SR", "GC=F", "BZ=F", "GBPUSD=X", "^TNX"]
      .map((sym) => all.find((a) => a.symbol === sym && !a.error))
      .filter(Boolean)
      .map((a) => `<tr><td>${esc(a.label)}</td><td class="sp">${sparkline(a.spark, { ref: a.m1 ?? undefined })}</td><td>${priceText(a)}</td><td>${fmtChange(a, "d1", "d1")}</td></tr>`)
      .join("");
    const close = closeDate(e);
    return panel("Markets", `${m.summary ? `<p class="session">${esc(m.summary)}</p>` : ""}<table class="glance"><tbody>${rows}</tbody></table>
      <button class="more" data-go="markets">All markets and movers</button>`, { meta: close ? `Close, ${esc(close)}` : "" });
  }

  function renderToday(e) {
    const written = e.mode === "ai" && e.headlineOfDay;
    const top = topStories(e, 9);
    // Curated editions open with the editor's line; ranked ones with the top story itself.
    const match = written ? null : top.find((s) => s.headline === e.headlineOfDay) || top[0];
    const list = top.filter((s) => s !== match).slice(0, 8);
    // Highlight figures like $1tn, £3.2bn, 2.4%, $118 in the headline.
    const figures = (t) =>
      esc(t).replace(/[$£€]?\d[\d,.]*(?:\s?(?:tn|bn|m|bps|%))?/g, (fig) => (/[$£€%]|tn|bn|bps|\d[,.]\d/.test(fig) ? `<span class="fig">${fig}</span>` : fig));
    const lead = written
      ? `<div class="lead"><h1>${figures(e.headlineOfDay)}</h1></div>`
      : match
        ? `<div class="lead"><h1>${headlineHtml(match)}</h1>${match.summary ? `<p>${esc(match.summary)}</p>` : ""}${sourcesHtml(match)}</div>`
        : "";
    const cal = e.markets.calendar;
    return `<div class="front span-2">
      <div class="front-main">
        ${lead}
        <div class="top-list">${list.map((s) => storyHtml(s, { label: SECTIONS[s.section], level: 2 })).join("")}</div>
      </div>
      <aside class="front-side">
        ${glanceHtml(e)}
        ${cal?.length ? panel("Coming up", calendarHtml(cal)) : ""}
      </aside>
    </div>`;
  }

  function renderMarkets(e) {
    const m = e.markets;
    const cal = m.calendar?.length;
    return [
      tilesHtml(e),
      m.summary ? `<p class="session wide span-2">${esc(m.summary)}</p>` : "",
      m.stories?.length ? storyRow("Market stories", m.stories) : "",
      panel("Indices", assetTable(m.indices), { meta: closeDate(e) ? `Close, ${esc(closeDate(e))}` : "", foot: notesFoot(m.indices) }),
      panel("Commodities", assetTable(m.commodities), { meta: "Front-month futures", foot: notesFoot(m.commodities) }),
      moversPanel("S&amp;P 500 movers", m.movers?.sp500, { legend: true }),
      moversPanel("FTSE 100 movers", m.movers?.ftse100, { pence: true }),
      panel("Rates and FX", assetTable(m.rates_fx, { cols: ["ytd", "spark"] }), { foot: notesFoot(m.rates_fx), cls: cal ? "" : "span-2" }),
      cal ? panel("Coming up", calendarHtml(m.calendar)) : "",
    ].join("");
  }

  const rows = (group, keys) => keys.map((k) => storyRow(SECTIONS[k], group[k])).join("");
  const renderWorld = (e) => rows(e.world, ["uk", "us", "europe", "middle_east"]);
  const renderEnergyTech = (e) => rows(e.energyTech, ["energy", "ai", "tech"]);

  function renderTicker(e) {
    const short = {
      "^GSPC": "SPX", SPUS: "SHARIAH (SPUS)", "^IXIC": "NDX", "^DJI": "DOW", "^FTSE": "FTSE", "^STOXX50E": "STOXX50",
      "^TASI.SR": "TADAWUL", "GC=F": "GOLD", "SI=F": "SILVER", "BZ=F": "BRENT", "CL=F": "WTI", "HG=F": "COPPER",
      "NG=F": "NATGAS", "GBPUSD=X": "GBPUSD", "EURUSD=X": "EURUSD", "^TNX": "US10Y",
    };
    const all = [...(e.markets.indices || []), ...(e.markets.commodities || []), ...(e.markets.rates_fx || [])];
    const items = Object.keys(short)
      .map((sym) => all.find((a) => a.symbol === sym && !a.error))
      .filter(Boolean)
      .map((a) => `<span class="tick"><b>${short[a.symbol]}</b>${priceText(a)} ${fmtChange(a, "d1")}</span>`)
      .join("");
    // Two identical copies so the scroll can loop seamlessly (animation moves by -50%).
    $("#ticker").innerHTML = items ? `${items}<span class="ticker-copy" aria-hidden="true">${items}</span>` : "";
  }

  const londonToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());

  function noticeText(e) {
    const notes = [];
    if (e.date === state.index.latest && e.date < londonToday()) notes.push("Today's edition isn't out yet. This is the most recent one.");
    if (e.mode !== "ai") {
      const err = e.error || "";
      const why = /^401|authentication|No API key/i.test(err)
        ? "The Claude API key isn't working"
        : /credit|billing|^402/i.test(err)
          ? "The Claude API account is out of credit"
          : "Claude couldn't curate this edition";
      notes.push(
        e.mode === "ranked"
          ? `${why}, so stories are ranked by how many outlets carry them.`
          : `${why}, so these are the latest headlines, unranked.`
      );
    }
    return notes.join(" ");
  }

  function render() {
    const e = state.edition;
    if (!e) return;
    const shortDate = new Date(`${e.date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
    $("#date-label").textContent = shortDate;
    $("#date-select").value = e.date;
    const t = new Date(e.generatedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
    $("#edition-info").textContent = `Built at ${t}`;
    const ok = e.stats.feeds - (e.stats.feedsFailed || 0);
    $("#status").textContent = `${e.stats.headlines} headlines from ${ok} feeds`;
    const notice = noticeText(e);
    $("#notice").hidden = !notice;
    $("#notice").textContent = notice;
    renderTicker(e);

    $$("[data-tab]").forEach((b) => {
      if (b.dataset.tab === state.tab) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
    const renderers = { today: renderToday, markets: renderMarkets, world: renderWorld, energyTech: renderEnergyTech };
    $("#content").innerHTML = renderers[state.tab](e);

    const i = state.index.dates.indexOf(e.date);
    $("#prev").disabled = i < 0 || i >= state.index.dates.length - 1;
    $("#next").disabled = i <= 0;
    const failed = e.stats.feedsFailed ? `, ${e.stats.feedsFailed} feeds unavailable` : "";
    $("#footer").textContent = `${e.stats.headlines} headlines scanned${failed}. ${e.model ? `Curated by ${e.model}. ` : ""}Prices are delayed.`;
  }

  // ---------- data ----------
  async function getJson(url) {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    return res.json();
  }

  async function loadEdition(date) {
    try {
      state.edition = await getJson(`editions/${date}.json`);
    } catch (err) {
      if (!state.edition) throw err;
      $("#date-select").value = state.edition.date;
      $("#notice").hidden = false;
      $("#notice").textContent = "That edition couldn't be loaded. Check your connection and try again.";
      return;
    }
    history.replaceState(null, "", date === state.index.latest ? location.pathname : `#${date}`);
    render();
  }

  function step(d) {
    const dates = state.index.dates;
    const i = dates.indexOf(state.edition.date) + d; // dates are newest first
    if (i >= 0 && i < dates.length) loadEdition(dates[i]);
  }

  async function loadIndex() {
    state.index = await getJson("editions/index.json");
    $("#date-select").innerHTML = state.index.dates
      .map((d) => `<option value="${esc(d)}">${new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</option>`)
      .join("");
  }

  // The installed app can stay open overnight, so look for a new edition on return.
  async function refresh() {
    if (document.visibilityState !== "visible" || !state.index || !state.edition) return;
    const wasLatest = state.edition.date === state.index.latest;
    try {
      await loadIndex();
      if (wasLatest) {
        const before = state.edition.generatedAt;
        const fresh = await getJson(`editions/${state.index.latest}.json`);
        if (fresh.generatedAt !== before) {
          state.edition = fresh;
          render();
          window.scrollTo(0, 0);
        }
      }
      $("#date-select").value = state.edition.date;
    } catch {}
  }
  document.addEventListener("visibilitychange", refresh);

  function setTab(tab) {
    if (!state.edition) return;
    state.tab = tab;
    render();
    window.scrollTo(0, 0);
  }

  $("#date-select").addEventListener("change", (ev) => loadEdition(ev.target.value));
  $("#content").addEventListener("click", (ev) => {
    const go = ev.target.closest("[data-go]");
    if (go) setTab(go.dataset.go);
  });
  $$("[data-tab]").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
  $("#prev").addEventListener("click", () => step(1));
  $("#next").addEventListener("click", () => step(-1));
  document.addEventListener("keydown", (ev) => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.target.closest?.("input, textarea, select")) return;
    const tab = { 1: "today", 2: "world", 3: "markets", 4: "energyTech" }[ev.key];
    if (tab) setTab(tab);
    else if (ev.key === "ArrowLeft") step(1);
    else if (ev.key === "ArrowRight") step(-1);
  });

  (async () => {
    try {
      await loadIndex();
      const wanted = location.hash.slice(1);
      await loadEdition(state.index.dates.includes(wanted) ? wanted : state.index.latest);
    } catch (err) {
      $("#date-label").textContent = "No edition available";
      $("#content").innerHTML = `<div class="empty span-2">The edition couldn't be loaded. Check your connection and reload. (${esc(err.message)})</div>`;
    }
  })();

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
})();
