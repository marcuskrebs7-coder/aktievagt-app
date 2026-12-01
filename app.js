"use strict";
/* Aktievagt – app. Data hentes krypteret (data.enc.json) og dekrypteres i browseren med din kode. */

const LAGER_KODE = "aktievagt-kode";
const LAGER_FANE = "aktievagt-fane";
let DATA = null;
let fane = "oversigt";

// ---------- Hjælpere ----------
const $ = (s, el = document) => el.querySelector(s);
function lagerHent(k) { try { return localStorage.getItem(k); } catch { return null; } }
function lagerGem(k, v) { try { localStorage.setItem(k, v); } catch { /* privat tilstand */ } }
function lagerSlet(k) { try { localStorage.removeItem(k); } catch { /* */ } }

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function safeUrl(u) { return /^https?:\/\//i.test(u || "") ? esc(u) : "#"; }
const nf = (dec) => new Intl.NumberFormat("da-DK", { minimumFractionDigits: dec, maximumFractionDigits: dec });
function tal(x, dec = 0) { return x == null || isNaN(x) ? "–" : nf(dec).format(x); }
function pct(x, dec = 1, fortegn = true) {
  if (x == null || isNaN(x)) return "–";
  if (Math.abs(x) < Math.pow(10, -dec) / 2) x = 0;
  return (fortegn && x > 0 ? "+" : "") + nf(dec).format(x) + "\u00a0%";
}
function kr(x) { return x == null ? "–" : (x > 0 ? "+" : "") + tal(x) + "\u00a0kr."; }
function klasse(x) { return x == null ? "" : x > 0 ? "op" : x < 0 ? "ned" : ""; }
function valuta(v) { return v === "GBp" ? "pence" : v; }
const MD = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
function datoKort(s) { const d = new Date(s); return `${d.getDate()}. ${MD[d.getMonth()]}`; }
function datoLang(s) { const d = new Date(s); return `${d.getDate()}. ${MD[d.getMonth()]} ${d.getFullYear()}`; }
const PIL = { positiv: "▲ positiv", negativ: "▼ negativ", neutral: "● neutral" };
function chip(v) {
  if (!v) return "";
  return `<span class="chip ${v.retning}">${PIL[v.retning]}</span>`;
}

// ---------- Kryptering ----------
function b64(s) { return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }
async function dekrypter(pakke, kode) {
  const raa = await crypto.subtle.importKey("raw", new TextEncoder().encode(kode), "PBKDF2", false, ["deriveKey"]);
  const noegle = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: b64(pakke.salt), iterations: pakke.iter, hash: "SHA-256" },
    raa, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  const klar = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(pakke.iv) }, noegle, b64(pakke.data));
  return JSON.parse(new TextDecoder().decode(klar));
}
async function hentPakke() {
  const r = await fetch("data.enc.json?t=" + Date.now(), { cache: "no-store" });
  if (!r.ok) throw new Error("Kunne ikke hente data (" + r.status + ")");
  return r.json();
}

