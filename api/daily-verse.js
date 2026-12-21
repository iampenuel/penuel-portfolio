import { readingForDate } from '../src/data/grace.js';

// Crossway encodes each verse as BBCCCVVV in the passage-text response.
const bookIds = {
  Genesis: 1, Exodus: 2, Numbers: 4, Deuteronomy: 5, '1 Samuel': 9, '1 Chronicles': 13,
  Job: 18, Psalm: 19, Proverbs: 20, Isaiah: 23, Jeremiah: 24, Lamentations: 25,
  Ezekiel: 26, Joel: 29, Micah: 33, Nahum: 34, Habakkuk: 35, Zephaniah: 36,
  Matthew: 40, Mark: 41, Luke: 42, John: 43, Acts: 44, Romans: 45, '1 Corinthians': 46,
  '2 Corinthians': 47, Galatians: 48, Ephesians: 49, Philippians: 50, Colossians: 51,
  '1 Thessalonians': 52, '2 Thessalonians': 53, '1 Timothy': 54, '2 Timothy': 55,
  Titus: 56, Hebrews: 58, James: 59, '1 Peter': 60, '2 Peter': 61, '1 John': 62,
  Jude: 65, Revelation: 66
};

function matches(canonical, reference) {
  return typeof canonical === 'string' && canonical.replaceAll('–', '-')
    .replace(/^Psalms /, 'Psalm ').replace(/^Jude (?!1:)/, 'Jude 1:') === reference;
}

function verifiedText(data, reference) {
  const [, book, chapter, start, end = start] = reference.match(/^(.+) (\d+):(\d+)(?:-(\d+))?$/);
  const base = bookIds[book] * 1_000_000 + Number(chapter) * 1000;
  const range = data?.parsed?.[0];
  if (!matches(data?.canonical, reference) ||
      !Array.isArray(data.parsed) || data.parsed.length !== 1 ||
      !Array.isArray(range) || range.length !== 2 ||
      range[0] !== base + Number(start) || range[1] !== base + Number(end) ||
      !Array.isArray(data.passage_meta) || data.passage_meta.length !== 1 ||
      !matches(data.passage_meta[0]?.canonical, reference) ||
      !Array.isArray(data.passages) || data.passages.length !== 1) return null;
  const text = data.passages[0];
  return typeof text === 'string' && text.length <= 4096 ? text.trim() || null : null;
}

async function requestText(reference) {
  const key = process.env.ESV_API_KEY?.trim();
  if (!key) return null;

  const url = new URL('https://api.esv.org/v3/passage/text/');
  url.search = new URLSearchParams({
    q: reference,
    'include-passage-references': 'false',
    'include-verse-numbers': 'false',
    'include-first-verse-numbers': 'false',
    'include-footnotes': 'false',
    'include-headings': 'false',
    'include-short-copyright': 'false', // ESV appears beside the reference on every card.
    'include-copyright': 'false',
    'indent-paragraphs': '0',
    'indent-poetry': 'false',
    'line-length': '0'
  }).toString();
  const response = await fetch(url, {
    headers: { Authorization: 'Token ' + key },
    redirect: 'error',
    signal: AbortSignal.timeout(4500)
  });
  if (!response.ok) return null;
  return verifiedText(await response.json(), reference);
}

// Share one in-flight call per warm instance. The CDN also caches the current day
// across instances. A short negative cache avoids hammering an unavailable provider.
let cached;

export async function GET(request) {
  if (new URL(request.url).search) return new Response(null, { status: 400 });
  const now = Date.now();
  const date = new Date(now).toISOString().slice(0, 10);
  const reading = readingForDate(date);
  const midnight = Date.parse(date) + 86_400_000;
  if (!cached || cached.date !== date || cached.reference !== reading.reference || now >= cached.expires) {
    const entry = { date, reference: reading.reference, expires: midnight };
    entry.result = requestText(reading.reference).catch(() => null).then(text => {
      if (!text) entry.expires = Math.min(midnight, Date.now() + 300_000);
      return text;
    });
    cached = entry;
  }

  const entry = cached;
  const text = await entry.result;
  const completed = Date.now();
  if (completed >= midnight) return GET(request);
  const seconds = Math.max(0, Math.floor((entry.expires - completed) / 1000));
  return Response.json({ ...reading, text }, {
    headers: {
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Vercel-CDN-Cache-Control': 'public, s-maxage=' + seconds + ', must-revalidate'
    }
  });
}
