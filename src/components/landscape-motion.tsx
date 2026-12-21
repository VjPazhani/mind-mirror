import { useEffect, useRef } from "react";
import type { Theme } from "./themes.ts";

// Match the paintings' 2:1 composition so details stay on the shoreline as it crops.
type Brush = CanvasRenderingContext2D;
const { sin, cos, PI } = Math;

function oval(c: Brush, x: number, y: number, rx: number, ry: number, fill: string, angle = 0) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, angle, 0, 2 * PI);
  c.fillStyle = fill;
  c.fill();
}

function glow(c: Brush, x: number, y: number, r: number, color: string) {
  const gradient = c.createRadialGradient(x, y, 0, x, y, r);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, "transparent");
  c.fillStyle = gradient;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

function lotus(c: Brush, x: number, y: number, size: number) {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  oval(c, 0, 2, 32, 6, "#123f40aa");
  oval(c, 0, 0, 31, 5, "#407c54");
  oval(c, -16, -1, 12, 2, "#a9bf65");
  for (const i of [0, -1, 1, -2, 2]) {
    c.save();
    c.rotate(i * .58);
    c.fillStyle = i === 0 ? "#fff0da" : Math.abs(i) === 1 ? "#ffb8bf" : "#e77c90";
    c.fill(new Path2D("M0 0Q-12 -9 0 -23Q12 -9 0 0"));
    c.restore();
  }
  oval(c, 0, -5, 6, 3, "#ffe288");
  c.restore();
}

function morning(c: Brush, t: number) {
  const drift = 45 * sin(t * .18);
  for (let i = 0; i < 6; i++) {
    oval(c, 640 + drift + i * 52, 141 + 9 * sin(i * 2), 70, 12, "#fff4dd33");
  }
  for (let i = 0; i < 4; i++) {
    const x = 795 + i * 48 - 100 * sin(t * .17);
    const y = 68 + 19 * sin(i * 2.5) + 13 * cos(.7 * t + i);
    const lift = 7 + 7 * sin(t * 4.8 + i * 1.8);
    c.beginPath();
    c.moveTo(x - 16, y - lift);
    c.quadraticCurveTo(x - 7, y - 8, x, y);
    c.quadraticCurveTo(x + 6, y - 9, x + 16, y - lift);
    c.lineWidth = 3;
    c.strokeStyle = "#193941";
    c.stroke();
  }
  lotus(c, 312 + 6 * sin(t * .7), 448 + 2 * sin(t * 2), .74);
  lotus(c, 233 + 9 * cos(t * .4), 475 + 3 * cos(t * 1.5), 1.12);
}

function evening(c: Brush, t: number) {
  const leaf = new Path2D("M0 14L-5 6L-14 4L-10 0L-14 -7L-6 -4L-5 -13L0 -18L5 -11L6 -4L14 -8L11 0L15 5L5 7Z");
  for (let i = 0; i < 8; i++) {
    const phase = (t * (.07 + (i % 3) * .02) + i * .37) % 1;
    const y = phase * 460 - 28;
    c.save();
    c.translate(793 + 137 * sin(i * 7) - 180 * phase + 45 * sin(phase * 12 + i), y);
    c.rotate(phase * 5 + sin(t * 2 + i) + i);
    c.scale(.85 + .4 * sin(t * 2 + i), 1 - i * .055);
    c.globalAlpha = Math.min(1, (1 - phase) * 6);
    c.fillStyle = ["#ac3922", "#d7551d", "#9f3c1e", "#eb871b"][i % 4];
    c.fill(leaf);
    c.strokeStyle = "#883416";
    c.lineWidth = 1.6;
    c.stroke(new Path2D("M2 21L0 8V-10M0 6L-8 -2M0 6L9 -2"));
    c.restore();
  }
}

function night(c: Brush, t: number) {
  for (let i = 0; i < 44; i++) {
    const x = (i * 163) % 1000;
    const y = (i * 79) % 215;
    const r = 1.3 + sin(t * (1.2 + i % 3) + i * 78);
    oval(c, x, y, r, r, "#e5ebff");
    if (i % 5 === 0) {
      oval(c, x, y, .85, r * 3, "#ffffffaa");
      oval(c, x, y, r * 3, .85, "#ffffffaa");
    }
  }
  for (let i = 0; i < 14; i++) {
    const x = 25 + i * 71 + 23 * sin(t * .76 + i);
    const y = 417 + 44 * sin(13.5 * i) + 17 * cos(t + i * 2);
    const r = 2.2 + 1.8 * sin(t * 1.7 + 8 * i);
    glow(c, x, y, r * 7, "#ffab1faa");
    oval(c, x, y, r, r, "#fff39c");
  }
}

