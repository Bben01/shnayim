const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

function harness(fetchImpl, logError = console.error) {
    const localStorage = {
        getItem(key) { return this[key] ?? null; },
        setItem(key, value) { this[key] = String(value); },
        removeItem(key) { delete this[key]; }
    };
    const context = vm.createContext({
        console: { ...console, error: logError }, window: { getSelection: () => null }, localStorage, setTimeout, clearTimeout, Intl,
        document: {
            addEventListener() {}, getElementById: () => ({}),
            body: { classList: { toggle() {}, add() {}, remove() {} } }
        },
        fetch: fetchImpl || (async () => { throw new Error('unexpected fetch'); })
    });
    vm.runInContext(script, context);
    return context;
}

const marksFor = book => JSON.parse(fs.readFileSync(path.join(root, 'data/marks-v1', book.toLowerCase() + '.json'), 'utf8'));
const GEN = marksFor('Genesis');
const apply = (ctx, text, key, book = GEN) => ctx.applySmartMarks(text, book.sheva?.[key], book.kamatzDemote?.[key]);
// Folding back sheva-na must restore the Sefaria input exactly; demoted
// qamats variants are an intentional change and are asserted separately.
const fold = s => s.replaceAll('\u05C8', '\u05B0');

test('smart sheva-na is marked at generated positions (Gen 1:1)', () => {
    const ctx = harness();
    const input = 'בְּרֵאשִׁ֖ית בָּרָ֣א אֱלֹהִ֑ים אֵ֥ת הַשָּׁמַ֖יִם וְאֵ֥ת הָאָֽרֶץ׃';
    const out = apply(ctx, input, '1:1');
    assert.ok(out.includes('\u05D1\u05BC\u05C8\u05E8'), out); // bet + dagesh + sheva-na
    assert.ok(out.includes('\u05D5\u05C8\u05D0'), out); // vav + sheva-na
    assert.equal(fold(out), input);
});

test('plain qamats qatan stays O, and sheva after it is checked (Gen 1:21)', () => {
    const ctx = harness();
    const input = 'וַיִּבְרָ֣א אֱלֹהִ֔ים אֶת־הַתַּנִּינִ֖ם הַגְּדֹלִ֑ים וְאֵ֣ת כׇּל־נֶ֣פֶשׁ הַֽחַיָּ֣ה\u05C0 הָֽרֹמֶ֡שֶׂת';
    const out = apply(ctx, input, '1:21');
    assert.ok(out.includes('כׇּל'), out); // U+05C7 untouched without a demote position
    assert.equal(fold(out), input);
});

test('Sephardic demote: qamats-variant words lose U+05C7 (Gen 9:21, 19:34)', () => {
    const ctx = harness();
    const a = 'וַיֵּ֥שְׁתְּ מִן־הַיַּ֖יִן וַיִּשְׁכָּ֑ר וַיִּתְגַּ֖ל בְּת֥וֹךְ אׇהֳלֹֽה׃';
    const aOut = apply(ctx, a, '9:21');
    assert.ok(aOut.includes('\u05D0\u05B8\u05D4\u05B3\u05DC'), aOut); // alef + U+05B8 (demoted)
    assert.ok(!aOut.includes('\u05C7'), aOut);
    assert.ok(aOut.includes('\u05D1\u05BC\u05C8'), aOut); // bet + dagesh + sheva-na
    const b = 'וַֽיְהִי֙ מִ\u05BD\u05DE\u05BC\u05C7\u05D7\u05B3\u05E8\u05B8\u05EA וַתֹּ֤אמֶר';
    const bOut = apply(ctx, b, '19:34');
    assert.ok(bOut.includes('\u05DE\u05BC\u05B8\u05D7'), bOut); // mem + dagesh + U+05B8
    assert.ok(!bOut.includes('\u05C7'), bOut);
});

test('validation: positions without the generic point are skipped, never guessed', () => {
    const ctx = harness();
    const input = 'בָּרָ֣א אֱלֹהִ֑ים';
    // 0.0 points at bet (patah + dagesh, no shewa); 9.9 is out of range.
    assert.equal(ctx.applySmartMarks(input, '0.0,9.9', ''), input);
    // Demote position on a letter holding ordinary qamats is a no-op.
    assert.equal(ctx.applySmartMarks(input, '', '0.0'), input);
});

