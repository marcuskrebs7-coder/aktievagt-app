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
  visFane(["oversigt", "aktier", "koeb", "oekonomi", "sikkerhed"].includes(gemtFane) ? gemtFane : "oversigt");
  aabnFraAdresse();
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
  const titler = { oversigt: "Aktievagt", aktier: "Dine aktier", koeb: "Mulige køb", oekonomi: "Økonomi", sikkerhed: "Træfsikkerhed" };
  $("#top-titel").textContent = titler[navn];
  const el = $("#indhold");
  el.innerHTML = { oversigt: oversigt, aktier: aktierListe, koeb: koebListe, oekonomi: oekonomiSide, sikkerhed: sikkerhed }[navn]();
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

  h += regnskabsKort();
  h += ugeKort();
  h += sammenligningKort();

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
  const spr = DATA.spredning;
  if (spr && spr.lande) h += `<h3>Lande</h3><div class="soejler">${Object.entries(spr.lande).map(([n, v]) => soejle(n, v, 100, pct(v, 0, false))).join("")}</div>`;
  if (spr && spr.punkter.length) {
    h += `<h3>Spredning</h3><ul class="punkt-liste">${spr.punkter.map(x => `<li>${esc(x)}</li>`).join("")}</ul>`;
    if (spr.kandidater.length) h += `<p style="font-size:14px;margin:10px 0 0">Kandidater fra brancher, du ikke har meget i: ${spr.kandidater.map(k =>
      `<button class="link-knap" data-aktie="${esc(k.ticker)}">${esc(k.navn)}</button> <span class="daempet">(${esc(k.sektor)})</span>`).join(", ")}</p>`;
  }
  h += `</section>`;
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
    <div style="margin-top:4px">${harAI() ? testNote(true) : ""}</div>
    <p class="ansvar">Tryk på en aktie for AI-vurdering, nyheder, nøgletal og graf.</p>`;
}

function koebListe() {
  if (!DATA.muligheder.length) return `<section class="kort"><p class="tom">Ingen aktier på søgelisten ser særligt lovende ud i dag.</p></section>`;
  return `<p class="daempet" style="font-size:14px;margin:4px 4px 12px">Aktier du ikke ejer, der scorer højt på tal-signalerne. Kandidater, der er værd at undersøge nærmere.</p>
  <div style="margin:0 0 12px">${harAI() ? testNote(true) : `<div class="note">ⓘ Kandidaterne er fundet ud fra tal-signaler (kursudvikling og nøgletal), som i test ikke har ramt bedre end tilfældigt. Brug dem som idéer til at undersøge nærmere.</div>`}</div>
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

function harAI() {
  return [...DATA.aktier, ...DATA.muligheder].some(a => a.ai);
}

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
    ${v.genbrugt && v.vurderet ? `<div class="vurderet">Vurderet ${datoLang(v.vurderet)} (intet nyt siden)</div>` : ""}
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
  const regn = (DATA.regnskaber || []).filter(r => r.ticker === a.ticker).slice(0, 3);
  for (const r of regn) h += regnskabDetalje(r);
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
  const udb = ((DATA.oekonomi || {}).udbytte || {}).pr_papir?.find(x => x.ticker === a.ticker);
  const komm = (((DATA.oekonomi || {}).udbytte || {}).kommende || []).filter(x => x.ticker === a.ticker);
  if (udb && udb.aarligt_dkk > 0) {
    h += `<section class="kort"><h2>Udbytte</h2><div class="gitter">
      <div><span>Forventet om året</span><b>${tal(udb.aarligt_dkk)} kr.</b></div>
      <div><span>Udbytteprocent</span><b>${udb.rente_pct != null ? pct(udb.rente_pct, 1, false) : "–"}</b></div></div>
      ${komm.length ? `<p class="daempet" style="font-size:13px;margin-top:10px">Næste forventede: ca. ${datoLang(komm[0].dato)}, ca. ${tal(komm[0].beloeb_dkk)} kr. (skøn ud fra sidste år)</p>` : ""}</section>`;
  }
  if (a.handler && a.handler.length) {
    h += `<section class="kort"><h2>Dine handler</h2><div class="tabel-wrap"><table><tr><th>Dato</th><th>Type</th><th class="tal">Antal</th><th class="tal">Kurs</th></tr>
      ${a.handler.slice().reverse().map(x => `<tr><td>${datoLang(x.dato)}</td><td>${esc(x.type)}</td><td class="tal">${tal(x.antal, 0)}</td><td class="tal">${tal(x.kurs, 2)}</td></tr>`).join("")}
      </table></div></section>`;
  }
  if (a.nyheder.length) h += `<section class="kort"><h2>Seneste nyheder</h2>${a.nyheder.map(x =>
    `<div class="nyhed"><a href="${safeUrl(x.link)}" target="_blank" rel="noopener">${esc(x.titel)}</a>
      <div class="meta">${x.officiel ? '<span class="officiel">★ Officiel meddelelse</span> · ' : ""}${esc(x.kilde)}${x.dato ? " · " + datoKort(x.dato) : ""}</div>
      ${x.resume ? `<div class="resume">${esc(x.resume)}</div>` : ""}</div>`).join("")}</section>`;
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