// ---------- Login ----------
async function start() {
  const gemt = lagerHent(LAGER_KODE);
  if (gemt) {
    try { await indlaes(gemt); return; } catch (e) { if (e.name !== "OperationError") return visFejlSide(e); }
  }
  visLogin();
}
function visLogin(besked = "") {
  $("#app").hidden = true;
  $("#login").hidden = false;
  $("#login-fejl").textContent = besked;
  $("#kode").focus();
}
$("#login-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const kode = $("#kode").value;
  const knap = $("#login-knap");
  knap.disabled = true; knap.textContent = "Åbner …";
  try {
    await indlaes(kode);
    if ($("#husk").checked) lagerGem(LAGER_KODE, kode); else lagerSlet(LAGER_KODE);
  } catch (e) {
    $("#login-fejl").textContent = e.name === "OperationError" ? "Forkert kode." : (e.message || "Noget gik galt.");
  } finally {
    knap.disabled = false; knap.textContent = "Åbn";
  }
});
async function indlaes(kode) {
  const pakke = await hentPakke();
  DATA = await dekrypter(pakke, kode);
  $("#login").hidden = true;
  $("#app").hidden = false;
  const naar = (iso) => {
    const g = new Date(iso);
    const dag = new Date().toDateString() === g.toDateString() ? "i dag" : datoKort(iso);
    return dag + " kl. " + g.toLocaleTimeString("da-DK", { hour: "2-digit", minute: "2-digit" });
  };
  const kurserNyere = DATA.kurser_opdateret && new Date(DATA.kurser_opdateret) > new Date(DATA.genereret);
  $("#opdateret").textContent = kurserNyere
    ? `Kurser ${naar(DATA.kurser_opdateret)} · analyse ${naar(DATA.genereret)}`
    : "Opdateret " + naar(DATA.genereret);
  const gemtFane = lagerHent(LAGER_FANE);
  visFane(["oversigt", "aktier", "koeb", "sikkerhed"].includes(gemtFane) ? gemtFane : "oversigt");
}
function visFejlSide(e) {
  $("#login").hidden = false;
  $("#login-fejl").textContent = e.message || "Kunne ikke hente data. Tjek din forbindelse.";
}
$("#opdater").addEventListener("click", async () => {
  const kode = lagerHent(LAGER_KODE);
  if (!kode) return visLogin();
  $("#opdater").textContent = "…";
  try { await indlaes(kode); } catch (e) { visLogin(e.name === "OperationError" ? "Koden er ændret. Skriv den nye." : e.message); }
  $("#opdater").textContent = "⟳";
});

// ---------- Faner ----------
$("#faner").addEventListener("click", (ev) => {
  const b = ev.target.closest("button[data-fane]");
  if (b) visFane(b.dataset.fane);
});
function visFane(navn) {
  fane = navn;
  lagerGem(LAGER_FANE, navn);
  document.querySelectorAll("#faner button").forEach(b => b.classList.toggle("aktiv", b.dataset.fane === navn));
  const titler = { oversigt: "Aktievagt", aktier: "Dine aktier", koeb: "Mulige køb", sikkerhed: "Træfsikkerhed" };
  $("#top-titel").textContent = titler[navn];
  const el = $("#indhold");
  el.innerHTML = { oversigt: oversigt, aktier: aktierListe, koeb: koebListe, sikkerhed: sikkerhed }[navn]();
  efterRender(el);
  window.scrollTo(0, 0);
}

