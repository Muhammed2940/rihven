// Instagram/Facebook/Google'ın eklediği izleme eklerini (utm_*, fbclid, gclid, igshid…) adres çubuğundan siler.
// Sayfa yeniden yüklenmez; yalnız görünen adres sadeleşir. Kanonik adres zaten temiz.
(function () {
  try {
    var u = new URL(location.href);
    var sil = [];
    u.searchParams.forEach(function (_, k) {
      if (/^utm_/i.test(k) || /^(fbclid|gclid|gbraid|wbraid|igshid|igsh|mc_cid|mc_eid|msclkid|ttclid|_ga)$/i.test(k)) sil.push(k);
    });
    if (!sil.length) return;
    sil.forEach(function (k) { u.searchParams.delete(k); });
    history.replaceState(history.state, '', u.pathname + (u.searchParams.toString() ? '?' + u.searchParams : '') + u.hash);
  } catch (e) {}
})();
