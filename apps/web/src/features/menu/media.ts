/** Alamat foto menu dari server (relatif) menjadi alamat lengkap bila API berada di asal lain. */
export const mediaSrc = (url: string): string => (/^https?:/.test(url) ? url : `${import.meta.env?.VITE_API_URL ?? ""}${url}`);
