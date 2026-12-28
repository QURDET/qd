// Cloudflare Pages Function — handles all /api/* routes
// Data is stored in Cloudflare KV (bound as QD_DATA)

const DEFAULT_DATA = {
    contacts: [],
    interests: [],
    members: [],
    settings: { googleClientId: '' },
    users: [
        { id: 'u1', username: 'mamda006.310', password: 'HelloAbbas2023!', name: 'Abbas M',  role: 'admin' },
        { id: 'u2', username: 'zjets988',     password: 'ZahraJets2024!',  name: 'Zahra J',  role: 'staff' },
    ],
    inventory: [
        { id: 'p1', name: 'Shia Deal Standard Pack',      sku: 'SD-001', price: 12.99, qty: 48, threshold: 10, notes: '' },
        { id: 'p2', name: 'Shia Deal Deluxe Pack',        sku: 'SD-002', price: 19.99, qty: 22, threshold:  8, notes: '' },
        { id: 'p3', name: 'Shia Deal Expansion Pack',     sku: 'SD-EXP', price:  8.99, qty:  7, threshold: 10, notes: 'Running low — reorder soon' },
        { id: 'p4', name: 'Shia Deal Bundle (Std + Exp)', sku: 'SD-BUN', price: 19.99, qty:  3, threshold:  5, notes: '' },
    ],
};

// ── Email (sent through Resend — needs the RESEND_API_KEY secret in Cloudflare) ──
const EMAIL_DOMAIN   = 'qurandetectives.co.uk';
const DEFAULT_EMAIL  = {
    senders: [{ address: 'contact@' + EMAIL_DOMAIN, name: "Qur'an Detectives" }],
    permissions: {},                       // { userId: ['address@qurandetectives.co.uk', ...] }
    notifyTo: 'enquiries@qurandetectives.co.uk', // where Contact Us alerts go
    signOff: 'Best Regards,',              // sign-off used on every email (set by builders)
    sent: [],                              // log of emails sent from the dashboard
};
const SESSION_TTL = 60 * 60 * 12;          // staff sign-ins last 12 hours

const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

function escHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

const SITE   = 'https://' + EMAIL_DOMAIN;
const SOCIAL = [
    { label: 'Instagram', url: 'https://www.instagram.com/qurandetectives/' },
];
const LINK = 'color:#7B3F5E;text-decoration:underline';

// Splits "message ... — On <date>, X wrote: > quoted" so the signature can go above the quote
function splitQuote(body) {
    const m = String(body).match(/\n*(— On [^\n]* wrote:\n[\s\S]*)$/);
    return m ? { main: body.slice(0, m.index), quote: m[1] } : { main: body, quote: '' };
}

function paragraphsHtml(text) {
    return escHtml(text).split(/\n{2,}/).filter(p => p.trim()).map(p =>
        `<p style="margin:0 0 14px">${p.replace(/\n/g, '<br>')}</p>`).join('');
}

// sig: { signOff, name, email }
function signatureHtml(sig) {
    const lines = [];
    if (sig.signOff) lines.push(`<div style="margin-bottom:14px">${escHtml(sig.signOff)}</div>`);
    lines.push(`<div style="font-weight:bold;color:#111">${escHtml(sig.name)}</div>`);
    lines.push('<div style="height:10px;line-height:10px">&nbsp;</div>');
    if (sig.email) lines.push(`<div><a href="mailto:${escHtml(sig.email)}" style="${LINK}">${escHtml(sig.email)}</a></div>`);
    lines.push(`<div><a href="${SITE}" style="${LINK}">${EMAIL_DOMAIN}</a></div>`);
    lines.push(`<div style="margin-top:14px"><a href="${SITE}"><img src="${SITE}/email-logo.png" width="72" height="72" alt="Qur'an Detectives" style="display:block;border:0;width:72px;height:72px;border-radius:50%"></a></div>`);
    lines.push(`<div style="margin-top:12px;font-size:13px">${SOCIAL.map(s =>
        `<a href="${s.url}" style="color:#7B3F5E;text-decoration:none;font-weight:bold">${s.label}</a>`).join('&nbsp;&nbsp;|&nbsp;&nbsp;')}</div>`);
    return `<div style="margin-top:22px;color:#222">${lines.join('')}</div>`;
}

function signatureText(sig) {
    const out = [];
    if (sig.signOff) out.push(sig.signOff, '');
    out.push(sig.name);
    out.push('');
    if (sig.email) out.push(sig.email);
    out.push(EMAIL_DOMAIN);
    return out.join('\n');
}

function noReplyHtml(contactAddr) {
    return `<div style="margin-top:28px;padding-top:12px;border-top:1px solid #e3e3e3;font-size:12px;color:#777;line-height:1.5">
<strong>Please do not reply to this email — this mailbox is not monitored.</strong><br>
If you need to get in touch, email <a href="mailto:${escHtml(contactAddr)}" style="color:#7B3F5E">${escHtml(contactAddr)}</a> or use our <a href="${SITE}/contactus.html" style="color:#7B3F5E">contact form</a>.</div>`;
}
function noReplyText(contactAddr) {
    return `Please do not reply to this email — this mailbox is not monitored.\nIf you need to get in touch, email ${contactAddr} or use our contact form: ${SITE}/contactus.html`;
}

// Builds a normal-looking email: message, signature, (quoted original), (no-reply notice)
// opts: { signature, noReplyContact }
function buildEmail(bodyText, opts = {}) {
    const { main, quote } = splitQuote(String(bodyText || ''));
    let html = paragraphsHtml(main);
    let text = main.trim();
    if (opts.signature) { html += signatureHtml(opts.signature); text += '\n\n' + signatureText(opts.signature); }
    if (quote) {
        const [first, ...rest] = quote.split('\n');
        html += `<div style="margin-top:24px;color:#666;font-size:13px">${escHtml(first)}</div>
<div style="margin-top:6px;padding-left:12px;border-left:3px solid #ddd;color:#666;font-size:13px">${escHtml(rest.map(l => l.replace(/^> ?/, '')).join('\n')).replace(/\n/g, '<br>')}</div>`;
        text += '\n\n' + quote;
    }
    if (opts.noReplyContact) { html += noReplyHtml(opts.noReplyContact); text += '\n\n---\n' + noReplyText(opts.noReplyContact); }
    return {
        text,
        html: `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;padding:0"><div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#222;max-width:640px;padding:4px 2px">${html}</div></body></html>`,
    };
}

async function sendEmail(env, msg) {
    if (!env.RESEND_API_KEY) throw new Error('Email is not set up yet — RESEND_API_KEY is missing in Cloudflare.');
    // On the staging site, mark every email so nobody mistakes a test for a real one
    if (env.SITE_ENV === 'staging') msg = { ...msg, subject: '[STAGING] ' + (msg.subject || '') };
    const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(msg),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.message || ('Email service error ' + r.status));
    return data;
}