// ---------- Regnskaber, uge, sammenligning ----------
function regnskabDetalje(r, medNavn = false) {
  const rs = r.resume;
  const tal_ = [];
  if (r.eps != null && r.eps_forventet != null) tal_.push(`Indtjening pr. aktie ${tal(r.eps, 2)} (forventet ${tal(r.eps_forventet, 2)})`);
  if (r.kursreaktion && r.kursreaktion.dagen_pct != null) tal_.push(`Kursen: ${pct(r.kursreaktion.dagen_pct)} på dagen`);
  let h = `<section class="kort"><div class="vurdering-top"><h2 style="margin:0">📊 ${medNavn ? esc(r.navn) + ": " : ""}Regnskab</h2>
    <span class="daempet" style="font-size:13px">${datoLang(r.dato)}</span></div>`;
  if (tal_.length) h += `<div class="daempet" style="font-size:13px;margin-top:6px">${tal_.map(esc).join(" · ")}</div>`;
  if (rs) {
    h += `<p><b>${esc(rs.overskrift)}</b> ${esc(rs.resultat)}</p>`;
    if (rs.hoejdepunkter.length) h += `<ul class="punkter">${rs.hoejdepunkter.map(x => `<li>${esc(x)}</li>`).join("")}</ul>`;
    h += `<h3>Fremover</h3><p>${esc(rs.forventninger)}</p><h3>Kursen</h3><p>${esc(rs.kursreaktion)}</p><h3>Hvad betyder det?</h3><p>${esc(rs.betydning)}</p>`;
    if (r.kilder && r.kilder.length) h += `<div style="font-size:13px">${r.kilder.map(k => `<a href="${safeUrl(k.link)}" target="_blank" rel="noopener">${esc(k.titel)}</a>`).join(" · ")}</div>`;
  } else {
    h += `<p class="tom">Intet AI-resumé for dette regnskab.</p>`;
  }
  return h + `</section>`;
}

function regnskabsKort() {
  const graense = new Date(); graense.setDate(graense.getDate() - 7);
  const nye = (DATA.regnskaber || []).filter(r => new Date(r.dato) >= graense);
  if (!nye.length) return "";
  return `<section class="kort"><h2>Nye regnskaber</h2><ul class="liste vigtigt">${nye.map(r => `<li><button class="vigtigt-knap" data-aktie="${esc(r.ticker)}">
    <span class="ik">📊</span><span class="vt"><b>${esc(r.navn)}</b> (${datoKort(r.dato)})${r.resume ? ": " + esc(r.resume.overskrift) : ""}</span><span class="pil">›</span></button></li>`).join("")}</ul></section>`;
}

function ugeKort() {
  const u = DATA.uge;
  if (!u) return "";
  const alder = (Date.now() - new Date(u.til)) / 864e5;
  if (alder > 4) return "";
  let h = `<section class="kort"><h2>Ugen der gik (uge ${u.uge})</h2>`;
  if (u.aendring_kr != null) h += `<div class="stor-tal ${klasse(u.aendring_kr)}">${kr(u.aendring_kr)} <span style="font-size:16px">(${pct(u.aendring_pct, 2)})</span></div>`;
  const linje = (l) => l.map(b => `<button class="link-knap" data-aktie="${esc(b.ticker)}">${esc(b.navn)}</button> <span class="${klasse(b.pct)}">${pct(b.pct)}</span>`).join(", ");
  if (u.bedste.length) h += `<p style="font-size:14px;margin:8px 0 2px">Bedst: ${linje(u.bedste)}</p>`;
  if (u.vaerste.length) h += `<p style="font-size:14px;margin:2px 0">Dårligst: ${linje(u.vaerste)}</p>`;
  if (u.haendelser.length) h += `<h3>Ugens begivenheder</h3><ul class="punkt-liste">${u.haendelser.map(e => `<li>${esc(e.ikon)} ${fed(e.tekst)}</li>`).join("")}</ul>`;
  return h + `</section>`;
}

function sammenligningKort() {
  const s = (DATA.oekonomi || {}).sammenligning;
  if (!s) return "";
  const rk = (x) => `<td class="tal ${klasse(x)}">${pct(x)}</td>`;
  return `<section class="kort"><h2>Slår du indeksfonden?</h2>
    ${s.konklusion ? `<p style="margin-top:0">${esc(s.konklusion)}</p>` : ""}
    <div class="graf" data-graf="sammenligning"></div>
    <div class="perioder" data-perioder="sammenligning">
      ${[["1M", 31], ["3M", 92], ["6M", 183], ["1Å", 366]].map(([n, d]) => `<button data-dage="${d}" class="${d === 366 ? "aktiv" : ""}">${n}</button>`).join("")}
    </div>
    <div class="tabel-wrap" style="margin-top:12px"><table>
      <tr><th></th>${s.perioder.map(p => `<th class="tal">${esc(p.navn)}</th>`).join("")}</tr>
      <tr><td class="wrap">Dine enkeltaktier</td>${s.perioder.map(p => rk(p.aktier)).join("")}</tr>
      <tr><td class="wrap">Hele porteføljen</td>${s.perioder.map(p => rk(p.alle)).join("")}</tr>
      <tr><td class="wrap">${esc(s.bench_navn)}</td>${s.perioder.map(p => rk(p.fond)).join("")}</tr>
    </table></div>
    <div class="forklaring">${esc(s.note)}</div></section>`;
}

