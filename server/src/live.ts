import type { Server } from 'socket.io';

let io: Server | null = null;
export const setIo = (server: Server) => { io = server; };
/** Rooms: user:<id>, admin, track:<share token>. */
export const emit = (room: string | string[], event: string, data: unknown = {}) => { io?.to(room).emit(event, data); };
export const dropUser = (id: number) => { io?.in(`user:${id}`).disconnectSockets(true); };
