const crypto = require('node:crypto');
const dns = require('node:dns');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const path = require('node:path');

const limit = 2 * 1024 * 1024;
const prefix = '/_yacd/icons?file=';
const legacyPrefix = '/_yacd/icon-files/';
const types = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  avif: 'image/avif',
  bmp: 'image/bmp',
};
const filePattern = /^[a-f0-9]{64}\.(?:png|jpg|jpeg|gif|webp|svg|ico|avif|bmp)$/;
const bundleDir = path.join(__dirname, 'oasisic');
const builtinPattern = /^[\w.-]+\.png$/;
const assetDir =
  process.env.YACD_ICON_ASSET_DIR ||
  path.join(
    path.dirname(process.env.YACD_ICON_DATA_FILE || '/data/group-icons.json'),
    'icon-assets',
  );

function localName(value) {
  if (typeof value !== 'string') return;
  for (const base of [prefix, legacyPrefix]) {
    const name = value.slice(base.length);
    if (value.startsWith(base) && filePattern.test(name)) return name;
  }
}

function builtinName(value) {
  const match =
    /^https:\/\/raw\.githubusercontent\.com\/Hawaiine\/Oasisic-Icons\/(?:main|refs\/heads\/main)\/icons\/.*\/([\w.-]+\.png)(?:[?#].*)?$/i.exec(
      value,
    );
  if (match && fs.existsSync(path.join(bundleDir, match[1]))) return match[1];
}

// Only connect to a checked public address. Validate every redirect separately.
const blocked = new net.BlockList();
for (const subnet of [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.0.2.0/24',
  '192.88.99.0/24',
  '192.168.0.0/16',
  '198.18.0.0/15',
  '198.51.100.0/24',
  '203.0.113.0/24',
  '224.0.0.0/3',
]) {
  const [addr, bits] = subnet.split('/');
  blocked.addSubnet(addr, Number(bits));
}
function publicAddress(address) {
  return net.isIPv4(address) && !blocked.check(address);
}
function lookup(host, options, done) {
  dns.lookup(host, { family: 4, all: true }, (error, records) => {
    if (error) return done(error);
    const record = records.find(({ address }) => publicAddress(address));
    if (!record) return done(new Error('No public address'));
    done(null, record.address, 4);
  });
}

async function download(value) {
  const signal = AbortSignal.timeout(12000);
  let url = new URL(value);
  for (let hop = 0; hop <= 4; hop++) {
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.port ||
      url.hostname.startsWith('[') ||
      (net.isIP(url.hostname) && !publicAddress(url.hostname))
    )
      throw new Error('Unsupported address');
    const transport = url.protocol === 'https:' ? https : http;
    const res = await new Promise((resolve, reject) => {
      transport.get(url, { signal, family: 4, lookup, agent: false }, resolve).on('error', reject);
    });
    if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
      res.destroy();
      url = new URL(res.headers.location, url);
      continue;
    }
    if (res.statusCode !== 200 || Number(res.headers['content-length']) > limit) {
      res.destroy();
      throw new Error('Icon unavailable or too large');
    }
    let size = 0;
    const chunks = [];
    for await (const chunk of res) {
      size += chunk.length;
      if (size > limit) throw new Error('Icon too large');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
  throw new Error('Too many redirects');
}

function imageFormat(b) {
  if (b.length < 10 || b.length > limit) throw new Error('Invalid image size');
  const head = b.subarray(0, 16).toString('hex');
  if (
    head.startsWith('89504e470d0a1a0a') &&
    b.length >= 45 &&
    b.toString('ascii', 12, 16) === 'IHDR' &&
    b.toString('ascii', b.length - 8, b.length - 4) === 'IEND'
  )
    return 'png';
  if (head.startsWith('ffd8ff') && b.readUInt16BE(b.length - 2) === 0xffd9) return 'jpg';
  if (/^47494638(37|39)61/.test(head)) return 'gif';
  if (head.startsWith('52494646') && b.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (head.startsWith('00000100')) return 'ico';
  if (head.startsWith('424d')) return 'bmp';
  if (/^ftypavi[fs]$/.test(b.toString('ascii', 4, 12))) return 'avif';
  if (/^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(b.toString('utf8', 0, 4096)))
    return 'svg';
  throw new Error('Unsupported image');
}

const pending = new Map();
async function save(value) {
  const builtin = builtinName(value);
  const bytes = builtin ? fs.readFileSync(path.join(bundleDir, builtin)) : await download(value);
  const name = crypto.createHash('sha256').update(bytes).digest('hex') + '.' + imageFormat(bytes);
  const file = path.join(assetDir, name);
  fs.mkdirSync(assetDir, { recursive: true });
  if (!fs.existsSync(file)) {
    const temporary = file + '.' + crypto.randomUUID() + '.tmp';
    fs.writeFileSync(temporary, bytes, { mode: 0o600 });
    fs.renameSync(temporary, file);
  }
  return prefix + name;
}

function store(value) {
  if (!pending.has(value))
    pending.set(
      value,
      save(value).finally(() => pending.delete(value)),
    );
  return pending.get(value);
}

function exists(value) {
  const name = localName(value);
  return Boolean(name && fs.existsSync(path.join(assetDir, name)));
}

function serve(url, request, response) {
  const builtin = url.searchParams.get('builtin');
  const name = url.pathname.startsWith(legacyPrefix)
    ? url.pathname.slice(legacyPrefix.length)
    : url.searchParams.get('file');
  if (name === null && builtin === null) return false;
  const file = builtin ?? name;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405).end();
    return true;
  }
  if (!(builtin !== null ? builtinPattern : filePattern).test(file)) {
    response.writeHead(404).end();
    return true;
  }
  const location = path.join(builtin !== null ? bundleDir : assetDir, file);
  if (!fs.existsSync(location)) {
    response.writeHead(404).end();
    return true;
  }
  const body = fs.readFileSync(location);
  response.writeHead(200, {
    'Content-Type': types[path.extname(file).slice(1)],
    'Content-Length': body.length,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    'Cache-Control':
      builtin !== null ? 'private, max-age=86400' : 'private, max-age=31536000, immutable',
  });
  response.end(request.method === 'HEAD' ? undefined : body);
  return true;
}

module.exports = { store, serve, exists, localName, prefix, legacyPrefix };
