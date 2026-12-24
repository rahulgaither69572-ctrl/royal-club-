// Socket.IO connections of the tables and live games. What happens in a game is decided in server/realtime.js
import { Inject, Module } from '@nestjs/common';
import { WebSocketGateway } from '@nestjs/websockets';
import type { OnGatewayConnection, OnGatewayInit } from '@nestjs/websockets';
import type { IncomingMessage } from 'node:http';
import type { Server, Socket } from 'socket.io';
import { DB, REALTIME } from '../common/tokens';
import { findUser } from '../domain';
import type { Connection, Db, Player, Realtime } from '../domain';

// Browsers always send Origin: another website must not play with this player's cookie
function sameOrigin(req: IncomingMessage) {
    const origin = URL.parse(req.headers.origin || '');
    return !!origin && origin.host === req.headers.host;
}

@WebSocketGateway({
    transports: ['websocket'], // long polling sends no Origin with its first request
    allowRequest: (req: IncomingMessage, done: (err: string | null, ok: boolean) => void) => (sameOrigin(req) ? done(null, true) : done('Forbidden', false)),
    maxHttpBufferSize: 1024,
    connectTimeout: 10000,
    // Finds connections that died without saying so
    pingInterval: 15000,
    pingTimeout: 15000
})
export class RealtimeGateway implements OnGatewayInit<Server>, OnGatewayConnection<Socket> {
    constructor(@Inject(DB) private readonly db: Db, @Inject(REALTIME) private readonly realtime: Realtime) {}

    afterInit(server: Server) {
        server.use(async (socket, next) => {
            try {
                const { game } = socket.handshake.auth;
                if (!this.realtime.hasGame(game)) return next(new Error('game'));
                const user = await findUser(this.db, socket.handshake.headers.cookie);
                if (!user) return next(new Error('login'));
                socket.data.user = { id: String(user.id), name: user.username };
                next();
            } catch (err) {
                console.error('Connection failed:', err);
                next(new Error('server'));
            }
        });
    }

    handleConnection(socket: Socket) {
        const user: Player = socket.data.user;
        const connection: Connection = {
            game: socket.handshake.auth.game,
            send: message => { socket.emit('message', message); },
            close: reason => {
                socket.emit('closed', reason);
                socket.disconnect(true);
            }
        };
        // Not @SubscribeMessage: this way a player's messages start at once and in the order they were sent
        socket.on('message', message => { void this.realtime.message(user, connection, message); });
        socket.on('disconnect', () => this.realtime.disconnect(user, connection));
        this.realtime.connect(user, connection).catch(err => console.error('Connection failed:', err));
    }
}

@Module({ providers: [RealtimeGateway] })
export class RealtimeModule {}