// ---------- Oversigt ----------
function oversigt() {
  const p = DATA.portefolje;
  let h = `<section class="kort">
    <div class="daempet">Samlet værdi</div>
    <div class="helt">${tal(p.vaerdi)} kr.</div>
    <div class="nogletal-raekke">
      <span>I dag <b class="${klasse(p.dag_kr)}">${kr(p.dag_kr)} (${pct(p.dag_pct, 2)})</b></span>
      <span>Gevinst <b class="${klasse(p.gevinst_kr)}">${kr(p.gevinst_kr)} (${pct(p.gevinst_pct)})</b></span>
    </div>
    <div class="graf" data-graf="historik"></div>
    <div class="perioder" data-perioder="historik">
      ${[["1M", 31], ["3M", 92], ["6M", 183], ["1Å", 366]].map(([n, d]) =>
        `<button data-dage="${d}" class="${d === 366 ? "aktiv" : ""}">${n}</button>`).join("")}
    </div>
    <div class="forklaring">Værdien af dine nuværende beholdninger. Stiplet linje: hvad du har betalt.</div>
  </section>`;

  h += `<section class="kort"><h2>Vigtigt i dag</h2>`;
  if (!DATA.vigtigt.length) h += `<p class="tom">Intet særligt i dag.</p>`;
  else h += `<ul class="liste vigtigt">${DATA.vigtigt.map(v => {
    const findes = v.ticker && [...DATA.aktier, ...DATA.muligheder].some(x => x.ticker === v.ticker);
    const indhold = `<span class="ik">${esc(v.ikon)}</span><span class="vt">${fed(v.tekst)}</span>`;
    return findes
      ? `<li><button class="vigtigt-knap" data-aktie="${esc(v.ticker)}">${indhold}<span class="pil">›</span></button></li>`
      : `<li>${indhold}</li>`;
  }).join("")}</ul>`;
  h += `</section>`;

  if (DATA.verden) {
    h += `<section class="kort"><h2>Verden og markederne</h2><p>${esc(DATA.verden.overblik)}</p>`;
    for (const t of DATA.verden.temaer) {
      h += `<h3>${esc(t.tema)}</h3><p>${esc(t.forklaring)}</p>`;
      if (t.beroerte.length) h += `<div class="daempet" style="font-size:13px">Berører: ${t.beroerte.map(x => esc(navnFor(x))).join(", ")}</div>`;
      if (t.kilder.length) h += `<div style="font-size:13px;margin-top:4px">${t.kilder.map(k =>
        `<a href="${safeUrl(k.link)}" target="_blank" rel="noopener">${esc(k.titel)}</a>`).join(" · ")}</div>`;
    }
    h += `</section>`;
  }

  // Fordeling
  const sek = Object.entries(DATA.sektorer);
  h += `<section class="kort"><h2>Fordeling på brancher</h2><div class="soejler">${sek.map(([n, v]) => soejle(n, v, 100, pct(v, 0, false))).join("")}</div>`;
  h += `<h3>Valuta</h3><div class="soejler">${Object.entries(DATA.valutaer).map(([n, v]) => soejle(valuta(n), v, 100, pct(v, 0, false))).join("")}</div></section>`;
  h += `<p class="ansvar">${esc(DATA.ai_status)} Kurser fra Yahoo Finance, nyheder fra Google News. Ikke investeringsrådgivning. AI og tal-signaler kan tage fejl.</p>`;
  return h;
}
function fed(t) { return esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>"); }
function navnFor(ticker) {
  const a = [...DATA.aktier, ...DATA.muligheder].find(x => x.ticker === ticker);
  return a ? a.navn : ticker;
}
function soejle(navn, v, maks, label) {
  const b = Math.max(0, Math.min(100, (v / maks) * 100));
  return `<div class="soejle"><span>${esc(navn)}</span><span class="spor"><span class="fyld" style="left:0;width:${b}%"></span></span><span class="v">${label}</span></div>`;
}
function signalSoejle(navn, v) {
  const b = Math.abs(v) * 50;
  const venstre = v >= 0 ? 50 : 50 - b;
  return `<div class="soejle"><span>${esc(navn)}</span><span class="spor"><span class="fyld ${v < 0 ? "neg" : ""}" style="left:${venstre}%;width:${b}%"></span><span class="midt"></span></span><span class="v">${tal(v, 2)}</span></div>`;
}

// ---------- Aktieliste ----------
function aktierListe() {
  return `<section class="kort"><ul class="liste">${DATA.aktier.map(a => `<li>
    <button class="raekke" data-aktie="${esc(a.ticker)}">
      <span class="navn">${esc(a.navn)}</span>
      <span class="hoejre">${tal(a.kurs, 2)} ${esc(valuta(a.valuta))}</span>
      <span class="under">${a.fond ? "Indeksfond" : chip(a.ai) || esc(a.sektor)} · andel ${pct(a.vaegt, 0, false)}</span>
      <span class="hoejre under"><span class="${klasse(a.dag_pct)}">${pct(a.dag_pct)}</span> i dag · <span class="${klasse(a.gevinst_pct)}">${pct(a.gevinst_pct, 0)}</span> i alt</span>
    </button></li>`).join("")}</ul></section>
    <div style="margin-top:4px">${testNote(true)}</div>
    <p class="ansvar">Tryk på en aktie for AI-vurdering, nyheder, nøgletal og graf.</p>`;
}

function koebListe() {
  if (!DATA.muligheder.length) return `<section class="kort"><p class="tom">Ingen aktier på søgelisten ser særligt lovende ud i dag.</p></section>`;
  return `<p class="daempet" style="font-size:14px;margin:4px 4px 12px">Aktier du ikke ejer, der scorer højt på tal-signalerne. Kandidater, der er værd at undersøge nærmere.</p>
  <div style="margin:0 0 12px">${testNote(true)}</div>
  <section class="kort"><ul class="liste">${DATA.muligheder.map(a => `<li>
    <button class="raekke" data-aktie="${esc(a.ticker)}">
      <span class="navn">${esc(a.navn)}</span>
      <span class="hoejre">${tal(a.kurs, 2)} ${esc(valuta(a.valuta))}</span>
      <span class="under">${chip(a.ai) || `<span class="chip">tal-signal ${tal(a.score, 2)}</span>`} · ${esc(a.sektor)}</span>
      <span class="hoejre under">${a.afkast_12m != null ? `<span class="${klasse(a.afkast_12m)}">${pct(a.afkast_12m, 0)}</span> 12 mdr.` : ""}</span>
      <span class="under" style="grid-column:1/-1">${esc([...a.grunde, ...a.noter].join(", "))}</span>
    </button></li>`).join("")}</ul></section>`;
}

// ---------- Detalje ----------
document.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-aktie]");
  if (b) visDetalje(b.dataset.aktie);
});
$("#tilbage").addEventListener("click", () => history.back());
window.addEventListener("popstate", () => { $("#detalje").hidden = true; document.body.style.overflow = ""; });

