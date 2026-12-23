# Royal Club

A browser-based gaming lobby with 20 card, crash, lottery and arcade games. Everything runs on free demo chips: there are no payments, no withdrawals and no backend.

Plain HTML, CSS and JavaScript, with no build step and no dependencies.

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

```bash
npm start
```

Then open http://localhost:3000. Opening `index.html` directly also works.

## Structure

```
index.html               Lobby, game screens and dialogs
style.css                All styles
js/app.js                Wallet, navigation, chip bars, dialogs
js/auth.js               Player ID and login (stored in this browser only)
js/fairness.js           Seeded RNG, round verification, bet history
js/lobby.js              Game catalogue, artwork, filter and search
js/sound.js              Sound effects (Web Audio)
games/*.js               One file per game or game family
scripts/local-server.js  Local static server
```

To add a game: add its screen to `index.html`, its class to `games/`, an entry in `GAME_VIEWS` (`js/app.js`) and one in `LOBBY_GAMES` (`js/lobby.js`).

## Rules worth knowing

- **Results** come from SHA-256 of a server seed, client seed, round number and game name. The "Provably fair" dialog reveals the old seed on rotation and checks recent rounds. With no server, both seeds are in the browser.
- **Return to player** is about 97% for Aviator, Balloon Mania, Chicken Road, Tower Rush, Fortune Gems, Wheel Out, Scratch & Win and Aim & Win (on hits); 98% for Mines, 98.5% for Dice, 99% for Limbo.
- **Leaving a game** returns bets on rounds that have not started, and settles rounds in progress. Leaving 3 Patti folds the hand.
- **Rummy** needs all 13 cards in sequences or sets, with one pure and one more sequence. Points are worth ₹2. Dropping costs 20 points before your first pick and 40 after it; leaving mid-hand counts as a drop.
- **3 Patti** opens all cards when the pot reaches 60 boots. On equal hands, whoever asked for the show loses. Bots decide from their own cards and visible play only.

## Limits

Balances, accounts and passwords live in `localStorage`, so anyone can edit them. This is a demo and must not be used with real money.

## Deploy

The folder is a static site. It deploys to Vercel (`vercel.json` is included), Netlify or GitHub Pages as is.
