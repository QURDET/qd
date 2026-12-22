/* ============================================
   QD BASKET
   Keeps the basket in this browser (localStorage) and shows a
   basket button with the item count. Include on any page with:
   <script src="shop.js"></script>
   Then call QDBasket.add('shia-deal') from a button.
   ============================================ */
(function () {
    var KEY = 'qdBasket';

    function read() {
        try {
            var v = JSON.parse(localStorage.getItem(KEY) || '[]');
            return Array.isArray(v) ? v.filter(function (i) { return i && i.id && i.qty > 0; }) : [];
        } catch (e) { return []; }
    }
    function write(items) {
        try { localStorage.setItem(KEY, JSON.stringify(items)); } catch (e) { /* private mode */ }
        updateBadge();
        document.dispatchEvent(new CustomEvent('qdbasketchange'));
    }

    function offerTiers(id, offer) { return offer && offer.productId === id ? offer.tiers : []; }

    var QDBasket = {
        items: read,
        count: function () { return read().reduce(function (s, i) { return s + i.qty; }, 0); },
        add: function (id, qty) {
            var items = read();
            var it = items.find(function (i) { return i.id === id; });
            if (it) it.qty = Math.min(20, it.qty + (qty || 1));
            else items.push({ id: id, qty: qty || 1 });
            write(items);
        },
        setQty: function (id, qty) {
            var items = read().map(function (i) { return i.id === id ? { id: i.id, qty: Math.max(0, Math.min(20, qty)) } : i; })
                              .filter(function (i) { return i.qty > 0; });
            write(items);
        },
        remove: function (id) { write(read().filter(function (i) { return i.id !== id; })); },
        clear: function () { write([]); },
        // Price of one item when buying `qty`, with the current offer from /api/shop.
        // Only for display: the server works out the real price again at checkout.
        unitPrice: function (p, qty, offer) {
            return offerTiers(p.id, offer).reduce(function (best, t) { return qty >= t.qty ? Math.min(best, t.price) : best; }, p.price);
        },
        // The next quantity that makes each item cheaper, or null
        nextTier: function (p, qty, offer) {
            var now = QDBasket.unitPrice(p, qty, offer);
            return offerTiers(p.id, offer).find(function (t) { return t.qty > qty && t.price < now; }) || null;
        },
    };
    window.QDBasket = QDBasket;

    // Floating basket button (bottom right). Pages can opt out with <body data-no-basket-button>.
    function updateBadge() {
        var n = QDBasket.count();
        var b = document.getElementById('qdBasketBtn');
        if (!b) return;
        b.querySelector('.qd-basket-count').textContent = n;
        b.classList.toggle('has-items', n > 0);
    }
    function addButton() {
        if (document.body.hasAttribute('data-no-basket-button') || document.getElementById('qdBasketBtn')) return;
        var css = document.createElement('style');
        css.textContent =
            '#qdBasketBtn{position:fixed;right:18px;bottom:18px;z-index:1500;display:none;align-items:center;gap:8px;' +
            'background:#c88c1e;color:#fff;border-radius:30px;padding:12px 18px;font-family:Poppins,sans-serif;font-weight:600;' +
            'font-size:.95rem;text-decoration:none;box-shadow:0 8px 24px rgba(0,0,0,.25)}' +
            '#qdBasketBtn.has-items{display:flex}' +
            '#qdBasketBtn .qd-basket-count{background:#fff;color:#a06a10;border-radius:20px;min-width:24px;padding:1px 7px;text-align:center;font-size:.85rem}' +
            '#qdBasketBtn.bump{animation:qdbump .4s}' +
            '@keyframes qdbump{50%{transform:scale(1.12)}}';
        document.head.appendChild(css);
        var a = document.createElement('a');
        a.id = 'qdBasketBtn';
        a.href = 'basket.html';
        a.setAttribute('aria-label', 'Open basket');
        a.innerHTML = '<span aria-hidden="true">🛒</span> Basket <span class="qd-basket-count">0</span>';
        document.body.appendChild(a);
        updateBadge();
        document.addEventListener('qdbasketchange', function () {
            a.classList.remove('bump'); void a.offsetWidth; a.classList.add('bump');
        });
    }
    // Keep the count right if the basket changes in another tab
    window.addEventListener('storage', function (e) { if (e.key === KEY) updateBadge(); });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButton); else addButton();
})();