function testNote(kort = false) {
  const t = (DATA.ai_test || []).filter(x => x.antal >= 20);
  const periode = (h) => h >= 55 ? `${Math.round(h / 21)} måneder` : `${Math.round(h / 5)} uger`;
  let tekst;
  if (t.length) {
    const dele = t.map(x => `${periode(x.horisont)}: ${pct(x.hitrate * 100, 0, false)} rigtige`).join(", ");
    const daarlig = t.every(x => x.hitrate < 0.55);
    tekst = daarlig
      ? `I test på perioden ${datoKort(t.map(x => x.fra).sort()[0])}–${datoKort(t.map(x => x.til).sort().at(-1))} ramte AI'ens vurderinger ikke bedre end tilfældigt (${dele}; 50 % = gætning). Tal-signalerne gjorde det heller ikke bedre.`
      : `I test ramte AI'en: ${dele} (50 % = gætning). Testperioden er kort, så tag det med forbehold.`;
  } else {
    tekst = "AI-vurderinger har i test ikke vist sig bedre end tilfældigt til at forudsige kurser.";
  }
  const brug = " Brug vurderingen som perspektiv på nyhederne, ikke som købs- eller salgssignal.";
  return `<div class="note">ⓘ ${esc(kort ? tekst.split(" (")[0] + "." : tekst)}${esc(brug)}</div>`;
}

function vurderingKort(navn, v, hoved = true) {
  if (!v) return "";
  let h = `<section class="kort"><div class="vurdering-top"><h2 style="margin:0">Vurdering fra ${esc(navn)}</h2><span class="daempet" style="font-size:13px">næste ca. 4 uger</span></div>
    <div class="stor-retning ${v.retning === "positiv" ? "op" : v.retning === "negativ" ? "ned" : ""}" style="margin-top:8px">${PIL[v.retning]}</div>
    <div class="daempet" style="font-size:14px">Sikkerhed ${esc(v.sikkerhed)} · ${v.sandsynlighed} % for at slå markedet</div>
    <p>${esc(v.opsummering)}</p>`;
  if (hoved) h += testNote();
  if (hoved) {
    if (v.begrundelse.length) h += `<ul class="punkter">${v.begrundelse.map(b => `<li>${esc(b)}</li>`).join("")}</ul>`;
    if (v.passer) h += `<h3>I din portefølje</h3><p>${esc(v.passer)}</p>`;
    if (v.risici.length) h += `<h3>Risici</h3><ul class="punkter">${v.risici.map(b => `<li>${esc(b)}</li>`).join("")}</ul>`;
    if (v.hold_oeje_med) h += `<h3>Hold øje med</h3><p>${esc(v.hold_oeje_med)}</p>`;
    if (v.vigtige_nyheder.length) h += `<h3>Vigtigste nyheder</h3>${v.vigtige_nyheder.map(n =>
      `<div class="nyhed"><a href="${safeUrl(n.link)}" target="_blank" rel="noopener">${esc(n.titel)}</a><div class="meta">${esc(n.kilde)}</div><div style="font-size:14px">${esc(n.betydning)}</div></div>`).join("")}`;
  }
  return h + `</section>`;
}

