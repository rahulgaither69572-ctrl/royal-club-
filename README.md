# Royal Club

A browser-based gaming lobby with 22 card, crash, lottery and arcade games. Everything runs on free test chips: there are no payments and no withdrawals.

The pages are plain HTML, CSS and JavaScript with no build step. The server is Node.js (Express) with PostgreSQL.

## Games

| Category | Games |
|---|---|
| Card tables | 3 Patti, Indian Rummy, Dragon vs Tiger, Andar Bahar |
| Crash and dice | Aviator, Crash, Limbo, Dice, Coin Flip, Balloon Mania |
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

Then open http://localhost:3000. `npm run dev` restarts the server when its code changes, and `npm test` runs the tests.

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
server/realtime.js       WebSocket connections and finding a table
server/table.js          Shared by all tables: seats, timers, starting hands, payouts
server/teenPatti.js      3 Patti rules, cards and turns
server/rummy.js          Rummy rules, cards and turns
server/crash.js          Crash rounds, bets and seeds
games/crashRules.js      Crash curve and odds; used by the server and the browser
server/coinFlip.js       Coin Flip bets and results
server/fairness.js       Provably fair seeds and Limbo rounds
games/limboRules.js      Limbo odds; used by the server and the browser
games/rummyHand.js       Judges Rummy hands; used by the server and the browser
js/tableClient.js        Shared by the table screens: connection, joining, countdown
server/bank.js           Moves chips between players and hands
server/sessions.js       Finds the player behind a session cookie
server/db.js             PostgreSQL or PGlite connection
server/schema.sql        Tables: users, sessions, ledger, hands
server/passwords.js      Argon2id password hashing
test/                    API, table, Coin Flip, Limbo and Crash tests
```

To add a game: add its screen to `index.html`, its class to `games/`, an entry in `GAME_VIEWS` (`js/app.js`) and one in `LOBBY_GAMES` (`js/lobby.js`).

## Rules worth knowing

- **Results** come from SHA-256 of a server seed, client seed, round number and game name. This covers every game except 3 Patti, Rummy, Coin Flip, Limbo and Crash. The "Provably fair" dialog reveals the old seed on rotation and checks recent rounds. With no server, both seeds are in the browser.
- **Return to player** is about 97% for Aviator, Balloon Mania, Chicken Road, Tower Rush, Fortune Gems, Wheel Out, Scratch & Win and Aim & Win (on hits); 98% for Mines and Coin Flip, 98.5% for Dice, 99% for Limbo and Crash.
- **Leaving a game** returns bets on rounds that have not started, and settles rounds in progress. Leaving 3 Patti folds the hand, and leaving Rummy drops it.
- **Rummy** needs all 13 cards in sequences or sets, with one pure and one more sequence. Dropping costs 20 points before your first pick and 40 after it; a wrong declare costs 80. See below for the multiplayer rules.
- **3 Patti** opens all cards when the pot reaches 60 boots. On equal hands, whoever asked for the show loses. See below for the multiplayer rules.

## 3 Patti multiplayer

- 2 to 5 logged-in players share a table; there are no bots. A hand starts 5 seconds after the second player sits down. To try it alone, log in with two accounts in two different browsers (or one private window).
- The server shuffles, deals, checks every move and moves the chips. A browser receives only its own cards, and only after "See Cards"; other hands are sent at a show, or to the two players of a side show.
- Side show: with 3 or more players in, a player who has seen their cards can pay a chaal and ask the previous player, if that player has seen theirs too. The answer must come within 12 seconds, otherwise it is declined. Only those two see each other's cards; the lower hand packs, and on equal hands the one who asked packs.
- Joining needs 80 boots, so nobody runs out of chips in the middle of a hand.
- A turn lasts 25 seconds. A player who misses it is packed and loses the seat after the hand. After a lost connection the seat is kept until that player's turn runs out.
- Each hand is a row in `hands`. If the server stops during a hand, all its bets are returned.
- Tables live in the memory of one Node.js process, so run exactly one server.

## Rummy multiplayer

Seats, reconnects, refunds and the one-server limit work as in 3 Patti. The differences:

- 2 to 6 players, two decks, and one wild joker rank per hand. There are no printed jokers. A point is worth ₹1, ₹2, ₹5 or ₹10.
- When a hand starts, 80 points are held from every player. A player who drops or declares wrongly gets the rest back at once, the others at the end. So the winner is always paid.
- A turn lasts 30 seconds. The first missed turn is played automatically (the drawn card is discarded); after two in a row the player is dropped and loses the seat after the hand.
- After a valid declare the server counts everyone's best arrangement, at least 2 points. The winner gets the points of all others.
- Dropping is possible on your turn before you pick. Leaving the table drops the hand at any time.

## Limbo

- Pick a target from 1.01x to 1000x. The server draws a multiplier; at or above the target the bet pays bet x target, otherwise it is lost. A target of t is reached with a chance of 0.99 / t.
- A round is `SHA-256(serverSeed:clientSeed:round:limbo:0)`: the first 13 hex digits divided by 2^52 give n, and the multiplier is 0.99 / (1 - n), rounded down to hundredths, from 1.00 to 1000.00.
- The hashes of the current and the next server seed are always visible on the game page. Changing seeds reveals the old one, and the browser then recomputes the last 20 rounds.

## Crash

- One live round for everyone: 7 seconds to bet, then the multiplier rises until it crashes. A player can place two bets per round, each with its own automatic cash out.
- The server's clock decides a cash out, at the moment the request arrives. An automatic cash out pays exactly its target if the round reaches it, also after a lost connection.
- Leaving the page cancels bets before the start, and cashes them out at the current multiplier afterwards.
- Seeds form a hash chain made in advance: the SHA-256 of a round's seed is the seed of the round before. The crash point comes from `SHA-256(seed:crash)` with the Limbo formula. The browser checks the last 15 rounds. The chain proves that no round is changed after the chain was made; the operator still makes the chain, so for real money have it seeded by an independent party.
- Rounds run only while somebody is on the page. If the server stops during a round, open bets are returned.

## Accounts

- Passwords are stored as Argon2id hashes. The session cookie is HttpOnly, and only its SHA-256 is stored.
- Logins are limited to 10 tries per account and 50 per address in 15 minutes.
- Every balance change is a row in `ledger`, and the rows of a player add up to their balance.
- Guests play without an account. Their chips stay in the browser.

## Limits

All games except 3 Patti, Rummy, Coin Flip, Limbo and Crash still run in the browser, and the server accepts the win and loss amounts the browser sends (`POST /api/wallet/changes`). A player can therefore fake a balance. This is for test chips only and must not be used with real money until the games run on the server.

## Deploy

Run it on a host that keeps a Node.js process running, behind HTTPS, with `NODE_ENV=production`, `DATABASE_URL` and `TRUST_PROXY` set (see `.env.example`). A static host such as the current Vercel setup (`vercel.json`) shows the lobby and guest play, but login, 3 Patti, Rummy, Coin Flip, Limbo and Crash do not work there. A proxy such as nginx must pass on WebSocket upgrades for `/ws/` and the original `Host` header.
