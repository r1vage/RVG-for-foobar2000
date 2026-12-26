'use strict';
// Tests for the logic that writes tags or lyrics, or adds up listening history.
// Runs the real code from rivage/ against small fakes: node tests/run.js

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.join(__dirname, '..', 'rivage') + path.sep;
const read = (file) => fs.readFileSync(ROOT + file, 'utf8');

// Source of one top-level function, to test a panel script that cannot load outside foobar2000.
function functionSource(src, name) {
    const start = src.indexOf('function ' + name + '(');
    assert(start >= 0, 'no function ' + name);
    let depth = 0;
    for (let i = src.indexOf('{', start); ; i++) {
        if (src[i] === '{') depth++;
        if (src[i] === '}' && --depth === 0) return src.slice(start, i + 1);
    }
}

function loadFunctions(file, names, returned, params = [], args = []) {
    const src = read(file);
    const body = names.map((name) => functionSource(src, name)).join('\n');
    return new Function(...params, body + '\nreturn ' + returned + ';')(...args);
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// ---- Lyrics ----

const parseLrc = loadFunctions('lyrics_panel.js', ['parse_karaoke_words', 'parse_lrc'], 'parse_lrc');

test('[offset:] makes lyrics earlier when positive, later when negative', () => {
    assert.strictEqual(parseLrc('[offset:500]\n[00:10.00]x')[0].t, 9500);
    assert.strictEqual(parseLrc('[offset:+500]\n[00:10.00]x')[0].t, 9500);
    assert.strictEqual(parseLrc('[offset:-500]\n[00:10.00]x')[0].t, 10500);
    assert.strictEqual(parseLrc('[00:10.00]x')[0].t, 10000);
});

const pick = loadFunctions('lyrics_panel.js', ['norm', 'pick_best_lrclib_match'], 'pick_best_lrclib_match',
    ['LRCLIB_MAX_LENGTH_DIFFERENCE'], [5]);
const SYNCED = '[00:01.00]a';

test('a different song is never picked for lyrics', () => {
    const other = { artistName: 'Other Band', trackName: 'Other Song', syncedLyrics: SYNCED };
    assert.strictEqual(pick([other], { artist: 'My Band', title: 'My Song' }), null);
});

test('non-Latin names are compared, not treated as empty', () => {
    const right = { artistName: 'Кино', trackName: 'Группа крови', syncedLyrics: SYNCED };
    const wrong = { artistName: 'Другая', trackName: 'Чужая', syncedLyrics: SYNCED };
    assert.strictEqual(pick([wrong, right], { artist: right.artistName, title: right.trackName }), right);
});

test('case, punctuation and accents do not stop a match; synced wins', () => {
    const plain = { artistName: 'Björk!', trackName: 'Army of Me', plainLyrics: 'x' };
    const synced = { artistName: 'bjork', trackName: 'army of me', syncedLyrics: SYNCED };
    assert.strictEqual(pick([plain], { artist: 'Bjork', title: 'army  of me' }), plain);
    assert.strictEqual(pick([plain, synced], { artist: 'Bjork', title: 'Army of Me' }), synced);
});

test('lyrics for a recording of another length are not picked', () => {
    const song = (duration) => ({ artistName: 'A', trackName: 'B', syncedLyrics: SYNCED, duration });
    const want = { artist: 'A', title: 'B', duration: 200 };
    const [live, right, unknown] = [song(260), song(203), song(undefined)];
    assert.strictEqual(pick([live], want), null);
    assert.strictEqual(pick([live, right], want), right);
    assert.strictEqual(pick([unknown], want), unknown);
    assert.strictEqual(pick([live], { artist: 'A', title: 'B', duration: 0 }), live, 'a stream has no length');
});

test('a track without lyrics does not keep the previous track\'s', () => {
    const src = functionSource(read('lyrics_panel.js'), 'load_lyrics_for_track');
    const current = new Function('found', `
        let current_data = 'previous', current_handle_ref, current_handle_key, current_fields, current_track_key;
        let search_overlay, search_links, search_scroll;
        const request_token = 1, STATE = {}, opt_auto_fetch = false, upgrade_attempted = {};
        const invalidate_online_requests = () => { }, track_fields = () => ({}), track_key = () => '', handle_key = () => '';
        const read_tag_lyrics = () => found, read_file_lyrics = () => null, set_state = () => { };
        const apply_data = (data) => { current_data = data; };
        ` + src + '\nload_lyrics_for_track({}); return current_data;');
    assert.strictEqual(current(null), null);
    const own = { synced: true, plain: 'x' };
    assert.strictEqual(current(own), own);
});

test('lyrics tags are read in full, and an answer without text is never saved', () => {
    const asked = [];
    loadFunctions('lyrics_panel.js', ['read_tag_lyrics'], 'read_tag_lyrics')({ GetFileInfo: (full) => { asked.push(full); return null; } });
    assert.deepStrictEqual(asked, [true]);

    let writes = 0;
    const save = loadFunctions('lyrics_panel.js', ['save_lyrics'], 'save_lyrics',
        ['opt_save_mode', 'SaveMode', 'write_file_lyrics', 'write_tag_lyrics'],
        [3, { File: 1, Tag: 2, Both: 3 }, () => { writes++; }, () => { writes++; }]);
    save({}, { synced: false, plain: '' });
    assert.strictEqual(writes, 0);
    save({}, { synced: false, plain: 'x' });
    assert.strictEqual(writes, 2);

    let answer;
    loadFunctions('lyrics_panel.js', ['fetch_online'], 'fetch_online',
        ['lrclib_get', 'lrclib_search', 'lrclib_item_to_data', 'pick_best_lrclib_match', 'request_is_current'],
        [(f, t, cb) => cb({}), (f, t, cb) => cb([]), () => ({ synced: false, plain: '' }), () => null, () => true]
    )({}, 1, (data) => { answer = data; });
    assert.strictEqual(answer, null);
});

// Runs load_lyrics_for_track with local lyrics and an online answer; returns what it did.
function lyricsLoad(local, online, force, forceSave) {
    const log = [];
    const load = loadFunctions('lyrics_panel.js', ['load_lyrics_for_track'], 'load_lyrics_for_track', [
        'read_tag_lyrics', 'read_file_lyrics', 'fetch_online', 'apply_data', 'save_lyrics', 'set_state', 'STATE',
        'opt_auto_fetch', 'upgrade_attempted', 'invalidate_online_requests', 'track_fields', 'track_key', 'handle_key',
        'mark_upgrade_attempted', 'request_is_current', 'clear_current_source', 'search_overlay', 'search_links',
        'search_scroll', 'current_handle_ref', 'current_handle_key', 'current_fields', 'current_track_key', 'request_token'
    ], [
        () => local, () => null, (fields, token, cb) => cb(online), (d) => log.push('show ' + d.id),
        (handle, d) => log.push('save ' + d.id), () => log.push('state'), {}, true, {}, () => { }, () => ({}), () => 'key',
        () => 'handle', () => { }, () => true, () => { }
    ]);
    load({}, force, forceSave);
    return log.join(', ');
}

test('fetched lyrics only get saved when there were none or they upgrade to synced', () => {
    const localSynced = { id: 'localSynced', synced: true, plain: 'x' };
    const localPlain = { id: 'localPlain', synced: false, plain: 'x' };
    const onlineSynced = { id: 'onlineSynced', synced: true };
    const onlinePlain = { id: 'onlinePlain', synced: false };
    assert.strictEqual(lyricsLoad(localSynced, onlinePlain, true), 'show localSynced, show onlinePlain');
    assert.strictEqual(lyricsLoad(localSynced, onlineSynced, true), 'show localSynced, show onlineSynced');
    assert.strictEqual(lyricsLoad(localSynced, onlineSynced, false), 'show localSynced');
    assert.strictEqual(lyricsLoad(localPlain, onlinePlain, false), 'show localPlain');
    assert.strictEqual(lyricsLoad(localPlain, onlineSynced, false), 'show localPlain, show onlineSynced, save onlineSynced');
    assert.strictEqual(lyricsLoad(null, onlinePlain, false), 'state, show onlinePlain, save onlinePlain');
    assert.strictEqual(lyricsLoad(localSynced, null, true), 'show localSynced');
});

test('a forced save replaces lyrics but never synced with plain', () => {
    const localSynced = { id: 'localSynced', synced: true, plain: 'x' };
    const localPlain = { id: 'localPlain', synced: false, plain: 'x' };
    assert.strictEqual(lyricsLoad(localSynced, { id: 'onlinePlain', synced: false }, true, true), 'show localSynced, show onlinePlain');
    assert.strictEqual(lyricsLoad(localSynced, { id: 'onlineSynced', synced: true }, true, true), 'show localSynced, show onlineSynced, save onlineSynced');
    assert.strictEqual(lyricsLoad(localPlain, { id: 'onlinePlain', synced: false }, true, true), 'show localPlain, show onlinePlain, save onlinePlain');
});

// ---- Last.fm ----

const abbr = loadFunctions('lastfm_panel.js', ['group', 'abbr'], 'abbr');

test('big counts round into the next unit instead of showing 1000 of the smaller one', () => {
    assert.deepStrictEqual([9999, 950000, 999950, 1e6, 999950000, 1234567].map(abbr),
        ['9 999', '950.0K', '1M', '1M', '1B', '1.2M']);
});

// ---- Tagger ----

const sortForPairing = loadFunctions('musicbrainz_tagger.js', ['comparePaths', 'sortForPairing'], 'sortForPairing');
const selection = (rows) => rows.map((row, i) => ({ srcIndex: i, path: row[0], disc: row[1], track: row[2] }));
const pairedPaths = (rows) => { const order = selection(rows); sortForPairing(order); return order.map((o) => o.path).join(' '); };

test('a multi-disc album without disc tags stays disc by disc', () => {
    assert.strictEqual(pairedPaths([['2/02', 0, 2], ['1/01', 0, 1], ['2/01', 0, 1], ['1/02', 0, 2]]), '1/01 1/02 2/01 2/02');
});

test('files without track numbers pair in number order, not 1, 10, 2', () => {
    assert.strictEqual(pairedPaths([['10-x', 0, 0], ['2-x', 0, 0], ['1-x', 0, 0]]), '1-x 2-x 10-x');
});

test('tagged tracks follow their disc and track numbers, not their paths', () => {
    assert.strictEqual(pairedPaths([['b', 1, 2], ['z', 1, 1], ['a', 2, 1]]), 'z b a');
});

const cleanSpaces = loadFunctions('shared/panel_helpers.js', ['cleanSpaces'], 'cleanSpaces');
const tagValues = loadFunctions('musicbrainz_tagger.js', ['rawValues', 'currentValues'], '{ raw: rawValues, clean: currentValues }', ['cleanSpaces'], [cleanSpaces]);

test('undo keeps a tag value as stored while the diff compares it tidied', () => {
    const info = { MetaFind: () => 0, MetaValueCount: () => 2, MetaValue: (idx, i) => ['A  B', ''][i] };
    assert.deepStrictEqual(tagValues.raw(info, 'TITLE'), ['A  B']);
    assert.deepStrictEqual(tagValues.clean(info, 'TITLE'), ['A B']);
});

const buildWritePayloads = loadFunctions('musicbrainz_tagger.js', ['buildWritePayloads'], 'buildWritePayloads');

test('each file gets its own tags, and undo clears a tag it did not have', () => {
    // Paired order is the reverse of selection order: pair 0 is file 2.
    const pairs = [{ srcIndex: 2 }, { srcIndex: 0 }, { srcIndex: 1 }];
    const title = { perTrack: [
        { tagName: 'TITLE', to: ['Third'], raw: ['old 3'], willChange: true },
        { tagName: 'TITLE', to: ['First'], raw: [], willChange: true },
        { tagName: 'TITLE', to: ['Second'], raw: ['Second'], willChange: false }
    ] };
    const artists = { perTrack: [
        { tagName: 'ARTIST', to: ['A', 'B'], raw: ['A', 'B', 'C'], willChange: true },
        { tagName: 'ARTIST', to: ['A'], raw: ['A'], willChange: false },
        { tagName: 'ARTIST', to: ['A'], raw: ['A'], willChange: false }
    ] };
    const built = buildWritePayloads([title, artists], pairs, 3);
    assert.deepStrictEqual(built.payload, [{ TITLE: 'First' }, {}, { TITLE: 'Third', ARTIST: ['A', 'B'] }]);
    assert.deepStrictEqual(built.undoPayload, [{ TITLE: '' }, {}, { TITLE: 'old 3', ARTIST: ['A', 'B', 'C'] }]);
});

const newValuesFor = loadFunctions('musicbrainz_tagger.js',
    ['joinCredit', 'joinCreditSort', 'creditIds', 'labelValues', 'formatReleaseDate', 'releaseTypes', 'mediaSummary', 'newValuesFor'],
    'newValuesFor', ['cleanSpaces', 'dateStyle'], [cleanSpaces, 'year']);
const field = (id) => ({ id: id });

test('a release becomes tag values; a vinyl side letter never becomes the track number', () => {
    const credit = [{ name: 'A', joinphrase: ' & ', artist: { id: 'a1', 'sort-name': 'A, The' } }, { artist: { id: 'b1', name: 'B' } }];
    const medium = { position: 2, format: 'Vinyl', 'track-count': 6 };
    const release = {
        id: 'rel', title: ' Some  Album ', date: '1997-05-21', 'artist-credit': credit, media: [{}, medium],
        'release-group': { id: 'rg', 'first-release-date': '1997-05-21', 'primary-type': 'Album', 'secondary-types': ['Live'] },
        'label-info': [{ label: { name: 'L' }, 'catalog-number': 'C1' }, { label: { name: 'L' }, 'catalog-number': 'C2' }]
    };
    const mbTrack = { medium: medium, mediumIndex: 1, track: { id: 't', number: 'B2', position: 5, title: 'Song', recording: { id: 'r', 'artist-credit': credit } } };
    const value = (id) => newValuesFor(field(id), release, mbTrack);

    assert.deepStrictEqual(value('tracknumber'), ['5']);
    assert.deepStrictEqual(value('discnumber'), ['2']);
    assert.deepStrictEqual(value('totaltracks'), ['6']);
    assert.deepStrictEqual(value('totaldiscs'), ['2']);
    assert.deepStrictEqual(value('album'), ['Some Album']);
    assert.deepStrictEqual(value('date'), ['1997'], 'year-only applies to Date');
    assert.deepStrictEqual(value('originaldate'), ['1997-05-21'], 'and never to the original date');
    assert.deepStrictEqual(value('artist'), ['A & B']);
    assert.deepStrictEqual(value('artistsort'), ['A, The & B']);
    assert.deepStrictEqual(value('musicbrainz_artistid'), ['a1', 'b1']);
    assert.deepStrictEqual(value('label'), ['L']);
    assert.deepStrictEqual(value('catalognumber'), ['C1', 'C2']);
    assert.deepStrictEqual(value('releasetype'), ['album', 'live']);
    assert.deepStrictEqual(newValuesFor(field('title'), release, null), [], 'no paired track, no per-track value');
});

test('plain punctuation replaces typographic characters only when it is on', () => {
    const tidy = (on) => loadFunctions('musicbrainz_tagger.js', ['tidyPunctuation'], 'tidyPunctuation', ['plainPunctuation'], [on]);
    const text = '\u2018I\u2019m\u2019 \u201cso\u201d 7\u2033 A\u2010B 1990\u20131999\u2026 \u00ab\u041a\u0438\u043d\u043e\u00bb \u00e9';
    assert.strictEqual(tidy(true)(text), '\'I\'m\' "so" 7" A-B 1990-1999... \u00ab\u041a\u0438\u043d\u043e\u00bb \u00e9');
    assert.strictEqual(tidy(false)(text), text);
});

test('the review compares and writes the plain text, so a file that has it is left alone', () => {
    const run = (stored, info = {}) => {
        const field = { id: 'title', tag: 'TITLE', scope: 'track', def: true };
        return new Function('stored', 'field', 'info', `
            const plainPunctuation = true, FIELD_DEFS = [field], pairs = [{ srcIndex: 0, mb: {} }];
            const selection = { handles: [{ GetFileInfo: () => info }] };
            const resolveTagName = () => 'TITLE', currentValues = () => [stored], rawValues = currentValues;
            const newValuesFor = () => ['I\\u2019m\\u2026'], storedFieldEnabled = () => true;
            let fields;
            ` + ['tidyPunctuation', 'sameValues', 'displayValues', 'buildFields']
            .map((name) => functionSource(read('musicbrainz_tagger.js'), name)).join('\n') +
            '\nconst unreadable = buildFields({}, true); return Object.assign({ unreadable }, fields[0].perTrack[0]);')(stored, field, info);
    };
    assert.strictEqual(run("I'm...").willChange, false);
    assert.strictEqual(run('I\u2019m\u2026').willChange, true);
    assert.deepStrictEqual(run('x').to, ["I'm..."]);
    assert.strictEqual(run('x').unreadable, 0);
    // A file whose tags cannot be read is never written, so undo cannot blank it.
    assert.strictEqual(run('x', null).willChange, false);
    assert.strictEqual(run('x', null).unreadable, 1);
});

// The tagger's own request flow against a host that answers when the test says so.
function taggerReleases(cached) {
    const adopted = [], sent = [];
    const api = new Function('window', 'utils', 'cached', 'adopted', 'sent', read('shared/serial_request_queue.js') + `
        let generation = 1, busy = false, statusText = '', statusIsError = false;
        const selection = {}, MB_ROOT = '', INC_FULL = '';
        const isUuid = () => true, cachedRelease = (id) => cached[id], storeRelease = () => { }, rebuildRows = () => { };
        const adoptRelease = (release) => adopted.push(release.id);
        const requests = SerialRequestQueue.create({ intervalMs: 0, timeoutMs: 1000, headers: () => '', isActive: () => true,
            generation: () => generation, onFailure: () => { }, onSent: (context) => sent.push(context.mbid) });
        ` + ['abortRequests', 'chooseRelease', 'handleReleaseResponse']
        .map((name) => functionSource(read('musicbrainz_tagger.js'), name)).join('\n') + `
        return { choose: chooseRelease, requests, answer(taskId, id) {
            const context = requests.take(taskId);
            if (context) handleReleaseResponse(context, { id });
        } };`)({ SetTimeout: () => 1, ClearTimeout() { } }, { HTTPRequestAsync: () => sent.length }, cached, adopted, sent);
    return Object.assign(api, { adopted, sent });
}

test('a release that loads late never replaces the one chosen after it', () => {
    const tagger = taggerReleases({ B: { id: 'B' } });
    tagger.choose('A');
    tagger.choose('B');
    tagger.answer(0, 'A');
    assert.deepStrictEqual(tagger.adopted, ['B']);
});

test('choosing another release keeps waiting while MusicBrainz asks for a pause', () => {
    const tagger = taggerReleases({});
    tagger.requests.block(60000);
    tagger.choose('A');
    assert.deepStrictEqual(tagger.sent, []);
});

// ---- Web request ----

// Starts one XmlHttpGet.get against a fake XMLHTTP; returns the handles a test needs to drive it.
function xmlHttpHarness(openThrows) {
    const timers = new Map();
    let nextId = 1;
    const calls = [];
    const http = {
        aborted: 0, readyState: 0, status: 0, responseText: '',
        open: () => { if (openThrows) throw new Error('no network'); },
        setRequestHeader: () => { }, send: () => { }, abort: () => { http.aborted++; },
        getResponseHeader: () => '7'
    };
    const window = {
        SetTimeout: (fn) => { timers.set(nextId, fn); return nextId++; },
        ClearTimeout: (id) => timers.delete(id)
    };
    const failure = { reporter: () => () => { } };
    const api = new Function('fb', 'window', 'include', 'RivageFailure', 'ActiveXObject',
        read('shared/xmlhttp_get.js') + '\nreturn XmlHttpGet;')({ ProfilePath: '' }, window, () => { }, failure, function () { return http; });
    const cancel = api.get('url', { 'User-Agent': 'x' }, 15000, (status, body, retryAfter) => calls.push([status, body, retryAfter]));
    const answer = (status, body) => { http.readyState = 4; http.status = status; http.responseText = body; http.onreadystatechange(); };
    const timeOut = () => { for (const [id, fn] of [...timers]) { timers.delete(id); fn(); } };
    return { http, calls, timers, cancel, answer, timeOut };
}

test('a web request answers exactly once, with the status, body and Retry-After', () => {
    const h = xmlHttpHarness();
    h.answer(200, 'body');
    h.answer(200, 'again');
    h.timeOut();
    assert.deepStrictEqual(h.calls, [[200, 'body', '7']]);
    assert.strictEqual(h.timers.size, 0, 'the timeout is cleared');
});

test('a web request that never answers fails once and is aborted', () => {
    const h = xmlHttpHarness();
    h.timeOut();
    h.answer(200, 'late');
    assert.deepStrictEqual(h.calls, [[0, null, '']]);
    assert.strictEqual(h.http.aborted, 1);
});

test('a cancelled web request never answers', () => {
    const h = xmlHttpHarness();
    h.cancel();
    h.answer(200, 'late');
    h.timeOut();
    assert.deepStrictEqual(h.calls, []);
    assert.strictEqual(h.http.aborted, 1);
});

test('a web request that cannot start fails once', () => {
    const h = xmlHttpHarness(true);
    assert.deepStrictEqual(h.calls, [[0, null, '']]);
});

// JSplitter 4.4.8+: the same contract through http.RequestAsync.
function httpTaskHarness(rejectWith) {
    const window = { SetTimeout: (fn) => fn(), ClearTimeout: () => { } };
    const failure = { reporter: () => () => { } };
    const seen = { aborted: 0 };
    const http = {
        RequestAsync: (url, options) => {
            seen.options = options;
            return {
                Result: rejectWith ? Promise.reject(rejectWith)
                    : Promise.resolve({ Status: 429, Body: 'slow down', Headers: { 'retry-after': ['9'] } }),
                Abort: () => { seen.aborted++; return true; }
            };
        }
    };
    const api = new Function('fb', 'window', 'include', 'RivageFailure', 'http',
        read('shared/xmlhttp_get.js') + '\nreturn XmlHttpGet;')({ ProfilePath: '' }, window, () => { }, failure, http);
    return { api, seen };
}

test('on JSplitter 4.4.8 a web request answers once with status, body and Retry-After', async () => {
    const h = httpTaskHarness();
    const calls = [];
    h.api.request('POST', 'url', { A: 'b' }, '{}', 5000, (...args) => calls.push(args));
    await new Promise((r) => setTimeout(r, 0));
    assert.deepStrictEqual(calls, [[429, 'slow down', '9']]);
    assert.deepStrictEqual(h.seen.options, { Method: 'POST', Headers: { A: 'b' }, Timeout: 5000, Body: '{}' });
});

test('on JSplitter 4.4.8 a failed request answers 0, a cancelled one never answers', async () => {
    const failed = httpTaskHarness(Object.assign(new Error('x'), { name: 'NetworkError' }));
    const calls = [];
    failed.api.get('url', {}, 5000, (...args) => calls.push(args));
    const cancelled = httpTaskHarness(Object.assign(new Error('x'), { name: 'AbortError' }));
    cancelled.api.get('url', {}, 5000, (...args) => calls.push(['cancelled'].concat(args)))();
    await new Promise((r) => setTimeout(r, 0));
    assert.deepStrictEqual(calls, [[0, null, '']]);
    assert.strictEqual(cancelled.seen.aborted, 1);
});

// ---- Live shows ----

test('a failed show lookup is never treated as a fresh "no shows"', () => {
    const fresh = loadFunctions('live_shows_panel.js', ['entryFresh'], 'entryFresh', ['cacheDays', 'EMPTY_CACHE_MULTIPLIER'], [14, 2]);
    assert.strictEqual(fresh({ savedAt: Date.now(), shows: [], error: 'HTTP 429' }), false);
    assert.strictEqual(fresh({ savedAt: Date.now(), shows: [], error: '' }), true);
});

// ---- Loved rule ----

function statsSource(ultimate) {
    const fb = { TitleFormat: () => null };
    const utils = { CheckComponent: (name) => ultimate && name === 'foo_ultimate_playcount' };
    const window = { GetProperty: (name, value) => value, SetProperty: () => { }, NotifyOthers: () => { } };
    const failure = { reporter: () => () => { } };
    return new Function('fb', 'utils', 'window', 'include', 'RivageFailure', read('shared/playback_stats_source.js') + '\nreturn PlaybackStatsSource;')(fb, utils, window, () => { }, failure);
}

test('Ultimate Playcount uses its own mark and skips its saved Last.fm copy', () => {
    const fields = statsSource(true).lovedFields();
    assert(fields.includes('%upc_loved%'));
    assert(fields.includes('%lfm_love%'));
    assert(!fields.includes('%lfm_loved%'));
    assert(!fields.includes('%lastfm_loved%'));
});

test('without Ultimate Playcount the Last.fm fields count', () => {
    const fields = statsSource(false).lovedFields();
    assert(fields.includes('%lfm_loved%'));
    assert(fields.includes('%lastfm_loved%'));
    assert(!fields.includes('%upc_loved%'));
});

test('only positive marks count as loved', () => {
    const { isLovedValue } = statsSource(false);
    for (const yes of ['1', '2', 'true', 'YES', 'loved']) assert(isLovedValue(yes), yes);
    for (const no of ['', '0', '-1', '?', undefined]) assert(!isLovedValue(no), String(no));
});

test('a -1 mark is a hate, and only Ultimate Playcount keeps one', () => {
    const ultimate = statsSource(true), plain = statsSource(false);
    assert(ultimate.isHatedValue('-1') && !ultimate.isHatedValue('') && !ultimate.isHatedValue('1'));
    assert(ultimate.canHate());
    assert(!plain.canHate());
});

function commandsFor(ultimate, values) {
    const ran = [];
    const PlaybackStatsSource = statsSource(ultimate);
    const fb = {
        ProfilePath: '', GetNowPlaying: () => null, ShowPopupMessage: () => { },
        TitleFormat: (field) => ({ EvalWithMetadb: () => values[field] || '' }),
        RunContextCommandWithMetadb: (command) => { ran.push(command); return true; }
    };
    const failure = { reporter: () => () => { } };
    const api = new Function('fb', 'window', 'include', 'RivageFailure', 'PlaybackStatsSource', 'FbMetadbHandleList',
        read('shared/foobar_actions.js') + '\nreturn RivageCommands;')(fb, {}, () => { }, failure, PlaybackStatsSource, function () { });
    return { api, ran };
}

test('love beats hate, and a hate only counts under Ultimate Playcount', () => {
    assert.strictEqual(commandsFor(true, { '%upc_loved%': '-1' }).api.evaluateLoveStateHandle({}), -1);
    assert.strictEqual(commandsFor(true, { '%upc_loved%': '-1', '%lfm_love%': '1' }).api.evaluateLoveStateHandle({}), 1);
    assert.strictEqual(commandsFor(true, {}).api.evaluateLoveStateHandle({}), 0);
    assert.strictEqual(commandsFor(false, { '%lfm_loved%': '-1' }).api.evaluateLoveStateHandle({}), 0);
});

test('hating a loved track unloves it on Last.fm and hates it on this computer only', () => {
    const c = commandsFor(true, { '%upc_loved%': '1' });
    const result = c.api.toggleHatedHandle({});
    assert.strictEqual(result.state, -1);
    assert.strictEqual(c.ran[0], 'Scrobbler/Unlove');
    assert.strictEqual(c.ran[c.ran.length - 1], 'Ultimate Playcount/Hate (this computer only)');
});

test('hating a hated track clears the hate and touches nothing on Last.fm', () => {
    const c = commandsFor(true, { '%upc_loved%': '-1' });
    assert.strictEqual(c.api.toggleHatedHandle({}).state, 0);
    assert.deepStrictEqual(c.ran, ['Ultimate Playcount/Unlove (this computer only)']);
});

// ---- Listening history ----

class HandleList extends Array {
    get Count() { return this.length; }
    Clone() { return HandleList.from(this); }
    Sort() { this.sort((a, b) => a.id - b.id); }
    RemoveRange(from, n) { this.splice(from, n); }
    MakeIntersection(other) {
        const keep = this.filter((h) => other.includes(h));
        this.length = 0;
        keep.forEach((h) => this.push(h));
    }
    BSearch(h) { return this.indexOf(h); }
}

function historyHarness(tracks) {
    const timers = [];
    const library = HandleList.from(tracks);
    const fb = {
        GetLibraryItems: () => library.Clone(),
        TitleFormat: (spec) => ({
            EvalWithMetadbs: (list) => Array.from(list, (h) => (spec.includes('played_times')
                ? JSON.stringify(h.plays)
                : [h.artist, '', h.album, h.title, 180, ''].join('\u001f')))
        })
    };
    const window = { SetTimeout: (fn) => timers.push(fn), ClearTimeout: () => { } };
    const api = new Function('fb', 'window', read('shared/listening_history_index.js') + '\nreturn RivageListeningIndex;')(fb, window);
    let index = null;
    api.build({}, { onDone: (built) => { index = built; } });
    while (timers.length) timers.shift()();
    return { api, index };
}

const JAN = (day) => new Date(2026, 0, day, 12).getTime();

test('a new play is merged in time order and counted once', () => {
    const a = { id: 1, artist: 'A', album: 'X', title: 'One', plays: [JAN(1), JAN(5)] };
    const b = { id: 2, artist: 'B', album: 'Y', title: 'Two', plays: [JAN(3)] };
    const { api, index } = historyHarness([a, b]);
    assert.strictEqual(index.eventTimes.length, 3);

    b.plays = [JAN(3), JAN(4)];
    assert.strictEqual(api.update(index, HandleList.from([b])), 'ok');
    assert.deepStrictEqual(Array.from(index.eventTimes), [JAN(1), JAN(3), JAN(4), JAN(5)]);
    assert.deepStrictEqual(Array.from(index.eventTracks), [0, 1, 1, 0]);
    assert.strictEqual(api.summarise(index, JAN(1), JAN(31)).plays, 4);
});

test('the same song in two files counts as one, and a period is [from, to)', () => {
    const a = { id: 1, artist: 'A', album: 'X', title: 'One', plays: [JAN(1)] };
    const b = { id: 2, artist: 'a', album: 'Y', title: 'ONE', plays: [JAN(2), JAN(10)] };
    const { api, index } = historyHarness([a, b]);
    const summary = api.summarise(index, JAN(1), JAN(10));
    assert.strictEqual(summary.plays, 2);
    assert.strictEqual(summary.distinctTracks, 1);
    assert.strictEqual(summary.topTracks[0].plays, 2);
});

test('copies of a song sharing imported plays count each play once', () => {
    const a = { id: 1, artist: 'A', album: 'X', title: 'One', plays: [JAN(1), JAN(2)] };
    const b = { id: 2, artist: 'A', album: 'X', title: 'One', plays: [JAN(1), JAN(2)] };
    const c = { id: 3, artist: 'B', album: 'Y', title: 'Two', plays: [JAN(3)] };
    const { api, index } = historyHarness([a, b, c]);
    assert.deepStrictEqual(Array.from(index.eventTimes), [JAN(1), JAN(2), JAN(3)]);

    b.plays = [JAN(1), JAN(2), JAN(4)];
    assert.strictEqual(api.update(index, HandleList.from([b])), 'ok');
    assert.deepStrictEqual(Array.from(index.eventTimes), [JAN(1), JAN(2), JAN(3), JAN(4)]);
});

// ---- Request queue ----

function queueHarness(overrides) {
    let clock = 1000;
    let nextId = 1;
    const timers = new Map();
    const sent = [];
    const failures = [];
    const state = { generation: 1 };
    const window = {
        SetTimeout: (fn, delay) => { timers.set(nextId, { fn, at: clock + (delay || 0) }); return nextId++; },
        ClearTimeout: (id) => timers.delete(id)
    };
    const utils = { HTTPRequestAsync: (type, url) => { if (url === 'throw') throw new Error('bad'); sent.push(url); return 100 + sent.length; } };
    const FakeDate = { now: () => clock };
    const { create } = new Function('window', 'utils', 'Date', read('shared/serial_request_queue.js') + '\nreturn SerialRequestQueue;')(window, utils, FakeDate);
    const queue = create(Object.assign({
        intervalMs: 1000, timeoutMs: 45000, headers: () => '{}', isActive: () => true,
        generation: () => state.generation,
        onFailure: (context, status, detail) => failures.push(context.url + ':' + status + ':' + detail)
    }, overrides));
    function advance(ms) {
        clock += ms;
        for (; ;) {
            const due = [...timers].find(([, t]) => t.at <= clock);
            if (!due) return;
            timers.delete(due[0]);
            due[1].fn();
        }
    }
    return { queue, sent, failures, state, advance };
}

test('requests go one at a time and at least the interval apart', () => {
    const { queue, sent, advance } = queueHarness();
    queue.enqueue({ url: 'a', generation: 1 });
    queue.enqueue({ url: 'b', generation: 1 });
    assert.deepStrictEqual(sent, ['a']);
    advance(5000);
    assert.deepStrictEqual(sent, ['a'], 'waits for the answer');
    assert.strictEqual(queue.take(101).url, 'a');
    advance(0);
    assert.deepStrictEqual(sent, ['a', 'b'], 'next one goes without the panel asking');
    assert.strictEqual(queue.take(102).url, 'b');
    queue.enqueue({ url: 'c', generation: 1 });
    assert.deepStrictEqual(sent, ['a', 'b'], 'too soon after b');
    advance(1000);
    assert.deepStrictEqual(sent, ['a', 'b', 'c']);
});

test('stale requests are dropped and do not block the queue', () => {
    const { queue, sent, state, advance } = queueHarness();
    queue.enqueue({ url: 'old', generation: 1 });
    queue.enqueue({ url: 'gone', generation: 1 });
    state.generation = 2;
    queue.enqueue({ url: 'new', generation: 2 });
    assert.strictEqual(queue.take(101), null);
    advance(1000);
    assert.deepStrictEqual(sent, ['old', 'new']);
});

test('a request with no answer fails after the timeout and frees the queue', () => {
    const { queue, sent, failures, advance } = queueHarness();
    queue.enqueue({ url: 'a', generation: 1 });
    queue.enqueue({ url: 'b', generation: 1 });
    advance(45000);
    assert.deepStrictEqual(failures, ['a:0:No response after 45 s']);
    queue.pump();
    assert.deepStrictEqual(sent, ['a', 'b']);
});

test('a retry goes first, counts up and waits out the cooldown', () => {
    const { queue, sent, advance } = queueHarness();
    queue.enqueue({ url: 'a', generation: 1 });
    queue.enqueue({ url: 'b', generation: 1 });
    const context = queue.take(101);
    queue.block(5000);
    queue.retry(context);
    advance(4000);
    assert.deepStrictEqual(sent, ['a']);
    advance(1000);
    assert.deepStrictEqual(sent, ['a', 'a']);
    assert.strictEqual(queue.take(102).retries, 1);
});

test('a host that throws reports a failure later, not on the same stack', () => {
    const { queue, failures, advance } = queueHarness();
    queue.enqueue({ url: 'throw', generation: 1 });
    assert.deepStrictEqual(failures, []);
    advance(0);
    assert.deepStrictEqual(failures, ['throw:0:Error: bad']);
});

// ---- Artist names ----

const NAME_HELPERS = new Function('window', read('shared/panel_helpers.js') +
    '\nreturn { normalizeBasic, normalizeArtist };')({});

test('artist keys keep every alphabet apart and still fold case, accents and "The"', () => {
    const key = NAME_HELPERS.normalizeArtist;
    assert.deepStrictEqual(['Björk', 'The Beatles', 'Simon & Garfunkel', 'AC/DC', 'Röyksopp', 'Røyksopp'].map(key),
        ['bjork', 'beatles', 'simon and garfunkel', 'ac dc', 'royksopp', 'røyksopp']);
    const different = ['Кино', 'Аквариум', 'Группа A', 'A', '宇多田ヒカル', 'ハハ', 'パパ', 'Μέλισσες', '!!!', '†††'].map(key);
    assert.strictEqual(new Set(different).size, different.length);
    assert(different.every(Boolean));
    assert.strictEqual(key(''), '');
    assert.strictEqual(key('КИНО'), key('Кино'));
});

test('Discography picks the artist whose name matches, in any alphabet', () => {
    const choose = loadFunctions('discography_and_calendar.js', ['chooseArtistCandidate'], 'chooseArtistCandidate',
        ['normalizeArtist'], [NAME_HELPERS.normalizeArtist]);
    const other = { name: 'Другая', score: 20 };
    const kino = { name: 'Kino', score: 100, aliases: [{ name: 'Кино' }] };
    assert.strictEqual(choose('Кино', [other, kino]).candidate, kino);
    assert.strictEqual(choose('Кино', [other, kino]).exact, true);
    assert.strictEqual(choose('Кино', [{ name: 'Киноплёнка', score: 90 }]).exact, false, 'a similar name is not remembered');
    assert.strictEqual(choose('Кино', [other]), null);
});

test('artist IDs set by hand move to the new key and keep their artist', () => {
    const rekey = loadFunctions('discography_and_calendar.js', ['rekeyOverrides'], 'rekeyOverrides',
        ['normalizeArtist'], [NAME_HELPERS.normalizeArtist]);
    const saved = { 'r yksopp': { mbid: '1', name: 'Røyksopp' }, bjork: { mbid: '2', name: 'Björk' }, old: '3' };
    const next = rekey(saved);
    assert.deepStrictEqual(next, { 'røyksopp': saved['r yksopp'], bjork: saved.bjork, old: '3' });
    assert.deepStrictEqual(rekey(next), next);
});

test('the Live shows place filter works in any alphabet', () => {
    const matches = loadFunctions('live_shows_panel.js', ['rebuildLocationTokens', 'showMatchesLocation'],
        '(rebuildLocationTokens(), showMatchesLocation)', ['normalizeBasic', 'locationFilter', 'locationPlaces'],
        [NAME_HELPERS.normalizeBasic, 'Москва']);
    assert.strictEqual(matches({ city: 'Москва' }), true);
    assert.strictEqual(matches({ city: 'Berlin' }), false);
});

// ---- Playlist heart ----

test('the heart runs love commands only, and says when none ran', () => {
    const run = (available, ultimate) => {
        const ran = [];
        const toggle = loadFunctions('vendor/jsplaylist-mod/js/main.js', ['toggle_loved'], 'toggle_loved',
            ['properties', 'RivageCommands', 'PlaybackStatsSource', 'foo_playcount', 'fb'],
            [{ lovedSyncLastfm: true }, {
                COMMANDS: { lastfmLove: 'lfm love', lastfmUnlove: 'lfm unlove' },
                ultimateLoveCommands: (love) => love ? 'upc love' : 'upc unlove',
                tryContextCommands: (c) => available.includes(c) && !!ran.push(c)
            }, { isUltimate: () => ultimate, isListenBrainz: () => false }, true,
            { RunContextCommandWithMetadb: (c) => ran.push(c) }]);
        return [toggle({}, false), ran];
    };
    assert.deepStrictEqual(run([], false), [false, []]);
    assert.deepStrictEqual(run(['lfm love'], false), [true, ['lfm love']]);
    assert.deepStrictEqual(run(['lfm love'], true), [true, ['lfm love']]);
    assert.deepStrictEqual(run(['upc love'], true), [true, ['upc love']]);
});

// ---- ListenBrainz ----

// The real ListenBrainz file and MusicBrainz gate with a clock that only moves when told to.
function listenBrainz(status, body) {
    let now = 100000, timers = [];
    const sent = [], results = [], announced = [];
    const window = {
        NotifyOthers: (name, info) => announced.push(info.blockedUntil),
        SetTimeout: (fn, ms) => timers.push({ fn, at: now + ms })
    };
    const DateFake = function () { return { getTime: () => now }; };
    DateFake.now = () => now;
    const { api, gate } = new Function('fb', 'window', 'include', 'Date', 'XmlHttpGet', 'RivageFailure', 'PlaybackStatsSource',
        read('shared/musicbrainz_gate.js') + read('shared/listenbrainz_api.js') +
        '\nreturn { api: ListenBrainzApi, gate: MusicBrainzGate };')(
        { ProfilePath: '' }, window, () => { }, DateFake,
        { request: (verb, url, headers, data, timeout, cb) => sent.push({ url, answer: () => cb(status, body) }) },
        { reporter: () => () => { } },
        { listenbrainzUser: () => 'u', listenbrainzToken: () => 't', upcPrefix: () => 'upc_' });
    return {
        gate, results, announced,
        ask: (method, artist) => api.request(method, { artist }, null, (json) => results.push(json)),
        artists: () => sent.map((r) => decodeURIComponent(r.url).match(/artist:"(.*)"/)[1]),
        answer: () => sent.splice(0).forEach((r) => r.answer()),
        advance: (ms) => {
            now += ms;
            const due = timers.filter((t) => t.at <= now);
            timers = timers.filter((t) => t.at > now);
            due.forEach((t) => t.fn());
        },
        now: () => now
    };
}

test('a failed MusicBrainz lookup is an error; an unknown artist is an empty list', () => {
    const ask = (status, body) => {
        const lb = listenBrainz(status, body);
        lb.ask('artist.gettoptracks', 'X');
        lb.answer();
        lb.advance(5000); // a busy server is asked once more
        lb.answer();
        return lb.results[0];
    };
    assert.deepStrictEqual(ask(503, '{"error":"busy"}'), { error: 1, message: 'ListenBrainz: HTTP 503 - busy' });
    assert.deepStrictEqual(ask(200, '{"artists":[]}'), { toptracks: { track: [] } });
});

test('requests about one artist share a lookup, and every one of them is answered', () => {
    const lb = listenBrainz(200, '{"artists":[]}');
    ['artist.getinfo', 'album.getinfo', 'track.getinfo', 'artist.gettoptracks', 'artist.gettopalbums']
        .forEach((method) => lb.ask(method, 'X'));
    assert.deepStrictEqual(lb.artists(), ['X']);
    lb.answer();
    assert.strictEqual(lb.results.length, 5);
});

test('lookups keep a second apart across panels, newest artist first', () => {
    const lb = listenBrainz(200, '{"artists":[]}');
    ['A', 'B', 'C'].forEach((artist) => lb.ask('artist.gettoptracks', artist));
    assert.deepStrictEqual(lb.artists(), ['A']);
    lb.advance(1100);
    assert.deepStrictEqual(lb.artists(), ['A', 'C']);
    lb.advance(1000);
    lb.gate.consume('RIVAGE.MUSICBRAINZ.V1.REQUEST', { at: lb.now(), blockedUntil: 0 });
    lb.advance(100);
    assert.deepStrictEqual(lb.artists(), ['A', 'C']);
    lb.advance(1000);
    assert.deepStrictEqual(lb.artists(), ['A', 'C', 'B']);
});

test('a long MusicBrainz back-off in another panel is reported instead of loading on', () => {
    const lb = listenBrainz(200, '{"artists":[]}');
    lb.gate.consume('RIVAGE.MUSICBRAINZ.V1.REQUEST', { at: 0, blockedUntil: lb.now() + 30000 });
    lb.ask('artist.gettoptracks', 'X');
    assert.deepStrictEqual(lb.artists(), []);
    assert.match(lb.results[0].message, /busy/);
});

test('a busy MusicBrainz makes every panel wait', () => {
    const lb = listenBrainz(503, '');
    lb.ask('artist.gettoptracks', 'X');
    lb.answer();
    assert(lb.announced.pop() > lb.now() + 5000);
    lb.ask('artist.gettoptracks', 'Y');
    lb.advance(5000);
    assert.deepStrictEqual(lb.artists(), ['X'], 'only the retry goes out');
});

test('Last.fm panel: numbers that could not be fetched are marked, not zero', () => {
    const info = (status, body) => {
        const lb = listenBrainz(status, body);
        lb.ask('artist.getinfo', 'X');
        lb.answer();
        return lb.results[0].artist;
    };
    assert.strictEqual(info(0, '').failed, 'No response');
    assert.strictEqual(info(200, '{"artists":[]}').failed, undefined, 'an unknown artist is no failure');
});

test('Last.fm lists are fetched again once they are old', () => {
    let now = 1e6, asked = 0;
    const cache = {};
    const fetchList = loadFunctions('lastfm_panel.js', ['fetch_list'], 'fetch_list',
        ['opt_username', 'list_cache_key', 'list_cache', 'list_request_generation', 'list_request_serial', 'LIST_MAX_AGE_MS', 'Date', 'window', 'api'],
        ['u', (key) => key, cache, 0, 0, 600000, { now: () => now }, { Repaint() { } }, (m, p, t, done) => { asked++; done({}); }]);
    const run = () => { fetchList('k', 'm', {}, () => [1]); return asked; };
    assert.deepStrictEqual([run(), run()], [1, 1]);
    now += 600001;
    assert.strictEqual(run(), 2);
    assert.deepStrictEqual(cache.k.data, [1]);
});

test('a failed chart is tried again for the same artist', () => {
    const state = loadFunctions('lastfm_charts_panel.js', ['failSection'], '{ fail: failSection, key: () => lastFetchKey }',
        ['lastFetchKey', 'cancelPressedAction', 'sections', 'window'], ['artist', () => { }, {}, { Repaint() { } }]);
    state.fail('myTracks');
    assert.strictEqual(state.key(), '');
});

// ---- Clicks, colours and artwork ----

test('Player: a star or link needs its own press; a double-click is a second button click', () => {
    const calls = [];
    const button = { contains: (x) => x === 1, press() { calls.push('press'); return true; } };
    const at = (x) => (px) => px === x;
    const src = read('controls_panel.js');
    const panel = new Function('any', 'calls', `
        const settings = {}, layout = {}, cache = { rating: 0 }, handle = {}, allButtons = [], interactiveButtons = [];
        const volumeBarWidget = { onMouseDown: () => false, onMouseUp: () => false }, seekbarWidget = volumeBarWidget;
        const barInputOuter = () => null, setTooltip = () => { }, window = { Repaint() { } }, seekbarHost = any;
        const ratingStarAt = (x) => x >= 11 && x <= 15 ? x - 10 : 0, setRating = (n) => calls.push('rate ' + n);
        const nextHoverRect = () => 20, artistHoverRect = () => 30, albumHoverRect = () => 40, titleHoverRect = () => 50;
        const pointInRect = (x, y, rect) => x === rect, QueuePeekProtocol = { open: () => calls.push('next') };
        const openArtistPlaylist = () => calls.push('artist'), openAlbumPlaylist = () => calls.push('album');
        const activateNowPlaying = () => calls.push('title');
        let pressedTarget = '';
        ${['clickTargetAt', 'on_mouse_lbtn_dblclk', 'on_mouse_lbtn_down', 'on_mouse_lbtn_up'].map((n) => functionSource(src, n)).join('\n')}
        return { down: on_mouse_lbtn_down, dbl: on_mouse_lbtn_dblclk, up: on_mouse_lbtn_up };`)(anything(), calls);
    const click = (from, to) => { calls.length = 0; panel.down(from, 0); panel.up(to, 0); return calls.slice(); };
    assert.deepStrictEqual(click(13, 13), ['rate 3']);
    assert.deepStrictEqual(click(30, 30), ['artist']);
    assert.deepStrictEqual(click(0, 13), [], 'a drag that ends on a star');
    assert.deepStrictEqual(click(12, 13), []);
    calls.length = 0;
    panel.dbl(13, 0); panel.up(13, 0);
    assert.deepStrictEqual(calls, [], 'the second half of a double-click');
});

test('cancelling a colour picker changes nothing', () => {
    let answer;
    const pick = loadFunctions('shared/design_system.js', ['opaque', 'pickColour'], 'pickColour',
        ['utils', 'window'], [{ ColourPicker: (id, colour) => answer === undefined ? colour : answer }, {}]);
    assert.strictEqual(pick(0xff112233), null);
    assert.strictEqual(pick(0xff112233 | 0), null, 'also as a negative number');
    answer = 0xff000000;
    assert.strictEqual(pick(0xff112233), 0xff000000, 'black is a colour');
});

test('Album art: stopping playback leaves the selected track alone, and lost art is asked for again', () => {
    const run = (mode) => {
        const refreshed = [];
        const panel = new Function('refreshSource', `
            let albumArtRequestId = 5, lastArtRequestKey = 'song', playbackArtSettleTimer = null, selectionMode = ${mode};
            ${['forgetArtRequest', 'cancelPlaybackArtRefresh', 'on_playback_stop'].map((n) => functionSource(read('albumart_panel.js'), n)).join('\n')}
            on_playback_stop(0);
            return [albumArtRequestId, lastArtRequestKey];`)(() => refreshed.push(1));
        return [...panel, refreshed.length];
    };
    assert.deepStrictEqual(run(1), [5, 'song', 0]);
    assert.deepStrictEqual(run(0), [6, '', 1]);
});

test('Custom Buttons: every design setting is saved under the name it is read from', () => {
    const src = read('custom-buttons.js');
    const list = src.slice(src.indexOf('var DESIGN_PROPERTY_NAMES'));
    const names = [...list.slice(0, list.indexOf('});')).matchAll(/: "(.+?)"/g)].map((m) => m[1]);
    assert(names.length > 5);
    for (const name of names) assert(src.includes('readProperty("' + name + '"'), name);
});

// ---- Speed ----

test('the artwork background is built once and smaller repaints draw from it', () => {
    let built = 0;
    const image = { GetGraphics: () => ({}), ReleaseGraphics() { } };
    const slice = loadFunctions('shared/mica_backdrop.js', ['sliceCacheKey', 'rectContains', 'releaseSlice', 'ensureSlice'], 'ensureSlice',
        ['currentDrawMode', 'SLICE_CACHE_MAX_PIXELS', 'noiseSliceAlpha', 'createBitmap', 'drawCover', 'disposeBitmap', 'reportFailure',
            'sliceImage', 'sliceKey', 'sliceArea'],
        [() => 0, 1e6, () => 0, () => { built++; return image; }, () => true, () => { }, (what, e) => { throw e; }, null, '', null]);
    const at = (y, height, x = 0) => slice(image, 'art.jpg', { x, y: 0, rootWidth: 500, rootHeight: 500 }, 0, y, 300, height, {});
    at(0, 200); at(0, 1); at(150, 20); at(0, 200);
    assert.strictEqual(built, 1);
    at(150, 60);
    assert.strictEqual(built, 2, 'a part that is not covered');
    at(150, 60, 10);
    assert.strictEqual(built, 3, 'the panel moved');
});

test('Playlist: a small repaint reaches the playlist as a small repaint', () => {
    const src = read('playlist_panel.js');
    const painted = [];
    const wrapped = new Function('on_paint', 'RivageBackdrop', 'window', 'RGB',
        src.slice(src.lastIndexOf("if (typeof on_paint === 'function')")) + '\nreturn on_paint;')(
        (gr, ...area) => painted.push(area), { paint: () => painted.push('top row') }, { Width: 300 }, () => 0);
    wrapped({}, 0, 40, 300, 20);
    wrapped({}, 0, 0, 300, 200);
    assert.deepStrictEqual(painted, [[0, 40, 300, 20], [0, 0, 300, 200], 'top row']);
});

test('Playlist: covers survive a playlist change unless their size changes', () => {
    const context = playlistContext();
    const kept = vm.runInContext(`
        properties.showgroupheaders = true; image_cache = function () { }; g_image_cache = new image_cache();
        fb.TitleFormat = function () { }; cover = {};
        plman.GetPlaylistFocusItemIndex = function () { return 0; };
        plman.GetPlaylistItems = function () { return { Count: 0 }; };
        var preset = { tf: '', collapsedHeight: 2, expandedHeight: 3 };
        var list = { groupby: [preset] }, update = new oList('l', 1).updateGroupByPattern;
        update.call(list, 0);
        var first = g_image_cache, same, resized;
        update.call(list, 0); same = g_image_cache === first;
        preset.expandedHeight = 5; update.call(list, 0); resized = g_image_cache === first;
        [same, resized].join();`, context);
    assert.strictEqual(kept, 'true,false');
});

test('Live shows: "Refresh everything" goes on where it was after a library change', () => {
    const asked = [];
    let now = 1000;
    const saved = { a: { savedAt: 900 }, b: { savedAt: 900 } };
    const sweep = new Function('Date', 'saved', 'asked', `
        let sweepForceFrom = 0, sweepRun = null, generation = 0, scriptActive = true, libraryReady = true, consecutiveTransientErrors = 0;
        let statusText, statusIsError;
        const requests = { clear() { }, unblock() { } }, window = { Repaint() { } };
        const loadCacheFile = () => { }, pruneCacheToLibrary = loadCacheFile, rebuildRows = loadCacheFile, updateSweepStatus = loadCacheFile;
        const saveCacheFile = loadCacheFile, sourceCredential = () => 'k', eligibleArtists = () => [{ key: 'a' }, { key: 'b' }];
        const cacheEntry = (key) => saved[key], entryFresh = (entry) => !!entry, requestArtist = (artist) => asked.push(artist.key);
        ${['startSweep', 'advanceSweep', 'finishSweep'].map((n) => functionSource(read('live_shows_panel.js'), n)).join('\n')}
        return { start: startSweep, next: advanceSweep };`)({ now: () => now }, saved, asked);
    sweep.start(true);
    saved.a.savedAt = now = 1100;
    sweep.start(false);
    assert.deepStrictEqual(asked, ['a', 'b']);
    saved.b.savedAt = 1200;
    sweep.next();
    sweep.start(false);
    assert.deepStrictEqual(asked, ['a', 'b'], 'nothing is left to fetch');
});

test('Rewind and Rediscover keep a limited number of covers', () => {
    const covers = new Map();
    const store = loadFunctions('listening_rewind_panel.js', ['storeCover'], 'storeCover', ['coverCache', 'COVER_CACHE_MAX'], [covers, 2]);
    const pending = new Map(), covers2 = new Map();
    const done = loadFunctions('rediscover_panel.js', ['on_get_album_art_done'], 'on_get_album_art_done',
        ['handleKey', 'coverPending', 'makeThumb', 'coverCache', 'COVER_CACHE_MAX', 'window'], [(h) => h, pending, (i) => i, covers2, 2, {}]);
    for (const key of ['a', 'b', 'c']) {
        covers.set(key, undefined); // loading
        store(key, key);
        covers2.set(key, undefined);
        pending.set(key, [key]);
        done(key, 0, key);
    }
    assert.deepStrictEqual([...covers.keys()], ['b', 'c']);
    assert.deepStrictEqual([...covers2.keys()], ['b', 'c']);
});

// ---- Small fixes ----

test('Playlist: a tag edit regroups the list, keeps closed groups closed and the scroll position', () => {
    const context = playlistContext();
    const result = vm.runInContext(`
        ${functionSource(read('vendor/jsplaylist-mod/js/main.js'), 'regroup_after_tag_edit')}
        ${functionSource(read('vendor/jsplaylist-mod/js/main.js'), 'edit_touches_list')}
        ${functionSource(read('vendor/jsplaylist-mod/js/main.js'), 'on_metadb_changed')}
        var timers = 0, g_metadb = null, g_regroup_timer = false, g_direct_search_values = ['old'];
        window.SetTimeout = function () { return ++timers; };
        properties.autocollapse = false;
        p.scrollbar = { setCursor: function () { } };
        p.list = {
            offset: 7, totalRowVisible: 5, handleList: { Find: function (h) { return h === 'here' ? 0 : -1; } },
            groups: [{ start: 0, collapsed: true }, { start: 10, collapsed: false }],
            init_groups: function () { this.groups = [0, 4, 10].map(function (s) { return { start: s, collapsed: false }; }); },
            getTotalRows: function () { return 40; }, setItems: function () { }
        };
        on_metadb_changed(); on_metadb_changed({ Count: 1, 0: 'here' }, true); on_metadb_changed({ Count: 1, 0: 'elsewhere' }, false);
        var ignored = timers;
        on_metadb_changed({ Count: 1, 0: 'here' }, false);
        regroup_after_tag_edit();
        [ignored, timers, g_direct_search_values.length, p.list.groups.map(function (g) { return g.collapsed; }), p.list.offset].join();`, context);
    assert.strictEqual(result, '0,1,0,true,true,false,7');
});

test('Playlist: a tag holding the colour marker is drawn as plain text', () => {
    const colour = loadFunctions('vendor/jsplaylist-mod/js/WSHcommon.js', ['tf_colour'], 'tf_colour');
    assert.strictEqual(colour('0000FF', 5), 0xFFFF0000);
    assert.strictEqual(colour('oops', 5), 5);
    assert.strictEqual(colour(undefined, 5), 5);
});

test('Playlist: a one-letter name in any alphabet is accepted, a blank one is not', () => {
    const rename = (text) => {
        const names = [];
        loadFunctions('vendor/jsplaylist-mod/js/main.js', ['renamePlaylist'], 'renamePlaylist', ['p', 'plman', 'full_repaint'],
            [{ playlistManager: { inputbox: { text }, inputboxID: 0, playlists: [{ name: 'old', idx: 0 }] } },
                { RenamePlaylist: (i, name) => names.push(name) }, () => { }])();
        return names;
    };
    assert.deepStrictEqual(rename('\u042f'), ['\u042f']);
    assert.deepStrictEqual(rename('  '), []);
});

test('Spectrum: mirrored arrangements show every band once on each side', () => {
    const src = read('spectrum_panel.js');
    ['low-centre', 'low-edges'].forEach((order) => [1, 2, 9, 10, 64].forEach((count) => {
        const level = new Function('settings', ['mirroredRank', 'bandForSlot', 'lastBandForSlot', 'levelForSlot']
            .map((n) => functionSource(src, n)).join('\n') + 'return levelForSlot;')({ spectrumOrder: order });
        for (let band = 0; band < count; band++) {
            const levels = Array.from({ length: count }, (v, i) => i === band ? 1 : 0);
            const lit = levels.map((v, slot) => slot).filter((slot) => level(levels, slot, count));
            assert.ok(lit.length === 2 && lit[0] + lit[1] === count - 1 || lit.length === 1 && lit[0] * 2 === count - 1,
                [order, count, band, lit].join(' '));
            if (count === 10 && band === 0) assert.deepStrictEqual(lit, order === 'low-centre' ? [4, 5] : [0, 9]);
        }
    }));
});

test('VU meter: channels are named by speaker position', () => {
    const names = (config, count) => {
        const src = read('vu_meter_panel.js');
        const name = new Function('vuMeter', src.match(/var CHANNEL_NAMES = .*/)[0] + functionSource(src, 'channelName') + 'return channelName;')(
            { channels: { config } });
        return Array.from({ length: count }, (v, i) => name(i, count)).join(' ');
    };
    assert.strictEqual(names(0x3, 2), 'L R');
    assert.strictEqual(names(0x3F, 6), 'L R C LFE BL BR');
    assert.strictEqual(names(0x60F, 6), 'L R C LFE SL SR');
    assert.strictEqual(names(0x33, 4), 'L R BL BR');
    assert.strictEqual(names(0, 2), 'L R');
});

test('Track info: a date finds the whole year, other fields match exactly', () => {
    const queries = [];
    const src = read('trackinfo_panel.js');
    const method = (name) => {
        const start = src.indexOf('    this.' + name + ' = function');
        return src.slice(start, src.indexOf('\n    };', start) + 7);
    };
    const panel = new Function('plman', ['clean_text', 'format_query_value'].map((n) => functionSource(src, n)).join('\n') +
        'return new (function () {' + method('make_query_action') + method('create_autoplaylist') + '})();')(
        { PlaylistCount: 0, CreateAutoPlaylist: (i, name, query) => queries.push(query) && -1 });
    panel.create_autoplaylist(panel.make_query_action('DATE', ['1997'], 'Date', 'HAS'));
    panel.create_autoplaylist(panel.make_query_action('GENRE', ['Rock'], 'Genre'));
    assert.deepStrictEqual(queries, ['DATE HAS 1997', 'GENRE IS Rock']);
    assert.ok(/'Date',\s*'HAS'/.test(src));
});

test('Live shows: an error reply is a failure even when it is valid JSON', () => {
    const run = (status) => {
        const log = [];
        loadFunctions('live_shows_panel.js', ['on_http_request_done'], 'on_http_request_done',
            ['scriptActive', 'requests', 'handleRequestFailure', 'safeJson', 'setNetworkDebug', 'handleTicketmasterEvents', 'consecutiveTransientErrors'],
            [true, { take: () => ({ kind: 'tm-events' }), unblock() { } }, () => log.push('failed'), JSON.parse, () => { }, () => log.push('kept'), 0])(1, true, '{}', status);
        return log.join();
    };
    assert.strictEqual(run(401), 'failed');
    assert.strictEqual(run(200), 'kept');
});

test('Rediscover: a play soon after a scan is read later, once', () => {
    const waits = [];
    let scans = 0, fire;
    const changed = new Function('window', 'Date', 'requestScan', `
        var data = {}, shownKeys = { a: 1 }, playedTimer = 0, lastScanAt = 1000, RESCAN_MIN_MS = 600;
        function handleKey(h) { return h; }
        ${functionSource(read('rediscover_panel.js'), 'on_metadb_changed')}
        return on_metadb_changed;`)({ SetTimeout: (fn, ms) => { fire = fn; return waits.push(ms); } }, { now: () => 1100 }, () => scans++);
    changed({ Count: 1, 0: 'b' });
    changed({ Count: 1, 0: 'a' });
    changed({ Count: 1, 0: 'a' });
    assert.deepStrictEqual([waits, scans], [[500], 0]);
    fire();
    assert.strictEqual(scans, 1);
});

test('MusicBrainz tagger: a hidden panel does not look up the selection', () => {
    let visible = false, refreshed = 0;
    const panel = new Function('window', 'VisiblePaintWork', 'refreshSelection', `
        let scriptActive = true, selectionTimer = 0, selectionStale = false;
        const SELECTION_DEBOUNCE_MS = 1, clearTimer = () => { };
        ${functionSource(read('musicbrainz_tagger.js'), 'scheduleSelectionRefresh')}
        return { change: scheduleSelectionRefresh, stale: () => selectionStale };`)(
        { SetTimeout: (fn) => { fn(); return 0; } }, { isVisible: () => visible }, () => refreshed++);
    panel.change();
    assert.deepStrictEqual([refreshed, panel.stale()], [0, true]);
    visible = true;
    panel.change();
    assert.strictEqual(refreshed, 1);
});

test('Mini Player: a maximized window is restored first and maximized again on the way back', () => {
    const src = read('splitters/root_splitter.js');
    const log = [], timers = [], saved = {};
    const main = { IsMaximized: true, X: 5, Y: 5, Width: 900, Height: 700, Restore: () => log.push('restore'),
        Maximize: () => log.push('maximize'), Move: (x, y, w, h) => log.push('move ' + w) };
    const names = ['isMainWindowMaximized', 'maximizeMainWindow', 'enterMiniMode', 'shrinkToMiniPlayer', 'exitMiniMode',
        'getMainWindow', 'isUsableRect', 'readCurrentWindowRect', 'applyWindowRect'];
    const mini = new Function('fb', 'window', 'saved', `
        let miniModeActive = false, miniUnmaximizeTimer = null, miniBackdropRefreshPending = false;
        const MINI_MIN_SIZE = 80, MINI_PANEL_CAPTION = 'm', MINI_UNMAXIMIZE_POLLS = 40, MINI_UNMAXIMIZE_POLL_MS = 50;
        const MINI_NORMAL_RECT_PROPERTY = 'normal', MINI_RECT_PROPERTY = 'mini', MINI_WAS_ACTIVE_PROPERTY = 'active', MINI_PREV_MAXIMIZED_PROPERTY = 'max';
        const MINI_PREV_ALWAYS_ON_TOP_PROPERTY = 'top', MINI_PREV_LOCK_WINDOW_SIZE_PROPERTY = 'lock';
        const miniPlayerSettings = {}, MiniPlayerProtocol = { broadcastState() { } };
        const yes = () => true, no = () => false, writeProperty = (k, v) => { saved[k] = v; return true; }, writeJsonProperty = writeProperty;
        const readBooleanProperty = (k) => !!saved[k], readJsonProperty = (k) => saved[k], acquirePanel = () => ({ ok: true, panel: {} });
        const logDiagnostic = no, isPolicyRestorePending = no, isAlwaysOnTop = no, isWindowSizeLocked = no, closeQuickSwitcher = no, requestDeferredLayout = no;
        const setWindowSizeLocked = yes, applyMiniWindowFrame = yes, setAlwaysOnTopVerified = yes, restoreNormalWindowPolicies = yes;
        const defaultMiniRect = () => ({ x: 0, y: 0, w: 340, h: 120 });
        ${names.map((n) => functionSource(src, n)).join('\n')}
        return { enter: enterMiniMode, exit: exitMiniMode };`)({ Window: main }, { SetTimeout: (fn) => timers.push(fn) }, saved);
    mini.enter();
    mini.enter();
    assert.deepStrictEqual([log, timers.length], [['restore'], 1], 'waits, and a second press does nothing');
    main.IsMaximized = false; main.Width = 800;
    timers[0]();
    mini.exit();
    assert.deepStrictEqual(log, ['restore', 'move 340', 'move 800', 'maximize']);
    log.length = 0;
    mini.enter();
    mini.exit();
    assert.ok(!log.includes('maximize'), 'a normal window stays normal');
});

test('the middle and root splitters end a drag whose release was lost, and do not jump on the press', () => {
    [['splitters/middle_splitter.js', 'getDividerX', 'preferredLeftWidth'], ['splitters/root_splitter.js', 'getTopBarHeight', 'preferredTopBarHeight']]
        .forEach(([file, position, size]) => {
            const drag = new Function(`
                let draggingDivider = false, dividerGrabOffset = 0, saves = 0, leftFraction = 0, ${size} = 100;
                const MK_LBUTTON = 1, RivageUI = { clamp: (v) => v }, none = () => 0, dividerHighlight = { dragging() { }, hover() { } };
                const isOverDivider = () => true, ${position} = () => 100, saveLayout = () => { saves++; }, layoutDuringDrag = none, repaintDivider = none;
                const getMinimumLeftWidth = none, getMaximumLeftWidth = none, getMinimumTopBarHeight = none, getMaximumTopBarHeight = none, getAvailableWidth = none;
                ${['on_mouse_lbtn_down', 'on_mouse_move', 'on_mouse_lbtn_up'].map((n) => functionSource(read(file), n)).join('\n')}
                return { down: on_mouse_lbtn_down, move: on_mouse_move, state: () => [${size}, draggingDivider, saves].join() };`)();
            drag.down(103, 103);
            drag.move(103, 103, 1);
            assert.strictEqual(drag.state(), '100,true,0', file);
            drag.move(113, 113, 1);
            drag.move(150, 150, 0);
            assert.strictEqual(drag.state(), '110,false,1', file);
        });
});

// ---- Scoring, periods, paging and retries ----

test('Rediscover ranks long-unplayed favourites and leaves out hidden, recent and rarely played music', () => {
    const context = vm.createContext({ include() { }, RivageFailure: { reporter: () => () => { } }, fb: { ProfilePath: '' },
        FbMetadbHandleList: function () { this.names = []; this.Add = (name) => this.names.push(name); } });
    vm.runInContext(read('shared/rediscover_score.js'), context);
    const api = context.RivageRediscover;
    const row = (i, title, plays, daysAgo, extra) => Object.assign({ i, title, plays, last: Date.now() - daysAgo * 86400000, rating: 0, loved: false,
        artist: 'A', albumArtist: 'A', album: title, year: '', albumKey: 'album:' + title, trackKey: 'track:' + title }, extra);
    const same = { album: 'Same', albumKey: 'album:Same' };
    const data = { rows: [
        row(0, 'plain', 20, 900), row(1, 'loved', 20, 900, { loved: true }), row(2, 'older', 20, 1400), row(3, 'recent', 500, 30),
        row(4, 'rare', 2, 900), row(5, 'hidden', 50, 900), row(6, 'mixed old', 50, 900, same), row(7, 'mixed new', 1, 10, same)
    ] };
    const config = (settings) => ({ settings: Object.assign({ minPlays: 5, gapMonths: 12 }, settings), excluded: { 'album:hidden': 'x' } });
    const titles = (settings) => Array.from(api.rank(data, { config: config(settings) }), (entry) => entry.title).join();
    assert.strictEqual(titles({ mode: 'albums' }), 'older,loved,plain', 'an album with one recent play is left out whole');
    assert.strictEqual(titles({ mode: 'tracks' }), 'older,loved,mixed old,plain');
    assert.strictEqual(titles({ mode: 'albums', ratingWeight: false }).split(',')[0], 'older');

    // A mix: never the same track twice, at most two from one album.
    data.rows = [0, 1, 2, 3, 4].map((i) => row(i, 'one' + i, 20, 900, same)).concat(row(5, 'other', 20, 900));
    data.handles = data.rows.map((r) => r.title);
    const picked = api.mix(data, { config: config({ mixSize: 15 }) }).names;
    assert.strictEqual(new Set(picked).size, picked.length);
    assert.strictEqual(picked.filter((name) => name !== 'other').length, 2);
    assert.ok(picked.includes('other'));
});

test('Rewind periods have the right edges and compare with the same stretch before', () => {
    const src = read('listening_rewind_panel.js');
    const range = (id, y, m, d) => {
        const Now = class extends Date { constructor(...args) { if (args.length) super(...args); else super(y, m - 1, d, 15); } };
        const r = new Function('Date', 'index', 'MONTHS_SHORT', 'DAY_MS', ['startOfDay', 'addDays', 'periodRange']
            .map((n) => functionSource(src, n)).join('\n') + 'return periodRange;')(Now, null, ['Jan', 'Feb', 'Mar'], 86400000)(id);
        const day = (t) => { const x = new Date(t); return x.getFullYear() + '-' + (x.getMonth() + 1) + '-' + x.getDate(); };
        return [r.from, r.to].concat(r.prev ? [r.prev.from, r.prev.to] : []).map(day).join(' ');
    };
    assert.strictEqual(range('last12', 2026, 12, 26), '2025-12-27 2026-12-27 2024-12-27 2025-12-27');
    assert.strictEqual(range('thisMonth', 2026, 3, 31), '2026-3-1 2026-4-1 2026-2-1 2026-3-1', 'February is not run past its end');
    assert.strictEqual(range('lastMonth', 2026, 1, 5), '2025-12-1 2026-1-1 2025-11-1 2025-12-1');
    assert.strictEqual(range('y2025', 2026, 5, 5), '2025-1-1 2026-1-1 2024-1-1 2025-1-1');
    assert.strictEqual(range('y2026', 2026, 1, 10), '2026-1-1 2026-1-11 2025-1-1 2025-1-11');
});

test('Last.fm charts read further pages until the list is full, the pages end or the depth is reached', () => {
    // Every page holds `mine` tracks of the current artist among pageSize; returns the pages asked for and the rows.
    const run = (mine, depth, totalPages, lastPageItems) => {
        const asked = [];
        let rows = null;
        const next = loadFunctions('lastfm_charts_panel.js', ['arrOf', 'userPageItemLimit', 'pushUserTrackRows', 'continueUserFetch'],
            '(ctx, json) => { pushUserTrackRows(ctx, json); continueUserFetch(ctx, json, "m"); }',
            ['opt_user_depth', 'opt_row_limit', 'opt_username', 'opt_period', 'currentArtist', 'artistFromObject', 'sameArtist', 'abbreviateNumber', 'requestLastfm', 'finishSection'],
            [depth, 5, 'u', 'p', 'me', (a) => a, (a, b) => a === b, String, (ctx, method, query) => asked.push(query.page), (section, r) => { rows = r.length; }]);
        const ctx = { kind: 'myTracksPage', page: 1, pageSize: 10, rows: [], section: 's' };
        for (let i = 0; i < 20 && rows === null; i++) {
            const size = ctx.page === totalPages && lastPageItems ? lastPageItems : 10;
            next(ctx, { toptracks: { '@attr': { totalPages: String(totalPages) },
                track: Array.from({ length: size }, (v, n) => ({ name: 't' + n, artist: n < mine ? 'me' : 'other', playcount: 1, url: 'u' })) } });
        }
        return [asked.join(), rows];
    };
    assert.deepStrictEqual(run(2, 1000, 9), ['2,3', 5], 'stops when full');
    assert.deepStrictEqual(run(1, 1000, 3), ['2,3', 3], 'stops at the last page');
    assert.deepStrictEqual(run(1, 25, 9), ['2,3', 3], 'stops at the depth, part of a page included');
    assert.deepStrictEqual(run(1, 1000, 0, 0), ['2,3,4,5', 5], 'without a page count');
});

test('Live shows: a busy server is asked again, a refused key or a used-up limit ends the check, anything else skips the artist', () => {
    const run = (status, retries, errors) => {
        const log = [];
        loadFunctions('live_shows_panel.js', ['handleRequestFailure'], 'handleRequestFailure',
            ['generation', 'SerialRequestQueue', 'MAX_TRANSIENT_RETRIES', 'consecutiveTransientErrors', 'RETRY_BASE_MS', 'RETRY_MAX_DELAY_MS', 'RETRY_JITTER_MS',
                'CIRCUIT_BREAKER_FAILURES', 'CIRCUIT_BREAKER_COOLDOWN_MS', 'requests', 'setNetworkDebug', 'currentSourceDef', 'credentialLabel', 'window',
                'abortSweep', 'finishArtist', 'debugSnippet', 'statusText', 'statusIsError'],
            [1, { isTransient: (s) => [0, 429, 503].includes(s), retryDelay: () => 2000 }, 4, errors || 0, 0, 0, 0, 3, 30000,
                { block: (ms) => log.push('wait ' + ms), retry: () => log.push('retry') }, () => { }, () => ({ label: 'T' }), () => 'key', { Repaint() { } },
                () => log.push('stop'), (ctx, shows, id, ok, error) => log.push('skip ' + error), (text) => text, '', false])({ generation: 1, retries }, status, '');
        return log.join();
    };
    assert.strictEqual(run(503, 0), 'wait 2000,retry');
    assert.strictEqual(run(503, 0, 2), 'wait 30000,retry', 'the third failure in a row waits longer');
    assert.strictEqual(run(503, 4), 'skip HTTP 503');
    assert.strictEqual(run(429, 4), 'stop');
    assert.strictEqual(run(401, 0), 'stop');
    assert.strictEqual(run(404, 0), 'skip HTTP 404');
});

// Accepts any call or property, for the parts of a panel a test does not look at.
const anything = () => new Proxy(function () { }, {
    get: (target, key) => key === Symbol.toPrimitive ? () => 0 : anything(), apply: () => anything()
});

// ---- File saves ----

test('a settings export that could not be written never says it is complete', () => {
    const run = (written) => {
        const titles = [];
        loadFunctions('settings_panel.js', ['doExportSettings'], 'doExportSettings',
            ['collectLiveSettingsPanels', 'buildExportPayload', 'timestampForFilename', 'countExportedSettings', 'showInfoDialog', 'fb', 'utils', 'IDYES', 'MB_YESNO', 'MB_ICONWARNING'],
            [(cb) => cb([]), () => ({ panels: [{}] }), () => '', () => 1, (text, title) => titles.push(title), { ProfilePath: '' },
                { MessageBox: () => 6, FilePicker: () => 'x.json', WriteTextFile: () => written }, 6, 4, 48])();
        return titles;
    };
    assert.deepStrictEqual(run(false), ['RVG Settings \u2014 Export']);
    assert.deepStrictEqual(run(true), ['RVG Settings \u2014 Export complete']);
});

test('import sends only what differs, and a bottom bar preset before every slot', () => {
    const sent = [];
    const live = [
        { panelId: 'p', settings: [{ id: 'same', value: 1 }, { id: 'other', value: 1 }, { id: 'column', value: 1, noExport: true }] },
        { panelId: 'bar', settings: [{ id: 'slot1Content', value: 'A' }, { id: 'activePreset', value: 'x' }] }
    ];
    const run = (panels) => {
        sent.length = 0;
        return loadFunctions('settings_panel.js', ['applyImportedSettings'], 'applyImportedSettings',
            ['SettingsRegistry', 'window', 'refreshSchemas', 'editGeneration', 'lastPanelsJson'],
            [{ broadcastChange: (panel, id, value) => sent.push(id + '=' + value) }, { Repaint() { } }, () => { }, 0, ''])({ panels }, live);
    };
    // A row that is hidden right now has no live value, so it is sent.
    assert.deepStrictEqual(run([{ panelId: 'p', settings: { same: 1, other: 2, column: 2, hidden: 3 } }, { panelId: 'gone', settings: { a: 1 } }]),
        { settings: 3, panels: 1 });
    assert.deepStrictEqual(sent, ['other=2', 'hidden=3']);
    run([{ panelId: 'bar', settings: { slot1Content: 'A', activePreset: 'y' } }]);
    assert.deepStrictEqual(sent, ['activePreset=y', 'slot1Content=A']);
    run([{ panelId: 'bar', settings: { slot1Content: 'A', activePreset: 'x' } }]);
    assert.deepStrictEqual(sent, []);
});

test('an imported accent colour does not switch the accent mode', () => {
    const saved = {};
    const settings = { accentPreset: 1, customAccent: 5 };
    loadFunctions('controls_panel.js', ['commitSetting', 'applyMySetting'], 'applyMySetting',
        ['settings', 'saveSetting', 'pendingVisibleWork', 'flushVisibleWork', 'queueVisibleWork', 'requestVisibleRepaint', 'layoutUi', 'window'],
        [settings, (name, value) => { saved[name] = value; }, {}, anything(), anything(), anything(), anything(), anything()])('customAccent', 9);
    assert.deepStrictEqual([saved, settings.accentPreset], [{ 'Custom accent': 9 }, 1]);
});

// ---- Rediscover ----

test('an unreadable Rediscover settings file is copied before it is replaced', () => {
    const run = (text, copyWorks) => {
        const log = [];
        const context = vm.createContext({
            console: { log() { } }, include() { }, RivageFailure: { reporter: () => () => { } },
            fb: { ProfilePath: '', ShowPopupMessage: (message) => log.push(message.slice(0, 11)), GetLibraryItems: () => { throw new Error('busy'); } },
            PlaybackStatsSource: { fields: () => ({}) },
            utils: {
                IsFile: () => true, ReadTextFile: () => text, CreateFolder() { },
                CopyFile: () => { log.push('copy'); return copyWorks; }, WriteTextFile: () => { log.push('write'); return true; }
            }
        });
        vm.runInContext(read('shared/rediscover_score.js'), context);
        const api = context.RivageRediscover;
        const config = api.readConfig();
        api.writeConfig(config);
        return { log, api };
    };
    assert.deepStrictEqual(run('{"settings":{}}', true).log, ['write']);
    assert.deepStrictEqual(run('{broken', true).log, ['copy', 'write']);
    assert.deepStrictEqual(run('{broken', false).log, ['copy']);
    // A library that cannot be read is reported, not a crash.
    const { log, api } = run('{}', true);
    assert.strictEqual(api.playMix(), false);
    assert.deepStrictEqual(log, ['write', 'The library']);
});

// ---- Queue ----

// Compact Queue against fake playlists and a fake playback queue. Tracks are plain strings.
function compactQueue(queue, playlists, recovery) {
    let timers = [], nextId = 1;
    const handle = (name) => ({ Path: name, RawPath: name, SubSong: 0 });
    class List extends Array { get Count() { return this.length; } }
    const list = (items) => { const out = new List(); for (const item of items || []) out.push(item); return out; };
    const state = { queue: queue.map((q) => ({ Handle: handle(q[0]), PlaylistIndex: q[1], PlaylistItemIndex: q[2] })) };
    state.playlists = playlists.map((p) => ({ name: p.name, items: p.items.map(handle) }));
    const plman = {
        get PlaylistCount() { return state.playlists.length; },
        GetPlaylistName: (i) => state.playlists[i].name, RenamePlaylist() { },
        CreatePlaylist: (i, name) => { state.playlists.splice(i, 0, { name, items: [] }); },
        RemovePlaylistSwitch: (i) => { state.playlists.splice(i, 1); },
        GetPlaylistItems: (i) => list(state.playlists[i].items), PlaylistItemCount: (i) => state.playlists[i].items.length,
        ClearPlaylist: (i) => { state.playlists[i].items = []; },
        InsertPlaylistItems: (i, at, items) => { state.playlists[i].items.splice(at, 0, ...items); },
        GetPlaybackQueueContents: () => state.queue.slice(), FlushPlaybackQueue: () => { state.queue = []; },
        AddItemToPlaybackQueue: (h) => { state.queue.push({ Handle: h, PlaylistIndex: -1, PlaylistItemIndex: -1 }); },
        AddPlaylistItemToPlaybackQueue: (p, i) => { state.queue.push({ Handle: state.playlists[p].items[i], PlaylistIndex: p, PlaylistItemIndex: i }); }
    };
    const context = vm.createContext({
        console, include() { }, plman, FbMetadbHandleList: function (items) { return list(items); },
        fb: { ProfilePath: '', TitleFormat: () => ({ EvalWithMetadb: (h) => h.Path }) },
        window: Object.assign(Object.create({ DefineScript() { }, Repaint() { }, SetProperty() { }, SetCursor() { } }), {
            Width: 200, Height: 200, IsVisible: true, Tooltip: anything(), CreateTooltip: () => anything(),
            GetProperty: (key, fallback) => /Recovery enabled/.test(key) ? recovery : fallback,
            SetTimeout: (fn, ms) => { timers.push({ id: nextId, fn, ms }); return nextId++; },
            ClearTimeout: (id) => { timers = timers.filter((t) => t.id !== id); }
        }),
        gdi: anything(), utils: anything(), RivageUI: anything(), RivageScale: { dpi: () => 72 }, RivageBackdrop: anything(),
        RivageFailure: { reporter: () => () => { } }, SharedAccentProtocol: anything(), SharedThemeProtocol: anything(),
        VisiblePaintWork: anything(), MiniPlayerProtocol: anything(), QueuePeekProtocol: anything(), SHARED_ALBUM_ACCENT_UPDATE: ''
    });
    vm.runInContext(read('queue_manager.js').replace(/^\uFEFF/, ''), context);
    // The parts that draw have no say in what is queued.
    ['layout', 'layoutClearButton', 'rebuildRowLayouts', 'clampScroll', 'refreshPointerState', 'ensureSelectedVisible', 'setTooltip']
        .forEach((name) => { context[name] = () => { }; });
    context.dropInsertionIndex = () => 1;
    const flush = () => { for (let n = 0; n < 20 && timers.some((t) => !t.ms); n++) { const due = timers.filter((t) => !t.ms); timers = timers.filter((t) => t.ms); due.forEach((t) => t.fn()); } };
    flush();
    const drop = () => { const action = { Effect: 1 }; context.on_drag_drop(action, 0, 0, 0); return action; };
    return {
        context, state, flush, drop,
        arrive(action, names) {
            state.playlists[action.Playlist].items.splice(action.Base, 0, ...names.map(handle));
            context.on_playlist_items_added(action.Playlist);
        },
        expire: () => { const due = timers; timers = []; due.forEach((t) => t.fn()); },
        queued: () => state.queue.map((q) => q.Handle.Path).join(' '),
        recovery: () => { const p = state.playlists.find((x) => /Queue Recovery/.test(x.name)); return p && p.items.map((h) => h.Path).join(' '); }
    };
}

test('reordering the queue keeps its songs after their playlist was edited', () => {
    const q = compactQueue([['a', 0, 0], ['b', 0, 1]], [{ name: 'Mix', items: ['a', 'b', 'c'] }], true);
    q.state.playlists[0].items.shift(); // a is gone, so b moved up and c is where b was
    q.context.reorderQueueEntry(1, 0);
    assert.strictEqual(q.queued(), 'b a');
    const same = compactQueue([['a', 0, 0], ['b', 0, 1]], [{ name: 'Mix', items: ['a', 'b'] }], true);
    same.context.reorderQueueEntry(1, 0);
    assert.deepStrictEqual(same.state.queue.map((e) => e.PlaylistItemIndex), [1, 0], 'an unedited playlist keeps its positions');
});

test('dropped files join the queue even when it changes before they arrive', () => {
    const q = compactQueue([['a', -1, -1], ['b', -1, -1]], [], true);
    const action = q.drop();
    q.state.queue.shift(); // a starts playing
    q.context.on_playback_queue_changed(0);
    q.context.on_playlists_changed();
    q.flush();
    q.arrive(action, ['x', 'y']);
    q.flush();
    assert.strictEqual(q.queued(), 'b x y');
    assert.strictEqual(q.recovery(), 'b x y');
});

test('dropped files survive another Compact Queue panel resetting the playlist', () => {
    const q = compactQueue([['a', -1, -1]], [], true);
    const action = q.drop();
    q.arrive(action, ['x']);
    q.state.playlists[action.Playlist].items.length = 1;
    q.context.on_playlist_items_removed(action.Playlist, 1);
    q.flush();
    assert.strictEqual(q.queued(), 'a x');
});

test('files can be dropped with the recovery playlist off, and none is left behind', () => {
    const q = compactQueue([['a', -1, -1]], [], false);
    const action = q.drop();
    q.context.on_playlists_changed();
    q.flush();
    q.arrive(action, ['x']);
    q.flush();
    assert.strictEqual(q.queued(), 'a x');
    assert.strictEqual(q.recovery(), undefined);
    q.drop(); // nothing playable ever arrives
    q.expire();
    assert.strictEqual(q.recovery(), undefined);
    assert.strictEqual(q.queued(), 'a x');
});

// ---- Splitters ----

test('the body, middle and bottom splitters load, retry a missing panel and fill their area', () => {
    ['body_splitter', 'middle_splitter', 'bottom_horizontal_splitter'].forEach((name) => {
        let timers = [], ready = false;
        const panels = {};
        const context = vm.createContext({
            console, fb: { ProfilePath: '' },
            window: {
                Width: 1000, Height: 800, IsVisible: true, DefineScript() { }, RepaintRect() { }, SetProperty() { },
                GetProperty: (key, fallback) => fallback,
                SetTimeout: (fn) => timers.push(fn), ClearTimeout() { },
                GetPanel: (caption) => !ready ? null : panels[caption] || (panels[caption] = {
                    Move(x, y, w, h) { Object.assign(this, { X: x, Y: y, Width: w, Height: h }); }
                })
            },
            RivageUI: { clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)), createTheme: () => ({ background: 7 }) },
            RivageBackdrop: anything(), SharedThemeProtocol: anything(), ResizingModeProtocol: anything(),
            PresetsSideProtocol: { Side: { Left: 'left' }, normalise: (v) => v, requestUntilAnswered() { } },
            DividerHighlight: anything()
        });
        context.include = (file) => {
            if (/splitter_/.test(file)) vm.runInContext(fs.readFileSync(ROOT + 'shared/' + file.split('\\').pop(), 'utf8'), context);
        };
        vm.runInContext(read('splitters/' + name + '.js'), context);
        const tick = () => { const due = timers; timers = []; due.forEach((fn) => fn()); };
        tick(); // lays out, finds no panels, schedules a retry
        assert.strictEqual(timers.length, 1, name + ' retries');
        ready = true;
        tick();
        tick();
        const area = Object.values(panels).reduce((sum, p) => sum + p.Width * p.Height, 0);
        assert.strictEqual(Object.keys(panels).length, 2, name);
        assert.strictEqual(area, name === 'body_splitter' ? 1000 * 794 : 994 * 800, name);
        assert.strictEqual(timers.length, 0, name + ' stops when done');
        assert.strictEqual(vm.runInContext('backgroundColour', context), 7);
        vm.runInContext('on_size(); on_colours_changed(); on_script_unload();', context);
    });
});

