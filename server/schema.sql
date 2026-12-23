-- Runs on every start, so every statement must be safe to repeat.

CREATE TABLE IF NOT EXISTS users (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    player_id     TEXT NOT NULL UNIQUE,
    username      TEXT NOT NULL,
    contact       TEXT NOT NULL,              -- lower-case email, or mobile as +<country code><number>
    password_hash TEXT NOT NULL,              -- Argon2id, never the password itself
    status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'blocked')),
    balance       BIGINT NOT NULL DEFAULT 0 CHECK (balance >= 0),
    total_wins    BIGINT NOT NULL DEFAULT 0,
    referred_by   BIGINT REFERENCES users (id),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_key ON users (lower(username));
CREATE UNIQUE INDEX IF NOT EXISTS users_contact_key ON users (contact);

CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,              -- SHA-256 of the cookie value
    user_id    BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id);

-- Every change to a balance. Rows are only ever added.
CREATE TABLE IF NOT EXISTS ledger (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id       BIGINT NOT NULL REFERENCES users (id),
    amount        BIGINT NOT NULL,
    balance_after BIGINT NOT NULL,
    reason        TEXT NOT NULL,
    request_id    UUID,                       -- set by the browser, so a retry is not counted twice
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, request_id)
);
CREATE INDEX IF NOT EXISTS ledger_user_idx ON ledger (user_id, id);
