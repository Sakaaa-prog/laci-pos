import { request } from "node:http";
import { networkInterfaces } from "node:os";
import { expect, test } from "@playwright/test";
import { API } from "./helpers";

const web = process.env.E2E_WEB_PORT ?? "4173";
const dev = process.env.E2E_DEV_PORT ?? "5173";
const apiPort = process.env.E2E_API_PORT ?? "8787";

const lan = () => Object.values(networkInterfaces()).flat().find((i) => i && i.family === "IPv4" && !i.internal)?.address;

/** GET dengan header Host sembarang (fetch tidak mengizinkannya). */
const rawGet = (path: string, host: string) =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port: Number(apiPort), path, headers: { Host: host } }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
    });
    req.on("error", reject);
    req.end();
  });

test("/__dev dapat dipanggil langsung dari localhost", async () => {
  const r = await fetch(`${API}/__dev/stats`);
  expect(r.status).toBe(200);
  expect(await r.json()).toHaveProperty("transactions");
});

test("/__dev tidak dapat dipanggil lewat alamat jaringan (LAN), Host palsu, atau header proksi", async () => {
  const ip = lan();
  if (ip) expect((await fetch(`http://${ip}:${apiPort}/__dev/stats`)).status).toBe(403); // seperti HP di Wi-Fi yang sama
  expect((await rawGet("/__dev/stats", "evil.example.com")).status).toBe(403); // DNS rebinding
  expect((await rawGet("/__dev/stats", `${ip ?? "192.168.0.9"}:${apiPort}`)).status).toBe(403);
  const r = await fetch(`${API}/__dev/stats`, { headers: { "X-Forwarded-For": "203.0.113.9" } });
  expect(r.status).toBe(403);
});

test("/__dev tidak diteruskan oleh server web (build preview maupun dev), jadi tidak terjangkau lewat --host", async () => {
  for (const port of [web, dev]) {
    for (const path of ["/__dev/stats", "/__dev/link?kind=owner", "/__dev/reset"]) {
      const res = await fetch(`http://localhost:${port}${path}`, { method: path.includes("stats") ? "GET" : "POST" });
      const text = await res.text();
      expect(text, `${port}${path}`).not.toMatch(/"transactions"|"token"|"ok":true/); // bukan jawaban API
    }
  }
});