// ---------- Økonomi ----------
function oekonomiSide() {
  const o = DATA.oekonomi;
  if (!o) return `<section class="kort"><p class="tom">Økonomi-tallene kommer med næste daglige rapport.</p></section>`;
  const u = o.udbytte, s = o.skat;
  let h = `<section class="kort"><h2>Udbytte</h2>
    <div class="daempet">Forventet de næste 12 måneder</div><div class="stor-tal">ca. ${tal(u.aarligt_dkk)} kr.</div>
    <div class="forklaring" style="margin-top:2px">Skøn ud fra sidste års udbytter og dit nuværende antal aktier, før skat.</div>`;
  if (u.kommende.length) h += `<h3>Kommende (forventet)</h3><div class="tabel-wrap"><table>${u.kommende.slice(0, 8).map(k =>
    `<tr><td>${datoKort(k.dato)}</td><td><button class="link-knap" data-aktie="${esc(k.ticker)}">${esc(k.navn)}</button></td><td class="tal">ca. ${tal(k.beloeb_dkk)} kr.</td></tr>`).join("")}</table></div>`;
  if (u.modtaget.length) h += `<h3>Modtaget siden ${datoLang(o.startdato)}</h3><div class="tabel-wrap"><table>${u.modtaget.map(k =>
    `<tr><td>${datoKort(k.dato)}</td><td>${esc(k.navn)}</td><td class="tal">${tal(k.beloeb_dkk)} kr.</td></tr>`).join("")}</table></div>`;
  h += `<h3>Pr. papir</h3><div class="tabel-wrap"><table><tr><th>Papir</th><th class="tal">Om året</th><th class="tal">%</th></tr>${u.pr_papir.filter(x => x.aarligt_dkk > 0).map(x =>
    `<tr><td class="wrap">${esc(x.navn)}</td><td class="tal">${tal(x.aarligt_dkk)} kr.</td><td class="tal">${x.rente_pct != null ? pct(x.rente_pct, 1, false) : "–"}</td></tr>`).join("")}</table></div></section>`;

  h += `<section class="kort"><h2>Aktieskat ${s.aar} (skøn)</h2>
    <div class="gitter">
      <div><span>Aktieindkomst indtil nu</span><b>${tal(s.aktieindkomst_aar)} kr.</b></div>
      <div><span>Skat af det</span><b>${tal(s.skat_aar)} kr.</b></div>
      <div><span>Urealiseret gevinst</span><b class="${klasse(s.urealiseret)}">${kr(s.urealiseret)}</b></div>
      <div><span>Skat hvis du solgte alt i dag</span><b>${tal(s.skat_hvis_alt)} kr.</b></div>
    </div>
    <p style="font-size:14px">Du kan realisere gevinst for ca. <b>${tal(s.plads_27)} kr.</b> mere i ${s.aar}, før du rammer 42 %-satsen.</p>
    <ul class="punkt-liste" style="font-size:13px">
      <li>Realiseret gevinst i år: ${kr(s.realiseret_aar)}</li>
      <li>Udbytte i år (registreret): ${tal(s.udbytte_aar)} kr.</li>
      ${s.lager_aar ? `<li>Lagerbeskattede papirer i år: ${kr(s.lager_aar)}</li>` : ""}
      ${s.ask_aar ? `<li>Aktiesparekonto i år: ${kr(s.ask_aar)} (skat ca. ${tal(s.ask_skat)} kr. ved 17 %)</li>` : ""}
    </ul>
    <div class="note">ⓘ Skøn: 27 % op til ${tal(s.graense)} kr.${s.gift ? " (gift)" : ""}, 42 % derover. Grænsen ændres hvert år, så tjek den på skat.dk og ret den i indstillinger.yaml. Udbytte fra danske aktier er typisk allerede beskattet med 27 % ved udbetaling. Udenlandsk kildeskat og valutakursgevinster er ikke medregnet. Din endelige skat står i din årsopgørelse.</div>
    </section>`;

  const real = o.realiseret || [];
  h += `<section class="kort"><h2>Solgte aktier</h2>`;
  if (!real.length) h += `<p class="tom">Ingen salg registreret siden ${datoLang(o.startdato)}. Køb og salg skrives i handler.yaml, eller send et skærmbillede til Claude.</p>`;
  else h += `<div class="tabel-wrap"><table><tr><th>Dato</th><th>Aktie</th><th class="tal">Antal</th><th class="tal">Gevinst</th></tr>${real.slice().reverse().map(r =>
    `<tr><td>${datoKort(r.dato)}</td><td>${esc(r.navn)}</td><td class="tal">${tal(r.antal, 0)}</td><td class="tal ${klasse(r.gevinst_dkk)}">${kr(Math.round(r.gevinst_dkk))}</td></tr>`).join("")}</table></div>`;
  h += `</section>`;

  const sx = DATA.saxo;
  if (sx && sx.hentet) {
    h += `<section class="kort"><h2>Saxo Bank (${sx.miljoe === "LIVE" ? "rigtig konto" : "demokonto"})</h2>
      <p style="font-size:14px;margin-top:0">Hentet ${datoLang(sx.hentet)}: ${sx.antal} positioner${sx.kontanter != null ? `, kontanter ${tal(sx.kontanter, 0)} ${esc(sx.valuta || "")}` : ""}.
      ${sx.aktiv ? "Bruges som din beholdning." : "Bruges ikke som beholdning endnu. Skift <code>kilde: saxo</code> i indstillinger.yaml, når du vil."}</p>
      ${sx.alder_dage > 14 ? `<div class="note">ⓘ Det er ${Math.round(sx.alder_dage)} dage siden, beholdningen blev hentet. Hent den igen under ⚙︎, hvis du har handlet.</div>` : ""}
      ${(sx.oversat || []).length ? `<h3>Sådan bliver den oversat</h3><ul class="punkt-liste">${sx.oversat.map(o => `<li>${esc(o.navn)} → <b>${esc(o.ticker)}</b> · ${tal(o.antal, 0)} stk.</li>`).join("")}</ul>` : ""}
      ${(sx.mangler || []).length ? `<div class="note">ⓘ Kunne ikke finde en Yahoo-kode for: ${sx.mangler.map(esc).join(", ")}. Tilføj dem under <code>saxo_oversaettelse</code> i portefolje.yaml.</div>` : ""}
    </section>`;
  }

  const alle = DATA.aktier.flatMap(a => (a.handler || []).map(x => ({ ...x, navn: a.navn, ticker: a.ticker })));
  if (alle.length) {
    alle.sort((a, b) => b.dato.localeCompare(a.dato));
    h += `<section class="kort"><h2>Alle handler</h2><div class="tabel-wrap"><table><tr><th>Dato</th><th>Aktie</th><th>Type</th><th class="tal">Antal</th><th class="tal">Kurs</th></tr>${alle.map(x =>
      `<tr><td>${datoKort(x.dato)}</td><td>${esc(x.navn)}</td><td>${esc(x.type)}</td><td class="tal">${tal(x.antal, 0)}</td><td class="tal">${tal(x.kurs, 2)}</td></tr>`).join("")}</table></div></section>`;
  }
  return h;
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
      linjeGraf(g, sidste(DATA.historik, dage), { enhed: " kr.", dec: 0, ref: DATA.portefolje.kostpris });
    };
    tegn(366);
    periodeKnapper($("[data-perioder=historik]", el), tegn);
  }
  const s = $("[data-graf=sammenligning]", el);
  const sml = (DATA.oekonomi || {}).sammenligning;
  if (s && sml) {
    const farver = ["var(--s1)", "var(--s2)", "var(--s3)"];
    const tegn = (dage) => {
      const serier = Object.entries(sml.serier).map(([navn, pk], i) => {
        const del = sidste(pk, dage);
        const base = del.length ? del[0][1] : 1;
        const kort = navn.startsWith("Dine") ? "Enkeltaktier" : navn.startsWith("Hele") ? "Portefølje" : "Indeksfond";
        return { navn, kort, farve: farver[i % 3], punkter: del.map(([d, v]) => [d, v / base * 100 - 100]) };
      });
      grafFlere(s, serier, { enhed: " %", dec: 1, nul: true, fortegn: true });
    };
    tegn(366);
    periodeKnapper($("[data-perioder=sammenligning]", el), tegn);
  }
}
function sidste(punkter, dage) {
  if (!punkter || !punkter.length) return [];
  const fra = new Date(punkter.at(-1)[0]); fra.setDate(fra.getDate() - dage);
  return punkter.filter(p => new Date(p[0]) >= fra);
}
function periodeKnapper(el, tegn) {
  if (!el) return;
  el.addEventListener("click", (ev) => {
    const b = ev.target.closest("button[data-dage]");
    if (!b) return;
    el.querySelectorAll("button").forEach(x => x.classList.toggle("aktiv", x === b));
    tegn(+b.dataset.dage);
  });
}

