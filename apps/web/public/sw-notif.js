/* Penangan notifikasi push, dimuat service worker (importScripts). Sengaja minim:
 * - isi hanya teks dari server (judul, isi, tag) dan dipangkas; tidak ada aksi atau tombol;
 * - mengetuk notifikasi hanya membuka/memfokuskan aplikasi di "/" (tujuan tidak diambil dari payload);
 * - menyetujui void tetap butuh PIN di aplikasi. */
self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = {};
  }
  const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
  const title = str(d.title, 80) || "Laci";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: str(d.body, 200),
      tag: str(d.tag, 64) || "void",
      renotify: true,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const c of all) if ("focus" in c) return c.focus();
      return self.clients.openWindow("/");
    })(),
  );
});
