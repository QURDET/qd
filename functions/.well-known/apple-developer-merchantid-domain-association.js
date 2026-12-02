// Apple Pay domain verification file. Apple fetches this to check the site may show Apple Pay.
// Its contents are pasted in admin (Prices & shipping → Apple Pay & Google Pay), so staging and live can each have their own.
export async function onRequestGet({ env }) {
    let file = '';
    try { const raw = await env.QD_DATA.get('shop:config'); file = raw ? ((JSON.parse(raw).wallets || {}).appleDomainFile || '') : ''; } catch (e) { /* fall through */ }
    if (!file) return new Response('Not found', { status: 404 });
    return new Response(file, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
