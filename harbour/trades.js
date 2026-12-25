/** What sails under each category: the same ship in the gallery and at the foot of the page. */

export const KINDS = ['freighter', 'boxes', 'research', 'ferry', 'tall', 'tug', 'trawler'];

const TRADE = {
  architecture: 'boxes', 'grok-bot': 'tug', 'x-snapshot': 'ferry', cloudflare: 'tall', openclaw: 'trawler',
  health: 'tall', research: 'research', devops: 'tug', observability: 'research', zosia: 'freighter',
};

export const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

/** A category nobody has heard of still gets a ship, and always the same one. */
export const shipFor = (category) => TRADE[category] || KINDS[hash(category) % KINDS.length];