test('the main tabs let third-party panels and Extra show the background', () => {
    const configure = loadFunctions('tab-switcher-right.js',
        ['isExtraBridgeCaption', 'copiesHostBackground', 'configureNestedPseudoTransparencyBridge'],
        'configureNestedPseudoTransparencyBridge', ['safePanelCaption'], [(panel) => panel.Text]);
    const flags = (Name, Text, SupportPseudoTransparency) => {
        const panel = { Name, Text, SupportPseudoTransparency, EraseBackground: true };
        configure(panel);
        return [panel.SupportPseudoTransparency, panel.EraseBackground];
    };
    assert.deepStrictEqual(flags('Atlas Library Tree', 'Atlas', true), [true, false]);
    assert.deepStrictEqual(flags('Atlas Library Tree', 'Atlas', false), [true, false], 'new panels start with it off');
    assert.deepStrictEqual(flags('JSplitter', 'Extra', false), [true, false]);
    assert.deepStrictEqual(flags('JSplitter', 'Playlist', false), [false, true]);
});

test('the main tabs resize a visible third-party panel by a pixel and back, so it recopies the artwork', () => {
    const moves = [];
    const panel = (Name, Text, Hidden) => ({
        Name, Text, Hidden, SupportPseudoTransparency: true, X: 0, Y: 0, Width: 100, Height: 50,
        Move(x, y, w, h) { moves.push([Text, w, h]); }
    });
    const panels = [panel('Atlas Library Tree', 'Atlas', false), panel('Atlas Library Tree', 'Atlas 2', true),
        panel('JSplitter', 'Extra', false), panel('JSplitter', 'Playlist', false)];
    const refresh = loadFunctions('tab-switcher-right.js',
        ['isExtraBridgeCaption', 'copiesHostBackground', 'refreshBridgedPseudoTransparentChildBackground'],
        'refreshBridgedPseudoTransparentChildBackground',
        ['safePanelCaption', 'RivageBackdrop', 'acquirePanelSnapshot', 'hostIsVisible', 'reportFailure',
            'bridgePseudoChildRefreshPending', 'initialized', 'scanBusy', 'layoutBusy', 'tabs'],
        [(p) => p.Text, { isSharedArtworkSurfaceMode: () => true, noteChildPanel() { } }, () => panels, () => true,
            (what, e) => { throw e; }, true, true, false, false, panels]);
    assert.strictEqual(refresh(), true);
    assert.deepStrictEqual(moves, [['Atlas', 100, 49], ['Atlas', 100, 50], ['Extra', 100, 50]]);
    assert.strictEqual(refresh(), false, 'once per change');
});

