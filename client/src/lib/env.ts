/**
 * Leave VITE_SERVER_URL empty in development (Vite proxies /api and /socket.io)
 * and when the server serves the built client. Set it only if the API lives on another origin.
 */
export const SERVER_URL: string = (import.meta.env.VITE_SERVER_URL as string | undefined) ?? "";