function visDetalje(ticker) {
  const a = [...DATA.aktier, ...DATA.muligheder].find(x => x.ticker === ticker);
  if (!a) return;
  const n = a.noegletal || {};
  let h = `<div style="margin:4px 4px 12px"><div class="daempet" style="font-size:13px">${esc(a.ticker)} · ${esc(a.sektor)}${n.branche ? " · " + esc(n.branche) : ""}</div>
    <h1 style="margin:2px 0 4px;font-size:24px">${esc(a.navn)}</h1>
    <div class="helt" style="font-size:28px">${tal(a.kurs, 2)} <span style="font-size:16px;font-weight:500">${esc(valuta(a.valuta))}</span></div>
    <div class="${klasse(a.dag_pct)}">${pct(a.dag_pct)} i dag</div></div>`;
  if (a.kurser.length > 1) h += `<section class="kort"><h2>Kurs det seneste år</h2><div class="graf" data-graf="aktie"></div></section>`;
  if (a.ejet) {
    h += `<section class="kort"><h2>Din beholdning</h2><div class="gitter">
      <div><span>Antal</span><b>${tal(a.antal, 0)}</b></div>
      <div><span>Købskurs</span><b>${tal(a.koebskurs, 2)}</b></div>
      <div><span>Værdi</span><b>${tal(a.vaerdi)} kr.</b></div>
      <div><span>Andel af porteføljen</span><b>${pct(a.vaegt, 0, false)}</b></div>
      <div><span>Gevinst/tab</span><b class="${klasse(a.gevinst_kr)}">${kr(a.gevinst_kr)}</b></div>
      <div><span>Gevinst/tab i %</span><b class="${klasse(a.gevinst_pct)}">${pct(a.gevinst_pct)}</b></div>
    </div></section>`;
  }
  if (a.fond) h += `<section class="kort"><p>Indeksfond, der spreder pengene på mange globale aktier. Den får ingen AI-vurdering; den følger verdensmarkedet.</p></section>`;
  h += vurderingKort(DATA.ai_navn, a.ai);
  for (const [navn, v] of Object.entries(a.ai_andre || {})) h += vurderingKort(navn, v, false);
  if (a.kvant) {
    h += `<section class="kort"><h2>Tal-signal: ${PIL[a.kvant.retning]} (${tal(a.kvant.score, 2)})</h2>
      <div class="soejler">${Object.entries(a.kvant.signaler).map(([k, v]) => signalSoejle(k, v)).join("")}</div>
      <div class="forklaring">Fra -1 (negativt) til +1 (positivt), beregnet ud fra kursudvikling og nøgletal.</div></section>`;
  }
  const g = [["P/E", tal(n.pe, 1)], ["Forventet P/E", tal(n.forventet_pe, 1)], ["Udbytte", n.udbytte != null ? pct(n.udbytte, 1, false) : "–"],
    ["Analytikernes kursmål", n.kursmaal ? `${tal(n.kursmaal, 0)} (${pct(n.kursmaal_pct, 0)})` : "–"],
    ["Antal analytikere", n.analytikere ?? "–"], ["Næste regnskab", n.naeste_regnskab ? datoLang(n.naeste_regnskab) : "–"]];
  h += `<section class="kort"><h2>Nøgletal</h2><div class="gitter">${g.map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join("")}</div>
    ${n.beskrivelse ? `<p class="daempet" style="font-size:13px;margin-top:12px">${esc(n.beskrivelse)}</p>` : ""}</section>`;
  if (a.nyheder.length) h += `<section class="kort"><h2>Seneste nyheder</h2>${a.nyheder.map(x =>
    `<div class="nyhed"><a href="${safeUrl(x.link)}" target="_blank" rel="noopener">${esc(x.titel)}</a><div class="meta">${esc(x.kilde)}${x.dato ? " · " + datoKort(x.dato) : ""}</div></div>`).join("")}</section>`;
  h += `<p class="ansvar">Ikke investeringsrådgivning. Træf selv dine beslutninger.</p>`;

  const el = $("#detalje-indhold");
  el.innerHTML = h;
  const gEl = $("[data-graf=aktie]", el);
  if (gEl) linjeGraf(gEl, a.kurser, { enhed: " " + valuta(a.valuta), dec: 2 });
  $("#detalje").hidden = false;
  $("#detalje").scrollTop = 0;
  document.body.style.overflow = "hidden";
  history.pushState({ detalje: ticker }, "");
}