// ---- Playlist ----

// The real playlist scripts on fakes. Track rows are 20 px high from y 0 (stars at x 100-150,
// heart at 200-220); playlist manager rows are 20 px high under a 20 px header.
function playlistContext() {
    const calls = [];
    // Stands in for any host or theme object the tested code only passes along.
    const any = new Proxy(function () { }, {
        get: (t, key) => key === Symbol.toPrimitive ? () => 0 : any,
        apply: () => any, construct: () => any
    });
    const log = (name) => (...args) => { calls.push([name, ...args]); };
    const names = ['Media', 'Active', 'Rock', 'Jazz'];
    const context = vm.createContext({
        console, calls, any, fb: { CopyHandleListToClipboard: () => context.copied }, gdi: any, utils: { IsKeyPressed: () => false },
        window: { Repaint() { }, RepaintRect() { }, SetCursor() { }, SetProperty() { }, GetProperty: (key, value) => value,
            SetTimeout: () => 1, ClearTimeout() { }, SetInterval: () => 1, ClearInterval() { } },
        plman: {
            ActivePlaylist: 1, PlaylistCount: names.length, GetPlaylistName: (i) => names[i], IsAutoPlaylist: () => false,
            IsPlaylistItemSelected: () => false, GetPlaylistSelectedItems: () => ({ Count: 0 }), IsPlaylistLocked: () => false,
            FindPlaylist: () => 2, SetPlaylistFocusItem() { }, ClearPlaylistSelection() { }, SetPlaylistSelectionSingle() { },
            RemovePlaylistSwitch: log('remove playlist'), SortPlaylistsByName: log('sort playlists'), MovePlaylist: log('move playlist'),
            ExecutePlaylistDefaultAction: log('play'), UndoBackup: log('undo'), SortByFormatV2: log('sort tracks'),
            RemovePlaylistSelection: log('remove tracks')
        },
        properties: { defaultPlaylistItemAction: 'Play' }, cTouch: {}, cList: {}, cTrack: { height: 20 }, cGroup: { pattern_idx: 0 },
        cPlaylistManager: { visible: true, rowHeight: 20, drag_target_id: -1, drag_source_id: -1 },
        dragndrop: {}, cScrollBar: { width: 0 }, cRow: {}, cHeaderBar: {}, zoom: (n) => n, g_dpi: 100, full_repaint() { },
        columns: { rating: true, rating_x: 100, rating_w: 50, rating_star_w: 10, mood: true, mood_x: 200, mood_w: 23, pressed: null },
        ratingCanWrite: () => true, writeRatingCommand: (metadb, value) => calls.push(['rate', metadb.id, value]),
        toggle_loved: (metadb) => calls.push(['love', metadb.id]) > 0,
        p: { list: { h: 100, playlist: 1, metadblist_selection: { Count: 0 }, selAffected: [], groupby: [{ sortOrder: 'a' }, { sortOrder: 'b' }], updateGroupByPattern() { } },
            headerBar: { columns: [{ percent: 0, w: 0 }] }, playlistManager: { woffset: 0 } }
    });
    context.oScrollBar = function () { return any; };
    const js = 'vendor/jsplaylist-mod/js/';
    vm.runInContext(read(js + 'WSHcommon.js'), context);
    for (const name of ['RivageUI', 'RivageBackdrop', 'ICONS', 'chars', 'g_font', 'g_font_small', 'g_font_wd2', 'g_font_icon', 'g_z8', 'g_z16',
        'g_color_normal_bg', 'g_color_normal_txt', 'g_color_selected_bg', 'g_color_selected_txt', 'g_color_highlight']) if (!(name in context)) context[name] = any;
    for (const file of ['WSHplaylist.js', 'WSHplaylistmanager.js', 'WSHschema.js']) vm.runInContext(read(js + file), context);
    return context;
}

