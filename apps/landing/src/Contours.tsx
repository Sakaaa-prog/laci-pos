import { useEffect, useRef } from "react";

const GX = 56; // sel per lebar; tinggi mengikuti rasio kanvas
const LEVELS = [-1.6, -1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2, 1.6];

/** Medan skalar halus yang bergeser pelan; garis kontur diambil dengan marching squares. */
const field = (x: number, y: number, t: number) =>
  Math.sin(x * 1.25 + t * 0.16 + Math.sin(y * 0.9 + t * 0.11) * 1.3) + Math.sin(y * 1.6 - t * 0.13 + x * 0.35) * 0.8 + Math.sin((x + y) * 0.75 + t * 0.09) * 0.55;

/** Garis kontur topografi tipis yang melayang pelan. Resolusi setengah, 30 fps, berhenti saat tersembunyi atau gerak dikurangi. */
export function Contours({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;
    let visible = true;
    let last = 0;
    let w = 0;
    let h = 0;
    let gy = 0;
    let vals = new Float32Array(0);

    const size = () => {
      w = Math.max(1, Math.round(cv.clientWidth / 2));
      h = Math.max(1, Math.round(cv.clientHeight / 2));
      cv.width = w;
      cv.height = h;
      gy = Math.max(8, Math.round((GX * h) / w));
      vals = new Float32Array((GX + 1) * (gy + 1));
    };

    const draw = (t: number) => {
      const cw = w / GX;
      const ch = h / gy;
      for (let j = 0; j <= gy; j++) for (let i = 0; i <= GX; i++) vals[j * (GX + 1) + i] = field((i / GX) * 6.2, (j / gy) * (6.2 * h) / w, t);
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = "rgba(11,110,79,0.55)";
      ctx.beginPath();
      for (const L of LEVELS) {
        for (let j = 0; j < gy; j++) {
          for (let i = 0; i < GX; i++) {
            const a = vals[j * (GX + 1) + i]!;
            const b = vals[j * (GX + 1) + i + 1]!;
            const c = vals[(j + 1) * (GX + 1) + i + 1]!;
            const d = vals[(j + 1) * (GX + 1) + i]!;
            const pts: number[] = [];
            const cross = (p: number, q: number, x1: number, y1: number, x2: number, y2: number) => {
              if ((p - L) * (q - L) < 0) {
                const k = (L - p) / (q - p);
                pts.push((x1 + (x2 - x1) * k) * cw, (y1 + (y2 - y1) * k) * ch);
              }
            };
            cross(a, b, i, j, i + 1, j);
            cross(b, c, i + 1, j, i + 1, j + 1);
            cross(d, c, i, j + 1, i + 1, j + 1);
            cross(a, d, i, j, i, j + 1);
            for (let k = 0; k + 3 < pts.length; k += 4) {
              ctx.moveTo(pts[k]!, pts[k + 1]!);
              ctx.lineTo(pts[k + 2]!, pts[k + 3]!);
            }
          }
        }
      }
      ctx.stroke();
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible || document.hidden || now - last < 33) return; // ~30 fps
      last = now;
      draw(now / 1000);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      size();
      if (reduce.matches) draw(2);
      else raf = requestAnimationFrame(loop);
    };

    start();
    const ro = new ResizeObserver(start);
    ro.observe(cv);
    const io = new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; });
    io.observe(cv);
    reduce.addEventListener("change", start);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      reduce.removeEventListener("change", start);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className={`pointer-events-none block h-full w-full opacity-[0.16] ${className}`} />;
}