function paentTrin(raa) {
  const p = Math.pow(10, Math.floor(Math.log10(raa)));
  const f = raa / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

function linjeGraf(el, punkter, opts = {}) {
  grafFlere(el, [{ navn: "", farve: "var(--accent)", punkter }], opts);
}

function grafFlere(el, serier, { enhed = "", dec = 0, ref = null, nul = false, fortegn = false } = {}) {
  serier = serier.filter(s => s.punkter && s.punkter.length > 1);
  if (!serier.length) { el.innerHTML = ""; return; }
  const B = Math.max(280, Math.round(el.clientWidth || 340)), H = 200, ml = 2, mr = 54, mt = 22, mb = 24;
  const xs = serier[0].punkter.map(p => new Date(p[0]).getTime());
  const alleY = serier.flatMap(s => s.punkter.map(p => p[1]));
  let lo = Math.min(...alleY, ref ?? Infinity, nul ? 0 : Infinity), hi = Math.max(...alleY, ref ?? -Infinity, nul ? 0 : -Infinity);
  const pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad;
  const t0 = Math.min(...serier.map(s => new Date(s.punkter[0][0]).getTime()));
  const t1 = Math.max(...serier.map(s => new Date(s.punkter.at(-1)[0]).getTime()));
  const x = t => ml + (t - t0) / (t1 - t0 || 1) * (B - ml - mr);
  const y = v => mt + (hi - v) / (hi - lo) * (H - mt - mb);
  const fmt = (v, d) => (fortegn && v > 0 ? "+" : "") + tal(v, d);
  const trin = paentTrin((hi - lo) / 6);
  let gitter = "";
  for (let v = Math.ceil(lo / trin) * trin; v <= hi; v += trin) {
    const yy = y(v), d = trin >= 1 ? 0 : Math.min(2, Math.ceil(-Math.log10(trin)));
    gitter += `<line x1="${ml}" x2="${B - mr}" y1="${yy}" y2="${yy}" stroke="var(--streg)" stroke-width="1"/>
      <text x="${B - mr + 6}" y="${yy + 4}" font-size="12" fill="var(--tekst2)">${esc(fmt(v, d))}</text>`;
  }
  let etiketter = "", sidstM = -1;
  const spand = (t1 - t0) / 864e5, hver = spand > 200 ? 3 : spand > 100 ? 2 : 1;
  xs.forEach((t, i) => {
    const m = new Date(t).getMonth();
    if (m !== sidstM && i > 0 && m % hver === 0) etiketter += `<text x="${x(t)}" y="${H - 4}" font-size="12" fill="var(--tekst2)" text-anchor="middle">${MD[m]}</text>`;
    if (m !== sidstM) sidstM = m;
  });
  const refLinje = ref != null ? `<line x1="${ml}" x2="${B - mr}" y1="${y(ref)}" y2="${y(ref)}" stroke="var(--tekst2)" stroke-dasharray="4 3" stroke-width="1"/>` : "";
  const nulLinje = nul ? `<line x1="${ml}" x2="${B - mr}" y1="${y(0)}" y2="${y(0)}" stroke="var(--akse)" stroke-width="1"/>` : "";
  const stier = serier.map(s => `<path d="${s.punkter.map((p, i) => `${i ? "L" : "M"}${x(new Date(p[0]).getTime()).toFixed(1)},${y(p[1]).toFixed(1)}`).join("")}"
      fill="none" stroke="${s.farve}" stroke-width="2.25" stroke-linejoin="round" stroke-linecap="round"/>`).join("");
  const prikker = serier.map((s, i) => `<circle class="prik" data-i="${i}" r="5" fill="${s.farve}" stroke="var(--kort)" stroke-width="2" visibility="hidden"/>`).join("");
  const legende = serier.length > 1 ? `<div class="legende">${serier.map(s => `<span style="--farve:${s.farve}">${esc(s.navn)}</span>`).join("")}</div>` : "";
  el.innerHTML = `<svg viewBox="0 0 ${B} ${H}" role="img" aria-label="Graf">${gitter}${refLinje}${nulLinje}${etiketter}${stier}
      <line class="kryds" y1="${mt}" y2="${H - mb}" stroke="var(--akse)" stroke-width="1" visibility="hidden"/>${prikker}
    </svg><div class="tip" hidden></div>${legende}`;
  const svg = $("svg", el), kryds = $(".kryds", el), tip = $(".tip", el);
  function naermest(pk, t) {
    let i = 0, bedst = Infinity;
    pk.forEach((p, j) => { const d = Math.abs(new Date(p[0]).getTime() - t); if (d < bedst) { bedst = d; i = j; } });
    return pk[i];
  }
  function vis(ev) {
    const r = svg.getBoundingClientRect();
    const px = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left) / r.width * B;
    const t = t0 + (px - ml) / (B - ml - mr) * (t1 - t0);
    const forste = naermest(serier[0].punkter, t), tt = new Date(forste[0]).getTime(), cx = x(tt);
    kryds.setAttribute("x1", cx); kryds.setAttribute("x2", cx); kryds.setAttribute("visibility", "visible");
    const linjer = serier.map((s, i) => {
      const p = naermest(s.punkter, tt), c = el.querySelector(`.prik[data-i="${i}"]`);
      c.setAttribute("cx", x(new Date(p[0]).getTime())); c.setAttribute("cy", y(p[1])); c.setAttribute("visibility", "visible");
      const n = s.kort || s.navn;
      return (n ? `<span style="color:${s.farve}">●</span> ${esc(n)}: ` : "") + `<b>${esc(fmt(p[1], dec) + enhed)}</b>`;
    });
    tip.hidden = false;
    tip.innerHTML = `<b>${esc(datoLang(forste[0]))}</b><br>${linjer.join("<br>")}`;
    tip.style.left = Math.min(Math.max(cx / B * r.width, 80), r.width - 80) + "px";
  }
  function skjul() { kryds.setAttribute("visibility", "hidden"); el.querySelectorAll(".prik").forEach(c => c.setAttribute("visibility", "hidden")); tip.hidden = true; }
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

// ---------- Indstillinger ----------
const LAGER_TEMA = "aktievagt-tema", LAGER_SKRIFT = "aktievagt-skrift";
function anvendIndstillinger() {
  const tema = lagerHent(LAGER_TEMA) || "auto";
  if (tema === "auto") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", tema);
  document.documentElement.style.setProperty("--zoom", lagerHent(LAGER_SKRIFT) || "1");
  document.querySelectorAll("[data-valg=tema] button").forEach(b => b.classList.toggle("aktiv", b.dataset.v === tema));
  document.querySelectorAll("[data-valg=skrift] button").forEach(b => b.classList.toggle("aktiv", b.dataset.v === (lagerHent(LAGER_SKRIFT) || "1")));
}
$("#indstillinger-knap").addEventListener("click", () => { anvendIndstillinger(); visPushStatus(); visSaxoIndstillinger(); $("#indstillinger").hidden = false; });
$("#luk-indstillinger").addEventListener("click", () => { $("#indstillinger").hidden = true; });
$("#indstillinger").addEventListener("click", (ev) => {
  if (ev.target.id === "indstillinger") { $("#indstillinger").hidden = true; return; }
  const b = ev.target.closest(".valg button");
  if (!b) return;
  lagerGem(b.parentElement.dataset.valg === "tema" ? LAGER_TEMA : LAGER_SKRIFT, b.dataset.v);
  anvendIndstillinger();
  if (DATA) visFane(fane);
});
$("#log-ud").addEventListener("click", () => {
  lagerSlet(LAGER_KODE);
  DATA = null;
  $("#indstillinger").hidden = true;
  $("#kode").value = "";
  visLogin("Du er logget ud.");
});
anvendIndstillinger();

// ---------- Notifikationer ----------
function b64uTekst(s) {
  return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function pushUnderstoettet() {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && crypto.subtle;
}
async function visPushStatus() {
  const st = $("#push-status");
  if (!pushUnderstoettet()) {
    st.textContent = "Notifikationer virker ikke her. Åbn Aktievagt fra ikonet på hjemmeskærmen (Chrome eller Samsung Internet).";
    $("#push-til").hidden = true;
    return;
  }
  if (Notification.permission === "denied") {
    st.textContent = "Notifikationer er blokeret for Aktievagt. Slå dem til i telefonens indstillinger under Apps → Aktievagt (eller browseren) → Notifikationer.";
    return;
  }
  const log_ = (DATA && DATA.push_status) || [];
  if (log_.length) {
    const s = log_[log_.length - 1];
    const tid = new Date(s.tid).toLocaleString("da-DK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    const res = s.app === "ok" ? "sendt ✓" : s.app;
    $("#push-sidst").textContent = `Seneste afsendelse fra GitHub: ${tid}: ${res}${s.fejl ? " (" + s.fejl + ")" : ""}`;
  }
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  st.textContent = sub ? "✅ Notifikationer er slået til på denne telefon. Tryk igen, hvis du skal lave en ny kode."
                       : "Få besked om store kursbevægelser, regnskaber og dagens resultat direkte fra Aktievagt.";
  $("#push-til").textContent = sub ? "Lav ny kode" : "Slå notifikationer til";
  $("#push-test").hidden = !sub && Notification.permission !== "granted";
}
$("#push-til").addEventListener("click", async () => {
  const st = $("#push-status");
  try {
    if (!pushUnderstoettet()) return visPushStatus();
    const tilladelse = await Notification.requestPermission();
    if (tilladelse !== "granted") { st.textContent = "Du skal give Aktievagt lov til at vise notifikationer."; return; }
    st.textContent = "Opretter …";
    const reg = await navigator.serviceWorker.ready;
    const gammel = await reg.pushManager.getSubscription();
    if (gammel) await gammel.unsubscribe();
    // Nøgleparret laves her på telefonen; den private del indgår kun i koden, du selv gemmer på GitHub.
    const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const raa = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
    const jwk = await crypto.subtle.exportKey("jwk", par.privateKey);
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raa });
    const s = sub.toJSON();
    $("#push-kode").value = "AV1." + b64uTekst(JSON.stringify({ s: { endpoint: s.endpoint, keys: s.keys }, d: jwk.d }));
    const ejer = location.hostname.endsWith(".github.io") ? location.hostname.split(".")[0] : null;
    $("#push-github").href = ejer ? `https://github.com/${ejer}/aktievagt/settings/secrets/actions/new` : "https://github.com";
    $("#push-kode-boks").hidden = false;
    $("#push-test").hidden = false;
    st.textContent = "✅ Notifikationer er slået til på denne telefon.";
  } catch (e) {
    st.textContent = "Det lykkedes ikke: " + (e.message || e) + ". Prøv at åbne Aktievagt fra ikonet på hjemmeskærmen.";
  }
});
$("#push-kopier").addEventListener("click", async () => {
  const felt = $("#push-kode");
  try { await navigator.clipboard.writeText(felt.value); } catch { felt.select(); document.execCommand("copy"); }
  $("#push-kopier").textContent = "Kopieret ✓";
  setTimeout(() => { $("#push-kopier").textContent = "Kopiér kode"; }, 2500);
});
$("#push-test").addEventListener("click", async () => {
  const reg = await navigator.serviceWorker.ready;
  reg.showNotification("📈 Aktievagt", { body: "Sådan ser en besked fra Aktievagt ud.", icon: "ikon-192.png", badge: "badge-96.png", tag: "test" });
});

// Åbn en aktie direkte fra en notifikation (#aktie=TICKER)
function aabnFraAdresse(url) {
  const m = /#aktie=([^&]+)/.exec(url || location.hash);
  if (m && DATA) {
    const ticker = decodeURIComponent(m[1]);
    history.replaceState(null, "", location.pathname + location.search);
    visDetalje(ticker);
  }
}
window.addEventListener("hashchange", () => aabnFraAdresse());
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("message", (e) => {
    if (e.data && e.data.type === "aabn") aabnFraAdresse(e.data.url);
  });
}

