const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');

function iconURL(name) {
  const relative = name === 'a' ? 'AI/OpenAI/OpenAI' : 'Google/Google/Google';
  return 'https://raw.githubusercontent.com/Hawaiine/Oasisic-Icons/main/icons/' + relative + '.png';
}

function assertLocalIcon(value) {
  assert.match(value, /^\/_yacd\/icons\?file=[a-f0-9]{64}\.png$/);
}

async function freePort() {
  const listener = net.createServer();
  await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  return port;
}

async function start(configFile, dataFile, profileKey = '', preload) {
  const port = await freePort();
  const child = spawn(
    process.execPath,
    [...(preload ? ['--require', preload] : []), path.join(__dirname, 'icon-store.cjs')],
    {
      env: {
        ...process.env,
        YACD_CONFIG_FILE: configFile,
        YACD_PROFILE_KEY: profileKey,
        YACD_ICON_DATA_FILE: dataFile,
        YACD_ICON_PORT: String(port),
      },
      stdio: 'ignore',
    },
  );
  const url = `http://127.0.0.1:${port}/_yacd/icons`;
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      await fetch(url);
      return { child, url };
    } catch {
      if (child.exitCode !== null) throw new Error('Icon server exited early');
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }
  child.kill();
  throw new Error('Icon server did not start');
}

async function change(url, method, body) {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  assert.equal(response.status, 200);
  return response.json();
}

