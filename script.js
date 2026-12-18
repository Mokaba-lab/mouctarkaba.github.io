/* Langue de la page : les textes générés suivent l'attribut lang (français par défaut) */
var PAGE_EN = document.documentElement.lang === 'en';
function tr(fr, en) { return PAGE_EN ? en : fr; }
function decimal(n, d) { var s = n.toFixed(d); return PAGE_EN ? s : s.replace('.', ','); }

(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hasIO = 'IntersectionObserver' in window;

  // Active les effets (classe .fx) seulement si le navigateur sait les jouer :
  // sans JavaScript, ou avec animations réduites, tout reste visible tel quel.
  if (hasIO && !reduceMotion) document.documentElement.classList.add('fx');

  var fmt = decimal;
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }

  /* ---------- Compétences : focus au toucher (iPhone/iPad) ---------- */
  document.querySelectorAll('.k').forEach(function (btn) {
    btn.addEventListener('click', function () { btn.focus(); });
  });

  /* ---------- Apparition au défilement ---------- */
  if (hasIO && !reduceMotion) {
    var targets = [];
    document.querySelectorAll('section h2').forEach(function (h) {
      if (h.previousElementSibling) targets.push(h.previousElementSibling);
      targets.push(h);
    });
    document.querySelectorAll('.lead, .stats, .card, .timeline > div, .stage-text, .stage-vis').forEach(function (el) {
      targets.push(el);
    });
    targets.forEach(function (el) {
      el.classList.add('reveal');
      // Léger décalage entre éléments voisins d'une même rangée
      var i = Array.prototype.indexOf.call(el.parentNode.children, el);
      if (el.matches('.card, .timeline > div')) el.style.setProperty('--d', (i % 3) * 0.09 + 's');
    });
    var revealIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); revealIO.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
    targets.forEach(function (el) { revealIO.observe(el); });
  }

  /* ---------- Compteurs des chiffres clés ---------- */
  var counters = document.querySelectorAll('.count');
  if (hasIO && !reduceMotion && counters.length) {
    var countIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        countIO.unobserve(e.target);
        var el = e.target, to = parseFloat(el.dataset.to), dec = +(el.dataset.dec || 0);
        var pre = el.dataset.prefix || '', suf = el.dataset.suffix || '';
        var t0 = performance.now(), dur = 1400;
        (function tick(now) {
          var p = clamp((now - t0) / dur, 0, 1), ease = 1 - Math.pow(1 - p, 3);
          el.textContent = pre + fmt(to * ease, dec) + suf;
          if (p < 1) requestAnimationFrame(tick);
        })(t0);
      });
    }, { threshold: 0.6 });
    counters.forEach(function (el) {
      el.textContent = (el.dataset.prefix || '') + fmt(0, +(el.dataset.dec || 0)) + (el.dataset.suffix || '');
      countIO.observe(el);
    });
  }

  /* ---------- Frise du parcours ---------- */
  var tl = document.querySelector('.timeline');
  if (tl && hasIO && !reduceMotion) {
    var items = tl.querySelectorAll(':scope > div');
    var pending = false;
    var updateTimeline = function () {
      pending = false;
      var r = tl.getBoundingClientRect();
      var p = clamp((window.innerHeight * 0.65 - r.top) / r.height, 0, 1);
      tl.style.setProperty('--fill', p);
      items.forEach(function (it) {
        it.classList.toggle('lit', it.offsetTop + 12 <= p * r.height);
      });
    };
    window.addEventListener('scroll', function () {
      if (!pending) { pending = true; requestAnimationFrame(updateTimeline); }
    }, { passive: true });
    window.addEventListener('resize', updateTimeline);
    updateTimeline();
  }

  /* ---------- Schéma solaire animé ---------- */
  var panel = document.getElementById('schema-panel');
  if (!panel) return;
  var $ = function (id) { return document.getElementById(id); };
  var svgNS = 'http://www.w3.org/2000/svg';

  // Modèle simplifié d'une installation de 15,2 kWc avec stockage et injection réseau
  var PEAK = 15.2 * 0.82;   // kW AC en plein soleil
  var CAP = 40;             // kWh de stockage
  var PMAX_BAT = 6;         // kW max en charge/décharge
  var SOC_MIN = 0.2;        // réserve gardée en temps normal
  var SOC_BACKUP = 0.05;    // pendant une coupure, on peut descendre jusqu'ici
  var state = { h: 0, soc: 0.5, pv: 0, load: 0, bat: 0, grid: 0, irr: 0,
                outage: false, curtailed: 0, unserved: 0 };

  function irradiance(h) { return (h > 6 && h < 18) ? Math.sin(Math.PI * (h - 6) / 12) : 0; }
  function consumption(h) {
    return 2.2 + 1.5 * Math.exp(-Math.pow(h - 8, 2) / 2) + 3.2 * Math.exp(-Math.pow(h - 20, 2) / 3);
  }
  function step(dtH) {
    var s = state, dt = Math.max(dtH, 1e-6);
    s.h = (s.h + dtH) % 24;
    s.irr = irradiance(s.h);
    s.pv = PEAK * s.irr;
    s.load = consumption(s.h);
    s.curtailed = 0; s.unserved = 0;
    var net = s.pv - s.load;
    var floor = s.outage ? SOC_BACKUP : SOC_MIN;
    if (net >= 0) {
      var charge = Math.min(net, PMAX_BAT, (1 - s.soc) * CAP / dt);
      s.bat = charge;
      if (s.outage) {
        // Réseau coupé : le surplus ne peut aller nulle part, l'onduleur bride les panneaux
        s.grid = 0; s.curtailed = net - charge; s.pv -= s.curtailed;
      } else {
        s.grid = net - charge;
      }
    } else {
      var dis = Math.min(-net, PMAX_BAT, Math.max(0, (s.soc - floor) * CAP / dt));
      s.bat = -dis;
      if (s.outage) {
        // Ce que la batterie ne couvre pas n'est pas servi : délestage
        s.grid = 0; s.unserved = -net - dis;
      } else {
        s.grid = net + dis;     // négatif = achat au réseau
      }
    }
    s.soc = clamp(s.soc + s.bat * dtH / CAP, 0, 1);
  }
  // Autonomie restante sur batterie, au rythme de consommation actuel
  function autonomy() {
    var deficit = state.load - state.pv;
    if (deficit <= 0.05) return Infinity;
    return Math.max(0, (state.soc - SOC_BACKUP) * CAP) / Math.min(deficit, PMAX_BAT);
  }
  // Préchauffage : deux journées simulées pour partir d'un état de charge réaliste
  for (var i = 0; i < 48 * 20; i++) step(0.05);
  var toStart = Math.round((((reduceMotion ? 13 : 9) - state.h) + 24) % 24 / 0.05);
  for (var j = 0; j < toStart; j++) step(0.05);

  // Particules le long de chaque liaison
  var links = [
    { el: $('l-pv'), get: function () { return state.pv; } },
    { el: $('l-load'), get: function () { return state.load - state.unserved; } },
    { el: $('l-bat'), get: function () { return state.bat; } },
    { el: $('l-grid'), get: function () { return state.grid; } }
  ];
  var pg = $('particles');
  links.forEach(function (l) {
    l.len = l.el.getTotalLength();
    l.off = 0;
    l.dots = [];
    var n = Math.max(3, Math.round(l.len / 45));
    for (var k = 0; k < n; k++) {
      var c = document.createElementNS(svgNS, 'circle');
      c.setAttribute('r', 5);
      pg.appendChild(c);
      l.dots.push(c);
    }
  });

  var sun = $('sun'), rays = document.querySelectorAll('#rays .ray'),
      stars = $('stars'), moon = $('moon'), batFill = $('bat-fill'),
      shine = $('panel-shine'), wins = document.querySelectorAll('.win');
  var textClock = 0;

  function render(dtS) {
    var s = state;
    // Ciel (fond de section), soleil, lune
    var u = (s.h - 6) / 12;
    var day = clamp(Math.sin(Math.PI * (s.h - 5.5) / 13) * 1.6, 0, 1);
    if (s.h < 5.5 || s.h > 18.5) day = 0;
    var dusk = clamp(Math.exp(-Math.pow(s.h - 6.4, 2) / 0.5) + Math.exp(-Math.pow(s.h - 17.8, 2) / 0.5), 0, 1);
    panel.style.setProperty('--day', day.toFixed(3));
    panel.style.setProperty('--dusk', dusk.toFixed(3));
    shine.setAttribute('opacity', (s.irr * 0.32).toFixed(3));
    stars.setAttribute('opacity', (1 - day).toFixed(3));
    moon.setAttribute('opacity', ((1 - day) * 0.9).toFixed(3));
    // Le soleil se lève et se couche bas sur l'horizon, et s'éteint avec la lumière
    var sx = 70 + 860 * u, sy = 300 - 240 * Math.sin(Math.PI * clamp(u, 0, 1));
    sun.setAttribute('transform', 'translate(' + sx.toFixed(1) + ',' + sy.toFixed(1) + ')');
    sun.setAttribute('opacity', (u > 0 && u < 1) ? clamp(s.irr * 4, 0, 1).toFixed(3) : 0);
    rays.forEach(function (r) {
      r.setAttribute('x1', sx.toFixed(1)); r.setAttribute('y1', sy.toFixed(1));
      r.setAttribute('opacity', (s.irr * 0.9).toFixed(3));
    });
    // Batterie et fenêtres
    batFill.setAttribute('width', (98 * s.soc).toFixed(1));
    batFill.setAttribute('fill', s.soc > 0.5 ? '#4CC38A' : s.soc > 0.25 ? '#F2A93B' : '#E5654B');
    var dark = s.unserved > 0.05;   // délestage : la maison s'éteint
    wins.forEach(function (w) { w.setAttribute('fill', !dark && day < 0.35 ? '#F2A93B' : dark ? '#121A3D' : '#34419B'); });
    // Particules
    links.forEach(function (l) {
      // Lissage : la puissance affichée rejoint la valeur réelle en douceur,
      // pour que les particules accélèrent, ralentissent et s'éteignent sans à-coups.
      var target = l.get();
      l.p = l.p === undefined ? target : l.p + (target - l.p) * Math.min(1, dtS * 2.5);
      var p = l.p, a = Math.abs(p);
      var speed = 34 + 11 * a;
      l.off = (l.off + p / Math.max(a, 0.001) * speed * dtS + l.len) % l.len;
      var op = clamp((a - 0.05) * 1.2, 0, 1) * clamp(0.4 + a / 4, 0, 1);
      var color = p < 0 && l.el.id === 'l-grid' ? '#8FB3FF' : '#F2A93B';
      l.dots.forEach(function (c, k) {
        var pt = l.el.getPointAtLength((l.off + k * l.len / l.dots.length) % l.len);
        c.setAttribute('cx', pt.x.toFixed(1));
        c.setAttribute('cy', pt.y.toFixed(1));
        c.setAttribute('opacity', op.toFixed(2));
        c.setAttribute('fill', color);
      });
    });
    // Valeurs affichées : rafraîchies 6 fois par seconde, plus lisible qu'à chaque image
    textClock += dtS;
    if (dtS > 0 && textClock < 0.16) return;
    textClock = 0;
    var hh = Math.floor(s.h), mm = Math.floor((s.h - hh) * 60 / 15) * 15;
    $('sim-time').textContent = (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
    $('sim-icon').textContent = day > 0.2 ? '☀' : '☾';
    $('m-pv').textContent = fmt(s.pv, 1) + ' kW';
    $('m-pv-s').textContent = s.curtailed > 0.05
      ? (s.soc > 0.99 ? tr('bridée : batteries pleines', 'curtailed: batteries full') : tr('bridée : surplus non stockable', 'curtailed: surplus cannot be stored'))
      : s.pv > 0.05 ? Math.round(s.pv / 15.2 * 100) + tr(' % de la crête', '% of peak') : tr('pas de production', 'no production');
    $('m-bat').textContent = Math.round(s.soc * 100) + tr(' %', '%');
    var aut = autonomy();
    $('m-bat-s').textContent = s.outage && s.bat < -0.05 && isFinite(aut)
      ? tr('autonomie ≈ ', 'backup ≈ ') + (aut >= 1 ? Math.round(aut) + ' h' : Math.round(aut * 60) + ' min')
      : s.bat > 0.05 ? tr('en charge, ', 'charging, ') + fmt(s.bat, 1) + ' kW'
      : s.bat < -0.05 ? tr('en décharge, ', 'discharging, ') + fmt(-s.bat, 1) + ' kW'
      : (s.soc > 0.99 ? tr('pleine', 'full') : tr('au repos', 'idle'));
    $('m-load').textContent = fmt(s.load, 1) + ' kW';
    $('m-load-s').textContent = dark ? tr('délestage en cours', 'load shedding')
      : s.outage ? tr('site toujours alimenté', 'site still powered')
      : (s.h >= 18 && s.h < 23) ? tr('pic du soir', 'evening peak') : (s.h >= 6.5 && s.h < 9.5) ? tr('pic du matin', 'morning peak') : tr('consommation de base', 'base load');
    $('m-grid').textContent = s.outage ? tr('Coupé', 'Down') : fmt(Math.abs(s.grid) > 0.05 ? Math.abs(s.grid) : 0, 1) + ' kW';
    $('m-grid-s').textContent = s.outage ? tr('coupure du réseau', 'grid outage')
      : s.grid > 0.05 ? tr('surplus injecté', 'surplus exported') : s.grid < -0.05 ? tr('achat au réseau', 'imported from grid') : tr('aucun échange', 'no exchange');
  }

  // Boucle d'animation : une journée en 40 secondes, en pause hors écran
  var SIM_SPEED = 0.6; // heures simulées par seconde
  var playing = !reduceMotion, visible = true, last = 0, raf = 0;
  var btn = $('sim-toggle');
  function frame(now) {
    var dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
    last = now;
    if (dt > 0) step(dt * SIM_SPEED);
    render(dt);
    raf = requestAnimationFrame(frame);
  }
  function sync() {
    var run = playing && visible;
    panel.classList.toggle('paused', !playing);
    btn.textContent = playing ? 'Pause' : tr('Lecture', 'Play');
    btn.setAttribute('aria-label', playing ? tr('Mettre la simulation en pause', 'Pause the simulation') : tr('Lancer la simulation', 'Play the simulation'));
    if (run && !raf) { last = 0; raf = requestAnimationFrame(frame); }
    if (!run && raf) { cancelAnimationFrame(raf); raf = 0; }
  }
  btn.addEventListener('click', function () { playing = !playing; sync(); });

  // Coupure du réseau : les batteries prennent le relais
  var cutBtn = $('sim-cut'), invTxt = $('inv-txt');
  function setOutage(on) {
    state.outage = on;
    panel.classList.toggle('outage', on);
    cutBtn.setAttribute('aria-pressed', on);
    cutBtn.innerHTML = on ? tr('Rétablir le réseau', 'Restore the grid') : '<span aria-hidden="true">⚡</span> ' + tr('Simuler une coupure', 'Simulate an outage');
    invTxt.textContent = on ? tr('SECOURS', 'BACKUP') : 'DC → AC';
    if (on && !reduceMotion) {
      panel.classList.remove('blink'); void panel.offsetWidth; panel.classList.add('blink');
    }
    tip.innerHTML = on
      ? tr('<b>Coupure du réseau.</b> L’onduleur bascule en secours et les batteries alimentent seules le site, sans interruption. C’est ce que je dimensionne : assez de stockage pour traverser les délestages.',
           '<b>Grid outage.</b> The inverter switches to backup and the batteries power the site on their own, with no interruption. That is what I size for: enough storage to ride through power cuts.')
      : tr('<b>Réseau rétabli.</b> L’installation se resynchronise : le surplus repart sur le réseau, qui complète à nouveau les batteries la nuit.',
           '<b>Grid restored.</b> The system resynchronises: the surplus flows back to the grid, which tops up the batteries again at night.');
    nodes.forEach(function (n) { n.classList.remove('active'); });
    step(0); render(0);
  }
  cutBtn.addEventListener('click', function () { setOutage(!state.outage); });
  panel.addEventListener('animationend', function (e) {
    if (e.animationName === 'blink') panel.classList.remove('blink');
  });
  if (hasIO) {
    new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting; sync();
    }).observe(panel);
    // Entrée en scène, une seule fois, quand le schéma arrive à l'écran
    if (!reduceMotion) {
      var enterIO = new IntersectionObserver(function (entries) {
        if (!entries[0].isIntersecting) return;
        enterIO.disconnect();
        panel.classList.add('in', 'entering');
        setTimeout(function () { panel.classList.remove('entering'); }, 2600);
      }, { threshold: 0.3 });
      enterIO.observe(panel);
    }
  }
  render(0);
  sync();

  // Bulles d'explication au survol, au focus ou au toucher
  var tip = $('schema-tip'), defaultTip = tip.innerHTML;
  var tips = PAGE_EN ? {
    pv: '<b>PV panels.</b> Module selection and peak power sizing in PVsyst, with shading analysis. Example: 15.2 kWp on the Coyah project.',
    inv: '<b>Inverter.</b> It converts the panels’ direct current into alternating current. I size it during design, then check it during preventive maintenance on TotalEnergies sites.',
    bat: '<b>Batteries.</b> They store the day’s surplus for the night. Storage sizing for both off-grid and grid-tied systems, on TotalEnergies stations.',
    load: '<b>Consumption.</b> Everything starts with the site’s load assessment: service stations, villas, telecom shelters. It sets the size of the whole system.',
    grid: '<b>Grid.</b> In grid-tied mode, the surplus goes to the grid once the batteries are full; at night, the grid tops up storage if needed.'
  } : {
    pv: '<b>Panneaux PV.</b> Choix des modules et calcul de la puissance crête sous PVsyst, avec étude d’ombrage. Exemple : 15,2 kWc sur le chantier de Coyah.',
    inv: '<b>Onduleur.</b> Il convertit le courant continu des panneaux en courant alternatif. Je le dimensionne en étude, puis je le contrôle lors des maintenances préventives des sites TotalEnergies.',
    bat: '<b>Batteries.</b> Elles stockent le surplus de la journée pour la nuit. Dimensionnement du stockage en site isolé comme en injection réseau, sur les stations TotalEnergies.',
    load: '<b>Consommation.</b> Tout commence par le bilan de puissance du site : stations-service, villas, shelters télécoms. Il fixe la taille de toute l’installation.',
    grid: '<b>Réseau.</b> En injection réseau, le surplus part sur le réseau quand les batteries sont pleines ; la nuit, le réseau complète le stockage si besoin.'
  };
  var nodes = panel.querySelectorAll('.node');
  function show(node) {
    nodes.forEach(function (n) { n.classList.toggle('active', n === node); });
    tip.innerHTML = node ? tips[node.dataset.node] : defaultTip;
  }
  nodes.forEach(function (n) {
    n.addEventListener('mouseenter', function () { show(n); });
    n.addEventListener('mouseleave', function () { if (document.activeElement !== n) show(null); });
    n.addEventListener('focus', function () { show(n); });
    n.addEventListener('blur', function () { show(null); });
    n.addEventListener('click', function () { n.focus(); show(n); });
    n.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(n); }
    });
  });
})();