// ---------- Saxo Bank ----------
const SAXO = {
  SIM: { auth: "https://sim.logonvalidation.net", gw: "https://gateway.saxobank.com/sim/openapi", navn: "demokonto" },
  LIVE: { auth: "https://live.logonvalidation.net", gw: "https://gateway.saxobank.com/openapi", navn: "rigtig konto" },
};
const L_MILJOE = "aktievagt-saxo-miljoe", L_APPKEY = "aktievagt-saxo-appkey", L_GH = "aktievagt-gh-token", L_STATE = "aktievagt-saxo-state";
function saxoMiljoe() { return lagerHent(L_MILJOE) === "LIVE" ? "LIVE" : "SIM"; }
function githubEjer() {
  return lagerHent("aktievagt-gh-ejer") || (location.hostname.endsWith(".github.io") ? location.hostname.split(".")[0] : null);
}
function visSaxoIndstillinger() {
  $("#saxo-appkey").value = lagerHent(L_APPKEY) || "";
  $("#saxo-ghtoken").value = lagerHent(L_GH) || "";
  document.querySelectorAll("[data-valg=saxo-miljoe] button").forEach(b => b.classList.toggle("aktiv", b.dataset.v === saxoMiljoe()));
  const sx = DATA && DATA.saxo;
  if (sx && sx.hentet) {
    $("#saxo-status").textContent = `Senest hentet ${new Date(sx.hentet).toLocaleString("da-DK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} (${sx.miljoe === "LIVE" ? "rigtig konto" : "demokonto"}, ${sx.antal} positioner). ` +
      (sx.aktiv ? "Bruges som din beholdning." : "Bruges ikke som beholdning endnu (kilde: portefolje i indstillinger.yaml).");
  }
}
document.querySelector("[data-valg=saxo-miljoe]").addEventListener("click", (ev) => {
  const b = ev.target.closest("button"); if (!b) return;
  lagerGem(L_MILJOE, b.dataset.v); visSaxoIndstillinger();
});
$("#saxo-hent").addEventListener("click", () => {
  const appkey = $("#saxo-appkey").value.trim(), gh = $("#saxo-ghtoken").value.trim();
  if (!appkey) { $("#saxo-status").textContent = "Skriv din App Key fra Saxos udviklerportal."; return; }
  if (!gh) { $("#saxo-status").textContent = "Skriv din GitHub-nøgle, så beholdningen kan gemmes."; return; }
  lagerGem(L_APPKEY, appkey); lagerGem(L_GH, gh);
  const state = Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, "0")).join("");
  lagerGem(L_STATE, state);
  const m = SAXO[saxoMiljoe()];
  location.href = `${m.auth}/authorize?response_type=token&client_id=${encodeURIComponent(appkey)}&state=${state}` +
    `&redirect_uri=${encodeURIComponent(location.origin + location.pathname)}`;
});