function playlistRows(context) {
    const rows = vm.runInContext(`[0, 1].map(function (i) {
        var row = new oItem(1, i, 0, { id: i, RawPath: 'file' }, i, 0, i, 1, 0, null, 0);
        row.x = 0; row.y = i * 20; row.w = 300; row.h = 20; row.rating = 2; row.mood = 0;
        return row;
    })`, context);
    return (event, x, y) => {
        context.calls.length = 0;
        if (event === 'down') context.columns.pressed = null;
        rows.forEach((row) => row.check(event, x, y));
        if (event === 'up') context.columns.pressed = null;
        return context.calls.slice();
    };
}

test('a star or heart only changes when the press began on it', () => {
    const context = playlistContext();
    const mouse = playlistRows(context);
    mouse('down', 135, 30);
    assert.deepStrictEqual(mouse('up', 135, 30), [['rate', 1, 4]], 'also without a mouse move first');
    mouse('down', 135, 30);
    assert.deepStrictEqual(mouse('up', 135, 30), [['rate', 1, 0]], 'the same star clears it');
    mouse('down', 205, 10);
    assert.deepStrictEqual(mouse('up', 205, 10), [['love', 0]]);

    mouse('down', 20, 10);
    assert.deepStrictEqual(mouse('up', 135, 10), [], 'a drag from the title');
    mouse('down', 135, 10);
    assert.deepStrictEqual(mouse('up', 135, 30), [], 'a press on another track');
    mouse('down', 135, 10);
    assert.deepStrictEqual(mouse('up', 205, 10), [], 'a press on the stars, let go on the heart');
});

