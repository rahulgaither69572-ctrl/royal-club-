// Small helpers shared by the player API and the admin API

// An error whose message is meant for the person using the page
class ApiError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

// Counts attempts per key in memory. Use a shared store if you ever run more than one server.
function createLimiter(max, windowMs) {
    const hits = new Map();
    setInterval(() => {
        const now = Date.now();
        for (const [key, h] of hits) if (h.until <= now) hits.delete(key);
    }, windowMs).unref();
    return {
        hit(key) {
            const now = Date.now();
            let h = hits.get(key);
            if (!h || h.until <= now) hits.set(key, h = { count: 0, until: now + windowMs });
            if (++h.count > max) throw new ApiError(429, 'Bahut zyada koshish ho gayi. Thodi der baad try karein.');
        },
        clear: key => hits.delete(key)
    };
}

const text = value => (typeof value === 'string' ? value : '');
const isUuid = value => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(text(value));

module.exports = { ApiError, createLimiter, text, isUuid };
