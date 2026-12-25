// What counts as a site, and whether an address belongs to one.
//
// An entry in a topic is written in one of these ways:
//   youtube.com       the site and everything under it (m.youtube.com)
//   google.com/maps   one folder of a site
//   moodle.*          the same service on anyone's domain (moodle.my-school.fr)

// Second-level names that countries hand out, so bbc.co.uk stays whole.
const SECOND = new Set(['ac', 'asso', 'co', 'com', 'edu', 'go', 'gob', 'gouv', 'gov', 'ltd', 'me', 'mil', 'ne', 'net', 'nom', 'or', 'org', 'plc', 'sch']);

// Places where every name belongs to somebody else.
const SHARED = ['azurewebsites.net', 'blogspot.com', 'firebaseapp.com', 'fly.dev', 'github.io', 'gitlab.io', 'herokuapp.com',
  'myshopify.com', 'netlify.app', 'notion.site', 'onrender.com', 'pages.dev', 'substack.com', 'vercel.app', 'web.app', 'wordpress.com', 'workers.dev'];

export function parse(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.replace(/^www\./, '').replace(/\.$/, '');
  return host ? { host, path: u.pathname.toLowerCase() } : null;
}

export function domainOf(host) {
  if (host.startsWith('[') || /^[\d.]+$/.test(host)) return host;
  const parts = host.split('.');
  const shared = SHARED.find((s) => host.endsWith('.' + s));
  if (shared) return parts.slice(-shared.split('.').length - 1).join('.');
  const country = parts.length > 2 && parts.at(-1).length === 2 && SECOND.has(parts.at(-2));
  return parts.slice(country ? -3 : -2).join('.');
}

// 0 means the entry does not cover the place. A higher number is more specific.
export function score(entry, { host, path }) {
  const slash = entry.indexOf('/');
  const site = slash < 0 ? entry : entry.slice(0, slash);
  const folder = slash < 0 ? '' : entry.slice(slash);
  let points;
  if (site.endsWith('.*')) {
    if (!host.startsWith(site.slice(0, -1))) return 0;
    points = 1;
  } else {
    if (host !== site && !host.endsWith('.' + site)) return 0;
    points = 1 + site.length;
  }
  if (!folder) return points;
  return path === folder || path.startsWith(folder + '/') ? points + 1000 + folder.length : 0;
}

// Turns what someone typed or pasted into an entry, or null if it is not a site. A
// whole link stands for its site. An entry that is cleaned again stays the same.
export function cleanSite(text) {
  let typed = String(text).trim().toLowerCase();
  if (typed.includes('://')) typed = parse(typed)?.host ?? '';
  const [, name, folder] = typed.match(/^(?:\*\.)?([^/?#]*)([^?#]*)/);
  if (/[\s@]/.test(name + folder)) return null;
  const anywhere = name.endsWith('.*');
  const place = parse(`https://${anywhere ? name.replace(/\*$/, 'com') : name}${folder}`);
  if (!place || !/^(localhost|([a-z0-9_-]+\.)+[a-z0-9_-]+)$/.test(place.host)) return null;
  return (anywhere ? place.host.replace(/com$/, '*') : place.host) + place.path.replace(/\/+$/, '');
}

export function nameOf(domain) {
  if (/^[\d.[]/.test(domain) && /^[\d.:[\]a-f]+$/.test(domain)) return domain;
  const word = domain.split('.')[0].replaceAll('-', ' ');
  return word.length <= 3 ? word.toUpperCase() : word[0].toUpperCase() + word.slice(1);
}
