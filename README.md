# Royal Club

A browser-based gaming lobby with 24 card, crash, lottery and arcade games. Everything runs on free test chips: there are no payments and no withdrawals.

The pages are plain HTML, CSS and JavaScript with no build step. The server is Node.js with NestJS (TypeScript), Socket.IO and PostgreSQL, and optionally Redis.

## Games

| Category | Games |
|---|---|
| Card tables | 3 Patti, Indian Rummy, Dragon vs Tiger, Andar Bahar |
| Crash and dice | Aviator, Crash, Limbo, Dice, Coin Flip, Balloon Mania |
| Mines and tower | Mines, Sky Builder, Chicken Road, Tower Rush |
| Slots and wheels | Gem Temple, Fortune Gems, Wheel Out, Scratch & Win |
| Lotteries | Win Go, K3 Lotre, 5D Lotre, TRX Win Go |
| Arcade (free, no bets) | Tappy Bird, Aim & Win |

## Run it

You need Node.js 24.7 or newer.

```bash
npm install
npm start
```

Then open http://localhost:3000. `npm start` first compiles `api/src` to `api/dist` and, when `web/` changed, builds the website to `web/out`. The server sends both, so there is one address and one process. To work on the website with live reload, keep `npm start` running, run `npm run dev -w web` and open http://localhost:3001. `npm run dev` restarts the server when its code changes (after a change in `api/src`, run `npm run build`), and `npm test` runs the tests.

You do not need to install a database on your own computer. Without `DATABASE_URL` the server uses PGlite, a PostgreSQL that runs inside Node, and saves to `.data/pg`. Stop the server and delete that folder to start again with no accounts. To use a PostgreSQL server, copy `.env.example` to `.env` and set `DATABASE_URL`; the tables are created on the first start.

## Structure

```
web/                     Website in Next.js and React: lobby, login, daily spin, admin panel
web/app/                 Its pages: /, /admin/ and /play/<game>
web/components/          Parts of the lobby; the admin panel is in admin/
web/components/games/    The 24 games. Stage.tsx shows a picture drawn by Phaser, sceneTools.ts has reels, wheels and confetti for it
web/lib/art.ts           Drawings of Gem Temple and Sky Builder
web/lib/games.ts         Game catalogue and artwork of the lobby
web/lib/room.ts          Connection of a live game; useRoom.ts gives it to a component
web/lib/useBets.ts       Bets of games played alone; useStepGame.ts adds rounds of several steps
web/build.mjs            Builds web/out, only when something in web/ changed
style.css                Styles of the lobby and the game screens
mobile/                  Phone app in React Native (Expo): its own login, lobby, daily spin and profile
mobile/src/Game.tsx      Shows a game page of the website inside the app
js/sound.js              Sound effects (Web Audio)
api/src/main.ts          Starts the server
api/src/server.ts        Puts the NestJS modules together, headers and public files
api/src/domain.ts        The only door from the API to server/ and games/, with types
api/src/auth/            Register, login, password reset
api/src/games/           Games played by request, and their seeds
api/src/rewards/         Daily spin and free chips
api/src/admin/           Admin API: accounts, players, history, reports, games, log
api/src/realtime/        Socket.IO connections
api/src/common/          Shared parts, errors, and login limits (Redis or memory)
server/realtime.js       Who is connected to which game, and finding a table
server/table.js          Shared by all tables: seats, timers, starting hands, payouts
server/teenPatti.js      3 Patti rules, cards and turns
server/rummy.js          Rummy rules, cards and turns
server/liveRounds.js     Shared by the live rounds: clock, seeds, payments, what players see
server/crash.js          Crash and Aviator bets and cash outs
games/crashRules.js      Curve and odds of both; used by the server and the browser
server/sideBets.js       Bets on sides: Dragon vs Tiger and the lotteries
games/lotteryRules.js    Results and prizes of the four lotteries; used by the server and the browser
games/dragonTigerRules.js  Its cards and prizes; used by the server and the browser
games/instantRules.js    Rules of Andar Bahar, Fortune Gems, Wheel Out and Scratch & Win; used by the server and the browser
server/coinFlip.js       Coin Flip bets and results
server/fairness.js       Provably fair seeds of Limbo, Gem Temple and Sky Builder
games/limboRules.js      Limbo odds; used by the server and the browser
games/gemTempleRules.js  Gem Temple symbols, odds and prizes; used by the server and the browser
server/skyBuilder.js     Sky Builder rounds and player lists
games/skyBuilderRules.js Sky Builder floors, chances and prizes; used by the server and the browser
server/stepGames.js      Rounds of Mines, Chicken Road, Tower Rush and Balloon Mania
games/stepRules.js       Rules of those four and Dice; used by the server and the browser
server/rewards.js        Daily spin and free chips
games/rewardRules.js     Prizes of the daily wheel and the limit of free chips; used by the server
server/settings.js       Open or closed, and the largest bet, for each game
games/rummyHand.js       Judges Rummy hands; used by the server and the browser
server/reports.js        Reports and CSV files for admins
server/totp.js           Codes of authenticator apps
server/qr.js             Draws the QR code for connecting one
server/http.js           Checks and errors of requests
server/bank.js           Moves chips between players and hands
server/sessions.js       Finds the player behind a session cookie
server/db.js             PostgreSQL or PGlite connection
server/schema.sql        Tables: users, sessions, ledger, hands, seeds, admins
server/passwords.js      Argon2id password hashing
test/                    API, admin, table, Coin Flip, Limbo, Gem Temple, Sky Builder and Crash tests
```