test('ketiv/qere spans count as atoms and do not desync later marks (Gen 8:17, strip format)', () => {
    const ctx = harness();
    const input = 'כׇּל־הַחַיָּ֨ה אֲשֶֽׁר־אִתְּךָ֜ מִכׇּל־בָּשָׂ֗ר בָּע֧וֹף וּבַבְּהֵמָ֛ה וּבְכׇל־הָרֶ֛מֶשׂ הָרֹמֵ֥שׂ עַל־הָאָ֖רֶץ <span class="mam-kq"><span class="mam-kq-k">(הוצא)</span> <span class="mam-kq-q">[הַיְצֵ֣א]</span></span> אִתָּ֑ךְ וְשָֽׁרְצ֣וּ בָאָ֔רֶץ וּפָר֥וּ וְרָב֖וּ עַל־הָאָֽרֶץ׃';
    const out = apply(ctx, input, '8:17');
    const expectedCount = GEN.sheva['8:17'].split(',').length;
    assert.equal((out.match(/\u05C8/g) || []).length, expectedCount, out);
    assert.ok(out.includes('\u05EA\u05BC\u05C8'), out); // tav + dagesh + sheva-na in אִתְּךָ
    assert.ok(out.includes('(\u05D4\u05D5\u05E6\u05D0)'), out); // ketiv atom itself untouched
    assert.equal(fold(out), input);
});

test('app parsha-break spans and {ס} markers do not count as atoms', () => {
    const ctx = harness();
    const withSpan = '<span class="parsha-break petuhah-marker">פ</span> וְאֵ֥ת';
    assert.ok(ctx.applySmartMarks(withSpan, '0.0', '').includes('ו׈אֵ֥ת'));
    const withMarker = 'בָּרָ֣א {ס} וְאֵ֥ת';
    const out = ctx.applySmartMarks(withMarker, '1.0', '');
    assert.ok(out.includes('ו׈אֵ֥ת'), out);
});

test('integration: marks apply over processData output with parsha marker spans', () => {
    const ctx = harness();
    const cJson = {
        indexTitle: 'Genesis', sections: ['1', '1'],
        versions: [{ language: 'he', isPrimary: true, text: [['בְּרֵאשִׁית בָּרָ֣א{פ} וְאֵ֥ת הָאָֽרֶץ׃']] }]
    };
    const oJson = {
        indexTitle: 'Onkelos Genesis', sections: ['1', '1'],
        versions: [{ language: 'he', isPrimary: true, text: [['t1']] }]
    };
    const rows = ctx.processData(cJson, oJson, null, null);
    assert.equal(rows.length, 1);
    assert.ok(rows[0].h.includes('parsha-break'), rows[0].h);
    // Atoms: 0 בְּרֵאשִׁית, 1 בָּרָ֣א, [marker span], 2 וְאֵ֥ת, 3 הָאָֽרֶץ
    const out = ctx.applySmartMarks(rows[0].h, '0.0,2.0', '');
    assert.ok(out.includes('\u05D1\u05BC\u05C8\u05E8'), out);
    assert.ok(out.includes('\u05D5\u05C8\u05D0'), out);
    assert.equal((out.match(/\u05C8/g) || []).length, 2, out);
});

test('sheva-na is shown as sheva + lower dot, and copying restores the plain text', () => {
    const ctx = harness();
    const plain = '\u05D1\u05B0 \u05D5\u05B0\u05BD\u05D0 \u05DB\u05C7\u05DC';
    const shown = ctx.encodeShevaNa('\u05D1\u05C8 \u05D5\u05C8\u05BD\u05D0 \u05DB\u05C7\u05DC');
    assert.equal(shown, '\u05D1\u05B0\u05C5 \u05D5\u05B0\u05C5\u034F\u05BD\u05D0 \u05DB\u05C7\u05DC');
    assert.equal(ctx.stripShevaNaForCopy(shown), plain);
});

test('loadBookMarks retries on failure and caches a successful response', async () => {
    const seen = [];
    const errors = [];
    const ctx = harness(async url => {
        seen.push(url);
        if (seen.length === 1) return { ok: false, status: 503 };
        return { ok: true, json: async () => GEN };
    }, err => errors.push(err.message));
    assert.equal(await ctx.loadBookMarks('Genesis'), null);
    assert.match(errors[0], /Genesis: 503/);
    assert.equal(await ctx.loadBookMarks('Genesis'), GEN);
    assert.equal(await ctx.loadBookMarks('Genesis'), GEN);
    assert.deepEqual(seen, ['data/marks-v1/genesis.json', 'data/marks-v1/genesis.json']);
});

test('a late marks response cannot overwrite a newer aliyah', async () => {
    let releaseMarks;
    const marks = new Promise(resolve => { releaseMarks = resolve; });
    const ctx = harness();
    const rendered = [];
    Object.assign(ctx, { marks, rendered });
    await vm.runInContext(`(async () => {
        state.aliyotRefs = ['Genesis 1:1', 'Genesis 1:2'];
        updateUI = prefetchRemainingAliyot = recordVerseCount = () => {};
        PersistentCache.get = ref => ref.endsWith(':2') ? ['new'] : null;
        fetchAliyahData = async () => ['old'];
        loadBookMarks = () => marks;
        renderAliyah = data => rendered.push(data[0]);
        const earlier = loadAliyah(0);
        await Promise.resolve();
        state.smartMarks = false;
        await loadAliyah(1);
        globalThis.earlier = earlier;
    })()`, ctx);
    releaseMarks(GEN);
    await ctx.earlier;
    assert.deepEqual(rendered, ['new']);
});

