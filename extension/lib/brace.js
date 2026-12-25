// The outline of a { that is w wide and h high, t at its thickest.
export function bracePath(w, h, t) {
  const curve = Math.min(h / 4, 24);
  const tip = 1.3;
  const [left, right, middle] = [w / 2 - t / 2, w / 2 + t / 2, h / 2];
  const p = (...n) => n.map((x) => +x.toFixed(2)).join(' ');
  return [
    `M${p(w, 0)}`,
    `C${p(left + (w - left) * 0.3, 0, left, curve * 0.4, left, curve)}`,
    `L${p(left, middle - curve)}`,
    `C${p(left, middle - curve * 0.4, left * 0.7, middle - tip / 2, 0, middle - tip / 2)}`,
    `L${p(0, middle + tip / 2)}`,
    `C${p(left * 0.7, middle + tip / 2, left, middle + curve * 0.4, left, middle + curve)}`,
    `L${p(left, h - curve)}`,
    `C${p(left, h - curve * 0.4, left + (w - left) * 0.3, h, w, h)}`,
    `L${p(w, h - tip)}`,
    `C${p(right + (w - right) * 0.4, h - tip, right, h - curve * 0.55, right, h - curve)}`,
    `L${p(right, middle + curve)}`,
    `C${p(right, middle + curve * 0.45, right * 0.8, middle + curve * 0.12, left * 0.95, middle)}`,
    `C${p(right * 0.8, middle - curve * 0.12, right, middle - curve * 0.45, right, middle - curve)}`,
    `L${p(right, curve)}`,
    `C${p(right, curve * 0.55, right + (w - right) * 0.4, tip, w, tip)}`,
    'Z',
  ].join('');
}