To add a game: add a page in `web/app/play/`, its screen in `web/components/games/`, and an entry in `GAMES` and `GROUPS` (`web/lib/games.ts`).

## Mobile app

`mobile/` has its own packages and is not part of `npm install` in the main folder. To try it on a phone:

1. Start the server with `npm start` in the main folder.
2. In a second terminal: `cd mobile`, `npm install`, `npm start`.
3. Install Expo Go on the phone, connect it to the same Wi-Fi as the computer, and scan the QR code. Windows may ask to allow Node.js on private networks; both port 3000 and port 8081 are needed.

The app finds the server on the computer that Expo runs on. A published app needs `EXPO_PUBLIC_SERVER=https://<your domain>` when it is built, and your own ids in place of `com.example.royalclub` in `mobile/app.json`. Games run in a WebView with the app's login cookie, so a change to a game needs no new app. `npm run check` in `mobile/` checks types and package versions.

## Rules worth knowing

- **Results** of every game with bets, and every balance, come from the server. Most games have a "Provably fair" link on their screen with which the player's browser recomputes finished rounds; 3 Patti, Rummy, Coin Flip and the daily spin do not.
- **Return to player** is about 97% for Aviator, Balloon Mania, Chicken Road, Tower Rush, Sky Builder, Gem Temple, Fortune Gems, Wheel Out and Scratch & Win; 98% for Mines and Coin Flip, 98.5% for Dice, 99% for Limbo and Crash.
- **Daily spin:** one a day, from 00:00 UTC. The wheel has six equal slices: ₹0 three times, ₹20 twice, ₹30 once. The slices in `games/rewardRules.js` are both what is drawn and what is played, so the wheel never shows a prize that cannot be won.
- **Free chips:** up to ₹10,000 a day under "Add chips". Remove this before real money is used.
- **Tappy Bird and Aim & Win** depend on the player's hand and run in the browser, so they have scores only and never touch chips.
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

## Gem Temple

- A 3x3 slot with 5 lines, a special reel that multiplies line wins by 1x to 15x, and a wheel that pays 3x to 1000x the bet. The largest win is 15,000x.
- Extra bet costs 50% more per spin, removes 1x from the special reel and brings the wheel more often. The return is 97% with and without it.
- A spin uses `SHA-256(serverSeed:clientSeed:round:gem-temple:i)` for i = 0, 1, 2: four numbers from each hash, first the nine cells, then the special reel, then the wheel. It shares seeds and round numbers with Limbo.
- The name and artwork are our own; keep other studios' names and logos out unless the client has a licence for them.

## Sky Builder

- Every floor either stands and raises the multiplier, or ends the round. The chance to stand is 1 / (average factor of that floor), so the return is 97% whenever the player stops. The page shows the chance of the next floor.
- Golden and triple floors are rare; every 8th floor is a gift floor. "2X Chance" doubles the share of special floors and lowers the chance to stand to match. A bought bonus costs 10 bets and starts at 3x to 70x.
- A round is stored after every floor. It survives a lost connection, leaving the page and a server restart, and a player has one at a time.
- Floor i uses `SHA-256(serverSeed:clientSeed:round:sky-builder:i)`. Seeds cannot be changed during a round, because the revealed seed would show the next floors.
- The player lists show real rounds with shortened names.

## Mines, Chicken Road, Tower Rush, Balloon Mania and Dice

- The server decides them with the player's seeds: number i of a round is `SHA-256(serverSeed:clientSeed:round:game:i)`, its first 13 hex digits divided by 2^52.
- What is hidden (mines, cars, bombs, the bursting point) never leaves the server before the round is over, and is not stored before that either.
- Rounds are saved after every step, like in Sky Builder. A round ends by itself at 10,000x.

## Andar Bahar, Fortune Gems, Wheel Out and Scratch & Win

