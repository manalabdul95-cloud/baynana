// واجهة بيت نجدي ببابين: باب لكل طرف. closed مغلق، ajar موارب (أنهى إجاباته)، open مفتوح (وافق على المشاركة)
const tri = (x, y, w, h) => `M${x} ${y}l${w / 2} ${-h}l${w / 2} ${h}z`;
function leaf(x, state) {
  const w = 84, h = 138, y = 106, sx = state === 'open' ? 0.2 : state === 'ajar' ? 0.72 : 1;
  let c = '';
  for (let r = 0; r < 3; r++) for (let k = 0; k < 2; k++) {
    const cx = x + 23 + k * 38, cy = y + 25 + r * 44;
    c += `<path d="M${cx - 15} ${cy - 17}h30v34h-30z" fill="none" stroke="#C9AE80" stroke-width="1.3"/>` +
      (r === 1 ? `<circle cx="${cx}" cy="${cy}" r="10" fill="none" stroke="#C9AE80" stroke-width="1.3"/><path d="M${cx} ${cy - 10}v20M${cx - 10} ${cy}h20M${cx - 7} ${cy - 7}l14 14M${cx + 7} ${cy - 7}l-14 14" stroke="#C9AE80" stroke-width="1"/>`
        : `<path d="M${cx} ${cy - 13}l11 13l-11 13l-11 -13z" fill="#8C3F26"/><path d="M${cx} ${cy - 6}l5 6l-5 6l-5 -6z" fill="#E3CFA5"/>`);
  }
  return `<rect x="${x - 7}" y="${y - 8}" width="${w + 14}" height="${h + 8}" fill="#3B2A1F"/>
  <rect class="glow" x="${x}" y="${y}" width="${w}" height="${h}" fill="#F3D79A" opacity="${state === 'closed' ? 0 : 1}"/>
  <g class="leaf" style="transform-origin:${x + w}px 0;transform:scaleX(${sx})"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#5B4030"/><path d="M${x + w / 2} ${y}v${h}" stroke="#3B2A1F" stroke-width="1.5"/>${c}<circle cx="${x + 8}" cy="${y + 72}" r="3" fill="#D8C7A6"/></g>`;
}
export function facade(mine = 'closed', theirs = 'closed', label = 'واجهة بيت نجدي فيها بابان متجاوران') {
  let teeth = '', vents = '', band = '';
  for (let x = -6; x < 400; x += 27) teeth += `<path d="M${x} 46v-9h4v-8h4v-8h3.500v-8h5v8h3.500v8h4v8h4v9z"/>`;
  for (const cx of [26, 195, 364]) for (const [dx, dy] of [[0, 0], [-9, 15], [9, 15], [-18, 30], [0, 30], [18, 30]]) vents += tri(cx - 5 + dx, 84 + dy, 10, 10);
  for (let x = 0; x < 390; x += 13) band += tri(x, 62, 13, 8);
  return `<svg class="facade" viewBox="0 0 390 250" role="img" aria-label="${label}">
  <g fill="#E4D6BB">${teeth}<rect y="45" width="390" height="205"/></g><path d="${band}" fill="#F8F5EE"/><path d="${vents}" fill="#48522F"/>
  ${leaf(244, mine)}${leaf(62, theirs)}<path d="M52 244h104v6H52zM234 244h104v6H234z" fill="#C9B48C"/></svg>`;
}
