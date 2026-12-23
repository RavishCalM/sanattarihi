/* ==========================================================================
   Sanat Tarihi Atlası — arayüz (Zaman Tüneli, Atlas, Konu Rehberi, Görsel Quiz)
   Veri: window.SANAT_DATA (data.js) · Quiz motoru: window.SanatQuiz (quiz.js)
   ========================================================================== */
(function () {
  'use strict';

  var DATA = window.SANAT_DATA;
  var QZ = window.SanatQuiz;
  if (!DATA || !QZ) return;

  /* ---------- kısayollar & yardımcılar ---------- */

  function $(id) { return document.getElementById(id); }
  function qs(sel, root) { return (root || document).querySelector(sel); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  var ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC_MAP[c]; });
  }

  function fold(s) {
    return String(s == null ? '' : s)
      .toLocaleLowerCase('tr')
      .replace(/ı/g, 'i').replace(/i\u0307/g, 'i')
      .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c')
      .replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u');
  }

  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  function scrollBehavior() { return reduceMotion ? 'auto' : 'smooth'; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function fmtDuration(ms) {
    var total = Math.max(0, Math.round(ms / 1000));
    var m = Math.floor(total / 60), s = total % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  /* ---------- veri hazırlığı ---------- */

  var periods = DATA.periods.slice();
  var works = DATA.works.slice().sort(function (a, b) { return a.sira - b.sira; });
  var periodById = {};
  periods.forEach(function (p, i) { p._idx = i; periodById[p.id] = p; });
  var workById = {};
  works.forEach(function (w) { workById[w.id] = w; });

  var totalImages = 0, totalCurated = 0;
  works.forEach(function (w) {
    totalImages += w.gorseller.length;
    totalCurated += (w.ozel || []).length;
    w._hay = fold([
      w.ad, w.yer, w.ulke, w.tarih, w.yuzyil || '', w.tur, w.sanatci || '',
      (periodById[w.donem] || {}).name || '', (w.etiketler || []).join(' '),
      w.ozet, w.neden, (w.maddeler || []).join(' ')
    ].join(' '));
  });

  var IMG_TUR = {
    photo: 'Fotoğraf', interior: 'İç mekân', plan: 'Plan', section: 'Kesit', diagram: 'Şema',
    mosaic: 'Mozaik', fresk: 'Fresk', panel: 'Panel', detail: 'Detay', ikon: 'İkona',
    reconstruction: 'Rekonstrüksiyon', historical: 'Tarihî görüntü'
  };

  function periodOf(w) {
    return periodById[w.donem] || { kisa: w.donem, name: w.donem, renk: '#8a7a5c', range: '' };
  }
  function primaryIndex(w) {
    var gs = w.gorseller || [], i;
    for (i = 0; i < gs.length; i++) if (gs[i].quiz !== false && gs[i].tur === 'photo') return i;
    for (i = 0; i < gs.length; i++) if (gs[i].quiz !== false) return i;
    return 0;
  }
  function titleIndex(w, part) {
    var gs = w.gorseller || [], i;
    for (i = 0; i < gs.length; i++) if (gs[i].baslik.indexOf(part) !== -1) return i;
    return primaryIndex(w);
  }
  function worksOfPeriod(pid) {
    return works.filter(function (w) { return w.donem === pid; });
  }
  /* "Saint-Denis, Paris yakını, Fransa" + "Fransa" gibi tekrarları önler */
  function placeFull(w) {
    var y = w.yer || '';
    if (!w.ulke) return y;
    return fold(y).indexOf(fold(w.ulke)) !== -1 ? y : y + ', ' + w.ulke;
  }

  var bank = QZ.buildBank(DATA, Math.random);
  var quizImageCount = bank.counts.all;

  /* ======================================================================
     YÖNLENDİRME (sekmeler)
     ====================================================================== */

  var TABS = ['zaman', 'atlas', 'rehber', 'quiz'];
  var state = { tab: null };

  function scrollTopNow() {
    try { window.scrollTo({ top: 0, left: 0, behavior: 'auto' }); }
    catch (e) { window.scrollTo(0, 0); }
  }

  function tabFromHash() {
    var h = String(window.location.hash || '').replace(/^#/, '');
    return TABS.indexOf(h) !== -1 ? h : null;
  }

  function activateTab(tab, opts) {
    opts = opts || {};
    if (TABS.indexOf(tab) === -1) tab = 'zaman';
    var changed = state.tab !== tab;
    state.tab = tab;
    qsa('.view').forEach(function (v) {
      var on = v.getAttribute('data-view') === tab;
      v.classList.toggle('active', on);
      v.hidden = !on;
    });
    qsa('.tab').forEach(function (a) {
      var on = a.getAttribute('data-tab') === tab;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    if (opts.updateHash !== false) {
      var want = '#' + tab;
      if (window.location.hash !== want) {
        try { window.history.pushState({ tab: tab }, '', want); }
        catch (e) { window.location.hash = want; }
      }
    }
    if (opts.scroll !== false) scrollTopNow();
    if (tab === 'quiz' && changed) quizOnEnter();
    if (tab === 'atlas') {
      var si = $('atlas-search');
      if (si && !atlas.q) si.value = '';
    }
  }

  function goTab(tab) {
    if (state.tab === tab) { scrollTopNow(); return; }
    if (!modal.hidden) closeWork(true);
    activateTab(tab);
  }

  /* ======================================================================
     I. ZAMAN TÜNELİ
     ====================================================================== */

  function initHero() {
    var picks = [
      { id: 'hagia-sophia', part: 'Ana kubbeye ve pandantiflere', el: 'hero-img-1' },
      { id: 'saint-denis', part: 'Koro ve apsisi çevreleyen', el: 'hero-img-2' },
      { id: 'giotto-arena', part: 'Ağıt (Lamentation)', el: 'hero-img-3' }
    ];
    picks.forEach(function (p) {
      var w = workById[p.id], img = $(p.el);
      if (!w || !img) return;
      var i = titleIndex(w, p.part), g = w.gorseller[i];
      img.src = g.src;
      img.alt = w.ad + ' — ' + g.baslik;
    });
    var stats = [
      [works.length, 'Eser'],
      [totalImages, 'Fotoğraf'],
      [periods.length, 'Dönem'],
      [quizImageCount, 'Quiz görseli']
    ];
    $('hero-stats').innerHTML = stats.map(function (s) {
      return '<div class="stat-cell"><dt>' + esc(s[1]) + '</dt><dd>' + s[0] + '</dd></div>';
    }).join('');
  }

  function renderEraStrip() {
    $('era-strip').innerHTML = periods.map(function (p) {
      var n = worksOfPeriod(p.id).length;
      return '<button class="era" type="button" data-period="' + p.id + '" style="--p:' + p.renk + '" aria-label="' + esc(p.name + ' dönemine atla, ' + n + ' eser') + '">' +
        '<span class="era-dot" aria-hidden="true"></span>' +
        '<span class="era-text"><span class="era-name">' + esc(p.kisa) + '</span><span class="era-range">' + esc(p.range) + '</span></span>' +
        '<span class="era-count">' + n + '</span>' +
        '</button>';
    }).join('');
  }

  function renderTimeline() {
    var html = works.map(function (w, i) {
      var p = periodOf(w);
      var gi = primaryIndex(w), g = w.gorseller[gi];
      var yearLabel = w.baslangic > 0 ? (w.baslangic < 1000 ? 'M.S. ' + w.baslangic : String(w.baslangic)) : '';
      return '<li class="tl-item" data-donem="' + w.donem + '" data-work="' + w.id + '" style="--p:' + p.renk + '">' +
        '<div class="tl-rail" aria-hidden="true"><span class="tl-dot"></span></div>' +
        '<div class="tl-year" aria-hidden="true"><span class="tl-year-num">' + esc(yearLabel) + '</span><span class="tl-year-idx">' + pad2(i + 1) + ' / ' + pad2(works.length) + '</span></div>' +
        '<article class="tl-card" role="button" tabindex="0" data-id="' + w.id + '" aria-label="' + esc(w.ad + ', ' + w.tarih + '. Detayları aç') + '">' +
          '<figure class="tl-thumb"><img src="' + g.src + '" alt="' + esc(g.baslik) + '" loading="lazy" decoding="async" width="480" height="360"></figure>' +
          '<div class="tl-body">' +
            '<div class="tl-tags"><span class="pill" style="--p:' + p.renk + '">' + esc(p.kisa) + '</span><span class="tl-date">' + esc(w.tarih) + '</span></div>' +
            '<h3 class="tl-title">' + esc(w.ad) + '</h3>' +
            '<p class="tl-meta">' + esc(w.tur) + '<span class="tl-dotsep">·</span>' + esc(w.yer) + '</p>' +
            '<p class="tl-ozet">' + esc(w.ozet) + '</p>' +
            '<div class="tl-foot"><span class="tl-photos">' + w.gorseller.length + ' görsel</span><span class="tl-open">İncele <span aria-hidden="true">→</span></span></div>' +
          '</div>' +
        '</article>' +
      '</li>';
    }).join('');
    $('timeline').innerHTML = html;
  }

  function goPeriod(pid) {
    var onZaman = state.tab === 'zaman';
    if (!onZaman) goTab('zaman');
    window.setTimeout(function () {
      var el = qs('.tl-item[data-donem="' + pid + '"]');
      if (!el) return;
      el.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
      el.classList.add('flash');
      window.setTimeout(function () { el.classList.remove('flash'); }, 2600);
    }, onZaman ? 40 : 120);
  }

  /* ======================================================================
     II. ATLAS
     ====================================================================== */

  var atlas = { donem: 'all', q: '', sort: 'kronolojik' };

  function renderAtlasChips() {
    var html = '<button class="chip" type="button" data-donem="all" aria-pressed="true">Tümü <span>' + works.length + '</span></button>';
    html += periods.map(function (p) {
      return '<button class="chip" type="button" data-donem="' + p.id + '" style="--p:' + p.renk + '" aria-pressed="false">' +
        '<span class="chip-dot" aria-hidden="true"></span>' + esc(p.kisa) + ' <span>' + worksOfPeriod(p.id).length + '</span></button>';
    }).join('');
    $('atlas-chips').innerHTML = html;
  }

  function syncAtlasChips() {
    qsa('#atlas-chips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-donem') === atlas.donem ? 'true' : 'false');
    });
  }

  function filteredWorks() {
    var terms = fold(atlas.q).split(/\s+/).filter(Boolean);
    var list = works.filter(function (w) {
      if (atlas.donem !== 'all' && w.donem !== atlas.donem) return false;
      for (var i = 0; i < terms.length; i++) if (w._hay.indexOf(terms[i]) === -1) return false;
      return true;
    });
    if (atlas.sort === 'ad') {
      list = list.slice().sort(function (a, b) { return a.ad.localeCompare(b.ad, 'tr'); });
    } else if (atlas.sort === 'donem') {
      list = list.slice().sort(function (a, b) {
        return (periodById[a.donem]._idx - periodById[b.donem]._idx) || (a.sira - b.sira);
      });
    }
    return list;
  }

  function renderAtlas() {
    var list = filteredWorks();
    var grid = $('atlas-grid');
    var filtered = atlas.donem !== 'all' || !!atlas.q.trim();
    $('atlas-count').textContent = filtered
      ? works.length + ' eserden ' + list.length + ' sonuç'
      : works.length + ' eserin tamamı görüntüleniyor';
    $('atlas-empty').hidden = list.length > 0;
    grid.hidden = list.length === 0;
    grid.innerHTML = list.map(function (w) {
      var p = periodOf(w), gi = primaryIndex(w), g = w.gorseller[gi];
      return '<article class="a-card" role="button" tabindex="0" data-id="' + w.id + '" style="--p:' + p.renk + '" aria-label="' + esc(w.ad + ', ' + w.tarih + '. Detayları aç') + '">' +
        '<div class="a-media">' +
          '<img src="' + g.src + '" alt="" loading="lazy" decoding="async" width="480" height="360">' +
          '<span class="a-pill">' + esc(p.kisa) + '</span>' +
          '<span class="a-count">' + w.gorseller.length + ' görsel</span>' +
        '</div>' +
        '<div class="a-body">' +
          '<h3 class="a-title">' + esc(w.ad) + '</h3>' +
          '<p class="a-meta">' + esc(w.tarih) + '</p>' +
          '<p class="a-place">' + esc(w.yer) + '</p>' +
          '<p class="a-tur">' + esc(w.tur) + '</p>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  function setAtlasPeriod(pid) {
    atlas.donem = pid || 'all';
    syncAtlasChips();
    renderAtlas();
  }

  function initAtlas() {
    renderAtlasChips();
    var search = $('atlas-search'), sort = $('atlas-sort');
    $('atlas-chips').addEventListener('click', function (e) {
      var chip = e.target.closest ? e.target.closest('.chip') : null;
      if (!chip) return;
      setAtlasPeriod(chip.getAttribute('data-donem'));
    });
    search.addEventListener('input', function () {
      atlas.q = search.value || '';
      renderAtlas();
    });
    sort.addEventListener('change', function () {
      atlas.sort = sort.value;
      renderAtlas();
    });
    $('atlas-clear').addEventListener('click', function () {
      atlas.q = '';
      search.value = '';
      sort.value = 'kronolojik';
      atlas.sort = 'kronolojik';
      setAtlasPeriod('all');
      search.focus();
    });
    syncAtlasChips();
    renderAtlas();
  }

  function openPeriodInAtlas(pid) {
    atlas.q = '';
    var si = $('atlas-search'); if (si) si.value = '';
    atlas.donem = pid || 'all';
    syncAtlasChips();
    renderAtlas();
    goTab('atlas');
  }

  /* ======================================================================
     ESER DETAY PENCERESİ (modal)
     ====================================================================== */

  var modal = $('modal');
  var modalState = { work: null, idx: 0, opener: null };

  function buildModalInfo(w) {
    var p = periodOf(w);
    var kicker = $('modal-kicker');
    kicker.innerHTML = '<span class="m-kicker-pill" style="--p:' + p.renk + '">' + esc(p.kisa) + '</span><span>' + esc(p.name) + ' · ' + esc(p.range) + '</span>';
    $('modal-title').textContent = w.ad;
    $('modal-place').textContent = placeFull(w) + ' · ' + w.tarih;

    var facts = [
      ['Dönem', p.name + (p.range ? ' (' + p.range + ')' : '')],
      ['Tarih', w.tarih + (w.yuzyil ? ' — ' + w.yuzyil : '')],
      ['Yer', placeFull(w)],
      ['Tür', w.tur]
    ];
    if (w.sanatci) facts.push([w.sanatciSorusu === false ? 'Bani / geleneksel atıf' : 'Sanatçı / Bani', w.sanatci]);

    var html = '';
    html += '<p class="m-ozet">' + esc(w.ozet) + '</p>';
    html += '<dl class="m-facts">' + facts.map(function (f) {
      return '<div><dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd></div>';
    }).join('') + '</dl>';
    html += '<section class="m-sec"><h3>Neden önemli?</h3><p>' + esc(w.neden) + '</p></section>';
    html += '<section class="m-sec"><h3>Ayırt edici özellikler</h3><ul class="m-list">' +
      (w.maddeler || []).map(function (m) { return '<li>' + esc(m) + '</li>'; }).join('') + '</ul></section>';
    if (w.karsilastir) {
      html += '<aside class="m-compare"><h3>Karşılaştırma notu</h3><p>' + esc(w.karsilastir) + '</p></aside>';
    }
    if (w.etiketler && w.etiketler.length) {
      html += '<div class="m-taglist" aria-label="Etiketler">' + w.etiketler.map(function (t) {
        return '<span class="tag">' + esc(t) + '</span>';
      }).join('') + '</div>';
    }
    html += '<p class="m-source"><strong>Kaynak:</strong> ' + (w.kaynak || []).map(esc).join(' · ') + '</p>';
    $('m-info').innerHTML = html;
    $('m-info').scrollTop = 0;
  }

  function buildModalThumbs(w) {
    $('m-thumbs').innerHTML = w.gorseller.map(function (g, i) {
      return '<button class="m-thumb" type="button" data-idx="' + i + '" aria-label="Görsel ' + (i + 1) + ': ' + esc(g.baslik) + '" title="' + esc(g.baslik) + '">' +
        '<img src="' + g.src + '" alt="" loading="lazy" decoding="async">' +
        '<span class="m-thumb-no" aria-hidden="true">' + (i + 1) + '</span></button>';
    }).join('');
  }

  function setModalImage(i) {
    var w = modalState.work;
    if (!w) return;
    var n = w.gorseller.length;
    i = ((i % n) + n) % n;
    modalState.idx = i;
    var g = w.gorseller[i];
    var img = $('m-stage-img');
    img.classList.remove('is-loaded');
    img.onload = function () { img.classList.add('is-loaded'); };
    img.src = g.src;
    img.alt = w.ad + ' — ' + g.baslik;
    if (img.complete && img.naturalWidth) img.classList.add('is-loaded');
    $('m-counter').textContent = (i + 1) + ' / ' + n;
    $('m-caption').innerHTML = '<span class="cap-no">' + (i + 1) + '.</span> ' + esc(g.baslik) +
      ' <span class="cap-type">' + esc(IMG_TUR[g.tur] || g.tur) + '</span>';
    $('m-prev').hidden = n < 2;
    $('m-next').hidden = n < 2;
    qsa('.m-thumb', $('m-thumbs')).forEach(function (b, bi) {
      var on = bi === i;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
    var strip = $('m-thumbs');
    var activeBtn = strip.children[i];
    if (activeBtn) {
      var target = activeBtn.offsetLeft - (strip.clientWidth - activeBtn.offsetWidth) / 2;
      strip.scrollLeft = Math.max(0, target);
    }
  }

  function openWork(id, idx) {
    var w = workById[id];
    if (!w) return;
    modalState.work = w;
    modalState.idx = (typeof idx === 'number' && idx >= 0 && idx < w.gorseller.length) ? idx : primaryIndex(w);
    modalState.opener = document.activeElement;
    buildModalInfo(w);
    buildModalThumbs(w);
    modal.hidden = false;
    document.documentElement.classList.add('modal-open');
    document.body.classList.add('modal-open');
    modal.classList.remove('open');
    /* geçiş için bir sonraki karede aç */
    window.requestAnimationFrame(function () { modal.classList.add('open'); });
    setModalImage(modalState.idx);
    var closeBtn = $('modal-close');
    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }

  function closeWork(skipRestore) {
    if (modal.hidden) return;
    modal.classList.remove('open');
    modal.hidden = true;
    document.documentElement.classList.remove('modal-open');
    document.body.classList.remove('modal-open');
    modalState.work = null;
    var op = modalState.opener;
    modalState.opener = null;
    if (!skipRestore && op && document.contains(op) && typeof op.focus === 'function') {
      try { op.focus({ preventScroll: true }); } catch (e) { op.focus(); }
    }
  }

  function trapFocus(e, container) {
    var focusables = qsa('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', container)
      .filter(function (el) { return !el.hidden && el.getClientRects().length > 0; });
    if (!focusables.length) { e.preventDefault(); container.focus(); return; }
    var first = focusables[0], last = focusables[focusables.length - 1];
    var active = document.activeElement;
    if (e.shiftKey) {
      if (active === first || !container.contains(active)) { e.preventDefault(); last.focus(); }
    } else if (active === last) {
      e.preventDefault(); first.focus();
    }
  }

  function initModal() {
    modal.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('[data-close]')) { closeWork(); return; }
      var th = t.closest('.m-thumb');
      if (th) { setModalImage(parseInt(th.getAttribute('data-idx'), 10) || 0); }
    });
    $('m-prev').addEventListener('click', function () { setModalImage(modalState.idx - 1); });
    $('m-next').addEventListener('click', function () { setModalImage(modalState.idx + 1); });

    /* Dokunmatik: galeride parmağı sola/sağa kaydırarak gezinme */
    var stage = $('m-stage-img').closest('.m-stage');
    var touchX = 0, touchY = 0, touchT = 0;
    if (stage) {
      stage.addEventListener('touchstart', function (e) {
        if (!e.touches || e.touches.length !== 1) { touchX = 0; return; }
        touchX = e.touches[0].clientX;
        touchY = e.touches[0].clientY;
        touchT = Date.now();
      }, { passive: true });
      stage.addEventListener('touchend', function (e) {
        if (!touchX || !e.changedTouches || !e.changedTouches.length) return;
        var dx = e.changedTouches[0].clientX - touchX;
        var dy = e.changedTouches[0].clientY - touchY;
        var dt = Date.now() - touchT;
        touchX = 0;
        if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.3 || dt > 700) return;
        var w = modalState.work;
        if (!w || w.gorseller.length < 2) return;
        setModalImage(modalState.idx + (dx < 0 ? 1 : -1));
      }, { passive: true });
    }
  }

  /* ======================================================================
     III. KONU REHBERİ
     ====================================================================== */

  var COMPARES = [
    {
      baslik: 'Romanesk ↔ Gotik mimari',
      sol: { ad: 'Romanesk', renk: '#9a4a32', donem: '10.–13. yüzyıl' },
      sag: { ad: 'Gotik', renk: '#7a1f2b', donem: '12.–16. yüzyıl' },
      satirlar: [
        ['Kemer biçimi', 'Yuvarlak (yarım daire) kemer', 'Sivri (ucu sivri) kemer'],
        ['Tonoz', 'Beşik ve çapraz tonoz; kalın payeler', 'Kaburgalı (ribbed) tonoz; İngiliz Geç Gotik’te yelpaze tonoz'],
        ['Duvar ve ışık', 'Kalın duvarlar, küçük pencereler, loş iç mekân', 'İncelen duvarlar, dev vitray pencereler, ışıkla dolu mekân'],
        ['Taşıyıcı sistem', 'Masif duvar ve iç payandalar; yanal itki ağırdır', 'Uçan payanda (flyer buttress) itkiyi dış payanda ayağına aktarır'],
        ['Plan', 'Transeptli bazilika, çoğunlukla yuvarlak apsis; hac kiliselerinde ambulakrum ve ışınsal şapeller', 'Uzun koro, ambulakrum ve ışınsal şapeller; İngiltere’de çift transept ve merkezi kule'],
        ['Cephe', 'Yatay vurgulu, sağlam kütleli; iç içe geçmiş portaller ve kuleler', 'Dikey vurgulu; gül pencere, galeri katları, heykelli portal programı, çift kule (Köln)'],
        ['Süsleme', 'Soyut geometrik plastik, zikzak oymalı arşivoltlar (Durham), fresk ve mozaik', 'Heykel programı, vitray, gül pencere, mimari süsleme'],
        ['Öne çıkan eserler', 'Speyer, Mainz, Hildesheim, Durham, Saint-Sernin, Pisa, San Miniato', 'Saint-Denis, Notre-Dame, Salisbury, Lincoln, Wells, Köln']
      ]
    },
    {
      baslik: 'Bizans mozaiği ↔ Giotto freski',
      sol: { ad: 'Bizans mozaiği', renk: '#1f4e79', donem: 'Erken–Geç Bizans' },
      sag: { ad: 'Giotto freski', renk: '#3d6b52', donem: '13.–14. yüzyıl, İtalya' },
      satirlar: [
        ['Teknik', 'Cam tessera ile duvar/kubbe yüzeyine mozaik; altın zemin', 'Islak sıva üzerine fresk ya da ahşap panel üzerine tempera'],
        ['Mekân', 'Kilise duvarı, apsis, kubbe ve pandantif; litürjik program', 'Şapel duvarı (Arena, Baroncelli) ya da altar panosu'],
        ['Figür', 'Cepheleşmiş, hiyerarşik ve simetrik; ifade az, duruş sabit', 'Hacimli, yuvarlak formlu; jest ve yüz ifadeleriyle duygu aktarımı'],
        ['Mekân kurgusu', 'Altın zeminli, zamansız ve kutsal mekân', 'Perspektif ve mimari çerçeveyle okunabilir sahne mekânı'],
        ['Anlatım', 'İkona ve sembol; Deesis, Pantokrator, Theotokos', 'Anlatı döngüsü; İsa’nın ve Meryem’in hayatı, azizler'],
        ['Öne çıkan örnekler', 'Ayasofya Deesis’i, San Vitale Justinianus–Theodora, Hosios Loukas Pantokrator’u, Chora Anastasis’i', 'Arena Şapeli (Ağıt, Doğuş, Magi’lerin Tapınması), Ognissanti Madonna, Stigmata'],
        ['Temsilciler', 'Ayasofya, San Vitale, Hosios Loukas, Chora, San Marco', 'Giotto, Taddeo Gaddi, Duccio, Cimabue, Lippo Memmi']
      ]
    }
  ];

  var GLOSSARY = [
    { t: 'Pandantif', d: 'Kare planlı mekândan yuvarlak kubbeye geçişi sağlayan, köşelerde küresel üçgen biçimli taşıyıcı eleman.', w: ['hagia-sophia', 'sts-sergius-bacchus', 'bodrum-camii', 'fenari-isa'] },
    { t: 'Uçan payanda (flyer buttress)', d: 'Yüksek nef duvarından gelen yanal itkiyi, dışarıdaki payanda ayağına kemer biçiminde aktaran Gotik taşıyıcı eleman. Duvarın incelip pencerelerin büyümesini sağlar.', w: ['notre-dame-paris', 'saint-denis', 'koln'] },
    { t: 'Makas kemer (tie-rod / strainer arch)', d: 'Bir açıklığı bağlayarak kule ağırlığını ya da tonoz itkisini karşılayan kemer. İngiliz Gotik’inde kule altında zarif “strainer arches” olarak görülür.', w: ['salisbury', 'wells'] },
    { t: 'Kaburgalı tonoz', d: 'Tonoz yüzeyini kesişen taş kaburgaların taşıdığı tonoz türü. Anglonorman Romanesk’te Durham’da, Gotik’te tüm katedrallerde görülür.', w: ['durham', 'saint-denis', 'notre-dame-paris', 'salisbury'] },
    { t: 'Beşik tonoz', d: 'İki paralel duvar üzerine oturan, yarım silindir biçimli tonoz; yükü duvarlara yanal olarak iletir.', w: ['maxentius', 'old-st-peter'] },
    { t: 'Çapraz tonoz', d: 'İki beşik tonozun dik kesişmesiyle oluşan, köşelerdeki payelere oturan tonoz; olgun Romanesk’in tipik örtüsüdür.', w: ['speyer', 'sant-ambrogio-firenze', 'pisa'] },
    { t: 'Yelpaze tonoz', d: 'İngiliz Geç Gotik’te paye veya konsoldan yelpaze gibi ışınsal açılan kaburgalardan oluşan tonoz.', w: ['wells'] },
    { t: 'Ambulakrum', d: 'Koro ve apsis çevresinde dolaşan, ışınsal şapellerle çevrili yarım daire biçimli koridor; hac kiliselerinin ve Gotik katedrallerin imzasıdır.', w: ['saint-sernin', 'saint-denis', 'notre-dame-paris'] },
    { t: 'Işınsal şapel', d: 'Ambulakrumun dışına doğru ışın gibi dizilen, koro çevresine eklenmiş şapeller.', w: ['saint-sernin', 'saint-denis', 'notre-dame-paris'] },
    { t: 'Tribün / matroneum', d: 'Bizans kiliselerinde yan neflerin üzerinde yer alan, galeri ya da kadınlar bölümü olarak kullanılan üst kat.', w: ['hagia-sophia', 'san-vitale', 'sts-sergius-bacchus'] },
    { t: 'Spolia (devşirme)', d: 'Daha eski bir yapıdan sökülüp yeni yapıda yeniden kullanılan mimari parça (sütun, başlık, blok).', w: ['nocera-baptistery', 'aachen', 'san-marco'] },
    { t: 'Opus sectile', d: 'Farklı renkteki mermer ve taş levhaların geometrik bezemeler oluşturacak biçimde birleştirilmesi.', w: ['hosios-loukas', 'san-miniato'] },
    { t: 'Apsis', d: 'Kilisenin doğu ucunda, genellikle yarım daire veya çokgen biçimli, sunağın yer aldığı çıkıntı.', w: ['santa-sabina', 'san-vitale', 'speyer'] },
    { t: 'Transept', d: 'Nefi dik açıyla kesen enine gövde; plana haç biçimi verir.', w: ['speyer', 'saint-sernin', 'notre-dame-paris', 'hildesheim'] },
    { t: 'Atrium', d: 'Erken Hristiyan bazilikalarının önünde yer alan, cemaatin toplandığı avlu.', w: ['old-st-peter', 'sant-ambrogio-firenze'] },
    { t: 'Merkezi plan', d: 'Kubbeyi merkeze alan dairesel, çokgen ya da haç biçimli plan; vaftizhane, mozole ve şehitliklerde yaygındır.', w: ['santa-costanza', 'san-vitale', 'sts-sergius-bacchus', 'santa-sofia-benevento', 'nocera-baptistery'] },
    { t: 'Kapalı Yunan haçı', d: 'Orta Bizans kilisesinde dört kollu haçın kollarını pandantifli kubbenin örttüğü, köşelerdeki mekânların haçı kareye tamamladığı plan.', w: ['bodrum-camii', 'panagia-chalkeon', 'hosios-loukas', 'fenari-isa'] },
    { t: 'Vaftizhane', d: 'Vaftiz törenine ayrılmış, genellikle merkezi planlı, içinde vaftiz havuzu bulunan yapı ya da bölüm.', w: ['nocera-baptistery', 'pisa'] },
    { t: 'Parekklesion', d: 'Manastır kilisesine eklenen, çoğunlukla gömü ve anma törenlerine ayrılmış yan şapel.', w: ['fethiye-camii', 'chora-anastasis'] },
    { t: 'Sivri kemer', d: 'Gotik mimarinin temel biçimi; daha yüksek açıklıklar kurar ve itkiyi daha dik yönlere aktarır.', w: ['saint-denis', 'notre-dame-paris', 'salisbury', 'koln'] },
    { t: 'Gül pencere', d: 'Gotik cephe ve transeptlerde yer alan, taş ışık izleriyle bölünen büyük dairesel vitray pencere.', w: ['notre-dame-paris', 'saint-denis', 'lincoln', 'salisbury'] },
    { t: 'Timpanon', d: 'Portal ya da pencere üzerindeki yarım daire biçimli alan; Gotik portallerde kabartma sahnelerin yer aldığı bölümdür.', w: ['saint-denis', 'notre-dame-paris', 'koln'] },
    { t: 'Arşivolt', d: 'Portal kemerini çepeçevre kuşatan, çoğu zaman heykel figürleriyle süslenmiş iç içe kemer sırası.', w: ['saint-denis', 'notre-dame-paris', 'koln'] },
    { t: 'Deesis', d: 'Meryem ve Vaftizci Yahya’nın, İsa’nın iki yanında şefaatçi olarak yer aldığı üçlü kompozisyon.', w: ['hagia-sophia'] },
    { t: 'Pantokrator', d: 'Kâinatın hâkimi ve kutsayıcı olarak tasvir edilen İsa; kubbelerde ve ikonalarda kullanılır.', w: ['hosios-loukas', 'selanik-isa-ikonasi', 'nocera-baptistery'] },
    { t: 'Eleousa', d: 'Meryem’in çocuk İsa’yı şefkatle kucakladığı, yanakların birbirine değdiği ikona tipi.', w: ['meryem-ikonlari'] },
    { t: 'Maestà', d: 'Tahtta oturan Meryem ve Çocuk İsa’yı melekler ve azizlerle çevreleyen ihtişamlı kompozisyon.', w: ['cimabue-trinity', 'duccio-rucellai', 'duccio-maesta', 'giotto-ognissanti', 'lippo-sangimignano'] },
    { t: 'Tempera', d: 'Bağlayıcı olarak yumurta akı/sarısı kullanılan, ahşap panel üzerine uygulanan boya tekniği.', w: ['coppo-carmine', 'cimabue-trinity', 'duccio-maesta', 'giotto-ognissanti'] },
    { t: 'Fresk', d: 'Islak sıva üzerine suda çözünmüş pigmentle yapılan, sıva kururken boyanın yüzeye bağlandığı duvar resmi tekniği.', w: ['giotto-arena', 'taddeo-baroncelli', 'chora-anastasis'] },
    { t: 'Predella', d: 'Altar panosunun alt kısmında yer alan, çoğunlukla küçük anlatı sahnelerinden oluşan şerit.', w: ['giotto-stigmata'] },
    { t: 'İkona', d: 'Bizans geleneğinde kutsal kişileri tasvir eden, saygı gören taşınabilir panel resim.', w: ['meryem-ikonlari', 'selanik-isa-ikonasi'] },
    { t: 'Mozole', d: 'Önemli bir kişi için yapılmış anıt mezar yapısı.', w: ['santa-costanza'] },
    { t: 'Altar panosu', d: 'Sunak üzerine yerleştirilen, tek panolu ya da çok kanatlı büyük resim.', w: ['duccio-maesta', 'cimabue-trinity', 'giotto-ognissanti'] }
  ];

  var CONFUSIONS = [
    {
      baslik: 'Ayasofya ↔ San Vitale',
      eserler: ['hagia-sophia', 'san-vitale'],
      ipucu: 'Ayasofya: boyuna kubbeli bazilika; ana kubbe + yarım kubbeler, pandantifler. San Vitale: sekizgen (oktogonal) merkezi plan, tek kubbe ve iki katlı çevre dehlizi; Justinianus ve Theodora mozaikleriyle ünlü.'
    },
    {
      baslik: 'Aachen ↔ Santa Sofia (Benevento)',
      eserler: ['aachen', 'santa-sofia-benevento'],
      ipucu: 'Aachen: Karolenj; sekizgen orta alan, iki katlı galeriler ve antik sütunlar. Santa Sofia: Lombard; merkezi mekânı çevreleyen nişler ve yıldız/ışınsal plan şeması.'
    },
    {
      baslik: 'Speyer ↔ Hildesheim ↔ Mainz',
      eserler: ['speyer', 'hildesheim', 'mainz'],
      ipucu: 'Üçü de Alman Romanesk: Speyer imparatorluk katedrali; çapraz tonozlu dev nef ve iki kuleli batı cephesi. Hildesheim manastır kilisesi; simetrik çift apsisli plan ve düz tavanlı nef. Mainz daha erken dönem (975–1009) katedrali.'
    },
    {
      baslik: 'Saint-Sernin ↔ Durham ↔ Sant’Ambrogio',
      eserler: ['saint-sernin', 'durham', 'sant-ambrogio-firenze'],
      ipucu: 'Saint-Sernin: Toulouse’da hac bazilikası; ambulakrum ve ışınsal şapeller. Durham: Anglonorman Romanesk; nefinde kaburgalı çapraz tonoz, zikzak oymalı kemerler. Sant’Ambrogio (Floransa): 1099; atrium ve tuğla çan kulesiyle İtalyan Romanesk’i.'
    },
    {
      baslik: 'Salisbury ↔ Lincoln ↔ Wells ↔ Köln',
      eserler: ['salisbury', 'lincoln', 'wells', 'koln'],
      ipucu: 'Salisbury: merkezde tek yüksek kule, çift transept, sade Erken İngiliz Gotik. Lincoln: çift transept, ongen bölüm evi ve dev gül pencere. Wells: heykel nişleriyle kaplı geniş batı ekranı ve nef boyunca zarif makas kemerler. Köln: çift kuleli dev batı cephesi, beş nefli plan; kuleler 1880’de tamamlandı.'
    },
    {
      baslik: 'Duccio ↔ Cimabue ↔ Giotto',
      eserler: ['duccio-rucellai', 'duccio-maesta', 'cimabue-trinity', 'giotto-ognissanti', 'giotto-arena'],
      ipucu: 'Duccio (Siena): Bizans geleneğine bağlı, yeni mekân denemeleri açan Maestà ve Rucellai Madonna. Cimabue (Floransa): Santa Trinita Maestà ile öncü. Giotto: hacimli figür, jest ve duygu; Arena Şapeli fresk döngüsü ve Ognissanti Madonna.'
    }
  ];

  function renderGuide() {
    /* dönem kartları */
    $('period-grid').innerHTML = periods.map(function (p, i) {
      var n = worksOfPeriod(p.id).length;
      return '<article class="p-card" style="--p:' + p.renk + '">' +
        '<div class="p-top"><span class="p-no">' + pad2(i + 1) + '</span><span class="p-range">' + esc(p.range) + '</span></div>' +
        '<h3>' + esc(p.name) + '</h3>' +
        '<p class="p-ozet">' + esc(p.ozet) + '</p>' +
        '<ul class="p-oz">' + (p.ozellikler || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
        '<p class="p-rep"><strong>Temsilciler:</strong> ' + (p.temsilciler || []).map(esc).join(', ') + '</p>' +
        '<button class="btn btn-line" type="button" data-period-jump="' + p.id + '">' + n + ' eseri Atlas’ta gör <span aria-hidden="true">→</span></button>' +
        '</article>';
    }).join('');

    /* karşılaştırma tabloları */
    COMPARES.forEach(function (c, i) {
      var host = $('compare-' + (i + 1));
      if (!host) return;
      host.innerHTML = '<div class="cmp-scroll"><table class="cmp-table">' +
        '<caption class="cmp-caption">' + esc(c.baslik) + '</caption>' +
        '<thead><tr><th scope="col"><span class="visually-hidden">Ölçüt</span></th>' +
        '<th scope="col" style="--p:' + c.sol.renk + '"><span class="cmp-dot" aria-hidden="true"></span>' + esc(c.sol.ad) + '<small>' + esc(c.sol.donem) + '</small></th>' +
        '<th scope="col" style="--p:' + c.sag.renk + '"><span class="cmp-dot" aria-hidden="true"></span>' + esc(c.sag.ad) + '<small>' + esc(c.sag.donem) + '</small></th>' +
        '</tr></thead><tbody>' +
        c.satirlar.map(function (r) {
          return '<tr><th scope="row">' + esc(r[0]) + '</th><td>' + esc(r[1]) + '</td><td>' + esc(r[2]) + '</td></tr>';
        }).join('') +
        '</tbody></table></div>';
    });
  }

  function renderGlossary() {
    $('glossary').innerHTML = GLOSSARY.map(function (g) {
      var btns = (g.w || []).map(function (id) {
        var w = workById[id];
        if (!w) return '';
        return '<button class="chip-work" type="button" data-id="' + w.id + '" style="--p:' + periodOf(w).renk + '">' +
          '<span class="chip-work-dot" aria-hidden="true"></span>' + esc(w.ad) + '</button>';
      }).join('');
      return '<details class="gloss">' +
        '<summary><span class="gloss-term">' + esc(g.t) + '</span><span class="gloss-plus" aria-hidden="true"></span></summary>' +
        '<div class="gloss-body"><p>' + esc(g.d) + '</p>' +
        (btns ? '<div class="gloss-works" aria-label="Örnek eserler"><span class="gloss-works-label">Örnekler:</span>' + btns + '</div>' : '') +
        '</div></details>';
    }).join('');
  }

  function renderConfusions() {
    $('confusions').innerHTML = CONFUSIONS.map(function (c) {
      var thumbs = c.eserler.map(function (id) {
        var w = workById[id];
        if (!w) return '';
        var g = w.gorseller[primaryIndex(w)];
        return '<button class="conf-thumb" type="button" data-id="' + w.id + '" style="--p:' + periodOf(w).renk + '" title="' + esc(w.ad) + ' — detayı aç">' +
          '<span class="conf-img"><img src="' + g.src + '" alt="" loading="lazy" decoding="async"></span>' +
          '<span class="conf-name">' + esc(w.ad) + '</span></button>';
      }).join('');
      return '<article class="conf-card">' +
        '<h3>' + esc(c.baslik) + '</h3>' +
        '<div class="conf-thumbs" style="--cols:' + c.eserler.length + '">' + thumbs + '</div>' +
        '<p class="conf-tip"><strong>Ayrım ipucu:</strong> ' + esc(c.ipucu) + '</p>' +
        '</article>';
    }).join('');
  }

  function initGuide() {
    renderGuide();
    renderGlossary();
    renderConfusions();
    qsa('.guide-toc a[data-goto]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        var target = $(a.getAttribute('data-goto'));
        if (target) target.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
      });
    });
  }

  /* ======================================================================
     IV. GÖRSEL QUIZ — arayüz
     ====================================================================== */

  var BEST_PREFIX = 'sanat-atlasi:best:v1:';
  var quiz = {
    filter: 'all',
    mode: '10',
    session: null,
    current: null,
    phase: 'start',      /* 'start' | 'play' | 'result' */
    startedAt: 0,
    elapsedMs: 0,
    lastResult: null,
    newBest: false
  };

  function readBest(scopeId, modeId) {
    if (modeId !== '10' && modeId !== '20') return null;
    try {
      var raw = window.localStorage.getItem(BEST_PREFIX + scopeId + ':' + modeId);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function writeBest(scopeId, modeId, val) {
    try { window.localStorage.setItem(BEST_PREFIX + scopeId + ':' + modeId, JSON.stringify(val)); } catch (e) { /* depolama kapalıysa sessizce geç */ }
  }
  function getScope(id) {
    for (var i = 0; i < QZ.SCOPES.length; i++) if (QZ.SCOPES[i].id === id) return QZ.SCOPES[i];
    return QZ.SCOPES[0];
  }
  function getMode(id) {
    for (var i = 0; i < QZ.MODES.length; i++) if (QZ.MODES[i].id === id) return QZ.MODES[i];
    return QZ.MODES[0];
  }

  function showQuizScreen(which) {
    ['start', 'play', 'result'].forEach(function (k) {
      var el = $('quiz-' + k);
      if (el) el.hidden = (k !== which);
    });
  }

  function renderQuizSetup() {
    $('quiz-filters').innerHTML = QZ.SCOPES.map(function (s) {
      return '<button class="pick pick-scope" type="button" data-scope="' + s.id + '" aria-pressed="false">' +
        '<span class="pick-title">' + esc(s.ad) + '</span>' +
        '<span class="pick-sub">' + esc(s.alt) + '</span>' +
        '<span class="pick-count">' + bank.counts[s.id] + ' görsel</span>' +
        '</button>';
    }).join('');
    $('quiz-modes').innerHTML = QZ.MODES.map(function (m) {
      return '<button class="pick pick-mode" type="button" data-mode="' + m.id + '" aria-pressed="false">' + esc(m.ad) + '</button>';
    }).join('');
    qsa('#quiz-filters .pick').forEach(function (b) {
      b.addEventListener('click', function () {
        quiz.filter = b.getAttribute('data-scope');
        syncQuizSetup();
      });
    });
    qsa('#quiz-modes .pick').forEach(function (b) {
      b.addEventListener('click', function () {
        quiz.mode = b.getAttribute('data-mode');
        syncQuizSetup();
      });
    });
    syncQuizSetup();
  }

  function syncQuizSetup() {
    var scope = getScope(quiz.filter);
    var mode = getMode(quiz.mode);
    qsa('#quiz-filters .pick').forEach(function (b) {
      var on = b.getAttribute('data-scope') === scope.id;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    qsa('#quiz-modes .pick').forEach(function (b) {
      var on = b.getAttribute('data-mode') === mode.id;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var n = bank.counts[scope.id] || 0;
    var note = mode.aciklama + ' Bu alanda ' + n + ' quiz görseli var';
    note += (mode.limit !== Infinity && mode.limit > n) ? '; havuz bitince sınav erken biter.' : '.';
    $('quiz-mode-note').textContent = note;
    var startBtn = $('quiz-start-btn');
    startBtn.disabled = n === 0;
    var best = readBest(scope.id, mode.id);
    var bestEl = $('quiz-best');
    if (best) {
      bestEl.hidden = false;
      bestEl.innerHTML = '<span class="best-star" aria-hidden="true">★</span><span>En iyi skorun — <strong>' + esc(scope.ad) + ' · ' + esc(mode.ad) + '</strong>: <b>%' + best.pct + '</b> (' + best.correct + '/' + best.answered + ')' +
        (best.date ? ' <small>' + esc(best.date) + '</small>' : '') + '</span>';
    } else {
      bestEl.hidden = true;
      bestEl.innerHTML = '';
    }
  }

  function quizOnEnter() {
    if (quiz.phase === 'start') syncQuizSetup();
  }

  function startSession(opts) {
    quiz.session = QZ.createSession(bank, Object.assign({ rng: Math.random }, opts));
    quiz.phase = 'play';
    quiz.current = null;
    quiz.startedAt = Date.now();
    quiz.elapsedMs = 0;
    quiz.lastResult = null;
    quiz.newBest = false;
    showQuizScreen('play');
    scrollTopNow();
    nextQuestion();
  }

  function nextQuestion() {
    if (quiz.phase !== 'play' || !quiz.session) return;
    var q = quiz.session.next();
    if (!q) { showResults(); return; }
    quiz.current = q;
    renderQuestion(q);
  }

  function renderQuestion(q) {
    var session = quiz.session;
    var w = q.work;
    var prog = session.getProgress();
    var isReview = session.meta.isReview;
    var limit = prog.limit;

    $('q-scope').textContent = isReview ? 'Yanlışların tekrarı' : prog.scopeAd;
    $('q-count').textContent = limit === Infinity ? ('Soru ' + prog.questionNo) : ('Soru ' + prog.questionNo + ' / ' + limit);
    $('q-score').innerHTML = 'Doğru <b>' + prog.correct + '</b>';
    $('q-streak').innerHTML = 'Seri <b>' + prog.streak + '</b>';
    $('q-progress').style.width = prog.pct + '%';

    var img = $('q-img');
    img.classList.remove('is-loaded');
    img.onload = function () { img.classList.add('is-loaded'); };
    img.src = q.image.src;
    img.alt = 'Sorunun görseli — cevabından sonra açıklanır';
    if (img.complete && img.naturalWidth) img.classList.add('is-loaded');
    $('q-imgnum').textContent = (q.imgIdx + 1) + ' / ' + w.gorseller.length;

    var cap = $('q-caption');
    cap.classList.remove('revealed');
    cap.textContent = 'Cevabını seçince görselin ne olduğu ve eser bilgisi burada açıklanır.';

    $('q-type').textContent = q.typeLabel;
    $('q-type').classList.toggle('is-curated', q.type === 'ozel');
    $('q-text').textContent = q.soru;
    $('q-options').innerHTML = q.options.map(function (opt, i) {
      return '<button class="opt" type="button" data-opt="' + i + '">' +
        '<span class="opt-key" aria-hidden="true">' + 'ABCD'.charAt(i) + '</span>' +
        '<span class="opt-text">' + esc(opt) + '</span>' +
        '</button>';
    }).join('');

    var fb = $('q-feedback');
    fb.hidden = true;
    fb.className = 'feedback';
    fb.innerHTML = '';
    $('q-actions').hidden = true;
    var nb = $('q-next');
    nb.innerHTML = 'Sonraki soru <span aria-hidden="true">→</span>';
    nb.classList.remove('btn-finish');

    var qt = $('q-text');
    qt.setAttribute('tabindex', '-1');
    try { qt.focus({ preventScroll: true }); } catch (e) { qt.focus(); }
  }

  function answerCurrent(i) {
    if (!quiz.session || quiz.phase !== 'play' || quiz.session.isAnswered()) return;
    var q = quiz.current;
    if (!q || i < 0 || i >= q.options.length) return;
    var res = quiz.session.answer(i);
    if (!res) return;

    qsa('#q-options .opt').forEach(function (btn, bi) {
      btn.disabled = true;
      btn.classList.toggle('is-correct', bi === q.correctIndex);
      if (bi === i) {
        btn.classList.add('is-chosen');
        if (!res.ok) btn.classList.add('is-wrong');
      }
      if (bi === q.correctIndex) {
        btn.insertAdjacentHTML('beforeend', '<span class="opt-mark" aria-hidden="true">✓</span>');
      }
    });

    var w = q.work, p = periodOf(w);
    var cap = $('q-caption');
    cap.innerHTML = '<span class="cap-work">' + esc(w.ad) + '</span>' +
      '<span class="cap-sep">·</span>' + esc(p.kisa) +
      '<span class="cap-sep">·</span>' + esc(w.tarih) +
      '<br><span class="cap-img">' + esc(q.image.baslik) + '</span>';
    cap.classList.add('revealed');

    var fb = $('q-feedback');
    fb.className = 'feedback ' + (res.ok ? 'is-ok' : 'is-no');
    fb.innerHTML =
      '<div class="fb-head"><span class="fb-icon" aria-hidden="true">' + (res.ok ? '✓' : '✕') + '</span>' +
      '<strong>' + (res.ok ? 'Doğru!' : 'Yanlış — doğru cevap: ' + esc(q.correctText)) + '</strong></div>' +
      (res.aciklama ? '<p class="fb-expl">' + esc(res.aciklama) + '</p>' : '') +
      '<div class="fb-work">' +
        '<span class="fb-work-name">' + esc(w.ad) + '</span>' +
        '<span class="fb-work-meta">' + esc(p.kisa) + ' · ' + esc(w.tarih) + ' · ' + esc(w.yer) + '</span>' +
        '<button class="link-btn" type="button" data-id="' + w.id + '">Eser kartını aç <span aria-hidden="true">↗</span></button>' +
      '</div>';
    fb.hidden = false;

    $('q-actions').hidden = false;
    var more = quiz.session.hasNext();
    var nb = $('q-next');
    nb.innerHTML = more ? 'Sonraki soru <span aria-hidden="true">→</span>' : 'Sonuçları gör <span aria-hidden="true">→</span>';
    nb.classList.toggle('btn-finish', !more);

    var prog = quiz.session.getProgress();
    $('q-score').innerHTML = 'Doğru <b>' + prog.correct + '</b>';
    $('q-streak').innerHTML = 'Seri <b>' + prog.streak + '</b>';
    $('q-progress').style.width = prog.pct + '%';
    $('q-score').classList.remove('bump'); $('q-streak').classList.remove('bump');
    if (res.ok) {
      void $('q-score').offsetWidth;
      $('q-score').classList.add('bump');
      if (prog.streak > 1) $('q-streak').classList.add('bump');
    }
    try { nb.focus({ preventScroll: true }); } catch (e) { nb.focus(); }
  }

  function resultTitle(res, early) {
    if (res.answered === 0) return 'Cevaplanan soru yok';
    if (early) return 'Tur yarıda kaldı';
    if (res.isReview) return res.wrong === 0 ? 'Yanlışların temizlendi!' : 'Birkaçı hâlâ yerinde duruyor';
    if (res.pct >= 90) return 'Müze küratörü gibisin!';
    if (res.pct >= 70) return 'Güçlü bir gözün var';
    if (res.pct >= 50) return 'Temel sağlam, biraz daha pratik';
    return 'Zaman tünelinde bir tur daha at';
  }

  function showResults() {
    var session = quiz.session;
    if (!session) return;
    var res = session.result();
    quiz.phase = 'result';
    quiz.lastResult = res;
    quiz.elapsedMs = Date.now() - quiz.startedAt;
    quiz.newBest = false;

    if (res.mode === '10' || res.mode === '20') {
      if (res.completed) {
        var prev = readBest(res.scopeId, res.mode);
        if (!prev || res.pct > prev.pct || (res.pct === prev.pct && res.correct > (prev.correct || 0))) {
          writeBest(res.scopeId, res.mode, {
            pct: res.pct, correct: res.correct, answered: res.answered,
            date: new Date().toLocaleDateString('tr-TR')
          });
          quiz.newBest = true;
        }
      }
    }
    renderResult(res);
    showQuizScreen('result');
    scrollTopNow();
    syncQuizSetup();
    var rt = $('result-title');
    rt.setAttribute('tabindex', '-1');
    try { rt.focus({ preventScroll: true }); } catch (e) { rt.focus(); }
  }

  function renderResult(res) {
    var pct = res.pct, answered = res.answered, wrongCount = res.wrongs.length;
    var early = !res.isReview && res.mode !== 'endless' && res.limit !== null && res.completed === false;
    var C = 2 * Math.PI * 68;
    var ring = $('ring-fg');
    ring.style.strokeDasharray = C.toFixed(1);
    ring.style.strokeDashoffset = (C * (1 - Math.max(0, Math.min(100, pct)) / 100)).toFixed(1);
    ring.style.stroke = pct >= 80 ? '#3f7d58' : (pct >= 50 ? '#c08a2e' : '#a23b2e');
    $('result-pct').textContent = pct + '%';
    $('result-frac').textContent = res.correct + ' / ' + answered;

    var modeLabel = res.isReview ? 'Yanlışların tekrarı' : (res.scopeAd + (res.mode === 'endless' ? ' · Sonsuz tur' : ' · ' + res.limit + ' soru'));
    $('result-kicker').textContent = modeLabel;

    $('result-title').textContent = resultTitle(res, early);

    var txt = '';
    if (answered === 0) {
      txt = 'Bu turda hiç soru cevaplamadın. Hazır olduğunda yeniden başlayabilirsin.';
    } else {
      txt = res.correct + ' doğru, ' + (answered - res.correct) + ' yanlış. En uzun doğru serin ' + res.bestStreak + '. Süre: ' + fmtDuration(quiz.elapsedMs) + '.';
      if (early) txt += ' (' + answered + ' / ' + res.limit + ' soru tamamlandı.)';
      if (wrongCount > 0) txt += ' Yanlışlarını aşağıdan inceleyip tekrar edebilirsin.';
      if (quiz.newBest) txt += ' Bu, bu alandaki yeni en iyi skorun!';
    }
    $('result-text').textContent = txt;

    var stats = [
      ['Doğru', String(res.correct)],
      ['Yanlış', String(answered - res.correct)],
      ['En uzun seri', String(res.bestStreak)],
      ['Süre', fmtDuration(quiz.elapsedMs)]
    ];
    $('result-stats').innerHTML = stats.map(function (s) {
      return '<div class="rs"><span class="rs-val">' + esc(s[1]) + '</span><span class="rs-lab">' + esc(s[0]) + '</span></div>';
    }).join('');

    var rvBtn = $('result-review');
    if (wrongCount > 0) {
      rvBtn.hidden = false;
      rvBtn.textContent = 'Yanlışları tekrar et (' + wrongCount + ')';
    } else {
      rvBtn.hidden = true;
    }

    var wrap = $('result-review-wrap');
    if (wrongCount > 0) {
      wrap.hidden = false;
      $('review-title').textContent = 'Gözden kaçanlar (' + wrongCount + ')';
      $('review-list').innerHTML = res.wrongs.map(function (it) {
        var w = it.work, p = periodOf(w);
        return '<article class="rv-item" style="--p:' + p.renk + '">' +
          '<div class="rv-img"><img src="' + it.image.src + '" alt="" loading="lazy" decoding="async"></div>' +
          '<div class="rv-body">' +
            '<p class="rv-tags"><span class="pill pill-sm" style="--p:' + p.renk + '">' + esc(p.kisa) + '</span><span class="rv-type">' + esc(it.typeLabel) + '</span></p>' +
            '<h4>' + esc(it.soru) + '</h4>' +
            '<p class="rv-ans"><span class="rv-wrong"><b>Sen:</b> ' + esc(it.chosenText) + '</span><span class="rv-right"><b>Doğru:</b> ' + esc(it.correctText) + '</span></p>' +
            (it.aciklama ? '<p class="rv-exp">' + esc(it.aciklama) + '</p>' : '') +
            '<p class="rv-work"><button class="link-btn" type="button" data-id="' + w.id + '">' + esc(w.ad) + ' — eser kartını aç <span aria-hidden="true">↗</span></button></p>' +
            '<p class="rv-imgcap">Görsel: ' + esc(it.image.baslik) + '</p>' +
          '</div>' +
        '</article>';
      }).join('');
    } else {
      wrap.hidden = true;
      $('review-list').innerHTML = '';
    }
  }

  function startReview() {
    if (!quiz.lastResult || !quiz.lastResult.wrongs.length) return;
    var seeds = quiz.lastResult.wrongs.map(function (it) { return it.seed || it; });
    startSession({ mode: 'review', reviewSeeds: seeds });
  }

  function resetQuizToStart() {
    quiz.session = null;
    quiz.current = null;
    quiz.phase = 'start';
    quiz.lastResult = null;
    quiz.newBest = false;
    showQuizScreen('start');
    syncQuizSetup();
    scrollTopNow();
    var sb = $('quiz-start-btn');
    if (sb) { try { sb.focus({ preventScroll: true }); } catch (e) { sb.focus(); } }
  }

  function quitQuiz() {
    if (quiz.phase !== 'play' || !quiz.session) return;
    var prog = quiz.session.getProgress();
    if (prog.answered === 0) { resetQuizToStart(); return; }
    showResults();
  }

  function initQuiz() {
    renderQuizSetup();
    $('quiz-start-btn').addEventListener('click', function () {
      startSession({ scope: quiz.filter, mode: quiz.mode });
    });
    $('q-options').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.opt') : null;
      if (!btn || btn.disabled) return;
      answerCurrent(parseInt(btn.getAttribute('data-opt'), 10));
    });
    $('q-next').addEventListener('click', function () { nextQuestion(); });
    $('q-quit').addEventListener('click', quitQuiz);
    $('result-review').addEventListener('click', startReview);
    $('result-new').addEventListener('click', resetQuizToStart);
    showQuizScreen('start');
  }

  /* ======================================================================
     GLOBAL OLAYLAR
     ====================================================================== */

  function initGlobalEvents() {
    /* Sekme bağlantıları (üst menü, hero, sonuç ekranı vb.) */
    document.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('a[href^="#"]') : null;
      if (a) {
        var h = a.getAttribute('href').slice(1);
        if (TABS.indexOf(h) !== -1) {
          e.preventDefault();
          if (!modal.hidden) closeWork(true);
          goTab(h);
          return;
        }
      }
      /* eser kartları, sözlük çipleri, ipucu butonları, quiz geri bildirimi */
      var opener = e.target.closest ? e.target.closest('[data-id]') : null;
      if (opener) {
        var id = opener.getAttribute('data-id');
        if (id && workById[id]) {
          e.preventDefault();
          openWork(id);
          return;
        }
      }
      /* dönem kartındaki "Atlas'ta gör" */
      var pj = e.target.closest ? e.target.closest('[data-period-jump]') : null;
      if (pj) {
        e.preventDefault();
        openPeriodInAtlas(pj.getAttribute('data-period-jump'));
        return;
      }
      /* zaman tünelindeki dönem şeridi */
      var era = e.target.closest ? e.target.closest('.era') : null;
      if (era) {
        goPeriod(era.getAttribute('data-period'));
      }
    });

    /* Klavye: rol=button kartlarda Enter/Space, modal, quiz kısayolları */
    document.addEventListener('keydown', function (e) {
      /* 1) Modal açıksa */
      if (!modal.hidden) {
        if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); closeWork(); return; }
        if (e.key === 'ArrowLeft') { e.preventDefault(); setModalImage(modalState.idx - 1); return; }
        if (e.key === 'ArrowRight') { e.preventDefault(); setModalImage(modalState.idx + 1); return; }
        if (e.key === 'Tab') { trapFocus(e, qs('.modal-dialog', modal)); return; }
        return;
      }

      var t = e.target;
      /* 2) Kartlarda Enter/Space */
      if ((e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') && t && t.getAttribute && t.getAttribute('role') === 'button' && t.getAttribute('data-id')) {
        e.preventDefault();
        openWork(t.getAttribute('data-id'));
        return;
      }
      /* 3) Modal açma düğmelerinde (data-id) Space/Enter tarayıcı tarafından zaten tıklanır */

      /* 4) Quiz kısayolları */
      if (state.tab !== 'quiz' || quiz.phase !== 'play' || !quiz.session) return;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (!quiz.session.isAnswered()) {
        var k = String(e.key || '').toLocaleLowerCase('tr');
        var idx = -1;
        if (k === '1' || k === 'a') idx = 0;
        else if (k === '2' || k === 'b') idx = 1;
        else if (k === '3' || k === 'c') idx = 2;
        else if (k === '4' || k === 'd') idx = 3;
        if (idx !== -1) { e.preventDefault(); answerCurrent(idx); }
      } else if (e.key === 'Enter') {
        var inOtherControl = t && t.closest && t.closest('button, a') && !t.closest('#q-next');
        if (inOtherControl) return; /* ör. "Eser kartını aç" bağlantısı */
        e.preventDefault();
        nextQuestion();
      }
    });

    /* 5) Geri/ileri gezinme */
    window.addEventListener('hashchange', function () {
      var t = tabFromHash();
      if (!t) return;
      if (t !== state.tab) activateTab(t, { updateHash: false });
    });
    window.addEventListener('popstate', function () {
      var t = tabFromHash() || 'zaman';
      if (t !== state.tab) activateTab(t, { updateHash: false });
    });
  }

  /* ======================================================================
     BAŞLAT
     ====================================================================== */

  function boot() {
    initHero();
    renderEraStrip();
    renderTimeline();
    initAtlas();
    initGuide();
    initModal();
    initQuiz();
    initGlobalEvents();

    $('hero-start').addEventListener('click', function () {
      var el = $('kronoloji');
      if (el) el.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    });

    var initial = tabFromHash() || 'zaman';
    activateTab(initial, { updateHash: false, scroll: false });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
