// The daily spin and the free chips, used by the server to give them and by the browser to show them.
const REWARDS = {
    // Slices of the wheel, clockwise. All are equally likely, so the wheel shows the real chances.
    // The prizes on the wheel must be the ones that can be won: change both here, together.
    SPIN: [0, 20, 0, 30, 0, 20],
    CHIPS: [1000, 5000, 10000] // choices under "Add chips". The daily limit is in server/settings.js
};

if (typeof module !== 'undefined') module.exports = { REWARDS };