test('a double-click on a star rates once and does not play the track', () => {
    const mouse = playlistRows(playlistContext());
    mouse('down', 135, 10);
    assert.deepStrictEqual(mouse('up', 135, 10), [['rate', 0, 4]]);
    assert.deepStrictEqual(mouse('dblclk', 135, 10), []);
    assert.deepStrictEqual(mouse('up', 135, 10), []);
    assert.deepStrictEqual(mouse('dblclk', 20, 10), [['play', 1, 0]]);
});

test('stars in a narrow Rating column keep their own width', () => {
    const context = playlistContext();
    const mouse = playlistRows(context);
    Object.assign(context.columns, { rating_w: 30, rating_star_w: 10 }); // room for three
    mouse('down', 125, 10);
    assert.deepStrictEqual(mouse('up', 125, 10), [['rate', 0, 3]]);
});

test('without group headers no group starts collapsed', () => {
    const context = playlistContext();
    const collapsed = (headers) => vm.runInContext(`
        properties.showgroupheaders = ${headers}; properties.autocollapse = false;
        var tf_group_key = { EvalWithMetadb: function (h) { return h.Path; } };
        fb.TitleFormat = function () { return tf_group_key; }; fb2k_length = function () { return 1; };
        utils.FormatDuration = function () { return ''; };
        var list = { groups: [], groupby: [], count: 2, handleList: [{ Path: 'a' }, { Path: 'b' }], focusedTrackId: 0, updateGroupByPattern: function () { }, getTotalRows: function () { return 0; } };
        plman.GetPlaylistFocusItemIndex = function () { return 0; };
        plman.GetPlaylistItems = function () { return { Count: 0 }; };
        new oList('l', 1).init_groups.call(list, true);
        list.groups.map(function (g) { return g.collapsed; }).join();`, context);
    assert.strictEqual(collapsed(true), 'true,true');
    assert.strictEqual(collapsed(false), 'false,false');
});

