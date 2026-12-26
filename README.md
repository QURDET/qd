# Qur'an Detectives (QD)

Website for **Qur'an Detectives** and its card game **Shia Deal**, with a staff admin panel and a members portal.

## Hosting & deployment

The site is hosted on **Cloudflare Pages**.

- Every push to `main` deploys automatically to the live site, **qurandetectives.co.uk**.
- Every push to `staging` deploys automatically to the test site, **staging.qurandetectives.co.uk**.
- Static pages are served straight from the repo root.
- The API runs as a Cloudflare Pages Function (`functions/api/[[route]].js`).
- Data is stored in Cloudflare KV, bound as `QD_DATA`.

## Pages

| File | Purpose |
|------|---------|
| `index.html` | Qur'an Detectives home page |
| `shiadeal.html` | Shia Deal game page (Buy Now adds to the basket, collection info) |
| `basket.html` | Basket and checkout: delivery region, address, then card payment on the page with SumUp's Payment Widget |
| `track.html` | Customers look up an order (order number + email, or the link in their email) and see its status and tracking |
| `shiadealpage.html` | Redirect to the Shia Deal page |
| `playshiadeal.html` | Play Shia Deal in the browser: vs AI, local pass-and-play, or online multiplayer (room codes, peer-to-peer via PeerJS; the host's browser runs the game) |
| `sdrescources.html` | Shia Deal resources (rules, printables) |
| `contactus.html` | Contact form |
| `members.html` | Members portal (Google / member login) |
| `admin.html` | Staff panel (inventory, contacts, users, members) |
| `sitemaintenance.html` | Site maintenance tools for admins |
| `404.html` | Page-not-found page |

## Assets

- `shop.js` / `shop.css`: the basket (kept in the browser) and the shared look of the basket and tracking pages.
- `offer-banner.js`: the big special offer banner at the top of the home and Shia Deal pages.
- `cards/`: Shia Deal card images. The prefix shows the card type: `action_`, `money_`, `property_`, `rent_`, `wild_`.
- `backface (TO PRINT on Back of ALL cards).pdf`: the print-ready back of every card.
- `Bely Display.ttf`: the site font.
- `.jpg`, `.jpeg` and `.PNG` files in the repo root: logos, banners and product photos.

## API

All routes live under `/api/`. Main endpoints:

- `GET /api/health`
- Shop (public): `GET /api/shop`, `POST /api/shop/checkout`, `/api/shop/pay`, `/api/shop/confirm`, `/api/shop/track`, `/api/shop/sumup-webhook` (SumUp calls this; we always re-check the payment with SumUp), and on staging only `/api/shop/simulate-pay`
- Orders (staff): `GET /api/orders`, `GET` / `PUT` / `DELETE /api/orders/:id`, `GET` / `PUT /api/shop/config` (prices, special offer and shipping)
- `GET` / `PUT /api/inventory`
- `GET` / `PUT /api/users`
- `POST /api/login`
- `POST /api/contact`, then `GET /api/contacts` and `PUT` / `DELETE /api/contacts/:id`
- `POST /api/member-login` and `POST /api/member-google-login`
- `GET` / `PUT /api/members`
- Received emails (staff): `GET /api/email/inbox` (`?folder=spam` for spam), `GET` / `DELETE /api/email/inbox/:id`, `POST /api/email/inbox/delete` (several at once), `GET` / `POST /api/email/rules` (spam and blocked senders)
- `POST /api/reset`

## Local development

`server.js` is an Express server that mirrors the API for local testing. It stores data in a `data.json` file, which is git-ignored.

```bash
npm install
npm start
```

Then open http://localhost:3000.

For local testing, set passwords with the `ADMIN_PASSWORD` and `STAFF_PASSWORD` environment variables.

## Workflow

1. Make changes on the `staging` branch (or a branch merged into `staging`).
2. Cloudflare deploys it to **https://staging.qurandetectives.co.uk** within a minute or two. Check it there.
3. When it looks right, merge `staging` into `main` (a pull request from `staging` to `main`). That publishes it to the live site.

### How staging is kept separate

- In Cloudflare Pages, `staging` is a *preview* branch, so it uses the **Preview** settings, not the Production ones.
- The Preview `QD_DATA` binding points to its own KV namespace (`QD_DATA_STAGING`), so staging never reads or changes live orders, contacts, users or stock. A fresh staging namespace starts with the default data in `functions/api/[[route]].js`.
- The Preview variable `SITE_ENV=staging` puts `[STAGING]` in front of every email subject. `GET /api/health` reports which one you are on.
- `_headers` tells search engines not to index the staging site.
- Secrets (`RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `INSTAGRAM_APP_SECRET`, `SUMUP_API_KEY`, `SUMUP_MERCHANT_CODE`, `TRACK17_API_KEY`) are set separately for Preview. Use a SumUp **sandbox** merchant's key and code for Preview, and the real ones for Production. Without SumUp secrets, staging lets you simulate a payment, and the live basket points people to the SumUp shop instead. Signed-in admins can always place a test order and mark it paid without a card (admin Orders tab → Place a test order); the server checks the admin sign-in, and test orders are tagged TEST and don't change stock. `TRACK17_API_KEY` (a 17TRACK API key) makes courier progress update automatically after an order is shipped; without it, staff add courier updates by hand. Without them staging still works, but email and Instagram features show a "not set up" error.