// ---------- Træfsikkerhed ----------
const KILDER = { ai: "AI", gpt: "GPT", claude: "Claude", kvant: "Tal-signal" };
function sikkerhed() {
  const r = DATA.regnskab;
  let h = `<section class="kort"><h2>Hvor tit rammer vurderingerne?</h2>`;
  if (!r.rækker.length) {
    h += `<p class="tom">Ingen vurderinger er gamle nok til at blive målt endnu. Hver vurdering tjekkes efter ${r.horisont} handelsdage (ca. en måned) mod hvordan aktien klarede sig i forhold til markedet. Der skal typisk 50-100 målte vurderinger til, før tallene siger noget sikkert.</p>`;
  } else {
    h += `<div class="tabel-wrap"><table><tr><th>Hvem</th><th>Sikkerhed</th><th class="tal">Målt</th><th class="tal">Rigtige</th><th class="tal">Hitrate</th><th class="tal">Held?*</th></tr>
      ${r.rækker.map(x => `<tr><td>${esc(KILDER[x.kilde] || x.kilde)}</td><td>${esc(x.sikkerhed)}</td><td class="tal">${x.med_retning}</td><td class="tal">${x.ramt}</td>
      <td class="tal">${x.hitrate != null ? pct(x.hitrate * 100, 0, false) : "–"}</td><td class="tal">${x.p_vaerdi != null ? pct(x.p_vaerdi * 100, 0, false) : "–"}</td></tr>`).join("")}</table></div>
      <div class="forklaring">*Chancen for at ramme så godt ved ren gætning. Under 5 % tyder på, at det ikke er held.</div>`;
  }
  if (r.muligheder.length) {
    h += `<h3>Købsforslag</h3>${r.muligheder.map(m => `<p style="font-size:14px">${esc(KILDER[m.kilde] || m.kilde)}: ${m.antal} forslag, i snit ${pct(m.snit_merafkast)} i forhold til markedet. Slog markedet ${pct(m.slog_markedet * 100, 0, false)} af gangene.</p>`).join("")}`;
  }
  h += `</section>`;
  if (DATA.ai_backtest_md) h += `<section class="kort md">${md(DATA.ai_backtest_md)}</section>`;
  for (const t of DATA.ai_backtest_lang_md || []) if (t) h += `<section class="kort md">${md(t)}</section>`;
  if (DATA.backtest_md) h += `<section class="kort md">${md(DATA.backtest_md)}</section>`;
  return h;
}
function md(tekst) {
  if (window.marked && window.DOMPurify) return DOMPurify.sanitize(marked.parse(tekst));
  return `<pre style="white-space:pre-wrap;font-size:12px">${esc(tekst)}</pre>`;
}

// ---------- Graf ----------
function efterRender(el) {
  const g = $("[data-graf=historik]", el);
  if (g) {
    const tegn = (dage) => {
      const fra = new Date(DATA.historik.at(-1)[0]); fra.setDate(fra.getDate() - dage);
      linjeGraf(g, DATA.historik.filter(p => new Date(p[0]) >= fra), { enhed: " kr.", dec: 0, ref: DATA.portefolje.kostpris });
    };
    tegn(366);
    $("[data-perioder=historik]", el).addEventListener("click", (ev) => {
      const b = ev.target.closest("button[data-dage]");
      if (!b) return;
      ev.currentTarget.querySelectorAll("button").forEach(x => x.classList.toggle("aktiv", x === b));
      tegn(+b.dataset.dage);
    });
  }
}