test('a hidden Rating or Loved column takes no clicks', () => {
    const context = playlistContext();
    const mouse = playlistRows(context);
    context.columns.rating = context.columns.mood = false;
    for (const x of [135, 205]) {
        mouse('down', x, 10);
        assert.deepStrictEqual(mouse('up', x, 10), []);
    }
});

// The manager lists playlists 0, 2 and 3, as it does when the active one is left out.
function playlistManager(context) {
    const manager = vm.runInContext(`(function () {
        var m = new oPlaylistManager('m');
        cPlaylistManager.rowHeight = 20;
        m.scrollbar = {}; m.x = 100; m.woffset = 100; m.y = 0; m.w = 100; m.h = 200; m.rowTotal = 3; m.refresh = function () { };
        m.playlists = [0, 2, 3].map(function (idx, row) { return new oPlaylist(idx, row, false, m); });
        m.playlists.concat({ bt_remove: m.sortAz_button }, { bt_remove: m.sortZa_button }).forEach(function (pl, row) {
            var b = pl.bt_remove;
            b.w = b.h = 16; b.x = row < 3 ? 80 : 10 + (row - 3) * 20; b.y = row < 3 ? 22 + row * 20 : 182;
        });
        return m;
    })()`, context);
    return (event, x, y) => {
        context.calls.length = 0;
        manager.check(event, x, y);
        return context.calls.slice();
    };
}

