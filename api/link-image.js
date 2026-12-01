// GET /api/link-image?url=...
//
// Hands the browser a picture from another site. A page cannot read another
// site's image bytes (no CORS), and cutting the background out needs the
// bytes, so the picture is fetched here and passed along.
//
// Same two rules as /api/link-preview, for the same reasons: only someone
// signed in may use it, and it must never be talked into reaching somewhere
// private. It reuses that route's address checks, so there is one set of
// them to get right. On top of that it only passes on raster pictures, and
// only up to a size a phone photo would not exceed.

const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const lp = require('./link-preview.js');

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_REDIRECTS = 4;
const TIMEOUT_MS = 8000;
// SVG is left out: it is a document that can carry script, and a cutout needs pixels.
const ALLOWED = /^image\/(png|jpe?g|webp|gif|avif)$/i;

function requestImage(urlText){
  return new Promise((resolve, reject) => {
    let url;
    try{ url = new URL(urlText); }catch(e){ return reject(new Error('bad url')); }
    if(url.protocol !== 'http:' && url.protocol !== 'https:') return reject(new Error('bad protocol'));
    if(url.port && url.port !== '80' && url.port !== '443') return reject(new Error('bad port'));
    if(url.username || url.password) return reject(new Error('bad url'));
    if(net.isIP(url.hostname) && lp.isPrivateAddress(url.hostname)) return reject(new Error('blocked address'));

    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.request(url, {
      method: 'GET',
      lookup: lp.safeLookup,
      timeout: TIMEOUT_MS,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; WardrobeLinkPreview/1.0)',
        'Accept': 'image/png,image/jpeg,image/webp,image/*;q=0.8',
        // Some shops refuse pictures asked for from nowhere.
        'Referer': url.origin + '/',
      },
    }, res => {
      const type = String(res.headers['content-type'] || '').split(';')[0].trim();
      const redirect = res.statusCode >= 300 && res.statusCode < 400 && res.headers.location;
      if(!redirect && (res.statusCode !== 200 || !ALLOWED.test(type))){
        res.destroy();
        return reject(new Error('not an image'));
      }
      if(redirect){ res.destroy(); return resolve({ redirect: res.headers.location, url: url.href }); }
      const chunks = [];
      let size = 0, tooBig = false;
      res.on('data', c => {
        size += c.length;
        if(size > MAX_BYTES){ tooBig = true; res.destroy(); return; }
        chunks.push(c);
      });
      res.on('end', () => tooBig ? reject(new Error('too big')) : resolve({ type, body: Buffer.concat(chunks) }));
      res.on('close', () => { if(tooBig) reject(new Error('too big')); });
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end();
  });
}

async function fetchImage(urlText){
  let current = urlText;
  for(let hop = 0; hop <= MAX_REDIRECTS; hop++){
    const res = await requestImage(current);
    if(res.redirect){ current = new URL(res.redirect, res.url).href; continue; }
    return res;
  }
  throw new Error('too many redirects');
}

function createHandler(deps){
  const verify = (deps && deps.verify) || lp.verifySession;
  const fetchIt = (deps && deps.fetchImage) || fetchImage;

  return async function handler(req, res){
    const fail = (status, error) => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify({ error }));
    };

    if(req.method && req.method !== 'GET') return fail(405, 'GET only');

    const auth = String((req.headers && (req.headers.authorization || req.headers.Authorization)) || '');
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if(!token) return fail(401, 'sign in first');

    const ok = await verify(token);
    if(ok === 'unconfigured') return fail(503, 'not set up');
    if(!ok) return fail(401, 'sign in first');

    let target;
    try{
      const query = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);
      target = new URL(String(query.url || ''));
      if(target.protocol !== 'http:' && target.protocol !== 'https:') throw new Error('protocol');
    }catch(e){ return fail(400, 'that is not a link'); }

    let image;
    try{ image = await fetchIt(target.href); }
    catch(e){ return fail(400, 'could not get that picture'); }

    res.statusCode = 200;
    res.setHeader('Content-Type', image.type);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(image.body);
  };
}

module.exports = createHandler();
module.exports.createHandler = createHandler;
module.exports.fetchImage = fetchImage;
