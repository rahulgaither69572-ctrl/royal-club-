# Royal Club

A browser-based gaming lobby with 20 card, crash, lottery and arcade games. Everything runs on free test chips: there are no payments and no withdrawals.

The pages are plain HTML, CSS and JavaScript with no build step. The server is Node.js (Express) with PostgreSQL.

## Games

| Category | Games |
|---|---|
| Card tables | 3 Patti, Indian Rummy, Dragon vs Tiger, Andar Bahar |
| Crash and dice | Aviator, Limbo, Dice, Balloon Mania |
| Mines and tower | Mines, Chicken Road, Tower Rush |
| Slots and wheels | Fortune Gems, Wheel Out, Scratch & Win |
| Lotteries | Win Go, K3 Lotre, 5D Lotre, TRX Win Go (simulated blocks) |
| Arcade | Tappy Bird, Aim & Win |

## Run it

You need Node.js 24.7 or newer.

```bash
npm install
npm start
```

Then open http://localhost:3000. `npm run dev` restarts the server when its code changes, and `npm test` runs the API tests.

You do not need to install a database on your own computer. Without `DATABASE_URL` the server uses PGlite, a PostgreSQL that runs inside Node, and saves to `.data/pg`. Stop the server and delete that folder to start again with no accounts. To use a PostgreSQL server, copy `.env.example` to `.env` and set `DATABASE_URL`; the tables are created on the first start.

## Structure

```
index.html               Lobby, game screens and dialogs
style.css                All styles
js/app.js                Wallet, navigation, chip bars, dialogs
js/auth.js               Login, register and wallet sync with the server
js/fairness.js           Seeded RNG, round verification, bet history
js/lobby.js              Game catalogue, artwork, filter and search
js/sound.js              Sound effects (Web Audio)
games/*.js               One file per game or game family
server/index.js          Starts the server
server/app.js            API routes, rate limits and public files
server/db.js             PostgreSQL or PGlite connection
server/schema.sql        Tables: users, sessions, ledger
server/passwords.js      Argon2id password hashing
test/api.test.js         API tests
```

To add a game: add its screen to `index.html`, its class to `games/`, an entry in `GAME_VIEWS` (`js/app.js`) and one in `LOBBY_GAMES` (`js/lobby.js`).

## Rules worth knowing

- **Results** come from SHA-256 of a server seed, client seed, round number and game name. The "Provably fair" dialog reveals the old seed on rotation and checks recent rounds. With no server, both seeds are in the browser.
- **Return to player** is about 97% for Aviator, Balloon Mania, Chicken Road, Tower Rush, Fortune Gems, Wheel Out, Scratch & Win and Aim & Win (on hits); 98% for Mines, 98.5% for Dice, 99% for Limbo.
- **Leaving a game** returns bets on rounds that have not started, and settles rounds in progress. Leaving 3 Patti folds the hand.
- **Rummy** needs all 13 cards in sequences or sets, with one pure and one more sequence. Points are worth ₹2. Dropping costs 20 points before your first pick and 40 after it; leaving mid-hand counts as a drop.
- **3 Patti** opens all cards when the pot reaches 60 boots. On equal hands, whoever asked for the show loses. Bots decide from their own cards and visible play only.

## Accounts

- Passwords are stored as Argon2id hashes. The session cookie is HttpOnly, and only its SHA-256 is stored.
- Logins are limited to 10 tries per account and 50 per address in 15 minutes.
- Every balance change is a row in `ledger`, and the rows of a player add up to their balance.
- Guests play without an account. Their chips stay in the browser.

## Limits

The games still run in the browser, and the server accepts the win and loss amounts the browser sends (`POST /api/wallet/changes`). A player can therefore fake a balance. This is for test chips only and must not be used with real money until the games run on the server.

## Deploy

Run it on a host that keeps a Node.js process running, behind HTTPS, with `NODE_ENV=production`, `DATABASE_URL` and `TRUST_PROXY` set (see `.env.example`). A static host such as the current Vercel setup (`vercel.json`) shows the lobby and guest play, but login and register do not work there.