test('X removes the playlist it was pressed on, by its real position', () => {
    const mouse = playlistManager(playlistContext());
    mouse('down', 88, 50);
    assert.deepStrictEqual(mouse('up', 88, 50), [['remove playlist', 2]]);
    mouse('down', 88, 50);
    assert.deepStrictEqual(mouse('up', 40, 50), [], 'let go elsewhere');
    assert.deepStrictEqual(mouse('up', 88, 50), [], 'no press at all');
});

test('dragging a playlist onto another moves it and never removes or sorts', () => {
    const context = playlistContext();
    const mouse = playlistManager(context);
    mouse('down', 40, 30);
    mouse('move', 60, 60);
    mouse('move', 88, 70);
    assert.deepStrictEqual(mouse('up', 88, 70), [['move playlist', 0, 3]]);
    mouse('down', 40, 30);
    assert.deepStrictEqual(mouse('up', 18, 190), [], 'let go on A-Z');
    mouse('down', 18, 190);
    assert.deepStrictEqual(mouse('up', 18, 190), [['sort playlists', 1]]);
});

test('playlist settings never remove a playlist, and re-sort only for a new grouping, with undo', () => {
    const context = playlistContext();
    Object.assign(context, { cover: {}, image_cache: function () { }, update_playlist() { }, resize_panels() { }, checkMediaLibrayPlaylist() { } });
    context.p.list.setItems = () => { };
    const set = (id, value) => {
        context.calls.length = 0;
        const rows = context.settings_schema().flatMap((section) => section.items);
        rows.find((row) => row.id === id).set(value);
        return context.calls.slice();
    };
    assert.deepStrictEqual(set('layout.historyPlaylist', false), []);
    assert.deepStrictEqual(set('layout.mediaLibraryPlaylist', false), []);
    assert.deepStrictEqual(set('grouping.groupBy', 0), []);
    assert.deepStrictEqual(set('grouping.groupBy', 1), [['undo', 1], ['sort tracks', 1, 'b', 1]]);
});

