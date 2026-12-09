import type { Server } from "socket.io";

let io: Server | null = null;

export const setIO = (server: Server) => {
  io = server;
};

export const getIO = (): Server => {
  if (!io) throw new Error("Socket.IO has not been initialised");
  return io;
};

/** Every connected socket of a user joins this room, so one emit reaches all their tabs/devices. */
export const userRoom = (userId: string) => `user:${userId}`;

export function emitToUsers(
  userIds: Iterable<string>,
  event: string,
  payload: unknown,
  exceptUserId?: string,
) {
  const server = getIO();
  for (const id of userIds) {
    if (id !== exceptUserId) server.to(userRoom(id)).emit(event, payload);
  }
}

/** Disconnects every open socket of a user (after their sessions were revoked). */
export function disconnectUser(userId: string) {
  getIO().in(userRoom(userId)).disconnectSockets(true);
}

/** userId -> number of open sockets (a user may have several tabs). */
const connections = new Map<string, number>();
export const connectionCount = (userId: string) => connections.get(userId) ?? 0;
export const setConnectionCount = (userId: string, n: number) => {
  if (n > 0) connections.set(userId, n);
  else connections.delete(userId);
};
export const connectedUserIds = () => [...connections.keys()];
