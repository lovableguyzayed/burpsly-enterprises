import type { Server } from 'socket.io';

let io: Server | null = null;
export const setIo = (server: Server) => { io = server; };
/** Rooms: user:<id>, admin, admin:<id>, session:<hash of the token>, track:<share token>. */
export const emit = (room: string | string[], event: string, data: unknown = {}) => { io?.to(room).emit(event, data); };
/** keep: the session that stays connected, for someone who changes the own password. */
export const dropAdmin = (id: number, keep = '') => { io?.in(`admin:${id}`).except(`session:${keep}`).disconnectSockets(true); };
export const dropUser = (id: number) => { io?.in(`user:${id}`).disconnectSockets(true); };
