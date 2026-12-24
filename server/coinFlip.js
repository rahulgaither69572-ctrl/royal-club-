// Coin Flip: the server flips, so a browser can neither choose nor change the result
const crypto = require('crypto');

const SIDES = ['heads', 'tails'];
const STEP = 50;        // bets are multiples of this, which keeps every payout a whole number of chips
const MAX_BET = 5000;
const PAYOUT = 196;     // percent of the bet, own chips included: 98% return to player

const isValidBet = (side, amount) => SIDES.includes(side) && Number.isInteger(amount) && amount >= STEP && amount <= MAX_BET && amount % STEP === 0;

function flip(side, amount, randomInt = crypto.randomInt) {
    const result = SIDES[randomInt(2)];
    return { side, amount, result, payout: result === side ? amount * PAYOUT / 100 : 0 };
}

module.exports = { isValidBet, flip };
