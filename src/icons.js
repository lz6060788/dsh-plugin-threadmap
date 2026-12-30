// Only these local, static shapes are used as markup. Conversation strings are text nodes.
const paths = {
  map: '<path d="M7 4v16M7 12h5a5 5 0 0 0 5-5V4"/><circle cx="7" cy="5" r="2.5"/><circle cx="17" cy="5" r="2.5"/><circle cx="7" cy="19" r="2.5"/>',
  question: '<path d="M8.5 18.5 4 21v-6.5a8 8 0 0 1 8-11h.5a8 8 0 1 1 0 16z"/><path d="M9 11.5h.1m3 0h.1m3 0h.1" stroke-width="2.4"/>',
  answer: '<path d="m12 2 1.7 6.3a3 3 0 0 0 2 2L22 12l-6.3 1.7a3 3 0 0 0-2 2L12 22l-1.7-6.3a3 3 0 0 0-2-2L2 12l6.3-1.7a3 3 0 0 0 2-2z"/>',
  decision: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  topic: '<path d="M5 7v5a5 5 0 0 0 5 5h9m-4-4 4 4-4 4"/><circle cx="5" cy="5" r="2.5"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.75"/><path d="m16 16 4.5 4.5"/>',
  expand: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5"/>',
  shrink: '<path d="M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5"/>',
  fit: '<path d="M8 3H4v5m12-5h4v5M4 16v5h4m8 0h4v-5"/><rect x="8" y="9" width="8" height="6" rx="1.5"/>',
  fold: '<path d="M5 12h14"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  last: '<path d="M12 3v12m-5-5 5 5 5-5M5 20h14"/>',
  switch: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 5v14"/>',
  link: '<path d="M4 12h16m-5-5 5 5-5 5"/>'
}
export function icon(name, size = 16) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`
}
