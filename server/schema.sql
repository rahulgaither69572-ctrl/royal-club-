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

-- One row per game the server ran: a multiplayer hand, a coin flip, a slot spin, a Limbo round or a Crash round. A hand still 'open' when the server starts was cut off, and is refunded.
CREATE TABLE IF NOT EXISTS hands (
    id         UUID PRIMARY KEY,
    game       TEXT NOT NULL,
    boot       BIGINT NOT NULL,
    status     TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'refunded')),
    detail     JSONB,                         -- cards and moves, written only after the hand ends (games of several steps: after every step, without what is still hidden)
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS hands_open_idx ON hands (id) WHERE status = 'open';
ALTER TABLE ledger ADD COLUMN IF NOT EXISTS hand_id UUID REFERENCES hands (id);
CREATE INDEX IF NOT EXISTS ledger_hand_idx ON ledger (hand_id) WHERE hand_id IS NOT NULL;

-- Provably fair seeds. Every player has one 'active' pair and one 'next' server seed whose hash is already shown,
-- so the server cannot pick a seed after seeing the player's. A server seed is only sent out once it is 'revealed'.
CREATE TABLE IF NOT EXISTS fair_seeds (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id     BIGINT NOT NULL REFERENCES users (id),
    server_seed TEXT NOT NULL,
    client_seed TEXT,
    nonce       INTEGER NOT NULL DEFAULT 0,   -- rounds played with this pair
    status      TEXT NOT NULL CHECK (status IN ('next', 'active', 'revealed')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS fair_seeds_current_idx ON fair_seeds (user_id, status) WHERE status <> 'revealed';
CREATE INDEX IF NOT EXISTS fair_seeds_user_idx ON fair_seeds (user_id, id);
DROP INDEX IF EXISTS hands_seed_idx; -- replaced by the next one
CREATE INDEX IF NOT EXISTS hands_game_idx ON hands (game, ended_at);
DROP INDEX IF EXISTS hands_player_idx; -- replaced by the next one
CREATE INDEX IF NOT EXISTS hands_player_game_idx ON hands ((detail->>'player'), game, ended_at);
CREATE INDEX IF NOT EXISTS hands_fair_idx ON hands ((detail->>'seed'), game);

-- Crash seeds. A chain is made backwards: the seed of each round is the SHA-256 of the seed of the round after it.
-- So every finished round already fixes all later ones. terminal_seed is secret; `used` rounds have been started.
CREATE TABLE IF NOT EXISTS crash_chains (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    terminal_seed TEXT NOT NULL,
    length        INTEGER NOT NULL,
    used          INTEGER NOT NULL DEFAULT 0,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Admin panel. Admins are not players: they have their own accounts, sessions and cookie.
CREATE TABLE IF NOT EXISTS admins (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username      TEXT NOT NULL UNIQUE,       -- lower case
    password_hash TEXT NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash TEXT PRIMARY KEY,
    admin_id   BIGINT NOT NULL REFERENCES admins (id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL
);
-- What admins did. Rows are only ever added, in the same transaction as the action itself.
CREATE TABLE IF NOT EXISTS admin_log (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    admin_id   BIGINT NOT NULL REFERENCES admins (id),
    action     TEXT NOT NULL,
    user_id    BIGINT REFERENCES users (id),
    detail     JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_log_user_idx ON admin_log (user_id, id);
CREATE INDEX IF NOT EXISTS hands_created_idx ON hands (created_at);

-- Games an admin has changed; all others are open with their usual limit
CREATE TABLE IF NOT EXISTS game_settings (
    game    TEXT PRIMARY KEY,
    open    BOOLEAN NOT NULL,
    max_bet BIGINT NOT NULL
);

-- Every live game (Win Go: every timer) has its own chain of seeds; the first one was Crash
ALTER TABLE crash_chains ADD COLUMN IF NOT EXISTS game TEXT NOT NULL DEFAULT 'crash';

-- One spin of the daily wheel per player and day (UTC). id comes from the browser, so a retry is not a second spin.
CREATE TABLE IF NOT EXISTS daily_spins (
    user_id BIGINT NOT NULL REFERENCES users (id),
    day     DATE NOT NULL,
    id      UUID NOT NULL,
    slice   INTEGER NOT NULL,
    prize   BIGINT NOT NULL,
    PRIMARY KEY (user_id, day)
);

-- Second factor of admins: the secret of their authenticator app, the last code used (a code works once), and a new
-- secret that has not been confirmed yet
ALTER TABLE admins ADD COLUMN IF NOT EXISTS totp_secret TEXT;
ALTER TABLE admins ADD COLUMN IF NOT EXISTS totp_last BIGINT NOT NULL DEFAULT 0;
ALTER TABLE admins ADD COLUMN IF NOT EXISTS totp_new TEXT;
CREATE TABLE IF NOT EXISTS admin_backup_codes (
    admin_id  BIGINT NOT NULL REFERENCES admins (id) ON DELETE CASCADE,
    code_hash TEXT NOT NULL,                  -- the row is deleted when the code is used
    PRIMARY KEY (admin_id, code_hash)
);

-- One-time codes with which players choose a new password. Admins create them; only the newest one works, and once.
CREATE TABLE IF NOT EXISTS password_resets (
    user_id    BIGINT PRIMARY KEY REFERENCES users (id),
    code_hash  TEXT NOT NULL,
    admin_id   BIGINT NOT NULL REFERENCES admins (id),
    expires_at TIMESTAMPTZ NOT NULL
);

-- For reports
CREATE INDEX IF NOT EXISTS hands_ended_idx ON hands (ended_at);
CREATE INDEX IF NOT EXISTS ledger_other_idx ON ledger (created_at) WHERE hand_id IS NULL;

-- Team: an owner may do everything, a manager runs the club day to day, support talks to players.
-- Someone who left is switched off, not deleted, because the log names them
ALTER TABLE admins ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'manager', 'support'));
ALTER TABLE admins ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;
CREATE TABLE IF NOT EXISTS admin_invites (    -- for a new admin, or for one who lost the password or the phone
    username   TEXT PRIMARY KEY,
    code_hash  TEXT NOT NULL,
    role       TEXT NOT NULL,                 -- of a new admin; an existing one keeps their role
    expires_at TIMESTAMPTZ NOT NULL
);

-- Settings of the whole club (server/settings.js): one row, and only what differs from the defaults matters
CREATE TABLE IF NOT EXISTS club_settings (
    id    INTEGER PRIMARY KEY CHECK (id = 1),
    value JSONB NOT NULL
);

-- What admins write about a player. Players never see it
CREATE TABLE IF NOT EXISTS player_notes (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    BIGINT NOT NULL REFERENCES users (id),
    admin_id   BIGINT NOT NULL REFERENCES admins (id),
    text       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS player_notes_user_idx ON player_notes (user_id, id);

-- One conversation between each player and the team
CREATE TABLE IF NOT EXISTS support_threads (
    user_id    BIGINT PRIMARY KEY REFERENCES users (id),
    waiting    BOOLEAN NOT NULL,              -- the team has to answer
    unread     BOOLEAN NOT NULL,              -- the player has not seen the last answer
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS support_messages (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    BIGINT NOT NULL REFERENCES users (id),
    admin_id   BIGINT REFERENCES admins (id), -- who answered; empty for the player's own messages
    text       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_messages_user_idx ON support_messages (user_id, id);