- Decided on the server with the player's seeds, with the same numbers as in the section above.
- The joker of Andar Bahar is the first number of the player's next round, so it can be shown before the bet. If another round is played or the seeds are changed in between, the joker changes and the server refuses the bet for the old one.
- A scratch ticket is settled when it is bought; scratching only uncovers it.

## Aviator and Dragon vs Tiger

- Live rounds for everyone on the page, with seeds in a chain as described under Crash. Each game has its own chain (`crash_chains`).
- Aviator is played like Crash with 5 seconds to bet, a faster curve, 97% return and at most 100x.
- Dragon vs Tiger: 12 seconds to bet, at most ₹5,000 per player and round. Dragon and Tiger pay 2x and return 96.2%; a tie pays 9x and returns 69.2%, as before. The totals show only bets of real players.

## Win Go, K3, 5D and TRX Win Go

- Live rounds like Dragon vs Tiger. Win Go has four rooms (30 seconds, 1, 3 and 5 minutes), the others last a minute. Bets close 5 seconds before the end, when the result is shown. At most ₹5,000 per player and round.
- Rounds run only while somebody is in the room, so the first player always gets a full betting time.
- Big, Small, Odd and Even pay 1.9x at a chance of 50%, a return of 95%. The other bets return 90% to 96%.
- In TRX Win Go the number is the last digit in the hash of the round. It has no connection to the Tron blockchain.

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
- Guests have no chips. Without an account only the two free games can be played.

## Admin panel

- Open `/admin/`. On the first start the terminal prints a one-time code for creating the first admin. If no owner can log in any more, start once with `ADMIN_SETUP=1`; a new code is printed. It always makes an owner, and an existing username gets the new password and connects the authenticator app again.
- Admins have their own accounts, separate from players. A session lasts 8 hours. On a live server also limit `/admin/` and `/api/admin/` to known addresses in the proxy.
- **Second factor:** every admin has to connect an authenticator app (TOTP) before anything else opens. A code works once, five wrong codes stop the account for 15 minutes, and there are ten backup codes. "Security" replaces the phone or the backup codes. The secrets are in the `admins` table as they are, so protect database backups.
- **Password reset:** an admin creates a one-time code for a player, valid for 30 minutes, and sends it over the player's registered contact. The player chooses the new password under "Password bhool gaye?", so no admin knows it, and all other sessions end. The server sends no emails itself.
- **Team:** an owner invites other admins with a one-time code (24 hours) and never learns their password. The same way an admin gets a new password or phone. Roles: `support` answers players, writes notes and logs out devices; `manager` also blocks players, changes chips, resets passwords, sets the games and reads reports; `owner` also changes the club settings and the team and reads the log. A route without `@Needs(...)` is open to owners only (`api/src/admin/roles.ts`). Nobody can change their own role, so an owner always remains.
- **Support:** players write under "Support", admins answer there. Players do not see which admin answered. Someone who cannot log in needs the contact from "Club settings".
- **Club settings:** maintenance (no new bets anywhere, open rounds can be finished), a notice in the lobby, new accounts and the daily spin on or off, and the chips for new accounts, referrals and per day. The prizes on the wheel are in `games/rewardRules.js`.
- **Rounds** lists the rounds of all games of the last 90 days, by game, player and smallest win.
- It shows the live tables, players, their balance changes and finished games. Admins can block a player and add or remove chips, always with a reason. Chips cannot be removed during a hand.
- "Games" closes a game or lowers its largest bet. New bets stop at once, also at running tables; open rounds can be finished. Free games are only closed in the lobby.
- "Reports" shows bets, winnings and the house's profit per game and per day (UTC), the players who won and lost most, and chips given outside games, for up to 366 days. Each can be downloaded as CSV; downloads are logged. Chips that were only held and given back, as in Rummy, do not count as bets.
- Every login and change is a row in `admin_log`, written together with the change. Answers and notes carry the admin's name themselves.
- "Shak" lists pairs with 5 or more shared table hands in 30 days. It is a hint, not proof: with few players online the same people meet often.
- Admins cannot see cards or seeds of a running game, and cannot change results.

## Deploy

Run it on a host that keeps a Node.js process running, behind HTTPS, with `NODE_ENV=production`, `DATABASE_URL` and `TRUST_PROXY` set (see `.env.example`). A static host such as the current Vercel setup (`vercel.json`) shows the lobby and the two free games, but login and all other games do not work there. A proxy such as nginx must pass on WebSocket upgrades for `/socket.io/` and the original `Host` header.

Run exactly one copy of the server. Tables, live rounds and game settings are in its memory, and at the start it refunds every open hand, including those of another copy. Redis does not change this: it only holds the login limits.
