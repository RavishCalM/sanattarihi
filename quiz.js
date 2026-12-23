/* ==========================================================================
   Sanat Tarihi Atlası — Görsel Quiz Motoru (DOM'suz saf JavaScript)
   window.SanatQuiz olarak dışa açılır; Node içinde require() ile de test edilir.

   Akış:
     const bank = SanatQuiz.buildBank(window.SANAT_DATA)
     const s = SanatQuiz.createSession(bank, { scope: 'all', mode: '10' })
     const q = s.next()      -> { soru, options, correctIndex, work, image, ... }
     const r = s.answer(2)   -> { ok, correctText, aciklama, ... }
     s.next() ... s.result()
   ========================================================================== */
(function (root) {
  'use strict';

  var SCOPES = [
    { id: 'all', ad: 'Tümü', alt: 'Bütün dönemler ve eserler', donemler: null },
    { id: 'bizans', ad: 'Bizans', alt: 'Erken Hristiyan’dan Geç Bizans’a', donemler: ['erken-hristiyan', 'erken-bizans', 'orta-bizans', 'gec-bizans'] },
    { id: 'ortacag', ad: 'Ortaçağ Avrupa', alt: 'Lombard, Karolenj ve Romanesk', donemler: ['lombard', 'karolenj', 'romanesk'] },
    { id: 'gotik-mimari', ad: 'Gotik Mimari', alt: 'Saint-Denis’ten Köln’e katedraller', donemler: ['gotik-mimari'] },
    { id: 'gotik-resim', ad: 'Gotik Resim', alt: 'Duccio, Giotto, Lippo Memmi', donemler: ['gotik-resim'] }
  ];

  var MODES = [
    { id: '10', ad: '10 soru', limit: 10, aciklama: 'Kısa tur: 10 rastgele görsel.' },
    { id: '20', ad: '20 soru', limit: 20, aciklama: 'Uzun tur: 20 rastgele görsel.' },
    { id: 'endless', ad: 'Sonsuz', limit: Infinity, aciklama: 'Görsel havuzu bitince yeni bir tur başlar; istediğin an “Bitir”e basabilirsin.' }
  ];

  var TYPE_LABELS = {
    donem: 'Dönem',
    tur: 'Tür',
    sanatci: 'Sanatçı / Bani',
    yuzyil: 'Yüzyıl',
    tarih: 'Tarih',
    bolge: 'Coğrafi konum',
    eser: 'Eser adı',
    ozel: 'Özel'
  };

  var CENTURIES = ['3. yüzyıl', '4. yüzyıl', '5. yüzyıl', '6. yüzyıl', '7. yüzyıl', '8. yüzyıl', '9. yüzyıl', '10. yüzyıl', '11. yüzyıl', '12. yüzyıl', '13. yüzyıl', '14. yüzyıl', '15. yüzyıl'];

  /* ---------- küçük yardımcılar ---------- */

  function clean(s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  }

  function uniq(arr) {
    var out = [], seen = Object.create(null);
    for (var i = 0; i < arr.length; i++) {
      var k = 'k:' + arr[i];
      if (!seen[k]) { seen[k] = 1; out.push(arr[i]); }
    }
    return out;
  }

  function shuffle(arr, rng) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function sample(arr, n, rng) {
    return shuffle(arr, rng).slice(0, n);
  }

  function trLower(s) {
    return String(s == null ? '' : s).toLocaleLowerCase('tr');
  }

  function cityKey(yer) {
    var s = clean(yer);
    var cut = s.split(',')[0].split('(')[0];
    return trLower(clean(cut));
  }

  /* "Miletoslu İsidoros ve Trallesli Anthemios", "Başrahip Suger (patron)",
     "Şarlman (patron) — Odo of Metz (geleneksel)" gibi değerleri sadeleştirir. */
  function artistBase(s) {
    if (!s) return '';
    var t = String(s).split(' — ')[0];
    t = t.replace(/\s*\((?:patron|kayınbiraderi|geleneksel)\)/gi, '');
    return clean(t);
  }

  function artistKey(s) {
    return trLower(artistBase(s)).split(/\s+/)[0] || '';
  }

  /* "532–537", "6. yy (I. Justinianus)", "8.–9. yy" gibi tarih metinlerinden
     yaklaşık yıl aralığı çıkarır; çeldiricilerin çakışmasını önlemek için kullanılır. */
  function yearRange(tarih) {
    var t = String(tarih || '');
    var iv = [];
    var m;
    var reCent = /(\d{1,2})\.(?:\s*[–—-]\s*(\d{1,2})\.)?\s*yy/g;
    while ((m = reCent.exec(t))) {
      var a = parseInt(m[1], 10);
      var b = m[2] ? parseInt(m[2], 10) : a;
      iv.push([(a - 1) * 100 + 1, b * 100]);
    }
    if (!iv.length) {
      var reYear = /\d{3,4}/g;
      while ((m = reYear.exec(t))) {
        var y = parseInt(m[0], 10);
        iv.push([y, y]);
      }
    }
    if (!iv.length) return null;
    var lo = iv[0][0], hi = iv[0][1];
    for (var i = 1; i < iv.length; i++) {
      if (iv[i][0] < lo) lo = iv[i][0];
      if (iv[i][1] > hi) hi = iv[i][1];
    }
    return [lo, hi];
  }

  function rangesOverlap(a, b) {
    return !!(a && b && a[0] <= b[1] && b[0] <= a[1]);
  }

  function isTarihAskable(w) {
    var t = String(w.tarih || '');
    if (!t || t.length > 26) return false;
    if (/[·]/.test(t)) return false;
    if (/Katedral|tamamlandı/i.test(t)) return false;
    return !!yearRange(t);
  }

  function scopesForWork(work) {
    var out = [];
    for (var i = 0; i < SCOPES.length; i++) {
      var s = SCOPES[i];
      if (!s.donemler || s.donemler.indexOf(work.donem) !== -1) out.push(s.id);
    }
    return out;
  }

  /* ---------- otomatik soru üreticileri ---------- */

  function buildAutoTemplates(ctx, work, rng) {
    var out = [];
    var period = ctx.periodsById.get(work.donem) || { name: work.donem, range: '' };
    var lead = work.ad + ' (' + work.tarih + ')';

    /* Her tip için birden çok soru kalıbı üretilir. Böylece aynı eserin farklı
       görselleri geldiğinde soru metni tekrar etmeden yeni bir kalıp kullanılabilir;
       kalıplar qKey ile işaretlendiğinden bir tur içinde aynı metin iki kez sorulmaz. */
    function add(type, stems, dogru, yanlis, aciklama, weight) {
      dogru = clean(dogru);
      var wrongs = uniq((yanlis || []).map(clean).filter(function (x) { return x && x !== dogru; }));
      if (!dogru || wrongs.length < 3) return;
      var w = weight / stems.length;
      stems.forEach(function (stem, vi) {
        out.push({
          qKey: 'w:' + work.id + ':' + type + ':' + vi,
          type: type,
          label: TYPE_LABELS[type] || type,
          soru: clean(stem),
          dogru: dogru,
          yanlis: wrongs.slice(0, 3),
          aciklama: clean(aciklama),
          weight: w
        });
      });
    }

    /* 1) Eser adı — düşük ağırlıklı, tanıma sorusu */
    var sameKat = (ctx.worksByKategori[work.kategori] || ctx.works).filter(function (w) { return w.id !== work.id; });
    var namePool = (sameKat.length >= 3 ? sameKat : ctx.works.filter(function (w) { return w.id !== work.id; })).map(function (w) { return w.ad; });
    add('eser', ['Bu görseldeki eser hangisidir?', 'Görseldeki yapı/eser hangisidir?'], work.ad, sample(namePool, 3, rng),
      lead + ' — ' + period.name + ' dönemi. ' + work.neden, 0.4);

    /* 2) Dönem */
    if (work.donemSorusu !== false) {
      var otherPeriods = ctx.periods.filter(function (p) { return p.id !== work.donem; }).map(function (p) { return p.name; });
      add('donem', [
        'Bu görseldeki eser hangi döneme aittir?',
        'Görseldeki yapı/eser hangi dönemin ürünüdür?',
        'Bu eser hangi sanat dönemine aittir?',
        'Görseldeki eser hangi tarihsel dönemde yapılmıştır?'
      ], period.name, sample(otherPeriods, 3, rng),
        lead + ', ' + period.name + ' dönemine aittir (' + period.range + '). ' + work.neden, 1.15);
    }

    /* 3) Tür */
    if (work.tur && work.turYanlis && work.turYanlis.length >= 3) {
      add('tur', [
        'Bu görseldeki yapı/eser hangi türdendir?',
        'Görseldeki eserin türü (tipi) nedir?',
        'Bu yapı/eser tür bakımından hangisine girer?',
        'Görseldeki eser hangi yapı/eser türüne örnektir?'
      ], work.tur, work.turYanlis,
        'Doğru tür: ' + work.tur + '. ' + work.neden, 1.15);
    }

    /* 4) Sanatçı / bani — yalnızca açıkça işaretli eserlerde */
    if (work.sanatci && work.sanatciSorusu !== false) {
      var correctArtist = artistBase(work.sanatci);
      var ck = artistKey(work.sanatci);
      var cands = uniq(ctx.artistPool.filter(function (a) {
        return a && artistKey(a) !== ck && trLower(a).indexOf(trLower(correctArtist)) === -1;
      }));
      add('sanatci', [
        'Bu eserle ilişkili sanatçı veya bani kimdir?',
        'Bu eserin arkasındaki sanatçı ya da bani kimdir?',
        'Görseldeki eser hangi sanatçı veya baniyle ilişkilidir?'
      ], correctArtist, sample(cands, 3, rng),
        'Doğru cevap: ' + correctArtist + '. ' + work.neden, 1.0);
    }

    /* 5) Yüzyıl — çok yüzyıllı ifadelerde ve işaretli eserlerde sorulmaz */
    if (work.yuzyilSorusu !== false && /^\d{1,2}\.\s*yüzyıl$/.test(work.yuzyil || '')) {
      var c = parseInt(work.yuzyil, 10);
      var near = CENTURIES.filter(function (x) { return x !== work.yuzyil; })
        .map(function (x) { return { x: x, d: Math.abs(parseInt(x, 10) - c) }; })
        .sort(function (a, b) { return a.d - b.d; })
        .slice(0, 5)
        .map(function (o) { return o.x; });
      add('yuzyil', [
        'Bu eser hangi yüzyıla tarihlenir?',
        'Görseldeki eser hangi yüzyılda yapılmıştır?',
        'Bu eserin tarihlendiği yüzyıl hangisidir?'
      ], work.yuzyil, sample(near, 3, rng),
        lead + ' — ' + work.yuzyil + '. ' + work.neden, 1.0);
    }

    /* 6) Tarih — yalnızca kısa ve okunur tarih ifadelerinde */
    if (isTarihAskable(work)) {
      var tr = yearRange(work.tarih);
      var pool = ctx.tarihWorks.filter(function (o) {
        return o.id !== work.id && o.tarih !== work.tarih && !rangesOverlap(tr, yearRange(o.tarih));
      });
      var same = pool.filter(function (o) { return o.kategori === work.kategori; });
      var useT = (same.length >= 4 ? same : pool).slice().sort(function (a, b) {
        return Math.abs(a.baslangic - work.baslangic) - Math.abs(b.baslangic - work.baslangic);
      }).slice(0, 10);
      add('tarih', [
        'Bu eser hangi tarihe tarihlenir?',
        'Görseldeki eser hangi tarihte yapılmıştır?',
        'Bu eserin tarihi hangisidir?'
      ], work.tarih, sample(useT, 3, rng).map(function (o) { return o.tarih; }),
        lead + ' — ' + work.tarih + '. ' + work.neden, 0.9);
    }

    /* 7) Coğrafi konum */
    var ck2 = cityKey(work.yer);
    var placePool = uniq(ctx.works.filter(function (o) { return o.id !== work.id && cityKey(o.yer) !== ck2; }).map(function (o) { return o.yer; }));
    if (placePool.length >= 3) {
      add('bolge', [
        'Bu eser nerede bulunur?',
        'Görseldeki eser hangi yerde/şehirde yer alır?',
        'Bu eser hangi coğrafyada bulunmaktadır?'
      ], work.yer, sample(placePool, 3, rng),
        'Eserin yeri: ' + work.yer + ' (' + work.ulke + '). ' + work.neden, 0.85);
    }

    return out;
  }

  /* ---------- banka (havuz) ---------- */

  function buildBank(data, rng) {
    rng = rng || Math.random;
    var periods = data.periods || [];
    var works = (data.works || []).slice().sort(function (a, b) { return (a.sira || 0) - (b.sira || 0); });
    var periodsById = new Map(periods.map(function (p) { return [p.id, p]; }));
    var worksById = new Map(works.map(function (w) { return [w.id, w]; }));
    var worksByKategori = {};
    works.forEach(function (w) { (worksByKategori[w.kategori] = worksByKategori[w.kategori] || []).push(w); });

    var artistPool = uniq(works.filter(function (w) { return w.sanatci; }).map(function (w) { return artistBase(w.sanatci); }));
    var tarihWorks = works.filter(isTarihAskable);

    var ctx = {
      works: works, periods: periods, periodsById: periodsById, worksById: worksById,
      worksByKategori: worksByKategori, artistPool: artistPool, tarihWorks: tarihWorks
    };

    var cards = [];
    var warnings = [];

    works.forEach(function (w) {
      var gorseller = w.gorseller || [];
      var eligible = [];
      gorseller.forEach(function (g, i) { if (g.quiz !== false) eligible.push(i); });
      if (!eligible.length) { warnings.push(w.id + ': quiz uygun görseli yok'); return; }

      var workCards = eligible.map(function (i) {
        return {
          imgId: w.id + '-' + (i + 1),
          workId: w.id,
          work: w,
          idx: i,
          image: gorseller[i],
          seeds: []
        };
      });
      var cardByIndex = new Map(eligible.map(function (i, k) { return [i, workCards[k]]; }));

      /* otomatik sorular: her uygun görsel için ayrı kopya */
      var autos = buildAutoTemplates(ctx, w, rng);
      if (!autos.length) warnings.push(w.id + ': otomatik soru üretilemedi');
      workCards.forEach(function (card) {
        autos.forEach(function (t) {
          card.seeds.push({
            qKey: t.qKey, type: t.type, label: t.label, soru: t.soru, dogru: t.dogru,
            yanlis: t.yanlis, aciklama: t.aciklama, weight: t.weight,
            card: card, imgId: card.imgId, workId: w.id, curated: false
          });
        });
      });

      /* küratörlü sorular: ilgili görsele, görseli yoksa en az yüklü görsele */
      var load = new Map(workCards.map(function (c) { return [c.imgId, 0]; }));
      (w.ozel || []).forEach(function (q, qi) {
        var dogru = clean(q.dogru);
        var wrongs = uniq((q.yanlis || []).map(clean).filter(function (x) { return x && x !== dogru; }));
        if (!dogru || wrongs.length < 2) { warnings.push(w.id + ' özel#' + qi + ': seçenekler eksik'); return; }
        var target = null;
        if (typeof q.gorsel === 'number' && cardByIndex.has(q.gorsel)) target = cardByIndex.get(q.gorsel);
        if (!target) {
          target = workCards.slice().sort(function (a, b) { return load.get(a.imgId) - load.get(b.imgId); })[0];
        }
        load.set(target.imgId, load.get(target.imgId) + 1);
        target.seeds.push({
          qKey: 'c:' + w.id + ':' + qi,
          type: 'ozel',
          label: clean(q.etiket) || 'Ayırt edici özellik',
          soru: clean(q.soru),
          dogru: dogru,
          yanlis: wrongs.slice(0, 3),
          aciklama: clean(q.aciklama),
          weight: 3,
          curated: true,
          qi: qi,
          card: target,
          imgId: target.imgId,
          workId: w.id
        });
      });

      cards = cards.concat(workCards);
    });

    var cardsByScope = {};
    var counts = {};
    SCOPES.forEach(function (s) {
      cardsByScope[s.id] = s.donemler ? cards.filter(function (c) { return s.donemler.indexOf(c.work.donem) !== -1; }) : cards.slice();
      counts[s.id] = cardsByScope[s.id].length;
    });

    var seedCount = 0, curatedSeedCount = 0;
    cards.forEach(function (c) {
      seedCount += c.seeds.length;
      c.seeds.forEach(function (s) { if (s.curated) curatedSeedCount++; });
    });

    return {
      data: data,
      cards: cards,
      cardsByScope: cardsByScope,
      counts: counts,
      seedCount: seedCount,
      curatedSeedCount: curatedSeedCount,
      warnings: warnings,
      periodsById: periodsById,
      worksById: worksById
    };
  }

  /* ---------- oturum ---------- */

  /* Kullanılmamış soru tohumları arasından ağırlıklı seçim yapar.
     Aynı eserden aynı kavram (ör. dönem) daha önce sorulduysa ağırlığı düşürülür;
     böylece bir oturumda aynı eserin farklı görselleri gelirse farklı kavramlar sorulur. */
  function pickSeed(card, usedKeys, rng) {
    var avail = [], total = 0, i;
    for (i = 0; i < card.seeds.length; i++) {
      var s = card.seeds[i];
      if (usedKeys[s.qKey]) continue;
      var w = s.weight;
      if (s.type !== 'ozel' && usedKeys['x:' + s.workId + ':' + s.type]) w *= 0.15;
      avail.push({ seed: s, w: w });
      total += w;
    }
    if (!avail.length) return null;
    var r = rng() * total;
    for (i = 0; i < avail.length; i++) {
      r -= avail[i].w;
      if (r < 0) return avail[i].seed;
    }
    return avail[avail.length - 1].seed;
  }

  function createSession(bank, opts) {
    opts = opts || {};
    var rng = opts.rng || Math.random;
    var isReview = opts.mode === 'review';
    var mode = null;
    if (!isReview) {
      for (var mi = 0; mi < MODES.length; mi++) if (MODES[mi].id === (opts.mode || '10')) mode = MODES[mi];
      if (!mode) mode = MODES[0];
    }
    var scope = null;
    if (!isReview) {
      for (var si = 0; si < SCOPES.length; si++) if (SCOPES[si].id === (opts.scope || 'all')) scope = SCOPES[si];
      if (!scope) scope = SCOPES[0];
    } else {
      scope = { id: 'review', ad: 'Yanlışların tekrarı', alt: 'Bu turda yanlış yanıtladığın sorular' };
    }

    var scopeCards = isReview ? [] : (bank.cardsByScope[scope.id] || []);
    var limit = isReview ? (opts.reviewSeeds ? opts.reviewSeeds.length : 0) : mode.limit;
    var queue = isReview ? (opts.reviewSeeds || []).slice() : [];
    var queueTotal = queue.length;

    var cycleSize = scopeCards.length;
    var cycleNo = 0;
    var pool = [];
    var usedKeys = Object.create(null);
    var current = null;
    var currentAnswered = false;
    var answered = 0;
    var correctCount = 0;
    var streak = 0;
    var bestStreak = 0;
    var finished = false;
    var answers = [];
    var wrongs = [];

    function countKey(map) { return Object.keys(map).length; }

    function startCycle() {
      cycleNo++;
      pool = shuffle(scopeCards, rng);
      usedKeys = Object.create(null);
    }

    function present(card, seed) {
      var opts4 = shuffle(uniq([seed.dogru].concat(seed.yanlis)), rng).slice(0, 4);
      if (opts4.indexOf(seed.dogru) === -1) opts4[0] = seed.dogru;
      current = {
        seed: seed,
        card: card,
        work: card.work,
        workId: card.workId,
        image: card.image,
        imgId: card.imgId,
        imgIdx: card.idx,
        type: seed.type,
        typeLabel: seed.label,
        soru: seed.soru,
        options: opts4,
        correctIndex: opts4.indexOf(seed.dogru),
        correctText: seed.dogru,
        number: answered + 1,
        total: limit === Infinity ? Infinity : limit,
        curated: !!seed.curated
      };
      currentAnswered = false;
      return current;
    }

    function next() {
      if (finished) return null;

      if (isReview) {
        if (!queue.length) { finished = true; return null; }
        var entry = queue.shift();
        /* Hem soru tohumları (seed) hem de yanlış cevap kayıtları (item) kabul edilir */
        var rseed = entry && (entry.seed || entry);
        var rcard = (entry && entry.card) || (rseed && rseed.card);
        if (!rseed || !rcard) return next();
        return present(rcard, rseed);
      }

      if (limit !== Infinity && answered >= limit) { finished = true; return null; }

      var guard = 0;
      while (guard++ < 5) {
        if (!pool.length) {
          startCycle();
          if (!pool.length) { finished = true; return null; }
        }
        while (pool.length) {
          var card = pool.shift();
          var seed = pickSeed(card, usedKeys, rng);
          if (seed) {
            usedKeys[seed.qKey] = 1;
            if (seed.type !== 'ozel') usedKeys['x:' + seed.workId + ':' + seed.type] = 1;
            return present(card, seed);
          }
        }
        /* Bu turdaki tüm görsellerin soruları tükendiyse soru anahtarlarını sıfırla */
        usedKeys = Object.create(null);
      }
      finished = true;
      return null;
    }

    function answer(optionIndex) {
      if (!current || currentAnswered) return null;
      if (typeof optionIndex !== 'number' || optionIndex < 0 || optionIndex >= current.options.length) return null;
      currentAnswered = true;

      var ok = optionIndex === current.correctIndex;
      var chosenText = current.options[optionIndex];
      answered++;
      if (ok) {
        correctCount++;
        streak++;
        if (streak > bestStreak) bestStreak = streak;
      } else {
        streak = 0;
      }

      var item = {
        qKey: current.seed.qKey,
        seed: current.seed,
        card: current.card,
        work: current.work,
        workId: current.workId,
        image: current.image,
        imgId: current.imgId,
        imgIdx: current.imgIdx,
        number: current.number,
        type: current.type,
        typeLabel: current.typeLabel,
        soru: current.soru,
        options: current.options.slice(),
        correctIndex: current.correctIndex,
        correctText: current.correctText,
        chosenIndex: optionIndex,
        chosenText: chosenText,
        ok: ok,
        aciklama: current.seed.aciklama
      };
      answers.push(item);
      if (!ok) {
        var seen = false;
        for (var i = 0; i < wrongs.length; i++) if (wrongs[i].qKey === item.qKey) { seen = true; break; }
        if (!seen) wrongs.push(item);
      }
      return item;
    }

    function hasNext() {
      if (finished) return false;
      if (isReview) return queue.length > 0;
      if (limit !== Infinity) {
        if (answered >= limit) return false;
        return scopeCards.length > 0;
      }
      return scopeCards.length > 0;
    }

    function finish() {
      finished = true;
      return result();
    }

    function pctAnswered() {
      if (isReview) return queueTotal ? Math.min(100, Math.round(answered / queueTotal * 100)) : 100;
      if (limit !== Infinity) return Math.min(100, Math.round(answered / limit * 100));
      return cycleSize ? Math.min(100, Math.round((cycleSize - pool.length) / cycleSize * 100)) : 0;
    }

    function getProgress() {
      return {
        mode: isReview ? 'review' : mode.id,
        scopeId: scope.id,
        scopeAd: scope.ad,
        answered: answered,
        correct: correctCount,
        streak: streak,
        bestStreak: bestStreak,
        limit: limit === Infinity ? Infinity : limit,
        total: limit === Infinity ? Infinity : limit,
        questionNo: answered + 1,
        pct: pctAnswered()
      };
    }

    function result() {
      return {
        mode: isReview ? 'review' : mode.id,
        isReview: isReview,
        scopeId: scope.id,
        scopeAd: scope.ad,
        answered: answered,
        correct: correctCount,
        wrong: answered - correctCount,
        bestStreak: bestStreak,
        limit: limit === Infinity ? null : limit,
        completed: limit === Infinity ? null : answered >= limit,
        pct: answered ? Math.round(correctCount / answered * 100) : 0,
        answers: answers.slice(),
        wrongs: wrongs.slice()
      };
    }

    return {
      next: next,
      answer: answer,
      hasNext: hasNext,
      finish: finish,
      result: result,
      getProgress: getProgress,
      getCurrent: function () { return current; },
      isAnswered: function () { return currentAnswered; },
      meta: { scopeId: scope.id, scopeAd: scope.ad, mode: isReview ? 'review' : mode.id, limit: limit, isReview: isReview }
    };
  }

  var api = {
    SCOPES: SCOPES,
    MODES: MODES,
    TYPE_LABELS: TYPE_LABELS,
    CENTURIES: CENTURIES,
    buildBank: buildBank,
    createSession: createSession,
    scopesForWork: scopesForWork,
    // test / ileri düzey kullanım için yardımcılar
    _internals: {
      shuffle: shuffle, uniq: uniq, cityKey: cityKey, artistBase: artistBase, artistKey: artistKey,
      yearRange: yearRange, rangesOverlap: rangesOverlap, isTarihAskable: isTarihAskable
    }
  };

  root.SanatQuiz = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