/* ---------- Calculateur de dimensionnement ---------- */
(function () {
  'use strict';
  var root = document.getElementById('calc');
  if (!root) return;
  root.hidden = false;

  // Hypothèses (voir le bloc « Hypothèses de calcul » de la page)
  var SUN_HOURS = 5;        // kWh/m²/jour, moyenne annuelle en Guinée
  var PR = 0.75;            // rendement global du système
  var AUTONOMY = 1;         // jours sans soleil
  var DOD = 0.8;            // décharge utile des batteries lithium
  var BAT_EFF = 0.9;        // rendement des batteries
  var MODULE_WC = 550;      // puissance d'un module
  var MODULE_M2 = 2.6;      // surface d'un module
  var SIMULT = 0.7, MARGIN = 1.25, COSPHI = 0.8;
  var INV_SIZES = [0.5, 1, 1.5, 2, 3, 3.5, 5, 6, 8, 10, 12, 15, 20, 25, 30];
  var EMAIL = 'mocktarkba@gmail.com';
  var WHATSAPP = '224628897331';   // indicatif +224 sans le « + » ni les espaces, format wa.me

  var PRESETS = [
    { n: tr('Ampoule LED', 'LED bulb'), w: 10, h: 6 },
    { n: tr('Ventilateur', 'Fan'), w: 60, h: 8 },
    { n: tr('Télévision', 'Television'), w: 100, h: 5 },
    { n: tr('Réfrigérateur', 'Refrigerator'), w: 150, h: 10 },
    { n: tr('Congélateur', 'Freezer'), w: 200, h: 12 },
    { n: tr('Climatiseur 1 CV', 'Air conditioner 1 HP'), w: 900, h: 6 },
    { n: tr('Ordinateur portable', 'Laptop'), w: 65, h: 6 },
    { n: tr('Box internet / routeur', 'Internet box / router'), w: 15, h: 24 },
    { n: tr('Chargeur de téléphone', 'Phone charger'), w: 10, h: 3 },
    { n: tr('Pompe à eau', 'Water pump'), w: 750, h: 1 },
    { n: tr('Machine à laver', 'Washing machine'), w: 500, h: 1 },
    { n: tr('Fer à repasser', 'Iron'), w: 1000, h: 0.5 },
    { n: tr('Autre appareil', 'Other appliance'), w: 100, h: 1 }
  ];
  // Exemple de départ : [indice dans PRESETS, quantité]
  var EXAMPLE = [[0, 8], [1, 3], [2, 1], [3, 1], [7, 1], [8, 3], [6, 1]];

  var rowsEl = document.getElementById('calc-rows'), select = document.getElementById('calc-preset');
  var $ = function (id) { return document.getElementById(id); };
  var fmt = decimal;
  var KWP = tr(' kWc', ' kWp'), WP = tr(' Wc', ' Wp');
  var num = function (el, min) { var v = parseFloat(String(el.value).replace(',', '.')); return isFinite(v) && v >= min ? v : 0; };
  var uid = 0;

  PRESETS.forEach(function (p, i) {
    var o = document.createElement('option');
    o.value = i;
    o.textContent = p.n + ' (' + p.w + ' W)';
    select.appendChild(o);
  });

  function field(cls, label, type, value, attrs) {
    var id = 'c' + (++uid);
    var lab = document.createElement('label');
    lab.className = 'c-f ' + cls;
    lab.setAttribute('for', id);
    lab.innerHTML = '<span class="c-l"></span>';
    lab.firstChild.textContent = label;
    var inp = document.createElement('input');
    inp.id = id; inp.type = type; inp.value = value;
    for (var k in attrs) inp.setAttribute(k, attrs[k]);
    lab.appendChild(inp);
    return lab;
  }

  function addRow(p, qty, animate) {
    var row = document.createElement('div');
    row.className = 'calc-row' + (animate ? ' adding' : '');
    row.appendChild(field('c-name', tr('Appareil', 'Appliance'), 'text', p.n, { maxlength: 40, autocomplete: 'off' }));
    row.appendChild(field('c-qty', tr('Qté', 'Qty'), 'number', qty, { min: 0, step: 1, inputmode: 'numeric' }));
    row.appendChild(field('c-w', 'Watts', 'number', p.w, { min: 0, step: 1, inputmode: 'decimal' }));
    row.appendChild(field('c-h', tr('h / jour', 'h / day'), 'number', p.h, { min: 0, max: 24, step: 0.5, inputmode: 'decimal' }));
    var del = document.createElement('button');
    del.type = 'button'; del.className = 'c-del'; del.textContent = '×';
    del.setAttribute('aria-label', tr('Retirer ', 'Remove ') + p.n);
    row.appendChild(del);
    rowsEl.appendChild(row);
    return row;
  }

  function loadExample() {
    rowsEl.innerHTML = '';
    EXAMPLE.forEach(function (e) { addRow(PRESETS[e[0]], e[1], false); });
    compute();
  }

  function read() {
    return Array.prototype.map.call(rowsEl.querySelectorAll('.calc-row'), function (r) {
      return {
        n: r.querySelector('.c-name input').value.trim() || tr('Appareil', 'Appliance'),
        q: Math.round(num(r.querySelector('.c-qty input'), 0)),
        w: num(r.querySelector('.c-w input'), 0),
        h: Math.min(24, num(r.querySelector('.c-h input'), 0))
      };
    }).filter(function (a) { return a.q > 0 && a.w > 0; });
  }

  var last = {};
  function set(id, text) {
    var el = $(id);
    if (el.textContent === text) return;
    el.textContent = text;
    if (el.classList.contains('res-v') && last[id] !== undefined) {
      el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
    }
    last[id] = text;
  }

  var result = null;
  function compute() {
    var items = read();
    var wh = 0, pSum = 0, pMax = 0;
    items.forEach(function (a) {
      wh += a.q * a.w * a.h;
      pSum += a.q * a.w;
      pMax = Math.max(pMax, a.w);
    });
    var kwh = wh / 1000;
    if (kwh <= 0) {
      set('r-energy', '0'); set('r-pv', '–'); set('r-pv-s', tr('ajoutez un appareil', 'add an appliance'));
      set('r-bat', '–'); set('r-bat-s', ' '); set('r-inv', '–'); set('r-inv-s', ' ');
      $('mini-energy').textContent = '0'; $('mini-pv').textContent = '–'; $('mini-bat').textContent = '–';
      result = null; updateCta(items); return;
    }
    var kwc = kwh / (SUN_HOURS * PR);
    var modules = Math.max(1, Math.ceil(kwc * 1000 / MODULE_WC));
    var kwcInst = modules * MODULE_WC / 1000;
    var batKwh = kwh * AUTONOMY / (DOD * BAT_EFF);
    var kvaNeed = Math.max(pSum * SIMULT, pMax) * MARGIN / COSPHI / 1000;
    var kva = INV_SIZES.filter(function (s) { return s >= kvaNeed; })[0];
    // Tension du parc batteries selon la puissance installée (limite le courant)
    var volt = kwcInst < 1 ? 12 : kwcInst <= 3 ? 24 : 48;
    var ah = Math.ceil(batKwh * 1000 / volt / 10) * 10;

    $('mini-energy').textContent = fmt(kwh, 1);
    $('mini-pv').textContent = fmt(kwcInst, 2) + KWP;
    $('mini-bat').textContent = fmt(batKwh, 1) + ' kWh';
    set('r-energy', fmt(kwh, 1));
    set('r-pv', fmt(kwcInst, 2) + KWP);
    set('r-pv-s', modules + ' module' + (modules > 1 ? 's' : '') + tr(' de ', ' of ') + MODULE_WC + WP + ' · ≈ ' + Math.ceil(modules * MODULE_M2) + tr(' m² de toiture', ' m² of roof'));
    set('r-bat', fmt(batKwh, 1) + ' kWh');
    set('r-bat-s', tr('soit ≈ ', 'i.e. ≈ ') + ah + tr(' Ah en ', ' Ah at ') + volt + tr(' V, 1 jour d’autonomie', ' V, 1 day of autonomy'));
    set('r-inv', kva ? fmt(kva, kva % 1 ? 1 : 0) + ' kVA' : '> 30 kVA');
    set('r-inv-s', kva ? tr('pour ', 'for ') + fmt(pSum / 1000, 1) + tr(' kW d’appareils branchés', ' kW of connected appliances') : tr('installation à étudier sur site', 'needs an on-site study'));
    result = { kwh: kwh, kwc: kwcInst, modules: modules, bat: batKwh, ah: ah, volt: volt, kva: kva };
    updateCta(items);
  }

  function updateCta(items) {
    var lines = PAGE_EN
      ? ['Hello,', '', 'I would like a study for a solar installation.', '', 'My appliances:']
      : ['Bonjour,', '', 'Je souhaite une étude pour une installation solaire.', '', 'Mes appareils :'];
    items.forEach(function (a) {
      lines.push('- ' + a.q + ' × ' + a.n + ' (' + a.w + ' W, ' + fmt(a.h, a.h % 1 ? 1 : 0) + tr(' h/jour)', ' h/day)'));
    });
    if (result) {
      lines.push('', tr('Estimation du calculateur :', 'Calculator estimate:'),
        tr('- Consommation : ', '- Consumption: ') + fmt(result.kwh, 1) + tr(' kWh/jour', ' kWh/day'),
        tr('- Panneaux : ', '- Panels: ') + fmt(result.kwc, 2) + KWP + ' (' + result.modules + tr(' modules de ', ' modules of ') + MODULE_WC + WP + ')',
        tr('- Batteries : ', '- Batteries: ') + fmt(result.bat, 1) + ' kWh (≈ ' + result.ah + tr(' Ah en ', ' Ah at ') + result.volt + ' V)',
        tr('- Onduleur : ', '- Inverter: ') + (result.kva ? fmt(result.kva, result.kva % 1 ? 1 : 0) + ' kVA' : tr('plus de 30 kVA', 'over 30 kVA')));
    }
    lines.push('', tr('Lieu du projet : ', 'Project location: '));
    // E-mail : on demande aussi le téléphone ; WhatsApp le fournit déjà
    var mail = lines.concat(tr('Téléphone : ', 'Phone: '));
    $('calc-cta').href = 'mailto:' + EMAIL + '?subject=' + encodeURIComponent(tr('Demande d’étude solaire', 'Solar study request')) +
      '&body=' + encodeURIComponent(mail.join('\n'));
    // WhatsApp : même récapitulatif, avec les titres en gras (*texte*)
    var wa = ['*' + tr('Demande d’étude solaire', 'Solar study request') + '*', ''].concat(lines.map(function (l) {
      return /:\s*$/.test(l) && l.indexOf('- ') !== 0 && l.indexOf(tr('Lieu', 'Project')) !== 0 ? '*' + l.trim() + '*' : l;
    }));
    $('calc-wa').href = 'https://wa.me/' + WHATSAPP + '?text=' + encodeURIComponent(wa.join('\n'));
  }

  rowsEl.addEventListener('input', compute);
  rowsEl.addEventListener('click', function (e) {
    var del = e.target.closest('.c-del');
    if (!del) return;
    var row = del.closest('.calc-row');
    var next = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    compute();
    // Garde le focus clavier à un endroit logique
    (next ? next.querySelector('.c-del') : select).focus();
  });
  $('calc-add-btn').addEventListener('click', function () {
    var p = PRESETS[+select.value];
    var row = addRow(p, 1, !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    compute();
    row.querySelector('.c-qty input').focus();
  });
  $('calc-reset').addEventListener('click', loadExample);

  // Mobile : résumé collé en bas tant que la liste est visible et les résultats non
  var mini = $('calc-mini'), listVisible = false, resVisible = false;
  function syncMini() {
    var on = listVisible && !resVisible;
    mini.classList.toggle('show', on);
    mini.setAttribute('aria-hidden', on ? 'false' : 'true');
    mini.tabIndex = on ? 0 : -1;
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (en) { listVisible = en[0].isIntersecting; syncMini(); }, { threshold: 0.15 })
      .observe(root.querySelector('.calc-list'));
    new IntersectionObserver(function (en) { resVisible = en[0].isIntersecting; syncMini(); }, { threshold: 0.05 })
      .observe($('calc-res'));
  }

  loadExample();
})();
/* ---------- Réseau : de la centrale à la prise ---------- */
(function () {
  'use strict';
  var journey = document.getElementById('journey');
  if (!journey) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hasIO = 'IntersectionObserver' in window;
  var $ = function (id) { return document.getElementById(id); };
  var clamp = function (x, a, b) { return Math.max(a, Math.min(b, x)); };
  var fmt = decimal;
  var thousands = function (n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, PAGE_EN ? ',' : ' '); };

  /* Ligne du trajet qui s'allume au défilement */
  if (hasIO && !reduce) {
    var stages = journey.querySelectorAll('.stage'), pending = false;
    var update = function () {
      pending = false;
      var r = journey.getBoundingClientRect();
      var p = clamp((window.innerHeight * 0.55 - r.top) / r.height, 0, 1);
      journey.style.setProperty('--jf', p.toFixed(4));
      stages.forEach(function (s) { s.classList.toggle('lit', s.offsetTop + 14 <= p * r.height); });
    };
    window.addEventListener('scroll', function () {
      if (!pending) { pending = true; requestAnimationFrame(update); }
    }, { passive: true });
    window.addEventListener('resize', update);
    update();
  }

  /* 1. Alternateur triphasé */
  var speed = $('alt-speed'), out = $('alt-out'), rotor = $('alt-rotor');
  var curves = [$('alt-a'), $('alt-b'), $('alt-c')], dots = [$('alt-da'), $('alt-db'), $('alt-dc')];
  var SLOW = 50, theta = Math.PI / 5, rpm = 3000, altRaf = 0, altLast = 0, altVisible = false;
  var X0 = 270, X1 = 545, YC = 130, AMP = 72, PTS = 72, WINDOW = 4 * Math.PI;

  function drawAlt() {
    rotor.setAttribute('transform', 'rotate(' + (theta * 180 / Math.PI).toFixed(2) + ' 130 130)');
    for (var c = 0; c < 3; c++) {
      var shift = c * 2 * Math.PI / 3, pts = [];
      for (var k = 0; k <= PTS; k++) {
        var t = theta - (1 - k / PTS) * WINDOW;
        pts.push((X0 + (X1 - X0) * k / PTS).toFixed(1) + ',' + (YC - AMP * Math.sin(t - shift)).toFixed(1));
      }
      curves[c].setAttribute('points', pts.join(' '));
      dots[c].setAttribute('cy', (YC - AMP * Math.sin(theta - shift)).toFixed(1));
    }
  }
  function altLabel() {
    var f = rpm / 60;
    out.textContent = thousands(rpm) + tr(' tr/min · ', ' rpm · ') + fmt(f, f % 1 ? 1 : 0) + ' Hz' + (f === 50 ? ' ✓' : '');
    out.classList.toggle('ok', f === 50);
  }
  function altFrame(now) {
    var dt = altLast ? Math.min((now - altLast) / 1000, 0.1) : 0;
    altLast = now;
    theta += 2 * Math.PI * (rpm / 60) / SLOW * dt;
    drawAlt();
    altRaf = requestAnimationFrame(altFrame);
  }
  function altSync() {
    var run = altVisible && !reduce;
    if (run && !altRaf) { altLast = 0; altRaf = requestAnimationFrame(altFrame); }
    if (!run && altRaf) { cancelAnimationFrame(altRaf); altRaf = 0; }
  }
  speed.addEventListener('input', function () { rpm = +speed.value; altLabel(); if (reduce) drawAlt(); });
  if (hasIO) new IntersectionObserver(function (e) { altVisible = e[0].isIntersecting; altSync(); }).observe($('alt-svg'));
  altLabel(); drawAlt();

  /* 2. Pertes en ligne */
  var P = 20e6, R_KM = 0.15, COSPHI = 0.9;
  var uIn = $('line-u'), lIn = $('line-l'), cables = $('line-cables');
  function lerpColor(a, b, t) {
    var pa = a.match(/\w\w/g).map(function (h) { return parseInt(h, 16); });
    var pb = b.match(/\w\w/g).map(function (h) { return parseInt(h, 16); });
    return 'rgb(' + pa.map(function (v, i) { return Math.round(v + (pb[i] - v) * t); }).join(',') + ')';
  }
  function updateLine() {
    var U = +uIn.value * 1000, L = +lIn.value;
    var I = P / (Math.sqrt(3) * U * COSPHI);
    var loss = 3 * R_KM * L * I * I;
    var pct = loss / P;
    var delivered = Math.max(0, P - loss);
    $('line-u-out').textContent = uIn.value + ' kV';
    $('line-l-out').textContent = lIn.value + ' km';
    $('line-i').textContent = thousands(I) + ' A';
    $('line-p').textContent = (pct >= 1 ? '> 100' : fmt(pct * 100, pct < 0.1 ? 1 : 0)) + tr(' %', '%');
    $('line-pw').textContent = (loss >= 1e6 ? fmt(loss / 1e6, loss >= 1e8 ? 0 : 1) + ' MW' : thousands(loss / 1e3) + ' kW') + tr(' en chaleur', ' as heat');
    $('line-d').textContent = fmt(delivered / 1e6, 1) + ' MW';
    $('line-p').classList.toggle('bad', pct > 0.1);
    $('line-d').classList.toggle('bad', pct > 0.1);
    $('line-bar').style.width = (100 * delivered / P).toFixed(1) + '%';
    cables.setAttribute('stroke', lerpColor('C9CEE6', 'FF5A3C', clamp(pct / 0.4, 0, 1)));
    cables.setAttribute('stroke-width', (3 + clamp(pct / 0.4, 0, 1) * 2).toFixed(1));
    var ref = 3 * R_KM * L * Math.pow(P / (Math.sqrt(3) * 110e3 * COSPHI), 2);
    var msg;
    if (pct >= 1) msg = tr('Impossible en pratique : toute la puissance partirait en chaleur dans les câbles.', 'Impossible in practice: all the power would be lost as heat in the cables.');
    else if (+uIn.value === 110) msg = tr('À 110 kV, les pertes restent faibles : c’est pour cela qu’on transporte en haute tension.', 'At 110 kV, losses stay low: that is why power is transmitted at high voltage.');
    else msg = tr('Pertes ', 'Losses ') + fmt(loss / ref, loss / ref < 10 ? 1 : 0) + tr(' fois plus élevées qu’à 110 kV : elles varient comme 1 / U².', ' times higher than at 110 kV: they scale as 1 / U².');
    $('line-msg').textContent = msg;
  }
  uIn.addEventListener('input', updateLine);
  lIn.addEventListener('input', updateLine);
  updateLine();

  /* 3. Voltmètre : entre phases ou phase-neutre */
  var pp = $('probe-pp'), pn = $('probe-pn');
  function setProbe(toNeutral) {
    pp.setAttribute('aria-pressed', !toNeutral);
    pn.setAttribute('aria-pressed', toNeutral);
    var y = toNeutral ? 150 : 85, x = toNeutral ? 190 : 180;
    $('probe-b-line').setAttribute('x2', x); $('probe-b-line').setAttribute('y2', y);
    $('probe-b-dot').setAttribute('cx', x); $('probe-b-dot').setAttribute('cy', y);
    $('dist-v').textContent = toNeutral ? '230 V' : '400 V';
    $('dist-msg').textContent = toNeutral
      ? tr('L1 – N : tension simple, 230 V. C’est la tension de vos prises.', 'L1 – N: phase-to-neutral voltage, 230 V. That is the voltage at your sockets.')
      : tr('L1 – L2 : tension composée, 400 V, réservée aux gros équipements triphasés.', 'L1 – L2: line-to-line voltage, 400 V, used by large three-phase equipment.');
  }
  pp.addEventListener('click', function () { setProbe(false); });
  pn.addEventListener('click', function () { setProbe(true); });
})();