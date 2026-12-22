function storyLayout(value) {
  if (!value || ![value.x, value.y, value.scale].every(Number.isFinite)) return undefined;
  const clamp = (number, min, max) => Math.round(Math.min(max, Math.max(min, number)) * 100) / 100;
  const layout = { x: clamp(value.x, 15, 85), y: clamp(value.y, 15, 85), scale: clamp(value.scale, 0.5, 1.5) };
  if (typeof value.background === 'string' && /^#[0-9a-f]{6}$/i.test(value.background)) {
    layout.background = value.background.toLowerCase();
  }
  return layout;
}

module.exports = { storyLayout };
