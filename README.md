# Swap Spot DE

A web app for Pokémon card players in Delaware to list the cards they have and want, get matched with nearby traders, and trade in person at approved public meetup spots (card shops, police stations, libraries). No payments: card-for-card trades only. Traders review each other after a completed trade.

## Stack

- **Frontend:** React + TypeScript (Vite), hosted on Netlify
- **Backend:** Supabase (auth, Postgres with row-level security, edge functions)
- **Card data and prices:** pokemontcg.io (TCGplayer market prices), with tcgdex.dev as a fallback

## How it works

| Piece | Where |
| --- | --- |
| Accounts and profiles | Supabase Auth, `profiles` table (age flags are private) |
| Card catalog and daily prices | `cards`, `card_prices`, `card_market` view, filled by the `card-search` edge function |
| Haves and wants | `haves`, `wants`; `find_matches()` finds two-way matches |
| Meetup spots | `meetup_spots`; only rows with `partner_status = 'partner'` are visible in the app |
| Trades | `trades`, `trade_items`, `trade_messages`; status changes only through `respond_to_trade`, `check_in_trade`, `confirm_trade_complete`, `cancel_trade` |
| Reviews | `reviews`; allowed only after both traders confirm the trade |

## Run locally

```bash
npm install
npm run dev
```

The Supabase URL and publishable key are in `src/lib/supabase.ts` (safe for the browser; data is protected by row-level security). Override with `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` if needed.

## Approving a meetup spot

Spots start as `prospect`. Once a shop, station or library agrees, set it to `partner` in Supabase:

```sql
update public.meetup_spots set partner_status = 'partner' where name = 'Pokecave Collects';
```