// Checks the signature Resend puts on webhooks, so nobody can post fake emails into the inbox
async function verifyResendWebhook(secret, headers, rawBody) {
    const id = headers.get('svix-id'), ts = headers.get('svix-timestamp'), sigHeader = headers.get('svix-signature');
    if (!secret || !id || !ts || !sigHeader) return false;
    if (Math.abs(Date.now() / 1000 - Number(ts)) > 5 * 60) return false;   // older than 5 minutes
    const keyBytes = Uint8Array.from(atob(secret.replace(/^whsec_/, '')), c => c.charCodeAt(0));
    const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${ts}.${rawBody}`));
    const expected = btoa(String.fromCharCode(...new Uint8Array(mac)));
    return sigHeader.split(' ').some(part => {
        const sig = part.split(',')[1] || '';
        if (sig.length !== expected.length) return false;
        let diff = 0;
        for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
        return diff === 0;
    });
}

// "Name <a@b.com>" -> "a@b.com"
function bareAddress(a) {
    const m = String(a || '').match(/<([^<>]+)>\s*$/);
    return (m ? m[1] : String(a || '')).trim().toLowerCase();
}
function addrList(v) {
    if (!v) return [];
    return (Array.isArray(v) ? v : String(v).split(',')).map(bareAddress).filter(Boolean);
}

const INBOX_MAX = 1000;

// ── Shop: basket checkout, paid on-site through SumUp's Payment Widget ──
// Needs two Cloudflare secrets: SUMUP_API_KEY and SUMUP_MERCHANT_CODE.
// Use a SumUp *sandbox* merchant's key and code on staging, and the real ones on live.
const SUMUP_API      = 'https://api.sumup.com/v0.1';
const SHOP_CURRENCY  = 'GBP';
const SHOP_FALLBACK  = 'https://quran-detectives.sumupstore.com/product/shia-deal';
const ORDERS_MAX     = 3000;
const DEFAULT_SHOP = {
    products: [
        { id: 'shia-deal', name: 'Shia Deal Card Game', price: 25, image: 'whats-in-box.jpeg',
          description: 'The complete Shia Deal deck with the official rules. 2-6 players.', sku: '', active: true },
    ],
    // Countries customers can choose first. note = optional text shown when it's picked.
    // messageOnly = instead of delivery options and checkout, just show `message` (e.g. "DM us on Instagram").
    countries: [
        { id: 'GB', name: 'United Kingdom', note: '', active: true },
        { id: 'US', name: 'United States', note: 'In Orlando, Florida you can also collect a copy from Oudhmania.', active: true },
        { id: 'CA', name: 'Canada', note: '', active: true },
        { id: 'AU', name: 'Australia', note: '', active: true },
        { id: 'TZ', name: 'Tanzania (Dar es Salaam)', note: '', messageOnly: true, message: 'To get a copy in Dar es Salaam, send us a DM on Instagram @qurandetectives and we will sort it out for you.', active: true },
    ],
    // Delivery options for each country.
    // type: delivery (asks for an address) | pickup (locker / ParcelShop, asks which one) | collection (no address)
    // first = price for the first item, extra = for each item after that.
    // ask = label of an extra text box (empty = none); askRequired = must be filled in.
    // mapUrl / mapLabel = a button that opens a map to find a locker or shop.
    shipping: [
        { id: 'GB-HOME', country: 'GB', type: 'delivery', name: 'Home delivery (Royal Mail Tracked 48)', description: 'Usually 2-3 working days.', first: 3.99, extra: 1.00, ask: '', askRequired: false, mapUrl: '', mapLabel: '', active: true },
        { id: 'GB-EVRI', country: 'GB', type: 'pickup', name: 'Evri ParcelShop or locker', description: 'Collect from a shop or locker near you.', first: 3.49, extra: 1.00, ask: 'Which ParcelShop or locker? (name and address)', askRequired: true, mapUrl: 'https://www.evri.com/find-a-parcelshop', mapLabel: 'Find a ParcelShop or locker', active: true },
        { id: 'GB-INPOST', country: 'GB', type: 'pickup', name: 'InPost locker', description: 'Pick up from a 24/7 locker.', first: 3.49, extra: 1.00, ask: 'Which locker? (locker ID or address)', askRequired: true, mapUrl: 'https://inpost.co.uk/lockers/', mapLabel: 'Find a locker', active: true },
        { id: 'GB-STANMORE', country: 'GB', type: 'collection', name: 'Collect from Stanmore', description: "Free. We'll email you when it's ready.", first: 0, extra: 0, ask: '', askRequired: false, mapUrl: '', mapLabel: '', active: true },
        { id: 'US-HOME', country: 'US', type: 'delivery', name: 'Tracked delivery', description: 'Usually 7-10 working days.', first: 12.99, extra: 3.00, ask: '', askRequired: false, mapUrl: '', mapLabel: '', active: true },
        { id: 'CA-HOME', country: 'CA', type: 'delivery', name: 'Tracked delivery', description: 'Usually 7-10 working days.', first: 12.99, extra: 3.00, ask: '', askRequired: false, mapUrl: '', mapLabel: '', active: true },
        { id: 'AU-HOME', country: 'AU', type: 'delivery', name: 'Tracked delivery', description: 'Usually 7-14 working days.', first: 14.99, extra: 3.00, ask: '', askRequired: false, mapUrl: '', mapLabel: '', active: true },
        { id: 'TZ-HOME', country: 'TZ', type: 'delivery', name: 'Delivery in Dar es Salaam', description: '', first: 14.99, extra: 3.00, ask: 'Directions for the driver (landmark, building, floor)', askRequired: false, mapUrl: '', mapLabel: '', active: true },
    ],
    // Quantity offer on one product. tiers: from `qty` sets upwards, each set costs `price`.
    // endDate = last day of the offer (YYYY-MM-DD, UK time), empty = until switched off in admin.
    offer: {
        active: true, productId: 'shia-deal', title: '13th Rajab Special Offer',
        text: "In honour of the blessed birth anniversary of our beloved Amir al-Mu'mineen, Imam Ali (AS). The more you get, the more you save!",
        tiers: [{ qty: 1, price: 20 }, { qty: 2, price: 18 }, { qty: 3, price: 15 }],
        endDate: '',
    },
    // Other checkout wording
    texts: {
        otherCountry: 'Ordering from another country? Email us at enquiries@qurandetectives.co.uk',
    },
};
// What customers see for each order status
const ORDER_STATUSES = {
    awaiting_payment: 'Awaiting payment',
    paid:             'Order received',
    processing:       'Being prepared',
    packed:           'Packed',
    ready_to_collect: 'Ready to collect',
    shipped:          'Shipped',
    delivered:        'Delivered',
    collected:        'Collected',
    cancelled:        'Cancelled',
    refunded:         'Refunded',
};

// ── Courier progress after an order is shipped ──
// Staff can set these by hand. With a 17TRACK API key (secret TRACK17_API_KEY) they also update
// automatically from the courier: 17TRACK covers Royal Mail, Parcelforce, Evri, DPD, DHL, UPS, FedEx,
// USPS, Canada Post, Australia Post, Tanzania Posts and many more with one key.
const COURIER_STAGES = {
    label_created:    'Label created, waiting for the courier to collect',
    with_courier:     'With the courier',
    in_transit:       'In transit',
    at_hub:           'At a sorting hub',
    customs:          'In customs',
    at_local_office:  'At the local delivery office',
    out_for_delivery: 'Out for delivery',
    ready_for_pickup: 'Ready to collect from a pickup point',
    attempted:        'Delivery attempted',
    exception:        'Delayed – the courier has a problem with it',
    delivered:        'Delivered',
};
const TRACK17_API = 'https://api.17track.net/track/v2.2';
// 17TRACK's code for each courier (from their carrier list). Telling 17TRACK the courier avoids guessing wrong.
const CARRIERS_17 = {
    'royal mail': 11031, 'parcelforce': 11033, 'evri': 100331, 'hermes': 100331, 'dpd': 100010, 'dpd local': 100709,
    'yodel': 100017, 'dhl': 100001, 'dhl express': 100001, 'dhl parcel': 100152, 'ups': 100002, 'fedex': 100003,
    'usps': 21051, 'canada post': 3041, 'australia post': 1151, 'tanzania post': 20031,
};
function carrierCode17(name) {
    const n = String(name || '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (!n) return undefined;
    if (CARRIERS_17[n]) return CARRIERS_17[n];
    const k = Object.keys(CARRIERS_17).sort((a, b) => b.length - a.length).find(k => n.startsWith(k));
    return k ? CARRIERS_17[k] : undefined;
}
function track17Item(number, carrierName) {
    const code = carrierCode17(carrierName);
    return code ? { number, carrier: code } : { number };
}
const TRACK_REFRESH_MINS = 30;

// Works out our stage from a 17TRACK status and the latest event's wording
function stageFrom17(status, subStatus, text) {
    const t = String(text || '').toLowerCase();
    switch (status) {
        case 'Delivered':          return 'delivered';
        case 'OutForDelivery':     return 'out_for_delivery';
        case 'AvailableForPickup': return 'ready_for_pickup';
        case 'DeliveryFailure':    return 'attempted';
        case 'Exception':
        case 'Expired':            return 'exception';
        case 'InfoReceived':       return 'label_created';
        case 'InTransit':
            if (/custom/.test(t)) return 'customs';
            if (/sender/.test(t)) return /collected|picked up|received/.test(t) ? 'with_courier' : 'at_hub';
            if (/delivery office|local depot|delivery depot|delivery unit/.test(t)) return 'at_local_office';
            if (/out for delivery|will be delivered[^.]*today|with your driver|on (its|it's) way to you/.test(t)) return 'out_for_delivery';
            if (/hub|sort|mail centre|mail center|facility|processing|depot|warehouse/.test(t)) return 'at_hub';
            if (subStatus === 'InTransit_PickedUp' || /collected|picked up|accepted|received/.test(t)) return 'with_courier';
            return 'in_transit';
        default: return '';
    }
}

async function track17(env, path, body) {
    const r = await fetch(TRACK17_API + path, {
        method: 'POST',
        headers: { '17token': env.TRACK17_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || (data.code !== undefined && data.code !== 0)) throw new Error((data.data && data.data.errors && data.data.errors[0] && data.data.errors[0].message) || data.message || ('17TRACK error ' + r.status));
    return data.data || {};
}

const money = n => Math.round(Number(n) * 100) / 100;
const fmtGBP = n => '£' + money(n).toFixed(2);

// The offer if it is running right now, otherwise null
function currentOffer(shop) {
    const o = shop.offer;
    if (!o || !o.active || !Array.isArray(o.tiers) || !o.tiers.length) return null;
    if (o.endDate && new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()) > o.endDate) return null;
    return o;
}
// Price of one item when buying `qty` of them (shop.js does the same sum for display)
function unitPrice(p, qty, offer) {
    const tiers = offer && offer.productId === p.id ? offer.tiers.filter(t => qty >= t.qty) : [];
    return money(Math.min(p.price, ...tiers.map(t => t.price)));
}

function newOrderId() {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    return 'QD-' + Array.from(bytes, b => abc[b % abc.length]).join('');
}
function newKey() { return crypto.randomUUID().replace(/-/g, ''); }

function cleanStr(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max); }

// Prices + shipping are always worked out here from the saved shop settings,
// never trusted from the browser
function priceBasket(shop, items, regionId, countryId) {
    const lines = [];
    for (const it of (Array.isArray(items) ? items : [])) {
        const p = shop.products.find(x => x.id === it.id && x.active !== false);
        const qty = Math.floor(Number(it.qty));
        if (!p || !(qty > 0)) continue;
        if (qty > 20) throw new Error('For more than 20 of one item, please contact us.');
        const existing = lines.find(l => l.id === p.id);
        if (existing) existing.qty += qty; else lines.push({ id: p.id, name: p.name, price: money(p.price), qty, sku: p.sku || '' });
    }
    if (!lines.length) throw new Error('Your basket is empty.');
    const offer = currentOffer(shop);
    for (const l of lines) l.price = unitPrice(l, l.qty, offer);
    const country = shop.countries.find(c => c.id === countryId && c.active !== false);
    if (!country) throw new Error('Please choose which country your order is going to.');
    if (country.messageOnly) throw new Error(country.message || "We can't take online orders for this country.");
    const region = shop.shipping.find(r => r.id === regionId && r.country === country.id && r.active !== false);
    if (!region) throw new Error('Please choose a delivery option.');
    const count = lines.reduce((s, l) => s + l.qty, 0);
    const subtotal = money(lines.reduce((s, l) => s + l.price * l.qty, 0));
    const shipping = money(Number(region.first || 0) + Number(region.extra || 0) * (count - 1));
    return { lines, region, country, subtotal, shipping, total: money(subtotal + shipping) };
}

async function sumupFetch(env, path, opts = {}) {
    const r = await fetch(SUMUP_API + path, {
        ...opts,
        headers: { 'Authorization': 'Bearer ' + env.SUMUP_API_KEY, 'Content-Type': 'application/json', ...(opts.headers || {}) },
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
        const msg = (data && (data.message || data.error_message || (Array.isArray(data) && data[0] && data[0].message))) || ('SumUp error ' + r.status);
        throw new Error(msg);
    }
    return data;
}

// What a customer may see about their order (no internal notes, no payment ids)
function publicOrder(o) {
    return {
        id: o.id, createdAt: o.createdAt, status: o.status, statusLabel: ORDER_STATUSES[o.status] || o.status,
        items: o.items.map(i => ({ name: i.name, price: i.price, qty: i.qty })),
        subtotal: o.subtotal, shipping: o.shipping, total: o.total, currency: o.currency,
        region: o.regionName, collection: !!o.collection, shipType: o.shipType || (o.collection ? 'collection' : 'delivery'),
        shippingInfo: o.shippingInfo || '', shippingInfoLabel: o.shippingInfoLabel || '',
        name: o.customer.name, city: o.address && o.address.city, country: o.address && o.address.country,
        tracking: o.tracking ? {
            carrier: o.tracking.carrier || '', number: o.tracking.number || '', url: o.tracking.url || '',
            stage: o.tracking.stage || '', stageLabel: COURIER_STAGES[o.tracking.stage] || '',
            events: (o.tracking.events || []).map(e => ({ at: e.at, stage: e.stage, label: COURIER_STAGES[e.stage] || e.stage, location: e.location || '', message: e.message || '' })),
        } : null,
        history: (o.history || []).filter(h => h.public !== false).map(h => ({ at: h.at, status: h.status, label: ORDER_STATUSES[h.status] || h.status, message: h.message || '' })),
    };
}
function orderSummary(o) {
    return { id: o.id, createdAt: o.createdAt, status: o.status, total: o.total, name: o.customer.name,
             email: o.customer.email, region: o.regionName, items: o.items.reduce((s, i) => s + i.qty, 0),
             test: !!o.test, tracking: !!(o.tracking && o.tracking.number) };
}

function orderLinesText(o) {
    return o.items.map(i => `${i.qty} x ${i.name}  ${fmtGBP(i.price * i.qty)}`).join('\n')
        + `\nShipping (${o.regionName}): ${fmtGBP(o.shipping)}\nTotal: ${fmtGBP(o.total)}`;
}
function orderAddressText(o) {
    const info = o.shippingInfo ? `\n${o.shippingInfoLabel || 'Details'}: ${o.shippingInfo}` : '';
    if (o.collection) return `Collection: ${o.regionName}${info}`;
    if (o.shipType === 'pickup') return `${o.customer.name}\n${o.regionName}${info}\n${(o.address && o.address.country) || ''}`;
    const a = o.address || {};
    return [o.customer.name, a.line1, a.line2, a.city, a.county, a.postcode, a.country].filter(Boolean).join('\n') + info;
}

// ── Branded order emails (confirmation + status updates) ──
// Table layout with inline styles so it looks right in Gmail, Outlook and Apple Mail.
// e: { preheader, heading, badge, paragraphs[], o, showItems, details: [[label, text]], button: {url,label}, button2: {url,label}, contact, signOff }
function orderEmailHtml(e) {
    const o = e.o;
    const BROWN = '#3b2412', GOLD = '#c88c1e', SOFT = '#fbf6ec', LINE = '#eadfca', MUTED = '#7a6a58';
    const td = 'font-family:Arial,Helvetica,sans-serif;';
    const p = t => `<p style="margin:0 0 14px;${td}font-size:15px;line-height:1.6;color:#2b2118">${escHtml(t).replace(/\n/g, '<br>')}</p>`;
    const btn = (b, solid) => b ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px auto 0"><tr><td align="center" bgcolor="${solid ? GOLD : '#ffffff'}" style="border-radius:28px;${solid ? '' : 'border:2px solid ' + GOLD + ';'}">
<a href="${escHtml(b.url)}" style="display:inline-block;padding:13px 30px;${td}font-size:15px;font-weight:bold;color:${solid ? '#ffffff' : GOLD};text-decoration:none;border-radius:28px">${escHtml(b.label)}</a></td></tr></table>` : '';
    let items = '';
    if (e.showItems) {
        const row = (l, r, style = '') => `<tr><td style="${td}padding:9px 0;font-size:14px;color:#2b2118;border-bottom:1px solid ${LINE};${style}">${l}</td><td align="right" style="${td}padding:9px 0;font-size:14px;color:#2b2118;border-bottom:1px solid ${LINE};white-space:nowrap;${style}">${r}</td></tr>`;
        items = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 6px">
${o.items.map(i => row(`<strong>${escHtml(i.name)}</strong><br><span style="color:${MUTED};font-size:13px">Qty ${i.qty} × ${fmtGBP(i.price)}</span>`, fmtGBP(i.price * i.qty))).join('')}
${row(`<span style="color:${MUTED}">${o.collection ? 'Collection' : 'Delivery'} · ${escHtml(o.regionName)}</span>`, o.shipping ? fmtGBP(o.shipping) : 'Free')}
<tr><td style="${td}padding:12px 0 0;font-size:16px;font-weight:bold;color:${BROWN}">Total paid</td><td align="right" style="${td}padding:12px 0 0;font-size:18px;font-weight:bold;color:${BROWN}">${fmtGBP(o.total)}</td></tr></table>`;
    }
    const details = (e.details || []).filter(d => d && d[1]).map(([k, v]) =>
        `<tr><td style="${td}padding:12px 16px;background:${SOFT};border-radius:10px">
<div style="font-size:12px;font-weight:bold;letter-spacing:.06em;text-transform:uppercase;color:${GOLD};margin-bottom:4px">${escHtml(k)}</div>
<div style="font-size:14px;line-height:1.55;color:#2b2118">${escHtml(v).replace(/\n/g, '<br>')}</div></td></tr><tr><td style="height:10px;line-height:10px;font-size:0">&nbsp;</td></tr>`).join('');
    const social = SOCIAL.map(sc => `<a href="${sc.url}" style="color:${GOLD};text-decoration:none;font-weight:bold">${escHtml(sc.label)}</a>`).join('&nbsp;&nbsp;·&nbsp;&nbsp;');
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escHtml(e.heading)}</title></head>
<body style="margin:0;padding:0;background:#f3ece0">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escHtml(e.preheader || '')}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f3ece0" style="background:#f3ece0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
<tr><td align="center" bgcolor="${BROWN}" style="background:${BROWN};border-radius:18px 18px 0 0;padding:26px 20px 20px">
<a href="${SITE}"><img src="${SITE}/email-logo.png" width="76" height="76" alt="Qur'an Detectives" style="display:block;border:0;width:76px;height:76px;border-radius:50%;margin:0 auto"></a>
<div style="${td}font-size:13px;font-weight:bold;letter-spacing:.14em;text-transform:uppercase;color:#f5c430;margin-top:12px">Qur'an Detectives</div></td></tr>
<tr><td bgcolor="#ffffff" style="background:#ffffff;padding:30px 28px 8px">
${e.badge ? `<div style="text-align:center;margin-bottom:12px"><span style="display:inline-block;${td}font-size:12px;font-weight:bold;letter-spacing:.06em;text-transform:uppercase;color:${GOLD};background:${SOFT};border:1px solid ${LINE};border-radius:20px;padding:5px 14px">${escHtml(e.badge)}</span></div>` : ''}
<h1 style="margin:0 0 6px;${td}font-size:24px;line-height:1.3;color:${BROWN};text-align:center">${escHtml(e.heading)}</h1>
<div style="${td}font-size:14px;color:${MUTED};text-align:center;margin-bottom:22px">Order <strong style="color:${BROWN}">${escHtml(o.id)}</strong></div>
${(e.paragraphs || []).filter(Boolean).map(p).join('')}
${items}
${details ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:14px">${details}</table>` : ''}
<div style="padding:12px 0 6px">${btn(e.button, true)}${e.button2 ? '<div style="height:10px"></div>' + btn(e.button2, false) : ''}</div>
<p style="margin:22px 0 4px;${td}font-size:15px;color:#2b2118">${escHtml(e.signOff || 'JazakAllah khair,')}</p>
<p style="margin:0 0 26px;${td}font-size:15px;font-weight:bold;color:${BROWN}">The Qur'an Detectives Team</p>
</td></tr>
<tr><td bgcolor="${SOFT}" align="center" style="background:${SOFT};border-radius:0 0 18px 18px;padding:20px 24px;border-top:1px solid ${LINE}">
<div style="${td}font-size:13px;line-height:1.6;color:${MUTED}">Questions about your order? Just reply to this email or write to <a href="mailto:${escHtml(e.contact)}" style="color:${GOLD};text-decoration:none;font-weight:bold">${escHtml(e.contact)}</a></div>
<div style="${td}font-size:13px;margin-top:10px">${social}</div>
<div style="${td}font-size:12px;margin-top:10px"><a href="${SITE}" style="color:${MUTED};text-decoration:none">${EMAIL_DOMAIN}</a></div>
</td></tr></table></td></tr></table></body></html>`;
}

// ── Instagram (Instagram API with Instagram Login) ──
const IG_API        = 'https://graph.instagram.com';
const IG_CACHE_MINS = 30;     // fetch fresh posts from Instagram at most every 30 minutes
const IG_MAX_POSTS  = 600;
const IG_MEDIA_FIELDS = 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children{media_type,media_url,thumbnail_url}';

// "https://www.instagram.com/p/ABC123/?igsh=..." -> { kind: 'p', code: 'ABC123', url: 'https://www.instagram.com/p/ABC123/' }
function igParseLink(raw) {
    const m = String(raw || '').trim().match(/^https?:\/\/(?:www\.)?instagram\.com\/(?:[A-Za-z0-9._]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]{5,40})/i);
    if (!m) return null;
    const kind = m[1].toLowerCase() === 'reels' ? 'reel' : m[1].toLowerCase();
    return { kind, code: m[2], url: `https://www.instagram.com/${kind}/${m[2]}/` };
}
function safeEqual(a, b) {
    a = String(a || ''); b = String(b || '');
    if (!a || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
}

async function igGet(path, token) {
    const sep = path.includes('?') ? '&' : '?';
    const r = await fetch(`${IG_API}${path}${sep}access_token=${encodeURIComponent(token)}`);
    const data = await r.json().catch(() => ({}));
    if (!r.ok || data.error) throw new Error((data.error && data.error.message) || ('Instagram error ' + r.status));
    return data;
}

// Gets the profile and every post (following Instagram's pages of 50)
async function igFetchAll(token) {
    const profile = await igGet('/me?fields=user_id,username,name,profile_picture_url,followers_count,media_count', token);
    const posts = [];
    let next = `${IG_API}/me/media?fields=${encodeURIComponent(IG_MEDIA_FIELDS)}&limit=50&access_token=${encodeURIComponent(token)}`;
    while (next && posts.length < IG_MAX_POSTS) {
        const r = await fetch(next);
        const data = await r.json().catch(() => ({}));
        if (!r.ok || data.error) throw new Error((data.error && data.error.message) || ('Instagram error ' + r.status));
        for (const m of (data.data || [])) {
            posts.push({
                id: m.id, type: m.media_type, url: m.media_url || '', thumb: m.thumbnail_url || m.media_url || '',
                caption: m.caption || '', link: m.permalink, date: m.timestamp,
                children: ((m.children && m.children.data) || []).map(c => ({ type: c.media_type, url: c.media_url || '', thumb: c.thumbnail_url || c.media_url || '' })),
            });
        }
        next = data.paging && data.paging.next;
    }
    return {
        profile: {
            username: profile.username, name: profile.name || '', picture: profile.profile_picture_url || '',
            followers: profile.followers_count ?? null, postCount: profile.media_count ?? posts.length,
        },
        posts,
    };
}

const CORS = {
    'Access-Control-Allow-Origin':  '*',
    'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { ...CORS, 'Content-Type': 'application/json' },
    });
}

