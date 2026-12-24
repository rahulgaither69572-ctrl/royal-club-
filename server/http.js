// Small helpers for checking requests and refusing them

// An error whose message is meant for the person using the page
class ApiError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

const text = value => (typeof value === 'string' ? value : '');
const isUuid = value => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(text(value));

module.exports = { ApiError, text, isUuid };
