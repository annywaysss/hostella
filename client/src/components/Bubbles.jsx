// Soft floating bubbles behind every screen. Purely decorative (pointer-events: none).
const BUBBLES = [
  { s: 280, l: "-4%", t: "6%", d: 26, delay: 0 },
  { s: 120, l: "14%", t: "62%", d: 19, delay: -4 },
  { s: 190, l: "38%", t: "-6%", d: 30, delay: -9 },
  { s: 70, l: "52%", t: "30%", d: 16, delay: -2 },
  { s: 240, l: "70%", t: "58%", d: 28, delay: -12 },
  { s: 100, l: "86%", t: "8%", d: 21, delay: -6 },
  { s: 150, l: "26%", t: "84%", d: 24, delay: -15 },
  { s: 56, l: "92%", t: "46%", d: 15, delay: -3 },
  { s: 90, l: "6%", t: "36%", d: 18, delay: -8 },
  { s: 320, l: "58%", t: "88%", d: 34, delay: -20 },
  { s: 44, l: "76%", t: "24%", d: 14, delay: -5 },
  { s: 64, l: "44%", t: "70%", d: 17, delay: -11 },
];

export default function Bubbles() {
  return (
    <div className="bubbles" aria-hidden="true">
      {BUBBLES.map((b, i) => (
        <span
          key={i}
          className="orb"
          style={{
            width: b.s,
            height: b.s,
            left: b.l,
            top: b.t,
            animationDuration: `${b.d}s`,
            animationDelay: `${b.delay}s`,
          }}
        />
      ))}
    </div>
  );
}
