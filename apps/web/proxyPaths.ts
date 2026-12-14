/**
 * Rute API yang diteruskan proksi Vite (dev dan preview) ke server API. `/__dev` SENGAJA tidak ada: rute pengembangan itu hanya
 * boleh dipanggil langsung dari localhost ke server dev-mem, tidak lewat proksi yang dapat dijangkau dari jaringan (`--host`).
 */
export const API_PROXY_PATHS = ["/devices", "/sync", "/health", "/payments", "/reports", "/menu", "/media", "/auth", "/void", "/push", "/users", "/settings", "/recovery"] as const;