test('shipped dataset: pinned, well-formed, expected counts', () => {
    const expectedSheva = { Genesis: 4502, Exodus: 4049, Leviticus: 3039, Numbers: 4169, Deuteronomy: 3737 };
    let demoteTotal = 0;
    for (const [book, count] of Object.entries(expectedSheva)) {
        const data = marksFor(book);
        assert.equal(data.v, 1);
        assert.equal(data.book, book);
        assert.equal(data.mam, '053cd9b6f5e83e39902bfe280f0887d824499680');
        const positions = Object.values(data.sheva).join(',').split(',').filter(Boolean);
        assert.equal(positions.length, count, book);
        for (const p of positions) assert.match(p, /^\d+\.\d+$/, p);
        demoteTotal += Object.values(data.kamatzDemote).join(',').split(',').filter(Boolean).length;
    }
    assert.equal(demoteTotal, 89);
    assert.equal(GEN.kamatzDemote['9:21'], '6.0');
    assert.equal(GEN.kamatzDemote['19:34'], '1.1');
});

test('pronunciation assets are available on a fresh service-worker install offline', async () => {
    const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
    const seen = new Set();
    const handlers = {};
    vm.runInNewContext(sw, {
        self: { addEventListener(type, cb) { handlers[type] = cb; }, skipWaiting() {} },
        caches: { async open() { return { addAll(requests) {
            for (const { url } of requests) {
                assert.ok(fs.existsSync(path.join(root, url)), url);
                seen.add(url);
            }
        } }; } },
        Request: class { constructor(url) { this.url = url; } }
    });
    let installed;
    handlers.install({ waitUntil(promise) { installed = promise; } });
    await installed;
    for (const asset of ['fonts/TaameyD-Shnayim.woff2', ...fs.readdirSync(path.join(root, 'data/marks-v1')).map(name => `data/marks-v1/${name}`)]) {
        assert.ok(seen.has(`./${asset}`), asset);
    }
});

test('service worker is cache-first, fills misses, and bypasses the Sefaria API', async () => {
    const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
    assert.match(sw, /shnayim-static-v26/);
    const handlers = {};
    const cached = { tag: 'cached' };
    const network = { ok: true, tag: 'network', clone() { return network; } };
    let fetchCount = 0;
    const puts = [];
    vm.runInNewContext(sw, {
        self: { addEventListener(type, cb) { handlers[type] = cb; }, skipWaiting() {}, clients: { claim() {} } },
        caches: {
            async open() { return { addAll() {}, put(req, res) { puts.push([req, res]); } }; },
            async match(req) { return req.url.endsWith('/index.html') ? cached : undefined; }
        },
        fetch: async () => { fetchCount++; return network; },
        Request: class { constructor(url) { this.url = url; } },
        URL
    });
    const call = req => {
        let response;
        handlers.fetch({ request: req, respondWith(p) { response = p; } });
        return response;
    };
    // Cache hit: served without touching the network.
    assert.equal(await call({ url: 'https://example.test/index.html' }), cached);
    assert.equal(fetchCount, 0);
    // Cache miss: fetched once and stored for next time.
    assert.equal(await call({ url: 'https://example.test/fonts/TaameyD-Shnayim.woff2' }), network);
    assert.equal(fetchCount, 1);
    assert.deepEqual(puts.map(([, res]) => res), [network]);
    // API calls are left to the network/client cache entirely.
    assert.equal(call({ url: 'https://www.sefaria.org/api/texts/Genesis%201:1' }), undefined);
    assert.equal(fetchCount, 1);
});

test('activating a new version leaves caches of other apps on the origin alone', async () => {
    const handlers = {};
    const deleted = [];
    vm.runInNewContext(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), {
        self: { addEventListener(type, cb) { handlers[type] = cb; }, clients: { claim() {} } },
        caches: {
            async keys() { return ['shnayim-static-v3', 'shnayim-static-v26', 'other-app-v1']; },
            async delete(key) { deleted.push(key); }
        }
    });
    const pending = [];
    handlers.activate({ waitUntil(promise) { pending.push(promise); } });
    await Promise.all(pending);
    assert.deepEqual(deleted, ['shnayim-static-v3']);
});

test('a manual refresh replaces nothing unless every asset downloads', async () => {
    for (const broken of ['./data/marks-v1/exodus.json', null]) {
        const handlers = {};
        const puts = [];
        vm.runInNewContext(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), {
            self: { addEventListener(type, cb) { handlers[type] = cb; } },
            caches: { async open() { return { async put(url) { puts.push(url); } }; } },
            fetch: async url => ({ ok: url !== broken })
        });
        let done, reply;
        handlers.message({
            data: { type: 'refresh-assets' }, waitUntil(promise) { done = promise; },
            ports: [{ postMessage(message) { reply = message; } }]
        });
        await done;
        assert.equal(reply.refreshed, !broken);
        assert.equal(puts.includes('./index.html'), !broken);
        if (broken) assert.deepEqual(puts, []);
    }
});
