/* ============================================
   SPECIAL OFFER BANNER
   Big banner across the top of the page, under the menu bar.
   Everything in it comes from admin.html > Orders > Prices & shipping,
   and it only appears while an offer is running.
   Put this right after the menu:
   <a id="offerBanner" class="offer-top" href="shiadeal.html#preorder" hidden></a>
   and <script src="offer-banner.js"></script> at the end of the page.
   ============================================ */
(function () {
    var banner = document.getElementById('offerBanner');
    if (!banner) return;

    var css = document.createElement('style');
    css.textContent =
        "@font-face{font-family:'Bely Display';src:url('Bely Display.ttf') format('truetype');font-display:swap}" +
        '.offer-top{display:block;text-align:center;text-decoration:none;color:#fff;background:#0b7a2a;padding:36px 5% 40px}' +
        '.offer-top[hidden]{display:none}' +
        ".offer-top-title{display:block;font-family:'Bely Display',serif;font-size:clamp(2.3rem,7vw,5rem);line-height:1.08}" +
        '.offer-top-tiers{display:flex;justify-content:center;gap:14px;max-width:820px;margin:24px auto}' +
        '.offer-top-tiers>span{flex:1;background:#fff;color:#333;border-radius:14px;padding:14px 6px;font-weight:600;font-size:clamp(.78rem,2vw,1.05rem)}' +
        '.offer-top-tiers b{display:block;white-space:nowrap;color:#0b7a2a;font-size:clamp(1.9rem,6vw,3.4rem);line-height:1.15}' +
        '.offer-top-tiers small{font-weight:600;font-size:max(.32em,.72rem);color:#333}' +
        '.offer-top-was{display:block;margin:-8px 0 18px;font-size:1rem}' +
        '.offer-top-cta{display:inline-block;background:#f5c430;color:#1a1a2e;font-weight:700;font-size:1.1rem;border-radius:30px;padding:14px 40px}' +
        '.offer-top:hover .offer-top-cta{background:#ffd65c}' +
        '.offer-top~.hero{padding-top:60px;min-height:0}' +
        '.offer-top[hidden]~.hero{padding-top:160px;min-height:100vh}' +
        '@media(max-width:600px){.offer-top{padding:24px 16px 28px}.offer-top-tiers{gap:8px;margin:18px auto}}';
    document.head.appendChild(css);

    function gbp(n) { return '£' + Number(n).toFixed(2).replace('.00', ''); }
    function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text || ''; return e; }

    // The menu bar is fixed over the page, so start the banner below it
    function clearMenu() {
        var nav = document.querySelector('nav');
        banner.style.marginTop = nav ? nav.offsetHeight + 'px' : '';
    }

    fetch('/api/shop').then(function (r) { return r.json(); }).then(function (shop) {
        var offer = shop.offer;
        var product = offer && shop.products.find(function (p) { return p.id === offer.productId; });
        if (!product) return;
        banner.appendChild(el('span', 'offer-top-title', offer.title));
        var row = banner.appendChild(el('span', 'offer-top-tiers'));
        offer.tiers.forEach(function (t, i) {
            var last = i === offer.tiers.length - 1;
            var box = row.appendChild(el('span'));
            box.appendChild(el('b', '', gbp(t.price))).appendChild(el('small', '', ' each'));
            box.appendChild(el('span', '', t.qty + (last ? '+ sets' : t.qty === 1 ? ' set' : ' sets')));
        });
        banner.appendChild(el('span', 'offer-top-was', 'Normally ' + gbp(product.price) + ' each'));
        banner.appendChild(el('span', 'offer-top-cta', 'Buy Shia Deal'));
        banner.hidden = false;
        clearMenu();
        window.addEventListener('resize', clearMenu);
        // Arrived on a link like #preorder: the banner just pushed that section down, so go back to it
        var target = location.hash.length > 1 && document.getElementById(location.hash.slice(1));
        if (target) target.scrollIntoView();
    }).catch(function () {});
})();
