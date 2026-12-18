(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hasIO = 'IntersectionObserver' in window;

  // Active les effets (classe .fx) seulement si le navigateur sait les jouer :
  // sans JavaScript, ou avec animations réduites, tout reste visible tel quel.
  if (hasIO && !reduceMotion) document.documentElement.classList.add('fx');

  function fmt(n, dec) { return n.toFixed(dec).replace('.', ','); }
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
    document.querySelectorAll('.lead, .schema-panel, .stats, .card, .timeline > div').forEach(function (el) {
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
  var SOC_MIN = 0.2;
  var state = { h: 0, soc: 0.5, pv: 0, load: 0, bat: 0, grid: 0, irr: 0 };

  function irradiance(h) { return (h > 6 && h < 18) ? Math.sin(Math.PI * (h - 6) / 12) : 0; }
  function consumption(h) {
    return 2.2 + 1.5 * Math.exp(-Math.pow(h - 8, 2) / 2) + 3.2 * Math.exp(-Math.pow(h - 20, 2) / 3);
  }
  function step(dtH) {
    var s = state;
    s.h = (s.h + dtH) % 24;
    s.irr = irradiance(s.h);
    s.pv = PEAK * s.irr;
    s.load = consumption(s.h);
    var net = s.pv - s.load;
    if (net >= 0) {
      var charge = Math.min(net, PMAX_BAT, (1 - s.soc) * CAP / dtH);
      s.bat = charge; s.grid = net - charge;
    } else {
      var dis = Math.min(-net, PMAX_BAT, Math.max(0, (s.soc - SOC_MIN) * CAP / dtH));
      s.bat = -dis; s.grid = net + dis;     // négatif = achat au réseau
    }
    s.soc = clamp(s.soc + s.bat * dtH / CAP, 0, 1);
  }
  // Préchauffage : deux journées simulées pour partir d'un état de charge réaliste
  for (var i = 0; i < 48 * 20; i++) step(0.05);
  var toStart = Math.round((((reduceMotion ? 13 : 9) - state.h) + 24) % 24 / 0.05);
  for (var j = 0; j < toStart; j++) step(0.05);

  // Particules le long de chaque liaison
  var links = [
    { el: $('l-pv'), get: function () { return state.pv; } },
    { el: $('l-load'), get: function () { return state.load; } },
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

  var sun = $('sun'), rays = document.querySelectorAll('#rays .ray'), sky = $('sky'),
      stars = $('stars'), moon = $('moon'), batFill = $('bat-fill'),
      wins = document.querySelectorAll('.win');

  function render(dtS) {
    var s = state;
    // Ciel, soleil, lune
    var u = (s.h - 6) / 12;
    var day = clamp(Math.sin(Math.PI * (s.h - 5.5) / 13) * 1.6, 0, 1);
    if (s.h < 5.5 || s.h > 18.5) day = 0;
    sky.setAttribute('opacity', day.toFixed(3));
    stars.setAttribute('opacity', (1 - day).toFixed(3));
    moon.setAttribute('opacity', ((1 - day) * 0.9).toFixed(3));
    var sx = 70 + 860 * u, sy = 220 - 160 * Math.sin(Math.PI * clamp(u, 0, 1));
    sun.setAttribute('transform', 'translate(' + sx.toFixed(1) + ',' + sy.toFixed(1) + ')');
    sun.setAttribute('opacity', (u > -0.04 && u < 1.04) ? clamp(day * 1.5, 0, 1).toFixed(3) : 0);
    rays.forEach(function (r) {
      r.setAttribute('x1', sx.toFixed(1)); r.setAttribute('y1', sy.toFixed(1));
      r.setAttribute('opacity', (s.irr * 0.9).toFixed(3));
    });
    // Batterie et fenêtres
    batFill.setAttribute('width', (98 * s.soc).toFixed(1));
    batFill.setAttribute('fill', s.soc > 0.5 ? '#4CC38A' : s.soc > 0.25 ? '#F2A93B' : '#E5654B');
    wins.forEach(function (w) { w.setAttribute('fill', day < 0.35 ? '#F2A93B' : '#34419B'); });
    // Particules
    links.forEach(function (l) {
      var p = l.get(), a = Math.abs(p);
      var speed = 40 + 14 * a;
      l.off = (l.off + (p >= 0 ? 1 : -1) * speed * dtS + l.len) % l.len;
      var op = a > 0.05 ? clamp(0.35 + a / 4, 0, 1) : 0;
      var color = p < 0 && l.el.id === 'l-grid' ? '#8FB3FF' : '#F2A93B';
      l.dots.forEach(function (c, k) {
        var pt = l.el.getPointAtLength((l.off + k * l.len / l.dots.length) % l.len);
        c.setAttribute('cx', pt.x.toFixed(1));
        c.setAttribute('cy', pt.y.toFixed(1));
        c.setAttribute('opacity', op.toFixed(2));
        c.setAttribute('fill', color);
      });
    });
    // Valeurs affichées
    var hh = Math.floor(s.h), mm = Math.floor((s.h - hh) * 60 / 15) * 15;
    $('sim-time').textContent = (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
    $('sim-icon').textContent = day > 0.2 ? '☀' : '☾';
    $('m-pv').textContent = fmt(s.pv, 1) + ' kW';
    $('m-pv-s').textContent = s.pv > 0.05 ? Math.round(s.pv / 15.2 * 100) + ' % de la crête' : 'pas de production';
    $('m-bat').textContent = Math.round(s.soc * 100) + ' %';
    $('m-bat-s').textContent = s.bat > 0.05 ? 'en charge, ' + fmt(s.bat, 1) + ' kW'
      : s.bat < -0.05 ? 'en décharge, ' + fmt(-s.bat, 1) + ' kW' : (s.soc > 0.99 ? 'pleine' : 'au repos');
    $('m-load').textContent = fmt(s.load, 1) + ' kW';
    $('m-load-s').textContent = (s.h >= 18 && s.h < 23) ? 'pic du soir' : (s.h >= 6.5 && s.h < 9.5) ? 'pic du matin' : 'consommation de base';
    $('m-grid').textContent = Math.abs(s.grid) > 0.05 ? fmt(Math.abs(s.grid), 1) + ' kW' : '0,0 kW';
    $('m-grid-s').textContent = s.grid > 0.05 ? 'surplus injecté' : s.grid < -0.05 ? 'achat au réseau' : 'aucun échange';
  }

  // Boucle d'animation : 1 heure simulée par seconde, en pause hors écran
  var playing = !reduceMotion, visible = true, last = 0, raf = 0;
  var btn = $('sim-toggle');
  function frame(now) {
    var dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
    last = now;
    if (dt > 0) step(dt);
    render(dt);
    raf = requestAnimationFrame(frame);
  }
  function sync() {
    var run = playing && visible;
    panel.classList.toggle('paused', !playing);
    btn.textContent = playing ? 'Pause' : 'Lecture';
    btn.setAttribute('aria-label', playing ? 'Mettre la simulation en pause' : 'Lancer la simulation');
    if (run && !raf) { last = 0; raf = requestAnimationFrame(frame); }
    if (!run && raf) { cancelAnimationFrame(raf); raf = 0; }
  }
  btn.addEventListener('click', function () { playing = !playing; sync(); });
  if (hasIO) {
    new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting; sync();
    }).observe(panel);
  }
  render(0);
  sync();

  // Bulles d'explication au survol, au focus ou au toucher
  var tip = $('schema-tip'), defaultTip = tip.innerHTML;
  var tips = {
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