test('play counts written to tags keep counting, also from the old misnamed tag', () => {
    const play = (tags) => {
        const src = read('vendor/jsplaylist-mod/js/main.js');
        // Just enough title formatting for the four patterns: the first field that has a value, else '?'.
        const TitleFormat = (pattern) => ({ EvalWithMetadb: () => pattern.match(/%\w+%/g)
            .map((name) => tags[name.slice(1, -1).toUpperCase()]).find(Boolean) || '?' });
        const formats = src.match(/^var (first_played|play_counter|play_count) = .*$/gm).join('\n');
        new Function('fb', 'FbMetadbHandleList', 'console', `var opt_stats = true, foo_playcount = false,
            cStats = { waiting_for_writing: true, handle: {} };\n` + formats + '\n' +
            functionSource(src, 'update_statistics') + '\nupdate_statistics();')({ TitleFormat }, function () {
            this.UpdateFileInfoFromJSON = (json) => Object.assign(tags, JSON.parse(json));
        }, { log() { } });
        return String(tags.PLAY_COUNTER) + tags.PLAYCOUNTER + tags.PLAY_COUNT;
    };
    const tags = { PLAY_COUNT: '7' };
    assert.deepStrictEqual([play(tags), play(tags)], ['8', '9']);
    assert.strictEqual(play({ PLAYCOUNTER: '4' }), '5');
    assert.strictEqual(play({}), '1');
});

test('Cut keeps the tracks when they could not be copied', () => {
    const context = playlistContext();
    const menu = { AppendMenuItem() { }, AppendMenuSeparator() { }, TrackPopupMenu: () => 1003 };
    context.window.CreatePopupMenu = () => menu;
    context.fb.CreateContextMenuManager = () => context.any;
    context.fb.CheckClipboardContents = () => false;
    context.plman.GetPlaylistFocusItemIndex = () => 0;
    context.plman.GetPlaylistItems = () => ({ Count: 0 });
    const list = vm.runInContext('new oList("list", 1)', context);
    context.copied = false;
    list.contextMenu(0, 0, 0, 0);
    assert.deepStrictEqual(context.calls, []);
    context.copied = true;
    list.contextMenu(0, 0, 0, 0);
    assert.deepStrictEqual(context.calls, [['undo', 1], ['remove tracks', 1]]);
});

// Runs Rewind's "Save as image" on a small made-up history; returns what it did.
async function saveRewindImage(getArt, saved, view) {
    const calls = { drawn: [], covers: 0, height: 0, popups: 0, opened: 0 };
    const graphics = new Proxy({
        CalcTextWidth: (text) => String(text).length * 10,
        DrawString: (text) => { calls.drawn.push(text); }, DrawImage: () => { calls.covers++; }
    }, { get: (target, key) => target[key] || (() => { }) });
    const image = (w, h) => ({
        Width: w, Height: h, GetGraphics: () => graphics, ReleaseGraphics() { }, ApplyMask() { },
        Clone: () => image(w, h), Resize: image, SaveAs() { calls.height = h; return saved; }
    });
    const context = vm.createContext({
        console, plman: anything(), FbMetadbHandleList: function () { },
        gdi: { Font: (name, size) => ({ Name: name, Size: size }), CreateImage: image },
        window: {
            Width: 800, Height: 600, IsVisible: true, DefineScript() { }, Repaint() { }, SetProperty() { }, NotifyOthers() { },
            GetProperty: (key, fallback) => fallback, GetFontCUI: () => null, GetColourCUI: () => 0,
            // Only the export's own time limit runs, at once.
            SetTimeout: (fn, ms) => ms >= 20000 ? setTimeout(fn, 20) : 0, ClearTimeout: clearTimeout
        },
        fb: { ProfilePath: '', TitleFormat: anything(), ShowPopupMessage: () => { calls.popups++; } },
        utils: {
            CheckFont: () => true, CheckComponent: () => false, FileExists: () => false, IsFile: () => false, IsDirectory: () => true,
            GetSystemMetrics: () => 0, Run: () => { calls.opened++; }, GetAlbumArtAsyncV2: (id, handle, artId) => getArt(artId, () => image(300, 200))
        }
    });
    const seen = new Set();
    context.include = (file) => {
        const name = file.split('\\').slice(2).join('/');
        if (!seen.has(name)) { seen.add(name); vm.runInContext(read(name), context, { filename: name }); }
    };
    vm.runInContext(read('listening_rewind_panel.js'), context);
    const year = new Date().getFullYear() - 1;
    const plays = [new Date(year - 3, 1, 1), new Date(year, 1, 1, 9), new Date(year, 5, 1, 21), new Date(year, 5, 2, 21)];
    context.data = {
        builtAt: 1, revision: 1, handles: [{}], eventTimes: plays.map(Number), eventTracks: [0, 0, 0, 0],
        tracks: [{
            libraryIndex: 0, artist: 'Artist', artistKey: 'artist', album: 'Album', albumKey: 'album', albumArtist: 'Artist',
            title: 'Song', length: 200, genres: [{ key: 'rock', label: 'Rock' }], plays: 4, first: Number(plays[0])
        }]
    };
    vm.runInContext('index = data; settings.period = "y' + year + '"; settings.view = "' + (view || 'rewind') + '";', context);
    const before = vm.runInContext('JSON.stringify([layout, uiScale])', context);
    await vm.runInContext('exportImage()', context);
    assert.strictEqual(vm.runInContext('exporting', context), false);
    assert.strictEqual(vm.runInContext('JSON.stringify([layout, uiScale])', context), before, 'the panel itself is left alone');
    return calls;
}

test('Rewind saves a long image with every section, whatever the covers do', async () => {
    const good = await saveRewindImage(async (artId, image) => ({ image: artId === 4 ? null : image() }), true);
    ['Top artists', 'Top albums', 'Top tracks', 'Top genres', 'Comebacks', 'after 3 years', 'By weekday', 'By hour',
        'Plays per month', 'Plays per day'].forEach((text) => assert.ok(good.drawn.includes(text), text));
    assert.ok(!good.drawn.includes('New artists'), 'an empty list is left out');
    assert.strictEqual(good.covers, 4); // artist (front cover instead), album, track, comeback
    assert.ok(good.height > 1350);
    assert.deepStrictEqual([good.opened, good.popups], [1, 0]);

    for (const art of [() => new Promise(() => { }), async () => { throw new Error('broken'); }]) {
        const bad = await saveRewindImage(art, true);
        assert.deepStrictEqual([bad.covers, bad.opened, bad.popups, bad.height], [0, 1, 0, good.height]);
    }
    const order = (calls) => calls.drawn.indexOf('Plays per day') < calls.drawn.indexOf('Top artists');
    const heatmap = await saveRewindImage(async () => null, true, 'heatmap');
    assert.deepStrictEqual([order(good), order(heatmap)], [false, true]);
    assert.strictEqual(heatmap.height, good.height);

    const unsaved = await saveRewindImage(async () => null, false);
    assert.deepStrictEqual([unsaved.opened, unsaved.popups], [0, 1]);
});

// ---- Runner ----

let failed = 0;
(async () => {
for (const [name, fn] of tests) {
    try {
        await fn();
        console.log('ok    ' + name);
    } catch (e) {
        failed++;
        console.log('FAIL  ' + name + '\n' + e.stack);
    }
}
console.log((tests.length - failed) + ' of ' + tests.length + ' passed');
process.exit(failed ? 1 : 0);
})();
