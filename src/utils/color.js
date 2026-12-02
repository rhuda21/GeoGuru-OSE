/**
 * Colour helpers.
 */
export function shadeColor(hex, factor) {
  const rgb = parseInt(hex.slice(1), 16);
  return `#${((1 << 24) + (Math.round(((rgb >> 16) & 255) * factor) << 16) + (Math.round(((rgb >> 8) & 255) * factor) << 8) + Math.round((255 & rgb) * factor)).toString(16).slice(1)}`;
}