function reindeer(c: Brush, t: number) {
  // Opposite legs share a stride, with the hind hooves landing slightly later.
  const turn = t * .16;
  const stride = 9 * sin(turn);
  c.save();
  c.translate(290 + 70 * sin(turn), 390);
  c.scale(cos(turn) >= 0 ? 1 : -1, 1);
  oval(c, 0, 0, 43, 3, "#506f8c66");
  for (const side of [-1, 1]) {
    for (const hip of [-23, 21]) {
      const phase = stride + (hip < 0 ? 2.4 : 0) + (side === 1 ? PI : 0);
      const step = 11 * sin(phase);
      const lift = Math.max(0, 8 * cos(phase));
      c.beginPath();
      c.moveTo(hip, -38);
      c.lineTo(hip + step * .45 - (hip < 0 ? 4 : -2), -19 - lift);
      c.lineTo(hip + step, -2 - lift);
      c.lineTo(hip + step + 3, -2 - lift);
      c.lineWidth = 4;
      c.strokeStyle = side === 1 ? "#51342c" : "#332b32";
      c.stroke();
    }
  }
  c.translate(0, 1.5 * sin(2 * stride));
  oval(c, -33, -46, 9, 4, "#fff5de", .6);
  oval(c, 0, -42, 34, 15, "#694231");
  oval(c, -21, -39, 12, 15, "#704831");
  c.translate(21, -42);
  c.rotate(.16 * cos(t * .7) + .055 * sin(stride));
  oval(c, 9, -10, 12, 21, "#885d42", .48);
  oval(c, 18, -8, 5, 14, "#ebdbbf", .43);
  oval(c, 23, -28, 13, 8, "#644131", .28);
  oval(c, 35, -24, 4, 3, "#222331");
  oval(c, 23, -30, 1.6, 1.6, "#161923");
  oval(c, 11, -35, 8, 3, "#5c4037", .55);
  c.strokeStyle = "#413338";
  c.lineWidth = 2.8;
  c.stroke(new Path2D("M18 -34Q-2 -46 2 -63M4 -49L-5 -54M8 -43L10 -56M21 -34Q27 -45 19 -63M24 -49L31 -55M23 -43L17 -50"));
  c.restore();
}

function winter(c: Brush, t: number) {
  reindeer(c, t);
  glow(c, 797, 358, 31 + 5 * sin(2 * t), "#ffb538aa");
  for (let i = 0; i < 100; i++) {
    const r = 1.4 + i % 5 * .7;
    const x = (i * 157) % 1000 + 18 * sin(.8 * t + i);
    const y = ((i * 73 + t * (23 + 10 * r)) % 520) - 10;
    oval(c, x, y, r, r, "#ffffffdd");
  }
}

const paint = { morning, evening, night, winter };
const reflections = { morning: 680, evening: 647, night: 580, winter: 810 };

export function LandscapeMotion({ theme, animate }: { theme: Theme; animate: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    const c = element?.getContext("2d");
    if (!element || !c) return;
    let frame = 0;
    let previous = 0;
    let time = 0;
    let visible = false;
    function draw(context: Brush) {
      context.clearRect(0, 0, 1000, 500);
      for (let i = 0; i < 15; i++) {
        const x = reflections[theme] + 55 * sin(i * 27 + time * .6);
        oval(context, x, 403 + i * 6, 15 + 13 * cos(time * 2 + i), 1.4, "#fff1baaa");
      }
      paint[theme](context, time);
    }
    draw(c);
    if (!animate) return;
    const tick = (now: number) => {
      if (now - previous >= 1000 / 30) {
        time += Math.min(100, now - previous) / 1000;
        previous = now;
        draw(c);
      }
      frame = requestAnimationFrame(tick);
    };
    const sync = () => {
      cancelAnimationFrame(frame);
      if (visible && !document.hidden) frame = requestAnimationFrame(tick);
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(element);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      cancelAnimationFrame(frame);
    };
  }, [theme, animate]);
  return <canvas ref={canvas} width="1000" height="500" className="absolute inset-0 size-full" />;
}