export async function onRequest(context) {
    const { request, env } = context;
    const url    = new URL(request.url);
    const parts = url.pathname.split('/api/'); const route = parts.length > 1 ? parts[1] : '';
    const method = request.method;

    if (method === 'OPTIONS') return new Response(null, { status: 200, headers: CORS });

    async function readData() {
        const raw = await env.QD_DATA.get('data');
        if (!raw) {
            await env.QD_DATA.put('data', JSON.stringify(DEFAULT_DATA));
            return DEFAULT_DATA;
        }
        const d = JSON.parse(raw);
        if (!d.settings) d.settings = { googleClientId: '' };
        if (!d.members) d.members = [];
        if (d.users) {
            d.users = d.users.map(u => {
                if (!u.password) {
                    const def = DEFAULT_DATA.users.find(du => du.id === u.id);
                    if (def) return { ...u, password: def.password };
                }
                return u;
            });
        }
        return d;
    }

    async function writeData(d) {
        await env.QD_DATA.put('data', JSON.stringify(d));
    }

    // ── Staff sessions ──
    // Signing in gives the browser a random token. Every protected request must send it
    // (Authorization: Bearer <token>), and the server looks up who it belongs to.
    async function createSession(userId) {
        const token = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
        await env.QD_DATA.put('sess:' + token, userId, { expirationTtl: SESSION_TTL });
        return token;
    }
    function bearerToken() {
        const h = request.headers.get('Authorization') || '';
        return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
    }
    async function sessionUser(d) {
        const token = bearerToken();
        if (!token) return null;
        const uid = await env.QD_DATA.get('sess:' + token);
        if (!uid) return null;
        return (d.users || []).find(u => u.id === uid) || null;
    }
    function safeUser(u) { const c = Object.assign({}, u); delete c.password; return c; }

    function emailCfg(d) {
        if (!d.email) d.email = JSON.parse(JSON.stringify(DEFAULT_EMAIL));
        if (!Array.isArray(d.email.senders)) d.email.senders = [];
        if (!d.email.permissions) d.email.permissions = {};
        if (!Array.isArray(d.email.sent)) d.email.sent = [];
        if (d.email.notifyTo === undefined) d.email.notifyTo = DEFAULT_EMAIL.notifyTo;
        // Dec 2026: Contact Us alerts moved from the old gmail inbox to enquiries@ (once; can be changed back in Site Maintenance)
        if (!d.email.notifyMoved) { if (d.email.notifyTo === 'qurandetectives@gmail.com') d.email.notifyTo = DEFAULT_EMAIL.notifyTo; d.email.notifyMoved = true; }
        if (typeof d.email.signOff !== 'string') d.email.signOff = DEFAULT_EMAIL.signOff;
        return d.email;
    }
    // The address people should write to (first sender that isn't a no-reply address)
    function contactAddress(d) {
        const s = emailCfg(d).senders.find(x => !x.noReply);
        return s ? s.address : 'contact@' + EMAIL_DOMAIN;
    }
    // A team member's signature (the sign-off is the same for everyone — set by builders)
    function userSignature(d, user, senderAddress) {
        return { signOff: emailCfg(d).signOff, name: user.name, email: senderAddress };
    }
    // Which "from" addresses this person may send from
    function allowedSenders(d, user) {
        const cfg = emailCfg(d);
        if (user.role === 'builder') return cfg.senders;
        const mine = (cfg.permissions[user.id] || []).map(a => a.toLowerCase());
        return cfg.senders.filter(s => mine.includes(s.address.toLowerCase()));
    }

    // ── Inbox storage: a list of message summaries + one KV entry per message body ──
    async function readInbox() {
        const raw = await env.QD_DATA.get('inbox:index');
        return raw ? JSON.parse(raw) : [];
    }
    async function writeInbox(list) {
        await env.QD_DATA.put('inbox:index', JSON.stringify(list));
    }
    // Senders marked as spam or blocked: [{ address, type: 'spam' | 'block', byName, at }]
    //   spam  = their emails go to the Spam folder instead of the inbox
    //   block = new emails from them are not kept at all (ones already here show in Spam)
    // Messages aren't changed: the folder comes from this list, so undoing it puts their emails back.
    async function readSenderRules() {
        const raw = await env.QD_DATA.get('inbox:rules');
        return raw ? JSON.parse(raw) : [];
    }
    function ruleFor(rules, from) {
        const a = bareAddress(from);
        return rules.find(r => r.address === a) || null;
    }
    // Only people with an email address (or builders) can use the inbox and its spam / block list
    function hasEmailAccess(d, user) {
        return user.role === 'builder' || allowedSenders(d, user).length > 0;
    }
    // Can this person see this message? (it was sent to one of their addresses)
    function canSeeMessage(d, user, m) {
        if (user.role === 'builder') return true;
        const mine = allowedSenders(d, user).map(s => s.address.toLowerCase());
        return [...(m.to || []), ...(m.cc || [])].some(a => mine.includes(a));
    }

    // ── Instagram helpers ──
    async function igToken() {
        const raw = await env.QD_DATA.get('ig:token');
        return raw ? JSON.parse(raw) : null;
    }
    // Long-lived tokens last 60 days. Swap for a fresh one once it's a week old, so it never runs out.
    async function igMaybeRefresh(t) {
        if (!t || Date.now() - (t.refreshedAt || t.savedAt) < 7 * 86400000) return;
        try {
            const data = await igGet('/refresh_access_token?grant_type=ig_refresh_token', t.token);
            if (data.access_token) {
                await env.QD_DATA.put('ig:token', JSON.stringify({
                    ...t, token: data.access_token, refreshedAt: Date.now(),
                    expiresAt: Date.now() + (data.expires_in || 5184000) * 1000, lastError: '',
                }));
            }
        } catch (e) {
            await env.QD_DATA.put('ig:token', JSON.stringify({ ...t, lastError: 'Refresh failed: ' + e.message }));
        }
    }
    async function igRefreshCache(t) {
        const fresh = await igFetchAll(t.token);
        const cache = { ...fresh, fetchedAt: Date.now() };
        await env.QD_DATA.put('ig:cache', JSON.stringify(cache));
        return cache;
    }

    // ── Shop helpers ──
    const origin = url.origin;
    const isStaging = env.SITE_ENV === 'staging';
    const paymentsReady = () => !!(env.SUMUP_API_KEY && env.SUMUP_MERCHANT_CODE);

    async function readShop() {
        const raw = await env.QD_DATA.get('shop:config');
        const s = raw ? JSON.parse(raw) : JSON.parse(JSON.stringify(DEFAULT_SHOP));
        if (!Array.isArray(s.products)) s.products = [];
        if (!Array.isArray(s.shipping)) s.shipping = [];
        // Settings saved before countries existed: start from the new defaults (keeping products)
        if (!Array.isArray(s.countries) || s.shipping.some(r => !r.country)) {
            s.countries = JSON.parse(JSON.stringify(DEFAULT_SHOP.countries));
            s.shipping = JSON.parse(JSON.stringify(DEFAULT_SHOP.shipping));
        }
        // Dec 2026: Birmingham collection stopped
        s.shipping = s.shipping.filter(r => r.id !== 'GB-BIRMINGHAM');
        s.texts = { ...DEFAULT_SHOP.texts, ...(s.texts || {}) };
        if (!s.offer) s.offer = JSON.parse(JSON.stringify(DEFAULT_SHOP.offer));
        s.wallets = { googlePayMerchantId: '', googlePayMerchantName: '', appleDomainFile: '', ...(s.wallets || {}) };
        return s;
    }
    async function readOrder(id) {
        if (!/^QD-[A-Z0-9]{6}$/.test(String(id || ''))) return null;
        const raw = await env.QD_DATA.get('order:' + id);
        return raw ? JSON.parse(raw) : null;
    }
    async function readOrderIndex() {
        const raw = await env.QD_DATA.get('orders:index');
        return raw ? JSON.parse(raw) : [];
    }
    async function saveOrder(o) {
        o.updatedAt = new Date().toISOString();
        await env.QD_DATA.put('order:' + o.id, JSON.stringify(o));
        const idx = (await readOrderIndex()).filter(x => x.id !== o.id);
        idx.unshift(orderSummary(o));
        idx.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        await env.QD_DATA.put('orders:index', JSON.stringify(idx.slice(0, ORDERS_MAX)));
    }
    // Is a signed-in admin making this request? (used on public shop routes for test orders)
    async function requestAdmin() {
        const u = await sessionUser(await readData());
        return (u && (u.role === 'admin' || u.role === 'builder')) ? u : null;
    }
    function trackLink(o) { return `${origin}/track.html?order=${o.id}&key=${o.key}`; }

    // Order emails come from orders@ and replies go to the normal contact address
    async function sendOrderEmails(o, kind, extra) {
        const d = await readData();
        const cfg = emailCfg(d);
        const contactAddr = 'enquiries@' + EMAIL_DOMAIN;   // where customers write about orders
        const from = `Qur'an Detectives Orders <orders@${EMAIL_DOMAIN}>`;
        const first = o.customer.name.split(/\s+/)[0].slice(0, 40);
        const jobs = [];
        let subject, body, card;
        const deliverTo = o.collection ? null : [o.shipType === 'pickup' ? 'Sending to' : 'Delivering to', orderAddressText(o)];
        if (kind === 'paid') {
            subject = `Order ${o.id} confirmed`;
            card = { preheader: `Thank you! We've received your payment for order ${o.id}.`, badge: 'Order confirmed', heading: `Thank you, ${first}!`,
                paragraphs: [`Assalamu alaikum ${first},`, "We've received your payment and will get your order ready soon, insha'Allah.",
                    o.collection ? "We'll email you as soon as it's ready to collect." : "We'll email you again when it's on its way."],
                showItems: true, details: [o.collection ? (o.shippingInfo ? [o.shippingInfoLabel || 'Details', o.shippingInfo] : null) : deliverTo],
                button: { url: trackLink(o), label: 'Track your order' } };
            body = `Assalamu alaikum ${first},\n\nThank you for your order! We've received your payment and will get it ready soon, insha'Allah.\n\nOrder number: ${o.id}\n\n${orderLinesText(o)}\n\n${o.collection ? "We'll email you when it's ready to collect." : (o.shipType === 'pickup' ? 'Sending to:\n' : 'Delivering to:\n') + orderAddressText(o)}\n\nTrack your order any time: ${trackLink(o)}`;
            if (cfg.notifyTo) {
                const alert = buildEmail(`New paid order ${o.id}${o.test ? ' (TEST payment)' : ''}\n\n${orderLinesText(o)}\n\nCustomer: ${o.customer.name} <${o.customer.email}>${o.customer.phone ? '\nPhone: ' + o.customer.phone : ''}\n\n${orderAddressText(o)}${o.customer.note ? '\n\nNote from customer: ' + o.customer.note : ''}\n\nOpen the staff dashboard: ${SITE}/admin.html`);
                jobs.push(sendEmail(env, { from, to: [cfg.notifyTo], reply_to: o.customer.email,
                    subject: `${o.test && !isStaging ? '[TEST] ' : ''}New order ${o.id} – ${fmtGBP(o.total)}`, text: alert.text, html: alert.html }));
            }
        } else {
            const label = ORDER_STATUSES[o.status] || o.status;
            subject = `Order ${o.id}: ${label}`;
            let line = `Your order ${o.id} is now: ${label}.`;
            if (o.status === 'shipped') line = `Good news, your order ${o.id} is on its way!`;
            if (o.status === 'ready_to_collect') line = `Your order ${o.id} is ready to collect from ${o.regionName.replace(/\s*\(free\)/, '').replace(/^Collect from /, '')}.`;
            if (o.status === 'delivered') line = `Your order ${o.id} has been delivered. We hope you enjoy it!`;
            if (kind === 'courier' && o.tracking && o.tracking.stage) {
                subject = `Order ${o.id}: ${COURIER_STAGES[o.tracking.stage]}`;
                line = `An update on your order ${o.id}: ${COURIER_STAGES[o.tracking.stage].toLowerCase()}.`;
                if (o.tracking.stage === 'out_for_delivery') line = `Your order ${o.id} is out for delivery today!`;
            }
            const t = o.tracking || {};
            const trackTxt = t.number ? `\n\nTracking number: ${t.number}${t.carrier ? ' (' + t.carrier + ')' : ''}${t.url ? '\nTrack the parcel: ' + t.url : ''}` : '';
            body = `Assalamu alaikum ${first},\n\n${line}${extra ? '\n\n' + extra : ''}${trackTxt}\n\nSee your order: ${trackLink(o)}`;
            const headings = { processing: "We're preparing your order", packed: 'Your order is packed', shipped: 'Your order is on its way!', ready_to_collect: 'Ready to collect!',
                delivered: 'Your order has arrived', collected: 'Thank you for collecting', cancelled: 'Your order was cancelled', refunded: 'Your order was refunded' };
            const courier = kind === 'courier' && t.stage ? COURIER_STAGES[t.stage] : '';
            card = { preheader: line, badge: courier || label,
                heading: courier ? (t.stage === 'out_for_delivery' ? 'Out for delivery today!' : courier) : (headings[o.status] || label),
                paragraphs: [`Assalamu alaikum ${first},`, line, extra || ''],
                showItems: false,
                details: [t.number ? ['Tracking number', `${t.number}${t.carrier ? ' (' + t.carrier + ')' : ''}`] : null,
                          ['shipped', 'delivered'].includes(o.status) || courier ? deliverTo : null],
                button: { url: trackLink(o), label: 'See your order' },
                button2: t.url ? { url: t.url, label: `Track with ${t.carrier || 'the courier'}` } : null };
        }
        const msg = buildEmail(body, {
            signature: { signOff: cfg.signOff, name: "The Qur'an Detectives Team", email: contactAddr },
        });
        try { msg.html = orderEmailHtml({ ...card, o, contact: contactAddr, signOff: cfg.signOff }); } catch (e) { console.error('Order email design failed, sending plain:', e.message); }
        if (o.test && !isStaging) subject = '[TEST] ' + subject;
        jobs.push(sendEmail(env, { from, to: [o.customer.email], reply_to: contactAddr, subject, text: msg.text, html: msg.html }));
        const rs = await Promise.allSettled(jobs);
        rs.forEach(r => { if (r.status === 'rejected') console.error('Order email failed:', r.reason && r.reason.message); });
    }

    // Marks the order paid (once), takes the items off stock and sends the emails
    async function markPaid(o, info) {
        if (o.status !== 'awaiting_payment') return o;
        o.status = 'paid';
        o.paidAt = new Date().toISOString();
        o.payment = { ...(o.payment || {}), ...info };
        o.history.push({ at: o.paidAt, status: 'paid', message: 'Payment received' });
        await saveOrder(o);
        if (!info.simulated) try {
            const d = await readData();
            let changed = false;
            for (const line of o.items) {
                const inv = line.sku && (d.inventory || []).find(p => p.sku === line.sku);
                if (inv) { inv.qty = Math.max(0, Number(inv.qty || 0) - line.qty); changed = true; }
            }
            if (changed) await writeData(d);
        } catch (e) { console.error('Stock update failed:', e.message); }
        context.waitUntil(sendOrderEmails(o, 'paid'));
        return o;
    }

    // Asks SumUp whether the order's latest checkout has been paid. Never trusts the browser.
    async function settleOrder(o) {
        if (o.status !== 'awaiting_payment' || !o.payment || !o.payment.checkoutId || !paymentsReady()) return o;
        const c = await sumupFetch(env, '/checkouts/' + encodeURIComponent(o.payment.checkoutId));
        o.payment.sumupStatus = c.status;
        if (c.status === 'PAID') {
            const tx = (c.transactions || []).find(t => t.status === 'SUCCESSFUL') || (c.transactions || [])[0] || {};
            return markPaid(o, { sumupStatus: 'PAID', transactionCode: tx.transaction_code || '', transactionId: tx.id || '' });
        }
        await saveOrder(o);
        return o;
    }

    // Starts a fresh SumUp checkout for an order (a failed card attempt needs a new one)
    async function startPayment(o) {
        o.payment = o.payment || { attempts: 0 };
        o.payment.attempts = (o.payment.attempts || 0) + 1;
        const c = await sumupFetch(env, '/checkouts', {
            method: 'POST',
            body: JSON.stringify({
                checkout_reference: `${o.id}-${o.payment.attempts}`,
                amount: o.total,
                currency: o.currency,
                merchant_code: env.SUMUP_MERCHANT_CODE,
                description: `Qur'an Detectives order ${o.id}`,
                return_url: `${origin}/api/shop/sumup-webhook`,
            }),
        });
        o.payment.checkoutId = c.id;
        o.payment.sumupStatus = c.status;
        await env.QD_DATA.put('sumupchk:' + c.id, o.id, { expirationTtl: 60 * 60 * 24 * 30 });
        await saveOrder(o);
        return c.id;
    }

    // ── Courier tracking helpers ──
    const autoTracking = () => !!env.TRACK17_API_KEY;

    // Adds a courier update to the order. Returns true if it moved the order to Delivered.
    function addCourierEvent(o, ev) {
        o.tracking = o.tracking || { carrier: '', number: '', url: '' };
        o.tracking.events = o.tracking.events || [];
        o.tracking.events.push(ev);
        o.tracking.events.sort((a, b) => String(a.at).localeCompare(String(b.at)));
        o.tracking.stage = o.tracking.events.some(e => e.stage === 'delivered') ? 'delivered' : o.tracking.events[o.tracking.events.length - 1].stage;
        if (ev.stage === 'delivered' && o.status === 'shipped') {
            o.status = 'delivered';
            o.history.push({ at: ev.at, status: 'delivered', message: ev.source === 'courier' ? 'Delivered (from courier tracking)' : '' });
            return true;
        }
        return false;
    }

    // Asks 17TRACK for the latest courier events and adds any new ones
    async function refreshCourierTracking(o, force) {
        const t = o.tracking;
        if (!autoTracking() || !t || !t.number || !['shipped', 'delivered'].includes(o.status)) return { changed: false };
        if (!force && t.checkedAt && Date.now() - Date.parse(t.checkedAt) < TRACK_REFRESH_MINS * 60000) return { changed: false };
        t.checkedAt = new Date().toISOString();
        let regNote = '';
        if (!t.registered) {
            try {
                const reg = await track17(env, '/register', [track17Item(t.number, t.carrier)]);
                const rej = (reg.rejected || [])[0];
                // Accepted, or "already registered" -> we're following it. Anything else: try again next time.
                if (!rej || /already/i.test((rej.error && rej.error.message) || '')) t.registered = true;
                else regNote = rej.error && rej.error.message;
            } catch (e) { regNote = e.message; }
        }
        let delivered = false, added = 0;
        try {
            const data = await track17(env, '/gettrackinfo', [track17Item(t.number, t.carrier)]);
            const info = data.accepted && data.accepted[0] && data.accepted[0].track_info;
            if (!info) {
                const rej = (data.rejected || [])[0];
                t.autoError = regNote ? '17TRACK: ' + regNote + ' Add updates by hand for now.'
                    : rej ? '17TRACK: ' + ((rej.error && rej.error.message) || 'not tracked yet') : 'The courier has no updates for this tracking number yet.';
                await saveOrder(o); return { changed: false, note: t.autoError };
            }
            t.autoError = '';
            const latest = info.latest_status || {};
            const providers = (info.tracking && info.tracking.providers) || [];
            if (providers[0] && providers[0].provider && providers[0].provider.name && !t.carrier) t.carrier = providers[0].provider.name;
            const events = providers.flatMap(p => p.events || []);
            const seen = new Set((t.events || []).map(e => e.key).filter(Boolean));
            // Oldest first, so each event's stage reflects how far along it was
            events.sort((a, b) => String(a.time_utc || a.time_iso).localeCompare(String(b.time_utc || b.time_iso)));
            events.forEach((e, i) => {
                const key = (e.time_utc || e.time_iso || '') + '|' + (e.description || '');
                if (seen.has(key)) return;
                const isLast = i === events.length - 1;
                const stage = (!isLast && e.stage === 'PickedUp') ? 'with_courier'
                    : stageFrom17(isLast ? latest.status : (e.stage ? stageFromEventStage(e.stage) : 'InTransit'), isLast ? latest.sub_status : e.sub_status, e.description) || 'in_transit';
                const at = new Date(e.time_utc || e.time_iso || Date.now()).toISOString();
                if (addCourierEvent(o, { at, stage, location: cleanStr(e.location, 120), message: cleanStr(e.description, 300), source: 'courier', key })) delivered = true;
                added++;
            });
        } catch (e) {
            t.autoError = e.message;
        }
        await saveOrder(o);
        if (delivered) context.waitUntil(sendOrderEmails(o, 'status'));
        return { changed: added > 0, added, note: t.autoError || '' };
    }
    // 17TRACK event "stage" names -> their main status names
    function stageFromEventStage(s) {
        return ({ InfoReceived: 'InfoReceived', PickedUp: 'InTransit', Departure: 'InTransit', Arrival: 'InTransit',
                  AvailableForPickup: 'AvailableForPickup', OutForDelivery: 'OutForDelivery', Delivered: 'Delivered',
                  Returning: 'Exception', Returned: 'Exception', DeliveryFailure: 'DeliveryFailure' })[s] || 'InTransit';
    }

    const isAdmin   = u => u && (u.role === 'admin' || u.role === 'builder');
    const isBuilder = u => u && u.role === 'builder';

    // Routes anyone can use. Everything else needs a signed-in staff member.
    const isPublicGet = method === 'GET' && route === 'instagram';
    const isIgAddPost = method === 'POST' && route === 'instagram/posts';   // checks its own key or sign-in
    const PUBLIC_POST = ['login', 'google-login', 'member-login', 'member-google-login', 'contact', 'interest', 'email/inbound'];
    const SHOP_PUBLIC_GET = ['shop', 'shop/tracking-test'];
    const SHOP_PUBLIC_POST = ['shop/checkout', 'shop/pay', 'shop/confirm', 'shop/simulate-pay', 'shop/sumup-webhook', 'shop/track'];
    const isShopPublic = (method === 'GET' && SHOP_PUBLIC_GET.includes(route)) || (method === 'POST' && SHOP_PUBLIC_POST.includes(route));
    const isPublic = route === 'health' || isPublicGet || isIgAddPost || isShopPublic
        || (route === 'settings' && method === 'GET')
        || (method === 'POST' && PUBLIC_POST.includes(route));

    try {
        let me = null;
        if (!isPublic) {
            me = await sessionUser(await readData());
            if (!me) return json({ error: 'Please sign in again.' }, 401);
            if (me.role === 'viewer' && method !== 'GET' && route !== 'logout') {
                return json({ error: 'Your account is read-only.' }, 403);
            }
        }

        // ── INSTAGRAM ──────────────────────────────────────

        // GET /api/instagram — public: profile + all posts for the Instagram page
        if (route === 'instagram' && method === 'GET') {
            const t = await igToken();
            const cacheRaw = await env.QD_DATA.get('ig:cache');
            let cache = cacheRaw ? JSON.parse(cacheRaw) : null;
            if (!t) {
                // No Instagram connection: show the posts added by link (by hand or by an automation)
                const links = JSON.parse((await env.QD_DATA.get('ig:links')) || '[]');
                return new Response(JSON.stringify({ connected: false, mode: 'links', posts: links.map(l => ({ url: l.url, code: l.code, kind: l.kind })) }), {
                    headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' },   // new posts show straight away
                });
            }
            const stale = !cache || Date.now() - cache.fetchedAt > IG_CACHE_MINS * 60000;
            if (stale) {
                if (!cache) {
                    try { cache = await igRefreshCache(t); }
                    catch (e) { console.error('Instagram fetch failed:', e.message); return json({ connected: true, error: 'Could not load posts right now.', profile: null, posts: [] }, 502); }
                } else {
                    // Serve what we have straight away, update in the background
                    context.waitUntil(igRefreshCache(t).catch(e => console.error('Instagram refresh failed:', e.message)));
                }
            }
            context.waitUntil(igMaybeRefresh(t));
            return new Response(JSON.stringify({ connected: true, profile: cache.profile, posts: cache.posts, fetchedAt: cache.fetchedAt }), {
                headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
            });
        }

        // POST /api/instagram/posts — add post links. Used by builders in Site Maintenance,
        // or by an automation (e.g. Instinct) sending the secret key in the X-QD-Key header.
        if (route === 'instagram/posts' && method === 'POST') {
            let viaKey = false;
            const keyHeader = request.headers.get('X-QD-Key') || '';
            if (keyHeader) {
                const stored = await env.QD_DATA.get('ig:addKey');
                if (!stored || !safeEqual(keyHeader, stored)) return json({ error: 'Invalid key' }, 401);
                viaKey = true;
            } else {
                me = await sessionUser(await readData());
                if (!me) return json({ error: 'Please sign in again, or send the X-QD-Key header.' }, 401);
                if (!isBuilder(me)) return json({ error: 'Full Access role required.' }, 403);
            }
            const b = await request.json().catch(() => ({}));
            const incoming = [].concat(b.urls || [], b.url || [], b.posts || []).map(x => typeof x === 'string' ? x : (x && x.url));
            if (!incoming.length) return json({ error: 'Send "url" or "urls" with Instagram post links.' }, 400);
            if (incoming.length > 100) return json({ error: 'Maximum 100 links at a time.' }, 400);
            const links = JSON.parse((await env.QD_DATA.get('ig:links')) || '[]');
            const have = new Set(links.map(l => l.code));
            const added = [], skipped = [], invalid = [];
            // Links are given newest-first; add them so the newest ends up at the top
            for (const raw of incoming.slice().reverse()) {
                const p = igParseLink(raw);
                if (!p) { invalid.push(String(raw).slice(0, 200)); continue; }
                if (have.has(p.code)) { skipped.push(p.url); continue; }
                have.add(p.code);
                links.unshift({ ...p, addedAt: Date.now(), addedBy: viaKey ? 'automation' : me.name });
                added.push(p.url);
            }
            await env.QD_DATA.put('ig:links', JSON.stringify(links.slice(0, 1000)));
            return json({ ok: true, added: added.length, alreadyThere: skipped.length, invalid, total: Math.min(links.length, 1000) });
        }

        // GET /api/instagram/posts — builders: the list of added links
        if (route === 'instagram/posts' && method === 'GET') {
            if (!isBuilder(me)) return json({ error: 'Full Access role required.' }, 403);
            return json(JSON.parse((await env.QD_DATA.get('ig:links')) || '[]'));
        }

        // PUT /api/instagram/posts — builders: save a new order (list of codes, top first)
        if (route === 'instagram/posts' && method === 'PUT') {
            if (!isBuilder(me)) return json({ error: 'Full Access role required.' }, 403);
            const b = await request.json();
            const links = JSON.parse((await env.QD_DATA.get('ig:links')) || '[]');
            const byCode = new Map(links.map(l => [l.code, l]));
            const ordered = (b.order || []).map(c => byCode.get(c)).filter(Boolean);
            links.forEach(l => { if (!ordered.includes(l)) ordered.push(l); });
            await env.QD_DATA.put('ig:links', JSON.stringify(ordered));
            return json({ ok: true });
        }

        // DELETE /api/instagram/posts/:code — builders: remove a link
        if (route.startsWith('instagram/posts/') && method === 'DELETE') {
            if (!isBuilder(me)) return json({ error: 'Full Access role required.' }, 403);
            const code = route.slice('instagram/posts/'.length);
            const links = JSON.parse((await env.QD_DATA.get('ig:links')) || '[]');
            await env.QD_DATA.put('ig:links', JSON.stringify(links.filter(l => l.code !== code)));
            return json({ ok: true });
        }

        // GET /api/instagram/key — builders: see the automation key (creates one if needed)
        // POST /api/instagram/key — builders: make a new key (the old one stops working)
        if (route === 'instagram/key' && (method === 'GET' || method === 'POST')) {
            if (!isBuilder(me)) return json({ error: 'Full Access role required.' }, 403);
            let key = method === 'GET' ? await env.QD_DATA.get('ig:addKey') : null;
            if (!key) {
                key = 'qdig_' + crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '').slice(0, 16);
                await env.QD_DATA.put('ig:addKey', key);
            }
            return json({ key });
        }

        // GET /api/instagram/status — builders: is it connected and working?
        if (route === 'instagram/status' && method === 'GET') {
            if (!isBuilder(me)) return json({ error: 'Full Access role required.' }, 403);
            const t = await igToken();
            const cacheRaw = await env.QD_DATA.get('ig:cache');
            const cache = cacheRaw ? JSON.parse(cacheRaw) : null;
            return json({
                connected: !!t,
                username: t ? t.username : '',
                savedAt: t ? t.savedAt : null,
                expiresAt: t ? t.expiresAt : null,
                lastError: t ? (t.lastError || '') : '',
                fetchedAt: cache ? cache.fetchedAt : null,
                postCount: cache ? cache.posts.length : 0,
            });
        }

        // PUT /api/instagram/token — builders: connect (checks the token works first)
        if (route === 'instagram/token' && method === 'PUT') {
            if (!isBuilder(me)) return json({ error: 'Full Access role required.' }, 403);
            const b = await request.json();
            let token = String(b.token || '').trim();
            if (!token) return json({ error: 'Paste the access token first.' }, 400);
            let profile;
            try { profile = await igGet('/me?fields=user_id,username', token); }
            catch (e) { return json({ error: 'Instagram didn\'t accept that token: ' + e.message }, 400); }
            let expiresAt = Date.now() + 60 * 86400000;
            // A short-lived token (1 hour) can't be refreshed — try swapping it for a 60-day one when an app secret is set
            if (env.INSTAGRAM_APP_SECRET) {
                try {
                    const ex = await igGet('/access_token?grant_type=ig_exchange_token&client_secret=' + encodeURIComponent(env.INSTAGRAM_APP_SECRET), token);
                    if (ex.access_token) { token = ex.access_token; expiresAt = Date.now() + (ex.expires_in || 5184000) * 1000; }
                } catch (e) { /* already long-lived */ }
            }
            const t = { token, username: profile.username, savedAt: Date.now(), refreshedAt: Date.now(), expiresAt, lastError: '' };
            await env.QD_DATA.put('ig:token', JSON.stringify(t));
            try {
                const cache = await igRefreshCache(t);
                return json({ ok: true, username: profile.username, postCount: cache.posts.length });
            } catch (e) {
                return json({ ok: true, username: profile.username, postCount: 0, warning: 'Connected, but posts could not be loaded yet: ' + e.message });
            }
        }

        // POST /api/instagram/refresh — builders: fetch the latest posts now
        if (route === 'instagram/refresh' && method === 'POST') {
            if (!isBuilder(me)) return json({ error: 'Full Access role required.' }, 403);
            const t = await igToken();
            if (!t) return json({ error: 'Instagram is not connected.' }, 400);
            try { const cache = await igRefreshCache(t); return json({ ok: true, postCount: cache.posts.length }); }
            catch (e) { return json({ error: e.message }, 502); }
        }

        // DELETE /api/instagram/token — builders: disconnect
        if (route === 'instagram/token' && method === 'DELETE') {
            if (!isBuilder(me)) return json({ error: 'Full Access role required.' }, 403);
            await env.QD_DATA.delete('ig:token');
            await env.QD_DATA.delete('ig:cache');
            return json({ ok: true });
        }

        // GET /api/me — who is signed in (used to restore a session)
        if (route === 'me' && method === 'GET') {
            const d = await readData();
            return json({ ...safeUser(me), emailSenders: allowedSenders(d, me) });
        }

        // POST /api/logout
        if (route === 'logout' && method === 'POST') {
            await env.QD_DATA.delete('sess:' + bearerToken());
            return json({ ok: true });
        }

        // ── EMAIL ──────────────────────────────────────────

        // POST /api/email/inbound — Resend calls this when an email arrives at @qurandetectives.co.uk
        if (route === 'email/inbound' && method === 'POST') {
            const raw = await request.text();
            if (!(await verifyResendWebhook(env.RESEND_WEBHOOK_SECRET, request.headers, raw))) {
                return json({ error: 'Invalid signature' }, 401);
            }
            const event = JSON.parse(raw);
            if (event.type !== 'email.received') return json({ ok: true, ignored: true });
            const meta = event.data || {};
            const resendId = meta.email_id || meta.id;
            if (!resendId) return json({ error: 'No email id' }, 400);

            const rules = await readSenderRules();
            const isBlocked = from => (ruleFor(rules, from) || {}).type === 'block';
            if (isBlocked(meta.from)) return json({ ok: true, blocked: true });

            const list = await readInbox();
            if (list.some(m => m.resendId === resendId)) return json({ ok: true, duplicate: true }); // Resend retried

            // The webhook only has the basics — fetch the full message
            let full = {};
            try {
                const r = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(resendId)}`, {
                    headers: { 'Authorization': `Bearer ${env.RESEND_API_KEY}` },
                });
                if (r.ok) full = await r.json();
                else console.error('Could not fetch received email', r.status, await r.text());
            } catch (e) { console.error('Could not fetch received email', e.message); }

            const hdrs = full.headers || {};
            const headerVal = name => {
                if (Array.isArray(hdrs)) { const h = hdrs.find(x => (x.name || '').toLowerCase() === name); return h ? h.value : ''; }
                const k = Object.keys(hdrs).find(x => x.toLowerCase() === name); return k ? hdrs[k] : '';
            };
            const text = String(full.text || '');
            const html = String(full.html || '');
            const snippetSrc = text || html.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ');
            const id = 'm' + Date.now() + Math.random().toString(36).slice(2, 6);
            const msg = {
                id, resendId,
                date: full.created_at || meta.created_at || new Date().toISOString(),
                from: String(full.from || meta.from || ''),
                to: addrList(full.to || meta.to),
                cc: addrList(full.cc || meta.cc),
                replyTo: addrList(full.reply_to)[0] || '',
                subject: String(full.subject || meta.subject || '(no subject)').slice(0, 300),
                snippet: snippetSrc.replace(/\s+/g, ' ').trim().slice(0, 160),
                messageId: String(headerVal('message-id') || full.message_id || meta.message_id || ''),
                attachments: (full.attachments || meta.attachments || []).map(a => a.filename || 'attachment'),
                readBy: [],
            };
            if (isBlocked(msg.from)) return json({ ok: true, blocked: true });
            await env.QD_DATA.put('inbox:msg:' + id, JSON.stringify({ text: text.slice(0, 200000), html: html.slice(0, 500000) }));
            list.unshift(msg);
            // Full? Drop the oldest spam first, so spam never pushes out real emails
            const removed = [];
            while (list.length > INBOX_MAX) {
                const oldestSpam = list.findLastIndex(m => ruleFor(rules, m.from));
                removed.push(...list.splice(oldestSpam > -1 ? oldestSpam : list.length - 1, 1));
            }
            await writeInbox(list);
            await Promise.all(removed.map(m => env.QD_DATA.delete('inbox:msg:' + m.id)));
            return json({ ok: true });
        }

        // GET /api/email/inbox — messages sent to the addresses this person has access to
        // (?folder=spam gives the ones from spam / blocked senders instead)
        if (route === 'email/inbox' && method === 'GET') {
            const d = await readData();
            const rules = await readSenderRules();
            const wantSpam = url.searchParams.get('folder') === 'spam';
            const list = (await readInbox()).filter(m => canSeeMessage(d, me, m) && !!ruleFor(rules, m.from) === wantSpam);
            return json(list.map(m => ({ ...m, read: (m.readBy || []).includes(me.id), readBy: undefined })));
        }

        // POST /api/email/inbox/delete — delete several emails at once: { ids: [...] }
        if (route === 'email/inbox/delete' && method === 'POST') {
            const b = await request.json();
            const ids = new Set((Array.isArray(b.ids) ? b.ids : []).map(String));
            const d = await readData();
            const list = await readInbox();
            const gone = list.filter(m => ids.has(m.id) && canSeeMessage(d, me, m));
            if (!gone.length) return json({ error: 'Not found' }, 404);
            await writeInbox(list.filter(m => !gone.includes(m)));
            await Promise.all(gone.map(m => env.QD_DATA.delete('inbox:msg:' + m.id)));
            return json({ ok: true, deleted: gone.map(m => m.id) });
        }

        // GET /api/email/rules — senders marked as spam or blocked
        if (route === 'email/rules' && method === 'GET') {
            if (!hasEmailAccess(await readData(), me)) return json({ error: 'You don\'t have an email inbox.' }, 403);
            return json(await readSenderRules());
        }

        // POST /api/email/rules — { addresses: [...], type: 'spam' | 'block' | 'allow' }  (allow = take off the list)
        if (route === 'email/rules' && method === 'POST') {
            if (!hasEmailAccess(await readData(), me)) return json({ error: 'You don\'t have an email inbox.' }, 403);
            const b = await request.json();
            if (!['spam', 'block', 'allow'].includes(b.type)) return json({ error: 'Choose spam, block or allow.' }, 400);
            const addresses = [...new Set((Array.isArray(b.addresses) ? b.addresses : []).map(bareAddress))];
            if (!addresses.length) return json({ error: 'Please enter an email address.' }, 400);
            const rules = (await readSenderRules()).filter(r => !addresses.includes(r.address));
            if (b.type !== 'allow') {
                const bad = addresses.find(a => !EMAIL_RE.test(a));
                if (bad !== undefined) return json({ error: 'This email address doesn\'t look right: ' + bad }, 400);
                // Our own alerts (Contact Us, new orders) come from these addresses
                const own = addresses.find(a => a.endsWith('@' + EMAIL_DOMAIN));
                if (own) return json({ error: `${own} is one of your own addresses, so it can't be marked as spam or blocked.` }, 400);
                const at = new Date().toISOString();
                rules.unshift(...addresses.map(address => ({ address, type: b.type, byName: me.name, at })));
            }
            await env.QD_DATA.put('inbox:rules', JSON.stringify(rules));
            return json(rules);
        }

        // GET / DELETE /api/email/inbox/:id
        if (route.startsWith('email/inbox/') && (method === 'GET' || method === 'DELETE')) {
            const id = route.slice('email/inbox/'.length);
            const d = await readData();
            const list = await readInbox();
            const m = list.find(x => x.id === id);
            if (!m || !canSeeMessage(d, me, m)) return json({ error: 'Not found' }, 404);
            if (method === 'DELETE') {
                await writeInbox(list.filter(x => x.id !== id));
                await env.QD_DATA.delete('inbox:msg:' + id);
                return json({ ok: true });
            }
            if (!(m.readBy || []).includes(me.id)) {
                m.readBy = [...(m.readBy || []), me.id];
                await writeInbox(list);
            }
            const body = JSON.parse((await env.QD_DATA.get('inbox:msg:' + id)) || '{}');
            return json({ ...m, read: true, readBy: undefined, text: body.text || '', html: body.html || '' });
        }

        // POST /api/email/preview — what an email will look like (signature, no-reply note)
        if (route === 'email/preview' && method === 'POST') {
            const b = await request.json();
            const d = await readData();
            const sender = allowedSenders(d, me).find(s => s.address.toLowerCase() === String(b.from || '').toLowerCase());
            if (!sender) return json({ html: '' });
            const built = buildEmail(String(b.body || ''), {
                signature: userSignature(d, me, sender.noReply ? contactAddress(d) : sender.address),
                noReplyContact: sender.noReply ? contactAddress(d) : '',
            });
            return json({ html: built.html });
        }

        // GET /api/email/senders — addresses the signed-in person can send from
        if (route === 'email/senders' && method === 'GET') {
            return json(allowedSenders(await readData(), me));
        }

        // POST /api/email/send
        if (route === 'email/send' && method === 'POST') {
            const b = await request.json();
            const d = await readData();
            const from = String(b.from || '').toLowerCase();
            const sender = allowedSenders(d, me).find(s => s.address.toLowerCase() === from);
            if (!sender) return json({ error: "You don't have permission to send from that address." }, 403);

            const to = String(b.to || '').split(/[,;\s]+/).map(s => s.trim()).filter(Boolean);
            if (!to.length) return json({ error: 'Add at least one recipient.' }, 400);
            if (to.length > 20) return json({ error: 'Maximum 20 recipients per email.' }, 400);
            const bad = to.find(a => !EMAIL_RE.test(a));
            if (bad) return json({ error: 'This email address doesn\'t look right: ' + bad }, 400);

            const subject = String(b.subject || '').trim().slice(0, 200);
            const body    = String(b.body || '').trim().slice(0, 20000);
            if (!subject || !body) return json({ error: 'Please add a subject and a message.' }, 400);

            const replyTo = String(b.replyTo || '').trim();
            if (replyTo && !EMAIL_RE.test(replyTo)) return json({ error: 'The reply-to address doesn\'t look right.' }, 400);

            const built = buildEmail(body, {
                signature: userSignature(d, me, sender.noReply ? contactAddress(d) : sender.address),
                noReplyContact: sender.noReply ? contactAddress(d) : '',
            });
            const msg = {
                from: `${sender.name ? sender.name.replace(/[<>"]/g, '') + ' ' : ''}<${sender.address}>`,
                to, subject, text: built.text, html: built.html,
            };
            if (replyTo) msg.reply_to = replyTo;
            // Replying to an inbox email? Keep it in the same conversation thread for the customer
            const inReplyTo = String(b.inReplyTo || '').trim();
            if (/^<[^<>\s]+>$/.test(inReplyTo)) msg.headers = { 'In-Reply-To': inReplyTo, 'References': inReplyTo };

            let result;
            try { result = await sendEmail(env, msg); }
            catch (e) { return json({ error: e.message }, 502); }

            const cfg = emailCfg(d);
            const sentId = 'e' + Date.now() + Math.random().toString(36).slice(2, 5);
            // Keep the full email exactly as it was sent (with sign-off and signature)
            await env.QD_DATA.put('sent:html:' + sentId, built.html);
            cfg.sent.unshift({
                id: sentId, resendId: result.id || '', date: new Date().toISOString(),
                from: sender.address, to, subject, body: body.slice(0, 2000),
                byId: me.id, byName: me.name,
            });
            const dropped = cfg.sent.slice(300);
            cfg.sent = cfg.sent.slice(0, 300);
            await Promise.all(dropped.map(e => env.QD_DATA.delete('sent:html:' + e.id)));

            // Replying to a Contact Us message? Mark it as replied.
            if (b.contactId) {
                const c = (d.contacts || []).find(x => x.id === b.contactId);
                if (c && c.status !== 'resolved') c.status = 'replied';
            }
            await writeData(d);
            return json({ ok: true, id: result.id });
        }

        // GET /api/email/sent — builders see everything, everyone else sees their own
        if (route === 'email/sent' && method === 'GET') {
            const cfg = emailCfg(await readData());
            return json(isBuilder(me) ? cfg.sent : cfg.sent.filter(e => e.byId === me.id));
        }

        // GET /api/email/sent/:id — the full email as the recipient saw it
        if (route.startsWith('email/sent/') && method === 'GET') {
            const id = route.slice('email/sent/'.length);
            const d = await readData();
            const e = emailCfg(d).sent.find(x => x.id === id);
            if (!e || (!isBuilder(me) && e.byId !== me.id)) return json({ error: 'Not found' }, 404);
            let html = await env.QD_DATA.get('sent:html:' + id);
            if (!html) {
                // Sent before full copies were kept — rebuild it from what was saved
                const sender = emailCfg(d).senders.find(s => s.address === e.from) || { address: e.from };
                const author = (d.users || []).find(u => u.id === e.byId) || { name: e.byName || '' };
                html = buildEmail(e.body || '', {
                    signature: userSignature(d, author, sender.noReply ? contactAddress(d) : sender.address),
                    noReplyContact: sender.noReply ? contactAddress(d) : '',
                }).html;
            }
            return json({ ...e, html });
        }

        // GET /api/email/config — builder only
        if (route === 'email/config' && method === 'GET') {
            if (!isBuilder(me)) return json({ error: 'Full Access role required.' }, 403);
            const cfg = emailCfg(await readData());
            return json({ senders: cfg.senders, permissions: cfg.permissions, notifyTo: cfg.notifyTo, signOff: cfg.signOff, domain: EMAIL_DOMAIN });
        }

        // PUT /api/email/config — builder only: sender addresses + who can use them
        if (route === 'email/config' && method === 'PUT') {
            if (!isBuilder(me)) return json({ error: 'Full Access role required.' }, 403);
            const b = await request.json();
            const d = await readData();
            const cfg = emailCfg(d);

            const seen = new Set();
            const senders = [];
            for (const s of (b.senders || [])) {
                const address = String(s.address || '').trim().toLowerCase();
                if (!address) continue;
                if (!EMAIL_RE.test(address) || !address.endsWith('@' + EMAIL_DOMAIN)) {
                    return json({ error: `"${address}" must be an address ending in @${EMAIL_DOMAIN}` }, 400);
                }
                if (seen.has(address)) continue;
                seen.add(address);
                senders.push({ address, name: String(s.name || '').trim().slice(0, 80), noReply: !!s.noReply });
            }
            const userIds = new Set((d.users || []).map(u => u.id));
            const permissions = {};
            for (const [uid, list] of Object.entries(b.permissions || {})) {
                if (!userIds.has(uid)) continue;
                permissions[uid] = (list || []).map(a => String(a).toLowerCase()).filter(a => seen.has(a));
            }
            const notifyTo = String(b.notifyTo || '').trim();
            if (notifyTo && !EMAIL_RE.test(notifyTo)) return json({ error: 'The alert address doesn\'t look right.' }, 400);

            cfg.senders = senders;
            cfg.permissions = permissions;
            cfg.notifyTo = notifyTo;
            if (typeof b.signOff === 'string') cfg.signOff = b.signOff.trim().slice(0, 60);
            await writeData(d);
            return json({ ok: true });
        }
        // GET /api/health
        if (route === 'health' && method === 'GET') return json({ ok: true, env: env.SITE_ENV || 'production', cardPayments: paymentsReady(), courierTracking: autoTracking() });

        // GET /api/shop/tracking-test?number=... — staging only: shows what 17TRACK returns for a
        // tracking number and which courier stages we'd show, without touching any order
        if (route === 'shop/tracking-test' && method === 'GET') {
            if (!isStaging) return json({ error: 'Not found' }, 404);
            if (!autoTracking()) return json({ error: 'TRACK17_API_KEY is not set on this site.' }, 400);
            const number = cleanStr(url.searchParams.get('number'), 40).toUpperCase();
            if (!number) return json({ error: 'Add ?number=' }, 400);
            const item = track17Item(number, url.searchParams.get('carrier'));
            let registered;
            try { registered = await track17(env, '/register', [item]); } catch (e) { registered = { error: e.message }; }
            const data = await track17(env, '/gettrackinfo', [item]);
            const acc = data.accepted && data.accepted[0];
            const info = acc && acc.track_info;
            const events = info ? ((info.tracking && info.tracking.providers) || []).flatMap(p => (p.events || []).map(e => ({ ...e, provider: p.provider && p.provider.name }))) : [];
            return json({
                number, carrier: acc && acc.carrier, registered, rejected: data.rejected,
                latest: info && info.latest_status,
                stageNow: info ? stageFrom17((info.latest_status || {}).status, (info.latest_status || {}).sub_status, events[0] && events[0].description) : '',
                events: events.map(e => ({ time: e.time_utc || e.time_iso, stage17: e.stage, sub: e.sub_status, text: e.description, location: e.location, provider: e.provider })),
            });
        }

        // GET /api/settings
        if (route === 'settings' && method === 'GET') return json((await readData()).settings || {});
        // PUT /api/settings
        if (route === 'settings' && method === 'PUT') {
            const d = await readData();
            d.settings = { ...(d.settings || {}), ...await request.json() };
            await writeData(d);
            return json(d.settings);
        }

        // POST /api/google-login
        if (route === 'google-login' && method === 'POST') {
            const { idToken } = await request.json();
            if (!idToken) return json({ error: 'Missing id_token' }, 400);

            const verifyRes = await fetch(
                `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
            );
            const tokenData = await verifyRes.json();
            if (!verifyRes.ok || tokenData.error || tokenData.error_description) {
                return json({ error: 'Invalid or expired Google token' }, 401);
            }
            if (tokenData.email_verified !== 'true' && tokenData.email_verified !== true) {
                return json({ error: 'Google account email not verified' }, 401);
            }

            const d = await readData();
            const clientId = d.settings?.googleClientId;
            if (clientId && tokenData.aud !== clientId) {
                return json({ error: 'Token audience mismatch' }, 401);
            }

            const email = (tokenData.email || '').toLowerCase();
            const user = d.users.find(u => u.googleEmail && u.googleEmail.toLowerCase() === email);
            if (!user) {
                return json({ error: 'No account linked to this Google address. Ask your admin to add it in Team settings.' }, 403);
            }
            const token = await createSession(user.id);
            return json({ user: { ...safeUser(user), token, emailSenders: allowedSenders(d, user) } });
        }

        // POST /api/login - validates credentials server-side, returns user without password
        if (route === 'login' && method === 'POST') {
            const body = await request.json();
            if (!body.username || !body.password) return json({ error: 'Missing credentials' }, 400);
            const d = await readData();
            const user = d.users.find(u => u.username === body.username && u.password === body.password);
            if (!user) return json({ error: 'Invalid credentials' }, 401);
            const token = await createSession(user.id);
            return json({ ...safeUser(user), token, emailSenders: allowedSenders(d, user) });
        }

        // ── SHOP (public) ──────────────────────────────────

        // GET /api/shop — products, shipping options and whether card payment is switched on
        if (route === 'shop' && method === 'GET') {
            const shop = await readShop();
            const offer = currentOffer(shop);
            return json({
                offer: offer ? { productId: offer.productId, title: offer.title, text: offer.text || '', tiers: offer.tiers, endDate: offer.endDate || '' } : null,
                products: shop.products.filter(p => p.active !== false).map(p => ({ id: p.id, name: p.name, price: money(p.price), image: p.image || '', description: p.description || '' })),
                countries: shop.countries.filter(c => c.active !== false && (c.messageOnly || shop.shipping.some(r => r.country === c.id && r.active !== false)))
                    .map(c => ({ id: c.id, name: c.name, note: c.note || '', messageOnly: !!c.messageOnly, message: c.messageOnly ? (c.message || '') : '' })),
                shipping: shop.shipping.filter(r => r.active !== false).map(r => ({
                    id: r.id, country: r.country, type: r.type, name: r.name, description: r.description || '',
                    first: money(r.first), extra: money(r.extra), ask: r.ask || '', askRequired: !!r.askRequired,
                    mapUrl: r.mapUrl || '', mapLabel: r.mapLabel || '' })),
                texts: shop.texts,
                currency: SHOP_CURRENCY,
                paymentsReady: paymentsReady(),
                staging: isStaging,
                simulate: isStaging && !paymentsReady(),
                fallbackUrl: SHOP_FALLBACK,
            });
        }

        // POST /api/shop/checkout — saves the order and starts a SumUp checkout for it
        if (route === 'shop/checkout' && method === 'POST') {
            const b = await request.json().catch(() => ({}));
            const adminUser = await requestAdmin();
            if (!paymentsReady() && !isStaging && !adminUser) return json({ error: 'Card payment is not switched on yet. Please use our SumUp shop for now.', fallbackUrl: SHOP_FALLBACK }, 503);
            const shop = await readShop();
            let priced;
            try { priced = priceBasket(shop, b.items, b.region, b.country); } catch (e) { return json({ error: e.message }, 400); }
            const c = b.customer || {}, a = b.address || {};
            const customer = { name: cleanStr(c.name, 100), email: cleanStr(c.email, 200).toLowerCase(), phone: cleanStr(c.phone, 40), note: cleanStr(c.note, 500) };
            if (!customer.name) return json({ error: 'Please enter your name.' }, 400);
            if (!EMAIL_RE.test(customer.email)) return json({ error: 'Please enter a valid email address.' }, 400);
            const shipType = priced.region.type || 'delivery';
            const collection = shipType === 'collection';
            const address = shipType === 'delivery' ? {
                line1: cleanStr(a.line1, 120), line2: cleanStr(a.line2, 120), city: cleanStr(a.city, 80),
                county: cleanStr(a.county, 80), postcode: cleanStr(a.postcode, 20), country: priced.country.name,
            } : { country: priced.country.name };
            if (shipType === 'delivery' && (!address.line1 || !address.city || !address.postcode)) return json({ error: 'Please fill in your delivery address (first line, town/city and postcode).' }, 400);
            const shippingInfo = priced.region.ask ? cleanStr(b.shippingInfo, 500) : '';
            if (priced.region.ask && priced.region.askRequired && !shippingInfo) return json({ error: 'Please fill in: ' + priced.region.ask }, 400);
            const now = new Date().toISOString();
            let id = newOrderId();
            while (await env.QD_DATA.get('order:' + id)) id = newOrderId();
            const o = {
                id, key: newKey(), createdAt: now, status: 'awaiting_payment', currency: SHOP_CURRENCY,
                items: priced.lines, subtotal: priced.subtotal, shipping: priced.shipping, total: priced.total,
                region: priced.region.id, regionName: priced.region.name, collection, shipType,
                country: priced.country.id, shippingInfo, shippingInfoLabel: priced.region.ask || '',
                customer, address, tracking: null, staffNotes: '', test: isStaging,
                payment: { attempts: 0 },
                history: [{ at: now, status: 'awaiting_payment', message: 'Order placed', public: false }],
            };
            await saveOrder(o);
            if (!paymentsReady()) return json({ orderId: o.id, key: o.key, total: o.total, simulate: true });
            try {
                const checkoutId = await startPayment(o);
                return json({ orderId: o.id, key: o.key, total: o.total, checkoutId, simulate: !!adminUser });
            } catch (e) {
                return json({ error: 'We could not start the card payment: ' + e.message, orderId: o.id, fallbackUrl: SHOP_FALLBACK }, 502);
            }
        }

        // POST /api/shop/pay — a new card attempt for an unpaid order
        if (route === 'shop/pay' && method === 'POST') {
            const b = await request.json().catch(() => ({}));
            const o = await readOrder(b.orderId);
            if (!o || !safeEqual(o.key, b.key)) return json({ error: 'Order not found.' }, 404);
            if (o.status !== 'awaiting_payment') return json({ error: 'This order has already been paid.', order: publicOrder(o) }, 409);
            if (!paymentsReady()) return json({ error: 'Card payment is not switched on yet.' }, 503);
            await settleOrder(o);
            if (o.status !== 'awaiting_payment') return json({ paid: true, order: publicOrder(o) });
            const wl = (await readShop()).wallets;
            const googlePay = wl.googlePayMerchantId ? { merchantId: wl.googlePayMerchantId, merchantName: wl.googlePayMerchantName || "Qur'an Detectives" } : null;
            return json({ checkoutId: await startPayment(o), total: o.total, googlePay });
        }

        // POST /api/shop/confirm — called after the card widget finishes; checks with SumUp
        if (route === 'shop/confirm' && method === 'POST') {
            const b = await request.json().catch(() => ({}));
            let o = await readOrder(b.orderId);
            if (!o || !safeEqual(o.key, b.key)) return json({ error: 'Order not found.' }, 404);
            try { o = await settleOrder(o); } catch (e) { return json({ error: 'Could not check the payment: ' + e.message }, 502); }
            return json({ paid: o.status !== 'awaiting_payment', sumupStatus: o.payment && o.payment.sumupStatus, order: publicOrder(o) });
        }

        // POST /api/shop/simulate-pay — staging only, before SumUp keys are added: pretend the card was paid
        if (route === 'shop/simulate-pay' && method === 'POST') {
            // Allowed for signed-in admins (live or staging), and for anyone on staging before SumUp is connected
            const adminUser = await requestAdmin();
            if (!adminUser && !(isStaging && !paymentsReady())) return json({ error: 'Only admins can make test payments.' }, 403);
            const b = await request.json().catch(() => ({}));
            let o = await readOrder(b.orderId);
            if (!o || !safeEqual(o.key, b.key)) return json({ error: 'Order not found.' }, 404);
            o.test = true;
            o = await markPaid(o, { simulated: true, simulatedBy: adminUser ? adminUser.name : 'staging visitor' });
            return json({ paid: true, order: publicOrder(o) });
        }

        // POST /api/shop/sumup-webhook — SumUp says a checkout changed; we re-check it ourselves
        if (route === 'shop/sumup-webhook' && method === 'POST') {
            const b = await request.json().catch(() => ({}));
            if (b.event_type === 'CHECKOUT_STATUS_CHANGED' && b.id) {
                const orderId = await env.QD_DATA.get('sumupchk:' + String(b.id).slice(0, 80));
                const o = orderId && await readOrder(orderId);
                if (o && o.payment && o.payment.checkoutId === b.id) {
                    try { await settleOrder(o); } catch (e) { console.error('Webhook check failed:', e.message); return new Response('retry', { status: 500 }); }
                }
            }
            return new Response(null, { status: 204 });
        }

        // POST /api/shop/track — customer looks up an order by number + email (or the key from their email link)
        if (route === 'shop/track' && method === 'POST') {
            const b = await request.json().catch(() => ({}));
            const id = 'QD-' + cleanStr(b.orderId, 20).toUpperCase().replace(/\s+/g, '').replace(/^QD-?/, '');
            let o = await readOrder(id);
            const ok = o && ((b.key && safeEqual(o.key, b.key)) || (b.email && o.customer.email === cleanStr(b.email, 200).toLowerCase()));
            if (!ok) return json({ error: "We couldn't find an order with that number and email. Please check them and try again." }, 404);
            if (o.status === 'awaiting_payment') { try { o = await settleOrder(o); } catch (e) { /* show what we have */ } }
            if (o.status === 'shipped') { try { await refreshCourierTracking(o, false); } catch (e) { /* show what we have */ } }
            return json({ order: publicOrder(o), key: o.key });
        }

        // ── ORDERS (staff) ─────────────────────────────────

        // GET /api/orders — summary list, newest first
        if (route === 'orders' && method === 'GET') {
            return json({ orders: await readOrderIndex(), statuses: ORDER_STATUSES, courierStages: COURIER_STAGES, autoTracking: autoTracking(), paymentsReady: paymentsReady(), staging: isStaging });
        }

        // GET /api/orders/:id — the full order
        if (route.startsWith('orders/') && method === 'GET') {
            let o = await readOrder(route.slice(7));
            if (!o) return json({ error: 'Order not found.' }, 404);
            if (o.status === 'awaiting_payment' && url.searchParams.get('check') === '1') { try { o = await settleOrder(o); } catch (e) { /* ignore */ } }
            return json({ ...o, trackUrl: trackLink(o), autoTracking: autoTracking() });
        }

        // POST /api/orders/:id/refresh-tracking — get the latest from the courier now
        if (route.startsWith('orders/') && route.endsWith('/refresh-tracking') && method === 'POST') {
            if (!autoTracking()) return json({ error: 'Automatic courier tracking is not set up (TRACK17_API_KEY is missing).' }, 400);
            const o = await readOrder(route.slice(7, -'/refresh-tracking'.length));
            if (!o) return json({ error: 'Order not found.' }, 404);
            if (!o.tracking || !o.tracking.number) return json({ error: 'Add a tracking number first.' }, 400);
            const r = await refreshCourierTracking(o, true);
            return json({ ...r, order: { ...o, trackUrl: trackLink(o), autoTracking: true } });
        }

        // PUT /api/orders/:id — change status, tracking, notes; optionally email the customer
        if (route.startsWith('orders/') && method === 'PUT') {
            const o = await readOrder(route.slice(7));
            if (!o) return json({ error: 'Order not found.' }, 404);
            const b = await request.json().catch(() => ({}));
            const now = new Date().toISOString();
            if (b.tracking !== undefined) {
                const t = b.tracking || {};
                const old = o.tracking || {};
                const number = cleanStr(t.number, 80);
                const sameParcel = old.number === number;
                o.tracking = (number || t.url || (old.events || []).length) ? {
                    ...(sameParcel ? old : { events: (old.events || []).filter(e => e.source !== 'courier') }),
                    carrier: cleanStr(t.carrier, 60), number,
                    url: /^https:\/\//i.test(String(t.url || '')) ? cleanStr(t.url, 400) : '',
                    ...(sameParcel ? {} : { registered: false, checkedAt: '', autoError: '' }),
                } : null;
            }
            if (b.staffNotes !== undefined) o.staffNotes = cleanStr(b.staffNotes, 4000);
            let statusChanged = false;
            if (b.status && b.status !== o.status) {
                if (!ORDER_STATUSES[b.status]) return json({ error: 'Unknown status.' }, 400);
                o.status = b.status; statusChanged = true;
                o.history.push({ at: now, status: o.status, message: cleanStr(b.message, 500), by: me.name });
            }
            let courierEmail = false;
            if (b.courierUpdate && b.courierUpdate.stage) {
                const cu = b.courierUpdate;
                if (!COURIER_STAGES[cu.stage]) return json({ error: 'Unknown courier stage.' }, 400);
                if (!['shipped', 'delivered'].includes(o.status)) return json({ error: 'Mark the order as Shipped first.' }, 400);
                const before = o.status;
                addCourierEvent(o, { at: now, stage: cu.stage, location: cleanStr(cu.location, 120), message: cleanStr(cu.message, 300), source: 'staff', by: me.name });
                if (o.status !== before) statusChanged = true;
                courierEmail = !!cu.notify;
            }
            await saveOrder(o);
            // A new tracking number: start following it with the courier straight away
            if (autoTracking() && o.tracking && o.tracking.number && !o.tracking.registered && ['shipped', 'delivered'].includes(o.status)) {
                try { await refreshCourierTracking(o, true); } catch (e) { /* shown in admin */ }
            }
            let emailed = false;
            if (courierEmail && !statusChanged) {
                try { await sendOrderEmails(o, 'courier', cleanStr(b.courierUpdate.message, 300)); emailed = true; } catch (e) { /* logged */ }
            }
            if (statusChanged && (b.notifyCustomer || courierEmail) && o.status !== 'awaiting_payment') {
                try { await sendOrderEmails(o, 'status', cleanStr(b.message, 500)); emailed = true; } catch (e) { /* logged */ }
            }
            return json({ ...o, trackUrl: trackLink(o), emailed, autoTracking: autoTracking() });
        }

        // DELETE /api/orders/:id — only unpaid (abandoned) orders, and only admins
        if (route.startsWith('orders/') && method === 'DELETE') {
            if (!isAdmin(me)) return json({ error: 'Admin access required.' }, 403);
            const o = await readOrder(route.slice(7));
            if (!o) return json({ error: 'Order not found.' }, 404);
            if (o.status !== 'awaiting_payment') return json({ error: 'Only unpaid orders can be deleted. Cancel it instead.' }, 400);
            await env.QD_DATA.delete('order:' + o.id);
            await env.QD_DATA.put('orders:index', JSON.stringify((await readOrderIndex()).filter(x => x.id !== o.id)));
            return json({ ok: true });
        }

        // GET / PUT /api/shop/config — products, prices and shipping rates
        if (route === 'shop/config' && method === 'GET') return json(await readShop());
        if (route === 'shop/config' && method === 'PUT') {
            if (!isAdmin(me)) return json({ error: 'Admin access required.' }, 403);
            const b = await request.json().catch(() => ({}));
            const slug = v => cleanStr(v, 40).replace(/[^A-Za-z0-9_-]/g, '-');
            const products = (Array.isArray(b.products) ? b.products : []).map(p => ({
                id: slug(p.id || p.name), name: cleanStr(p.name, 120), price: money(p.price), image: cleanStr(p.image, 300),
                description: cleanStr(p.description, 500), sku: cleanStr(p.sku, 40), active: p.active !== false,
            })).filter(p => p.id && p.name && p.price >= 0);
            const countries = (Array.isArray(b.countries) ? b.countries : []).map(c => ({
                id: slug(c.id || c.name).toUpperCase(), name: cleanStr(c.name, 80), note: cleanStr(c.note, 300),
                messageOnly: !!c.messageOnly, message: cleanStr(c.message, 600), active: c.active !== false,
            })).filter(c => c.id && c.name);
            const TYPES = ['delivery', 'pickup', 'collection'];
            const safeUrl = u => /^https:\/\//i.test(String(u || '')) ? cleanStr(u, 400) : '';
            const shipping = (Array.isArray(b.shipping) ? b.shipping : []).map(r => ({
                id: slug(r.id || r.name), country: cleanStr(r.country, 40).toUpperCase(), type: TYPES.includes(r.type) ? r.type : 'delivery',
                name: cleanStr(r.name, 80), description: cleanStr(r.description, 200),
                first: money(r.first || 0), extra: money(r.extra || 0),
                ask: cleanStr(r.ask, 120), askRequired: !!(r.ask && r.askRequired),
                mapUrl: safeUrl(r.mapUrl), mapLabel: cleanStr(r.mapLabel, 60), active: r.active !== false,
            })).filter(r => r.id && r.name && countries.some(c => c.id === r.country));
            for (const c of countries) if (c.messageOnly && !c.message) return json({ error: `Write the message to show for ${c.name}, or untick "Message only".` }, 400);
            const texts = { otherCountry: cleanStr((b.texts || {}).otherCountry, 300) };
            const w = b.wallets || {};
            const appleFile = String(w.appleDomainFile || '').trim();
            if (appleFile.length > 40000 || /[<>]/.test(appleFile)) return json({ error: 'That Apple Pay domain file doesn\'t look right. Paste the whole file exactly as SumUp gave it.' }, 400);
            const gpayId = cleanStr(w.googlePayMerchantId, 60);
            if (gpayId && !/^[A-Za-z0-9_-]+$/.test(gpayId)) return json({ error: 'The Google Pay merchant ID should be letters and numbers only (it starts with BCR2DN…).' }, 400);
            const wallets = { googlePayMerchantId: gpayId, googlePayMerchantName: cleanStr(w.googlePayMerchantName, 80), appleDomainFile: appleFile };
            // Settings pages opened before offers existed don't send one: keep what is saved
            const of = b.offer || (await readShop()).offer;
            const offer = {
                active: !!of.active, productId: slug(of.productId), title: cleanStr(of.title, 80), text: cleanStr(of.text, 300),
                tiers: (Array.isArray(of.tiers) ? of.tiers : []).map(t => ({ qty: Math.floor(Number(t.qty)), price: money(t.price) }))
                    .filter(t => t.qty >= 1 && t.price > 0).sort((x, y) => x.qty - y.qty),
                endDate: /^\d{4}-\d{2}-\d{2}$/.test(of.endDate || '') ? of.endDate : '',
            };
            if (offer.active && (!offer.title || !offer.tiers.length || !products.some(p => p.id === offer.productId))) return json({ error: 'The offer needs a name, a product and at least one price. Or switch it off.' }, 400);
            if (!products.length || !countries.length || !shipping.length) return json({ error: 'You need at least one product, one country and one delivery option.' }, 400);
            const ids = new Set();
            for (const r of shipping) { if (ids.has(r.id)) return json({ error: 'Two delivery options have the same ID: ' + r.id }, 400); ids.add(r.id); }
            await env.QD_DATA.put('shop:config', JSON.stringify({ products, countries, shipping, texts, wallets, offer }));
            return json({ products, countries, shipping, texts, wallets, offer });
        }

        // GET /api/inventory
        if (route === 'inventory' && method === 'GET') return json((await readData()).inventory);
        // PUT /api/inventory
        if (route === 'inventory' && method === 'PUT') {
            if (!isAdmin(me)) return json({ error: 'Admin access required.' }, 403);
            const d = await readData();
            d.inventory = await request.json();
            await writeData(d);
            return json(d.inventory);
        }

        // GET /api/users (never expose passwords)
        if (route === 'users' && method === 'GET') {
            const users = (await readData()).users.map(function(u) { var c = Object.assign({}, u); delete c.password; return c; });
            return json(users);
        }
        // PUT /api/users - preserve passwords since client never holds them
        if (route === 'users' && method === 'PUT') {
            const d = await readData();
            const byId = {};
            d.users.forEach(u => { byId[u.id] = u; });
            let incoming = await request.json();
            if (!Array.isArray(incoming)) return json({ error: 'Bad request' }, 400);
            if (!isAdmin(me)) {
                // Not an admin: only accept changes to your own name/username/password/Google email
                const mine = incoming.find(u => u.id === me.id) || {};
                incoming = d.users.map(u => u.id !== me.id ? u : {
                    ...u,
                    name: mine.name || u.name,
                    username: mine.username || u.username,
                    password: mine.password || '',
                    googleEmail: mine.googleEmail !== undefined ? mine.googleEmail : u.googleEmail,
                });
            } else if (!isBuilder(me)) {
                // Admins can't create or edit Full Access (builder) accounts
                incoming = incoming.map(nu => {
                    const old = byId[nu.id];
                    if (old && old.role === 'builder') return { ...old, password: '' };
                    return nu.role === 'builder' ? { ...nu, role: old ? old.role : 'staff' } : nu;
                });
                d.users.filter(u => u.role === 'builder' && !incoming.find(n => n.id === u.id))
                       .forEach(u => incoming.push({ ...u, password: '' }));
            }
            d.users = incoming.map(nu => ({ ...nu, password: nu.password || (byId[nu.id] && byId[nu.id].password) || '' }));
            await writeData(d);
            const safe = d.users.map(function(u) { var c = Object.assign({}, u); delete c.password; return c; });
            return json(safe);
        }

        // GET /api/contacts
        if (route === 'contacts' && method === 'GET') return json((await readData()).contacts || []);

        // POST /api/contact
        if (route === 'contact' && method === 'POST') {
            const b = await request.json();
            if (!b.name || !b.email || !b.subject || !b.message) return json({ error: 'Missing fields' }, 400);
            const d = await readData();
            if (!d.contacts) d.contacts = [];
            const name    = String(b.name).trim().slice(0, 100);
            const email   = String(b.email).trim().slice(0, 200);
            const subject = String(b.subject).trim().slice(0, 200);
            const message = String(b.message).trim().slice(0, 5000);
            if (!EMAIL_RE.test(email)) return json({ error: 'Please enter a valid email address.' }, 400);
            d.contacts.unshift({ id: 'c' + Date.now(), name, email, subject, message, date: new Date().toISOString(), status: 'received' });
            await writeData(d);

            // Send the emails in the background so the form responds straight away
            const cfg = emailCfg(d);
            const autoSender = cfg.senders.find(x => x.noReply) || cfg.senders[0] || { address: 'contact@' + EMAIL_DOMAIN };
            const from = `Qur'an Detectives <${autoSender.address}>`;
            const contactAddr = contactAddress(d);
            const jobs = [];
            if (cfg.notifyTo) {
                // 1) Alert to the team — press Reply to answer the customer directly
                const alertText = `New Contact Us message\n\nFrom: ${name} <${email}>\nSubject: ${subject}\n\n${message}\n\nReply to this email to answer them, or open the staff dashboard: ${SITE}/admin.html`;
                const alert = buildEmail(alertText);
                jobs.push(sendEmail(env, {
                    from, to: [cfg.notifyTo], reply_to: email,
                    subject: `New message: ${subject}`, text: alert.text, html: alert.html,
                }));
            }
            // 2) Automatic reply to the person (fixed wording — their message is not repeated back)
            const firstName = name.split(/\s+/)[0].slice(0, 40);
            const auto = buildEmail(
                `Assalamu alaikum ${firstName},\n\nThank you for getting in touch with Qur'an Detectives. We've received your message and will get back to you as soon as we can, insha'Allah.`,
                {
                    signature: { signOff: cfg.signOff, name: "The Qur'an Detectives Team", email: contactAddr },
                    noReplyContact: autoSender.noReply ? contactAddr : '',
                });
            jobs.push(sendEmail(env, {
                from, to: [email], subject: "We've received your message",
                ...(autoSender.noReply ? {} : (cfg.notifyTo ? { reply_to: cfg.notifyTo } : {})),
                text: auto.text, html: auto.html,
            }));
            context.waitUntil(Promise.allSettled(jobs).then(rs => rs.forEach(r => {
                if (r.status === 'rejected') console.error('Contact email failed:', r.reason && r.reason.message);
            })));
            return json({ ok: true });
        }

        // PUT /api/contacts/:id
        if (route.startsWith('contacts/') && method === 'PUT') {
            const id = route.slice('contacts/'.length);
            const b = await request.json();
            const d = await readData();
            const contact = (d.contacts || []).find(c => c.id === id);
            if (!contact) return json({ error: 'Not found' }, 404);
            Object.assign(contact, b);
            await writeData(d);
            return json({ ok: true });
        }

        // DELETE /api/contacts/:id
        if (route.startsWith('contacts/') && method === 'DELETE') {
            const id = route.slice('contacts/'.length);
            const d = await readData();
            d.contacts = (d.contacts || []).filter(c => c.id !== id);
            await writeData(d);
            return json({ ok: true });
        }

        // GET /api/interests
        if (route === 'interests' && method === 'GET') return json((await readData()).interests || []);

        // POST /api/interest
        if (route === 'interest' && method === 'POST') {
            const b = await request.json();
            if (!b.parentName || !b.email || !b.childName || !b.childAge) return json({ error: 'Missing fields' }, 400);
            const d = await readData();
            if (!d.interests) d.interests = [];
            d.interests.unshift({ id: 'i' + Date.now(), parentName: b.parentName, email: b.email, phone: b.phone || '', childName: b.childName, childAge: b.childAge, programme: b.programme || '', format: b.format || '', message: b.message || '', date: new Date().toISOString(), status: 'new' });
            await writeData(d);
            return json({ ok: true });
        }

        // PUT /api/interests/:id
        if (route.startsWith('interests/') && method === 'PUT') {
            const id = route.slice('interests/'.length);
            const b = await request.json();
            const d = await readData();
            const item = (d.interests || []).find(i => i.id === id);
            if (!item) return json({ error: 'Not found' }, 404);
            Object.assign(item, b);
            await writeData(d);
            return json({ ok: true });
        }

        // DELETE /api/interests/:id
        if (route.startsWith('interests/') && method === 'DELETE') {
            const id = route.slice('interests/'.length);
            const d = await readData();
            d.interests = (d.interests || []).filter(i => i.id !== id);
            await writeData(d);
            return json({ ok: true });
        }

        // POST /api/member-google-login
        if (route === 'member-google-login' && method === 'POST') {
            const { idToken } = await request.json();
            if (!idToken) return json({ error: 'Missing id_token' }, 400);

            const verifyRes = await fetch(
                `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
            );
            const tokenData = await verifyRes.json();
            if (!verifyRes.ok || tokenData.error) {
                return json({ error: 'Invalid or expired Google token' }, 401);
            }
            if (tokenData.email_verified !== 'true' && tokenData.email_verified !== true) {
                return json({ error: 'Google account email not verified' }, 401);
            }

            const d = await readData();
            const clientId = d.settings?.googleClientId;
            if (clientId && tokenData.aud !== clientId) {
                return json({ error: 'Token audience mismatch' }, 401);
            }

            const email = (tokenData.email || '').toLowerCase();

            // Staff users get automatic member access
            const staffUser = (d.users || []).find(u =>
                u.googleEmail && u.googleEmail.toLowerCase() === email
            );
            if (staffUser) {
                return json({ member: {
                    id: 'staff-' + staffUser.id,
                    name: staffUser.name,
                    email: staffUser.googleEmail,
                    plan: 'Staff',
                    active: true,
                    isStaff: true,
                    memberSince: null,
                    expiryDate: null,
                }});
            }

            // Check members (match by email or googleEmail field)
            const member = (d.members || []).find(m =>
                m.active !== false &&
                ((m.email || '').toLowerCase() === email || (m.googleEmail || '').toLowerCase() === email)
            );
            if (!member) {
                return json({ error: 'No member account found for this Google address. Contact us to get access.' }, 403);
            }
            if (member.expiryDate && new Date(member.expiryDate) < new Date()) {
                return json({ error: 'Your membership has expired. Please contact us to renew.' }, 403);
            }
            const safeMember = Object.assign({}, member); delete safeMember.password;
            return json({ member: safeMember });
        }

        // POST /api/member-login
        if (route === 'member-login' && method === 'POST') {
            const body = await request.json();
            if (!body.login || !body.password) return json({ error: 'Missing credentials' }, 400);
            const d = await readData();
            const login = body.login.toLowerCase().trim();
            const member = (d.members || []).find(m =>
                m.active !== false &&
                m.password === body.password &&
                ((m.email || '').toLowerCase() === login || (m.username || '').toLowerCase() === login)
            );
            if (!member) return json({ error: 'Invalid credentials or account not found' }, 401);
            if (member.expiryDate && new Date(member.expiryDate) < new Date()) {
                return json({ error: 'Your membership has expired. Please contact us to renew.' }, 403);
            }
            const safe = Object.assign({}, member); delete safe.password;
            return json({ member: safe });
        }

        // GET /api/members (never expose passwords)
        if (route === 'members' && method === 'GET') {
            const d = await readData();
            const safe = (d.members || []).map(function(m) { var c = Object.assign({}, m); delete c.password; return c; });
            return json(safe);
        }

        // PUT /api/members — preserve passwords since client never holds them
        if (route === 'members' && method === 'PUT') {
            if (!isAdmin(me)) return json({ error: 'Admin access required.' }, 403);
            const d = await readData();
            const byId = {};
            (d.members || []).forEach(m => { byId[m.id] = m; });
            const incoming = await request.json();
            d.members = incoming.map(nm => ({ ...nm, password: nm.password || (byId[nm.id] && byId[nm.id].password) || '' }));
            await writeData(d);
            const safe = d.members.map(function(m) { var c = Object.assign({}, m); delete c.password; return c; });
            return json(safe);
        }

        // POST /api/reset
        if (route === 'reset' && method === 'POST') {
            if (!isBuilder(me)) return json({ error: 'Full Access role required.' }, 403);
            await writeData(DEFAULT_DATA);
            return json({ ok: true });
        }

        return json({ error: 'Not found' }, 404);
    } catch (err) {
        return json({ error: err.message }, 500);
    }
}
