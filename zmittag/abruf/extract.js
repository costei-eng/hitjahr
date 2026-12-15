// Laeuft in der jeweiligen Menueseite. poll() liefert "" solange noch nichts da ist, sonst JSON.
window.__zm = (function () {
  var out = '', started = false;
  var clean = function (s) { return (s || '').replace(/\s+/g, ' ').trim(); };
  var p2 = function (n) { return (n < 10 ? '0' : '') + n; };
  var now = window.__zmDay ? new Date(window.__zmDay + "T12:00:00") : new Date();
  var iso = now.getFullYear() + '-' + p2(now.getMonth() + 1) + '-' + p2(now.getDate());
  var ddmm = p2(now.getDate()) + '.' + p2(now.getMonth() + 1) + '.';
  function week() {
    var d = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
    d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
    var y = d.getUTCFullYear();
    return { y: y, w: Math.ceil(((d - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7) };
  }
  function doc(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }).then(function (t) { return new DOMParser().parseFromString(t, 'text/html'); });
  }
  // ---- SBB (ZFV / food2050) ----
  function parseWeek(d) {
    var seen = {}, items = [];
    d.querySelectorAll('a[href*="/items/"]').forEach(function (a) {
      var href = a.getAttribute('href').split('?')[0];
      if (href.slice(-10) !== iso || seen[href]) return;
      var t = a.querySelector('p'); if (!t) return;
      var ds = t.querySelectorAll('span'), last = ds[ds.length - 1];
      var desc = last ? clean(last.textContent) : '';
      var all = clean(t.textContent), name = desc && all.slice(-desc.length) === desc ? clean(all.slice(0, -desc.length)) : all;
      if (!name) { name = desc; desc = ''; }
      if (!name) return;
      // Linie: naechstgelegene Ueberschrift vor dem Link
      var line = '', n = a.parentElement;
      while (n && !line) {
        n.querySelectorAll('p').forEach(function (p) {
          if (!p.closest('a') && (p.compareDocumentPosition(a) & 4)) line = clean(p.textContent);
        });
        n = n.parentElement;
      }
      seen[href] = 1;
      items.push({ line: line, name: name, desc: desc, url: new URL(href, location.href).href });
    });
    return items;
  }
  function prices(d, it) {
    d.querySelectorAll('p').forEach(function (p) {
      var m = /^(\d+[.,]\d\d)\s*CHF$/.exec(clean(p.textContent)); if (!m) return;
      var l = p.nextElementSibling ? clean(p.nextElementSibling.textContent) : '';
      if (/intern|mitarb/i.test(l)) it.int = m[1]; else if (/extern|gäst|gast/i.test(l)) it.ext = m[1];
    });
  }
  function food() {
    var k = week(), res = {}, jobs = [];
    Promise.all(['sole', 'restaurant-luna', 'gira'].map(function (r) {
      var id = r.replace('restaurant-', '');
      return doc('/de/zfv/sbb/' + r + '/menu/week/mittagsverpflegung?week=' + k.w + '&year=' + k.y + '&day=' + (now.getDay() || 7))
        .then(function (d) {
          var it = parseWeek(d);
          if (id === 'gira') { var g = it.filter(function (x) { return !/settimanale/i.test(x.line); }); if (g.length) it = g; }
          res[id] = { items: it }; jobs = jobs.concat(it);
        }).catch(function () { res[id] = { error: 'Seite nicht lesbar' }; });
    })).then(function () { // Preise: hoechstens 3 Abrufe gleichzeitig; fehlt einer, bleibt der Preis leer
      var i = 0, go = function () {
        if (i >= jobs.length) return;
        var it = jobs[i++];
        var lim = new Promise(function (ok) { setTimeout(ok, 8000); });
        return Promise.race([doc(it.url).then(function (d) { prices(d, it); }).catch(function () {}), lim]).then(go);
      };
      return Promise.all([go(), go(), go()]);
    }).then(function () { out = JSON.stringify(res); });
  }
  // ---- Post (SV) ----
  function post() {
    var tab = null;
    document.querySelectorAll('[role=tab]').forEach(function (t) { if (t.textContent.indexOf(ddmm) >= 0) tab = t; });
    if (!tab) return;
    if (tab.getAttribute('aria-selected') !== 'true') { tab.click(); return; }
    var id = tab.getAttribute('aria-controls');
    var panel = (id && document.getElementById(id)) || document.querySelector('[role=tabpanel]');
    if (!panel || !/CHF/.test(panel.textContent)) return;
    var items = [];
    panel.querySelectorAll('h3').forEach(function (h) {
      var box = h.parentElement;
      while (box !== panel && !/CHF/.test(box.textContent) && box.parentElement.querySelectorAll('h3').length === 1) box = box.parentElement;
      var cur = null;
      box.innerText.split('\n').map(clean).filter(Boolean).slice(1).forEach(function (l) {
        var i = /^INT\.?\s*CHF\s*([\d.,]+)/i.exec(l), e = /EXT\.?\s*CHF\s*([\d.,]+)/i.exec(l);
        if (i || e) { if (cur) { if (i) cur.int = i[1]; if (e) cur.ext = e[1]; cur.done = 1; } return; }
        if (/CHF|CO₂|CO2|ECO.?SCORE|^[<>]?\s*[\d.,]+$/i.test(l)) return;
        if (!cur || cur.done) { cur = { line: clean(h.textContent), name: l, desc: '' }; items.push(cur); }
        else if (!cur.desc) cur.desc = l;
      });
    });
    if (items.length) { items.forEach(function (x) { delete x.done; }); out = JSON.stringify({ post: { items: items } }); }
  }
  return { poll: function (which) {
    if (out) return out;
    try {
      if (which === 'post') post();
      else if (!started && location.host === 'app.food2050.ch' && document.readyState !== 'loading') { started = true; food(); }
    } catch (e) { /* naechster Versuch */ }
    return out;
  } };
})();