test('a migrated configuration keeps its icons after the configuration path changes', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'yacd-icons-'));
  const firstConfig = path.join(directory, 'first.yaml');
  const secondConfig = path.join(directory, 'second.yaml');
  const dataFile = path.join(directory, 'data', 'icons.json');
  fs.writeFileSync(firstConfig, 'proxies: []\n');
  fs.writeFileSync(secondConfig, 'proxies: []\n');

  let instance;
  try {
    instance = await start(firstConfig, dataFile);
    let state = await (await fetch(instance.url)).json();
    assert.equal(state.initialized, false);
    state = await change(instance.url, 'POST', { icons: { Global: iconURL('a') } });
    if (state.missing.length) state = await (await fetch(instance.url)).json();
    assertLocalIcon(state.icons.Global);
    state = await change(instance.url, 'PATCH', { group: 'Global', url: null });
    assert.deepEqual(state.icons, {});
    state = await change(instance.url, 'POST', {
      icons: { Global: iconURL('old') },
    });
    assert.deepEqual(state.icons, {});
    const librariesURL = instance.url.replace('/icons', '/libraries');
    const library = {
      name: 'Example icons',
      source: 'https://example.com/icons.json',
      kind: 'json',
      icons: [{ name: 'Example', category: 'Test', url: iconURL('icon') }],
    };
    let libraryState = await change(librariesURL, 'POST', library);
    assert.equal(libraryState.libraries.length, 1);
    const libraryId = libraryState.libraries[0].id;
    instance.child.kill();

    instance = await start(secondConfig, dataFile);
    state = await (await fetch(instance.url)).json();
    assert.equal(state.initialized, true);
    assert.deepEqual(state.icons, {});
    state = await change(instance.url, 'PATCH', {
      group: 'Global',
      url: iconURL('b'),
    });
    assertLocalIcon(state.icons.Global);
    libraryState = await (await fetch(instance.url.replace('/icons', '/libraries'))).json();
    assert.equal(libraryState.libraries[0].id, libraryId);
    libraryState = await change(instance.url.replace('/icons', '/libraries'), 'DELETE', {
      id: libraryId,
    });
    assert.deepEqual(libraryState.libraries, []);
    instance.child.kill();

    instance = await start(firstConfig, dataFile);
    state = await (await fetch(instance.url)).json();
    assert.equal(state.initialized, true);
    assertLocalIcon(state.icons.Global);
  } finally {
    instance?.child.kill();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('a legacy manual profile key migrates to a selectable template', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'yacd-profile-'));
  const dataFile = path.join(directory, 'data', 'icons.json');
  let instance;
  try {
    instance = await start('', dataFile, 'openwrt-main');
    let state = await (await fetch(instance.url)).json();
    assert.equal(state.profile.name, 'openwrt-main');
    state = await change(instance.url, 'PATCH', {
      group: 'Google',
      url: iconURL('google'),
    });
    assertLocalIcon(state.icons.Google);
    instance.child.kill();

    instance = await start('', dataFile, 'openwrt-other');
    state = await (await fetch(instance.url)).json();
    assertLocalIcon(state.icons.Google);
    const templatesURL = instance.url.replace('/icons', '/templates');
    const templates = await (await fetch(templatesURL)).json();
    assert.equal(templates.templates[0].name, 'openwrt-main');
    instance.child.kill();

    instance = await start('', dataFile, 'openwrt-main');
    state = await (await fetch(instance.url)).json();
    assertLocalIcon(state.icons.Google);
  } finally {
    instance?.child.kill();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('templates can be created, selected, renamed, and deleted without a config file', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'yacd-templates-'));
  const dataFile = path.join(directory, 'data', 'icons.json');
  let instance;
  try {
    instance = await start('', dataFile);
    const templatesURL = instance.url.replace('/icons', '/templates');
    let templates = await (await fetch(templatesURL)).json();
    assert.equal(templates.templates.length, 1);
    const originalId = templates.activeId;
    const savedA = await change(instance.url, 'PATCH', { group: 'Google', url: iconURL('a') });

    templates = await change(templatesURL, 'POST', { name: '另一份配置' });
    const secondId = templates.activeId;
    assert.notEqual(secondId, originalId);
    let state = await (await fetch(instance.url)).json();
    assert.deepEqual(state.icons, {});
    assert.equal(state.initialized, true);
    const savedB = await change(instance.url, 'PATCH', { group: 'Google', url: iconURL('b') });
    assert.notEqual(savedA.icons.Google, savedB.icons.Google);

    templates = await change(templatesURL, 'PATCH', { id: secondId, name: '重命名模板' });
    assert.equal(templates.templates.find((item) => item.id === secondId).name, '重命名模板');
    templates = await change(templatesURL, 'PATCH', { id: originalId });
    assert.equal(templates.activeId, originalId);
    const staleWrite = await fetch(instance.url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ group: 'Wrong', url: iconURL('wrong'), templateId: secondId }),
    });
    assert.equal(staleWrite.status, 409);
    state = await (await fetch(instance.url)).json();
    assert.equal(state.icons.Google, savedA.icons.Google);

    templates = await change(templatesURL, 'DELETE', { id: secondId });
    assert.equal(templates.templates.length, 1);
    const lastDelete = await fetch(templatesURL, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: originalId }),
    });
    assert.equal(lastDelete.status, 400);
    instance.child.kill();

    instance = await start('', dataFile);
    templates = await (await fetch(instance.url.replace('/icons', '/templates'))).json();
    assert.equal(templates.activeId, originalId);
    state = await (await fetch(instance.url)).json();
    assertLocalIcon(state.icons.Google);
  } finally {
    instance?.child.kill();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('migration preserves every icon set in an older data file', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'yacd-old-profiles-'));
  const dataFile = path.join(directory, 'data', 'icons.json');
  fs.mkdirSync(path.dirname(dataFile));
  fs.writeFileSync(
    dataFile,
    JSON.stringify({
      version: 1,
      profiles: {
        first: { icons: { A: iconURL('a') } },
        second: { icons: { B: iconURL('b') } },
      },
    }),
  );
  let instance;
  try {
    instance = await start('', dataFile);
    const templatesURL = instance.url.replace('/icons', '/templates');
    const templates = await (await fetch(templatesURL)).json();
    assert.equal(templates.templates.length, 2);
    const firstIcon = (await (await fetch(instance.url)).json()).icons.A;
    assertLocalIcon(firstIcon);
    assert.equal(
      (await fetch(`http://127.0.0.1:${new URL(instance.url).port}${firstIcon}`)).status,
      200,
    );
    await change(templatesURL, 'PATCH', { id: 'second' });
    assertLocalIcon((await (await fetch(instance.url)).json()).icons.B);
  } finally {
    instance?.child.kill();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('external icons persist as real files across offline restarts and failed replacements', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'yacd-asset-'));
  const dataFile = path.join(directory, 'icons.json');
  const mock = path.join(directory, 'mock.cjs');
  const bytes = fs.readFileSync(path.join(__dirname, 'oasisic', 'OpenAI.png'));
  const source = 'https://icons.example/image';
  fs.writeFileSync(
    mock,
    [
      "const { Readable } = require('node:stream');",
      "const image = require('node:fs').readFileSync(" +
        JSON.stringify(path.join(__dirname, 'oasisic', 'OpenAI.png')) +
        ');',
      "require('node:https').get = (url, opts, callback) => {",
      "  const body = url.pathname === '/image' ? image : Buffer.from('<html>error</html>');",
      '  const res = Readable.from([body]);',
      '  res.statusCode = 200; res.headers = {};',
      '  setTimeout(() => callback(res), 50); return res;',
      '};',
    ].join('\n'),
  );
  let instance;
  try {
    instance = await start('', dataFile, '', mock);
    const [saved] = await Promise.all([
      change(instance.url, 'PATCH', { group: 'Media', url: source }),
      change(instance.url, 'PATCH', { group: 'Other', url: iconURL('a') }),
    ]);
    const local = saved.icons.Media;
    assertLocalIcon(local);
    assert.deepEqual(fs.readdirSync(path.join(directory, 'icon-assets')), [local.split('=')[1]]);
    for (const invalid of ['https://icons.example/error', 'http://127.0.0.1/image']) {
      const bad = await fetch(instance.url, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ group: 'Media', url: invalid }),
      });
      assert.equal(bad.status, 422);
    }
    instance.child.kill();
    fs.writeFileSync(mock, "require('node:https').get = () => process.exit(99);");
    instance = await start('', dataFile, '', mock);
    const recovered = await (await fetch(instance.url)).json();
    assert.deepEqual(recovered.icons, { Media: local, Other: local });
    const reused = await change(instance.url, 'PATCH', { group: 'Reused', url: source });
    assert.equal(reused.icons.Reused, local);
    const response = await fetch(new URL(local, instance.url));
    assert.equal(response.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  } finally {
    instance?.child.kill();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('one broken icon never prevents migration of inactive templates or leaks remote URLs into icons', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'yacd-backfill-'));
  let instance;
  try {
    const dataFile = path.join(directory, 'icons.json');
    const invalid = 'http://127.0.0.1/unavailable';
    fs.writeFileSync(
      dataFile,
      JSON.stringify({
        version: 1,
        profiles: {
          first: { icons: { Bad: invalid, A: iconURL('a') } },
          second: { icons: { B: iconURL('b') } },
        },
      }),
    );
    instance = await start('', dataFile);
    const state = await (await fetch(instance.url)).json();
    assert.deepEqual(state.missing, ['Bad']);
    assertLocalIcon(state.icons.A);
    assert.equal(state.icons.Bad, undefined);
    const { profiles } = JSON.parse(fs.readFileSync(dataFile));
    assert.equal(profiles.first.icons.Bad, invalid);
    assertLocalIcon(profiles.second.icons.B);
    const builtin = await fetch(instance.url + '?builtin=OpenAI.png');
    assert.equal(builtin.status, 200);
    assert.deepEqual(
      Buffer.from(await builtin.arrayBuffer()),
      fs.readFileSync(path.join(__dirname, 'oasisic', 'OpenAI.png')),
    );
  } finally {
    instance?.child.kill();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