function paentTrin(raa) {
  const p = Math.pow(10, Math.floor(Math.log10(raa)));
  const f = raa / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

function linjeGraf(el, punkter, { enhed = "", dec = 0, ref = null } = {}) {
  if (!punkter || punkter.length < 2) { el.innerHTML = ""; return; }
  const B = Math.max(280, Math.round(el.clientWidth || 340)), H = 200, ml = 2, mr = 54, mt = 22, mb = 24;
  const xs = punkter.map(p => new Date(p[0]).getTime()), ys = punkter.map(p => p[1]);
  let lo = Math.min(...ys, ref ?? Infinity), hi = Math.max(...ys, ref ?? -Infinity);
  const pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad;
  const x = t => ml + (t - xs[0]) / (xs.at(-1) - xs[0]) * (B - ml - mr);
  const y = v => mt + (hi - v) / (hi - lo) * (H - mt - mb);
  const sti = punkter.map((p, i) => `${i ? "L" : "M"}${x(xs[i]).toFixed(1)},${y(p[1]).toFixed(1)}`).join("");
  const trin = paentTrin((hi - lo) / 6);
  let gitter = "";
  for (let v = Math.ceil(lo / trin) * trin; v <= hi; v += trin) {
    const yy = y(v);
    const d = trin >= 1 ? 0 : Math.min(2, Math.ceil(-Math.log10(trin)));
    gitter += `<line x1="${ml}" x2="${B - mr}" y1="${yy}" y2="${yy}" stroke="var(--streg)" stroke-width="1"/>
      <text x="${B - mr + 6}" y="${yy + 4}" font-size="12" fill="var(--tekst2)">${esc(tal(v, d))}</text>`;
  }
  // Månedsetiketter
  let etiketter = "", sidst = -1;
  const spand = (xs.at(-1) - xs[0]) / 864e5;
  const hver = spand > 200 ? 3 : spand > 100 ? 2 : 1;
  xs.forEach((t, i) => {
    const d = new Date(t), m = d.getMonth();
    if (m !== sidst && i > 0 && m % hver === 0) {
      etiketter += `<text x="${x(t)}" y="${H - 4}" font-size="12" fill="var(--tekst2)" text-anchor="middle">${MD[m]}</text>`;
    }
    if (m !== sidst) sidst = m;
  });
  const refLinje = ref != null ? `<line x1="${ml}" x2="${B - mr}" y1="${y(ref)}" y2="${y(ref)}" stroke="var(--tekst2)" stroke-dasharray="4 3" stroke-width="1"/>` : "";
  el.innerHTML = `<svg viewBox="0 0 ${B} ${H}" role="img" aria-label="Graf">
      ${gitter}${refLinje}${etiketter}
      <path d="${sti}" fill="none" stroke="var(--accent)" stroke-width="2.25" stroke-linejoin="round" stroke-linecap="round"/>
      <line class="kryds" y1="${mt}" y2="${H - mb}" stroke="var(--akse)" stroke-width="1" visibility="hidden"/>
      <circle class="prik" r="5" fill="var(--accent)" stroke="var(--kort)" stroke-width="2" visibility="hidden"/>
      <rect x="0" y="0" width="${B}" height="${H}" fill="transparent" class="flade"/>
    </svg><div class="tip" hidden></div>`;
  const svg = $("svg", el), kryds = $(".kryds", el), prik = $(".prik", el), tip = $(".tip", el);
  function vis(ev) {
    const r = svg.getBoundingClientRect();
    const px = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left) / r.width * B;
    const t = xs[0] + (px - ml) / (B - ml - mr) * (xs.at(-1) - xs[0]);
    let i = 0, bedst = Infinity;
    xs.forEach((v, j) => { const d = Math.abs(v - t); if (d < bedst) { bedst = d; i = j; } });
    const cx = x(xs[i]), cy = y(ys[i]);
    kryds.setAttribute("x1", cx); kryds.setAttribute("x2", cx); kryds.setAttribute("visibility", "visible");
    prik.setAttribute("cx", cx); prik.setAttribute("cy", cy); prik.setAttribute("visibility", "visible");
    tip.hidden = false;
    tip.textContent = `${datoLang(punkter[i][0])}: ${tal(ys[i], dec)}${enhed}`;
    const venstre = Math.min(Math.max(cx / B * r.width, 70), r.width - 70);
    tip.style.left = venstre + "px";
  }
  function skjul() { kryds.setAttribute("visibility", "hidden"); prik.setAttribute("visibility", "hidden"); tip.hidden = true; }
  svg.addEventListener("pointermove", vis);
  svg.addEventListener("pointerdown", vis);
  svg.addEventListener("pointerleave", skjul);
  svg.addEventListener("touchmove", vis, { passive: true });
  svg.addEventListener("touchend", () => setTimeout(skjul, 1500));
}

// Tegn graferne igen, hvis skærmen drejes
let drejTimer;
window.addEventListener("resize", () => {
  clearTimeout(drejTimer);
  drejTimer = setTimeout(() => { if (DATA && fane === "oversigt" && $("#detalje").hidden) visFane("oversigt"); }, 250);
});

// ---------- Start ----------
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
start();