async function saxoGet(token, sti) {
  const r = await fetch(SAXO[saxoMiljoe()].gw + sti, { headers: { Authorization: "Bearer " + token } });
  if (r.status === 401) throw new Error("Saxo afviste adgangen (login udløbet). Prøv igen.");
  if (!r.ok) throw new Error(`Saxo svarede ${r.status} på ${sti.split("?")[0]}`);
  return r.json();
}
async function saxoHent(token) {
  const np = await saxoGet(token, "/port/v1/netpositions/me?FieldGroups=NetPositionBase,NetPositionView,DisplayAndFormat&$top=500");
  let bal = {};
  try { bal = await saxoGet(token, "/port/v1/balances/me"); } catch { /* saldo er ikke afgørende */ }
  const positioner = (np.Data || []).map(x => {
    const b = x.NetPositionBase || {}, v = x.NetPositionView || {}, d = x.DisplayAndFormat || {};
    return { symbol: d.Symbol, beskrivelse: d.Description, valuta: d.Currency, aktivtype: b.AssetType, uic: b.Uic,
             antal: b.Amount, kostkurs: v.AverageOpenPrice ?? b.OpenPrice ?? null, kurs: v.CurrentPrice ?? null,
             vaerdi: v.MarketValue ?? v.MarketValueInBaseCurrency ?? null };
  }).filter(p => p.antal);
  // ISIN gør det lettere at finde fonde hos Yahoo (valgfrit)
  try {
    if (positioner.length) {
      const uics = positioner.map(p => p.uic).join(","), typer = [...new Set(positioner.map(p => p.aktivtype))].join(",");
      const det = await saxoGet(token, `/ref/v1/instruments/details?Uics=${uics}&AssetTypes=${typer}`);
      for (const d of det.Data || []) {
        const p = positioner.find(x => x.uic === d.Uic);
        if (p && (d.Isin || d.IsinCode)) p.isin = d.Isin || d.IsinCode;
      }
    }
  } catch { /* uden ISIN */ }
  return { hentet: new Date().toISOString(), miljoe: saxoMiljoe(), valuta: bal.Currency || null,
           kontanter: bal.CashBalance ?? null, samlet_vaerdi: bal.TotalValue ?? null, positioner };
}
async function gemPaaGitHub(indhold) {
  const ejer = githubEjer(), token = lagerHent(L_GH);
  if (!ejer) throw new Error("Kunne ikke finde dit GitHub-brugernavn.");
  const url = `https://api.github.com/repos/${ejer}/aktievagt/contents/saxo_beholdning.json`;
  const h = { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  let sha;
  const g = await fetch(url, { headers: h });
  if (g.ok) sha = (await g.json()).sha;
  else if (g.status === 401 || g.status === 403) throw new Error("GitHub afviste nøglen. Tjek at den har adgang til aktievagt med Contents: Read and write.");
  const tekst = JSON.stringify(indhold, null, 1);
  const r = await fetch(url, { method: "PUT", headers: { ...h, "Content-Type": "application/json" },
    body: JSON.stringify({ message: "Saxo-beholdning hentet " + new Date().toLocaleString("da-DK"), content: btoa(unescape(encodeURIComponent(tekst))), sha }) });
  if (!r.ok) throw new Error(`GitHub kunne ikke gemme filen (${r.status}).`);
}
async function saxoTilbage() {
  const p = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, "", location.pathname + location.search);
  const ark = $("#saxo-ark"), ind = $("#saxo-indhold");
  ark.hidden = false;
  const afslut = (html) => {
    ind.innerHTML = html + `<button class="primaer" id="saxo-fortsaet" style="margin-top:16px">Fortsæt til Aktievagt</button>`;
    $("#saxo-fortsaet").addEventListener("click", () => { ark.hidden = true; start(); });
  };
  const forventet = lagerHent(L_STATE); lagerSlet(L_STATE);
  if (p.get("error")) return afslut(`<h1>Saxo-login blev afbrudt</h1><p>${esc(p.get("error_description") || p.get("error"))}</p>`);
  if (!p.get("access_token") || p.get("state") !== forventet) return afslut(`<h1>Noget gik galt</h1><p>Svaret fra Saxo kunne ikke bekræftes. Prøv igen.</p>`);
  ind.innerHTML = `<h1>Henter fra Saxo …</h1><p class="daempet">Dine positioner og din saldo hentes og gemmes på GitHub.</p>`;
  try {
    const data = await saxoHent(p.get("access_token"));
    await gemPaaGitHub(data);
    const valutaTekst = data.valuta ? " " + esc(data.valuta) : "";
    afslut(`<h1>✅ Hentet fra Saxo</h1>
      <p>${data.positioner.length} positioner fra din ${SAXO[data.miljoe].navn}${data.kontanter != null ? `, kontanter ${tal(data.kontanter, 0)}${valutaTekst}` : ""}. Gemt på GitHub, så næste kørsel kan bruge dem.</p>
      <section class="kort"><ul class="punkt-liste">${data.positioner.map(x => `<li><b>${esc(x.beskrivelse || x.symbol)}</b> · ${tal(x.antal, 0)} stk.${x.kostkurs != null ? ` · købt til ${tal(x.kostkurs, 2)} ${esc(x.valuta || "")}` : ""}<br><span class="daempet">${esc(x.symbol || "")}</span></li>`).join("") || "<li>Ingen positioner på kontoen.</li>"}</ul></section>`);
  } catch (e) {
    afslut(`<h1>Det lykkedes ikke</h1><p>${esc(e.message || e)}</p>`);
  }
}

// ---------- Start ----------
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
if (/(access_token|error)=/.test(location.hash) && lagerHent(L_STATE)) saxoTilbage(); else start();
