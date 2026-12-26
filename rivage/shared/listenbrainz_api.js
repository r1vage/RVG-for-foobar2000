'use strict';

// ListenBrainz for the Last.fm panels: request(method, params, handle, done) takes a
// Last.fm method name and answers in the shape Last.fm would, so the panels keep one
// set of parsers. Needs PlaybackStatsSource (user name, field prefix) in the panel,
// whose on_notify_data must pass messages to MusicBrainzGate.consume().
// Your own counts for the current artist / album / track come from Ultimate
// Playcount's synced listens (handle); top lists come from ListenBrainz's statistics,
// which cover calendar periods and are recalculated about once a day.
if (typeof ListenBrainzApi === 'undefined') {
    var ListenBrainzApi = (function () {
        include(fb.ProfilePath + 'jsplitter\\rivage\\shared\\xmlhttp_get.js');
        include(fb.ProfilePath + 'jsplitter\\rivage\\shared\\report_failure.js');
        include(fb.ProfilePath + 'jsplitter\\rivage\\shared\\musicbrainz_gate.js');
        var reportFailure = RivageFailure.reporter('[ListenBrainz] ');

        var API = 'https://api.listenbrainz.org/1/';
        var SIMILAR = 'https://labs.api.listenbrainz.org/similar-artists/json?algorithm=' +
            'session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30&artist_mbids=';
        var HEADERS = { 'User-Agent': 'foo_jsplitter_rvg_listenbrainz/1.0' };
        var TIMEOUT_MS = 20000;
        var CACHE_MS = 5 * 60 * 1000;
        var RANGES = { '7day': 'week', '1month': 'month', '3month': 'quarter', '6month': 'half_yearly',
            '12month': 'year', overall: 'all_time' };
        // ListenBrainz's own calendar periods, as on its website, passed through as they are.
        var LB_RANGES = { this_week: 1, this_month: 1, this_year: 1, week: 1, month: 1, year: 1, all_time: 1 };

        var cache = {};
        var cacheSize = 0;
        var artistIds = {}; // lower-case name -> MBID
        var MB_INTERVAL_MS = 1100;
        var MB_MAX_WAIT_MS = 10000;
        var lookups = []; // artist lookups waiting for their turn: { key, url }
        var lookupCallbacks = {}; // lower-case name -> everyone waiting for that artist
        var lookupTimer = null;
        var lastLookupAt = 0;
        var mbBlockedUntil = 0; // MusicBrainz asked for a pause
        var NEEDS_TOKEN = 'add your user token in Global settings to see this';

        function enc(v) { return encodeURIComponent(v); }
        function same(a, b) { return String(a || '').toLowerCase() === String(b || '').toLowerCase(); }
        function str(v) { return v === undefined || v === null ? '' : String(v); }
        function isMbid(v) { return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(str(v)); }

        function artistUrl(name, mbid) {
            return isMbid(mbid) ? 'https://listenbrainz.org/artist/' + mbid + '/'
                : 'https://musicbrainz.org/search?type=artist&query=' + enc(name);
        }
        function albumUrl(artist, album, mbid) {
            return isMbid(mbid) ? 'https://listenbrainz.org/release-group/' + mbid + '/'
                : 'https://musicbrainz.org/search?type=release_group&query=' + enc(artist + ' ' + album);
        }
        function trackUrl(artist, track, mbid) {
            return isMbid(mbid) ? 'https://musicbrainz.org/recording/' + mbid
                : 'https://musicbrainz.org/search?type=recording&query=' + enc(artist + ' ' + track);
        }
        // done(json) or done(null, why). 204 = ListenBrainz has not calculated these statistics yet: {}.
        function getJson(url, body, done, retried) {
            var key = url + '|' + (body || '');
            var hit = cache[key];
            // What is playing and what was just heard are never served from the cache.
            var live = /\/(listens\?count=|playing-now)/.test(url);
            if (!live && hit && new Date().getTime() - hit.at < CACHE_MS) return done(hit.json);
            var headers = { 'User-Agent': HEADERS['User-Agent'] };
            if (body) headers['Content-Type'] = 'application/json';
            // Only to ListenBrainz's own API; some of its requests now refuse anyone without one.
            var token = PlaybackStatsSource.listenbrainzToken();
            if (token && url.indexOf(API) === 0) headers.Authorization = 'Token ' + token;
            XmlHttpGet.request(body ? 'POST' : 'GET', url, headers, body, TIMEOUT_MS, function (status, text, retryAfter) {
                var json = null;
                if (status === 429 || status === 503) {
                    var delay = 1000 * Math.min(30, Number(retryAfter) || 5);
                    if (url.indexOf('https://musicbrainz.org/') === 0) {
                        // The other panels wait too, and a second longer than the retry below.
                        mbBlockedUntil = Date.now() + delay + MB_INTERVAL_MS;
                        MusicBrainzGate.announce(mbBlockedUntil);
                    }
                    if (!retried) {
                        window.SetTimeout(function () { getJson(url, body, done, true); }, delay);
                        return;
                    }
                }
                // XMLHTTP reports 204 as 1223.
                if (status === 204 || status === 1223) return done({});
                if (status === 200) {
                    try { json = JSON.parse(text); } catch (e) { reportFailure('a reply was malformed', e); }
                }
                if (json === null) {
                    // Show ListenBrainz's own reason ("you need to provide an Auth token...") with the code.
                    var reason = '';
                    try { reason = String(JSON.parse(text).error || ''); } catch (e2) { }
                    if (reason.length > 160) reason = reason.slice(0, 157) + '...';
                    return done(null, status ? 'HTTP ' + status + (reason ? ' - ' + reason : '') : 'No response');
                }
                if (cacheSize > 60) { cache = {}; cacheSize = 0; }
                cache[key] = { at: new Date().getTime(), json: json };
                cacheSize++;
                done(json);
            });
        }

        function field(handle, name) {
            if (!handle) return '';
            try { return fb.TitleFormat(name).EvalWithMetadb(handle); } catch (e) { return ''; }
        }
        function upcField(handle, name) {
            return field(handle, '[%' + PlaybackStatsSource.upcPrefix() + name + '%]');
        }

        function finishLookup(key, why) {
            var waiting = lookupCallbacks[key], i;
            delete lookupCallbacks[key];
            for (i = 0; i < waiting.length; i++) {
                try { waiting[i](artistIds[key] || '', why); } catch (e) { reportFailure('an artist lookup callback threw', e); }
            }
        }

        // MusicBrainz allows one request a second for all panels together. The newest lookup
        // goes first, so skipping through tracks does not hold up the one now playing.
        function pumpLookups() {
            if (lookupTimer !== null || !lookups.length) return;
            var now = Date.now();
            var wait = Math.max(MB_INTERVAL_MS - (now - lastLookupAt), mbBlockedUntil - now, MusicBrainzGate.wait(MB_INTERVAL_MS, now));
            if (wait > MB_MAX_WAIT_MS) {
                // Another panel was told to back off. Say so now instead of loading for a minute.
                lookups.splice(0).forEach(function (lookup) { finishLookup(lookup.key, 'MusicBrainz is busy, try again later'); });
                return;
            }
            if (wait > 0) {
                lookupTimer = window.SetTimeout(function () { lookupTimer = null; pumpLookups(); }, wait);
                return;
            }
            var next = lookups.pop();
            lastLookupAt = now;
            MusicBrainzGate.announce(0);
            getJson(next.url, null, function (json, why) {
                var best = json && json.artists && json.artists[0];
                if (json) artistIds[next.key] = best && best.score >= 90 ? best.id : '';
                finishLookup(next.key, why);
            });
            pumpLookups();
        }

        // The artist's MBID: from the track's tags, else MusicBrainz's best match for the name.
        // done(mbid), done('') for no match, or done('', why) when the lookup failed.
        function artistMbid(name, handle, done) {
            var key = String(name).toLowerCase();
            var tagged = same(field(handle, '$meta(artist,0)'), name) ? field(handle, '$meta(musicbrainz_artistid,0)') : '';
            if (isMbid(tagged)) artistIds[key] = tagged;
            if (artistIds.hasOwnProperty(key)) return done(artistIds[key]);
            if (lookupCallbacks.hasOwnProperty(key)) { lookupCallbacks[key].push(done); return; }
            lookupCallbacks[key] = [done];
            var query = 'artist:"' + String(name).replace(/["\\]/g, '\\$&') + '"';
            lookups.push({ key: key, url: 'https://musicbrainz.org/ws/2/artist/?fmt=json&limit=1&query=' + enc(query) });
            pumpLookups();
        }

        // Runs each job(next) and calls done once all have answered.
        function all(jobs, done) {
            var left = jobs.length, i;
            function next() { if (--left === 0) done(); }
            for (i = 0; i < jobs.length; i++) jobs[i](next);
        }

        function popularList(kind, artist, handle, done) {
            artistMbid(artist, handle, function (mbid, why) {
                if (!mbid) return done(why ? null : [], mbid, why);
                if (!PlaybackStatsSource.listenbrainzToken()) {
                    return done(null, mbid, NEEDS_TOKEN);
                }
                getJson(API + 'popularity/' + kind + '-for-artist/' + mbid, null, function (json, why) {
                    done(json instanceof Array ? json : null, mbid, why);
                });
            });
        }

        function groupName(row) { return row.release_group && row.release_group.name || row.release && row.release.name || ''; }

        function topTracks(params, handle, done) {
            popularList('top-recordings', params.artist, handle, function (rows, mbid, why) {
                if (!rows) return done(null, why);
                var out = [], i, r;
                for (i = 0; i < rows.length && out.length < (params.limit || 50); i++) {
                    r = rows[i];
                    out.push({ name: r.recording_name, listeners: r.total_user_count, playcount: r.total_listen_count,
                        url: trackUrl(params.artist, r.recording_name, r.recording_mbid) });
                }
                done({ toptracks: { track: out } });
            });
        }

        function topAlbums(params, handle, done) {
            popularList('top-release-groups', params.artist, handle, function (rows, mbid, why) {
                if (!rows) return done(null, why);
                var out = [], i, r;
                for (i = 0; i < rows.length && out.length < (params.limit || 50); i++) {
                    r = rows[i];
                    out.push({ name: groupName(r), listeners: r.total_user_count, playcount: r.total_listen_count,
                        url: albumUrl(params.artist, groupName(r), r.release_group_mbid) });
                }
                done({ topalbums: { album: out } });
            });
        }

        // The info answers always carry your own plays, which need no connection. `failed` says
        // why the rest is missing, when it could not be fetched.
        function artistInfo(params, handle, done) {
            artistMbid(params.artist, handle, function (mbid, why) {
                var info = { name: params.artist, stats: { userplaycount: upcField(handle, 'listenbrainz_artist_playcount') },
                    tags: { tag: [] }, similar: { artist: [] } };
                if (why) info.failed = why;
                if (!mbid) return done({ artist: info });
                all([
                    function (next) {
                        getJson(API + 'popularity/artist', JSON.stringify({ artist_mbids: [mbid] }), function (json, why) {
                            var row = json && json[0];
                            if (why) info.failed = why;
                            if (row) {
                                info.stats.listeners = row.total_user_count;
                                info.stats.playcount = row.total_listen_count;
                            }
                            next();
                        });
                    },
                    function (next) {
                        getJson(API + 'metadata/artist/?inc=tag&artist_mbids=' + mbid, null, function (json) {
                            var tags = json && json[0] && json[0].tag && json[0].tag.artist || [];
                            tags.sort(function (a, b) { return (b.count || 0) - (a.count || 0); });
                            for (var i = 0; i < tags.length && i < 5; i++) info.tags.tag.push({ name: tags[i].tag });
                            next();
                        });
                    },
                    function (next) {
                        getJson(SIMILAR + mbid, null, function (json) {
                            for (var i = 0; json instanceof Array && i < json.length && i < 5; i++) {
                                info.similar.artist.push({ name: json[i].name });
                            }
                            next();
                        });
                    }
                ], function () { done({ artist: info }); });
            });
        }

        function albumInfo(params, handle, done) {
            popularList('top-release-groups', params.artist, handle, function (rows, mbid, why) {
                var album = { name: params.album, userplaycount: upcField(handle, 'listenbrainz_album_playcount') };
                if (why && why !== NEEDS_TOKEN) album.failed = why;
                for (var i = 0; rows && i < rows.length; i++) {
                    if (!same(groupName(rows[i]), params.album)) continue;
                    album.listeners = rows[i].total_user_count;
                    album.playcount = rows[i].total_listen_count;
                    break;
                }
                done({ album: album });
            });
        }

        function trackInfo(params, handle, done) {
            var id = field(handle, '$meta(musicbrainz_trackid,0)');
            popularList('top-recordings', params.artist, handle, function (rows, mbid, why) {
                var track = { name: params.track, userplaycount: upcField(handle, 'listenbrainz_playcount'),
                    userloved: upcField(handle, 'listenbrainz_loved') === '1' ? '1' : '0' };
                var found = null, i;
                for (i = 0; rows && i < rows.length && !found; i++) {
                    if (id && rows[i].recording_mbid === id) found = rows[i];
                }
                for (i = 0; rows && i < rows.length && !found; i++) {
                    if (same(rows[i].recording_name, params.track)) found = rows[i];
                }
                function answer(row, why) {
                    if (row) {
                        track.listeners = row.total_user_count;
                        track.playcount = row.total_listen_count;
                    } else if (why && why !== NEEDS_TOKEN) track.failed = why;
                    done({ track: track });
                }
                if (found || !isMbid(id)) return answer(found, why);
                getJson(API + 'popularity/recording', JSON.stringify({ recording_mbids: [id] }), function (json, why) {
                    answer(json && json[0], why);
                });
            });
        }

        function userInfo(user, done) {
            var info = { name: user }, answered = false;
            all([
                function (next) {
                    getJson(API + 'user/' + enc(user) + '/listen-count', null, function (json) {
                        if (json && json.payload) { info.playcount = json.payload.count; answered = true; }
                        next();
                    });
                },
                function (next) {
                    getJson(API + 'user/' + enc(user) + '/listens?count=1', null, function (json) {
                        var oldest = json && json.payload && json.payload.oldest_listen_ts;
                        if (oldest) info.registered = { unixtime: oldest };
                        next();
                    });
                }
            ], function () { done(answered ? { user: info } : null, 'No reply for this user'); });
        }

        function rangeFor(period) {
            return RANGES[period] || (LB_RANGES[period] ? period : 'all_time');
        }

        // kind: artists | recordings | release-groups
        function userStats(user, kind, params, done) {
            var limit = Number(params.limit) || 25;
            var page = Number(params.page) || 1;
            var key = kind.replace(/-/g, '_'); // release-groups -> release_groups
            var url = API + 'stats/user/' + enc(user) + '/' + kind + '?range=' + rangeFor(params.period) +
                '&count=' + limit + '&offset=' + (page - 1) * limit;
            getJson(url, null, function (json, why) {
                if (!json) return done(null, why);
                var p = json.payload || {};
                var total = p['total_' + key.slice(0, -1) + '_count'] || 0;
                done(p[key] || [], null, { totalPages: Math.ceil(total / limit) });
            });
        }

        function topList(user, method, params, done) {
            var kind = method === 'user.gettopartists' ? 'artists' : (method === 'user.gettoptracks' ? 'recordings' : 'release-groups');
            userStats(user, kind, params, function (rows, why, attr) {
                if (!rows) return done(null, why);
                var out = [], i, r;
                for (i = 0; i < rows.length; i++) {
                    r = rows[i];
                    if (kind === 'artists') {
                        out.push({ name: r.artist_name, playcount: r.listen_count, url: artistUrl(r.artist_name, r.artist_mbid) });
                    } else if (kind === 'recordings') {
                        out.push({ name: r.track_name, playcount: r.listen_count, artist: { name: r.artist_name },
                            url: trackUrl(r.artist_name, r.track_name, r.recording_mbid) });
                    } else {
                        // Albums are release groups, as on the website: editions of one album count together.
                        out.push({ name: r.release_group_name, playcount: r.listen_count, artist: { name: r.artist_name },
                            url: albumUrl(r.artist_name, r.release_group_name, r.release_group_mbid) });
                    }
                }
                if (method === 'user.getweeklyalbumchart') return done({ weeklyalbumchart: { album: out } });
                if (kind === 'artists') return done({ topartists: { artist: out, '@attr': attr } });
                if (kind === 'recordings') return done({ toptracks: { track: out, '@attr': attr } });
                done({ topalbums: { album: out, '@attr': attr } });
            });
        }

        function recent(user, params, done) {
            var playing = [], listens = null, why = '';
            function row(listen, now) {
                var m = listen.track_metadata || {};
                var ids = m.mbid_mapping || m.additional_info || {};
                var out = { name: m.track_name, artist: { '#text': m.artist_name },
                    url: trackUrl(m.artist_name, m.track_name, ids.recording_mbid) };
                if (now) out['@attr'] = { nowplaying: 'true' };
                else out.date = { uts: listen.listened_at };
                return out;
            }
            all([
                function (next) {
                    getJson(API + 'user/' + enc(user) + '/listens?count=' + (params.limit || 20), null, function (json, error) {
                        if (json && json.payload) listens = json.payload.listens || [];
                        else why = error;
                        next();
                    });
                },
                function (next) {
                    getJson(API + 'user/' + enc(user) + '/playing-now', null, function (json) {
                        playing = json && json.payload && json.payload.listens || [];
                        next();
                    });
                }
            ], function () {
                if (!listens) return done(null, why);
                var out = [], i;
                if (playing.length) out.push(row(playing[0], true));
                for (i = 0; i < listens.length; i++) out.push(row(listens[i], false));
                done({ recenttracks: { track: out } });
            });
        }

        function request(method, params, handle, done) {
            var user = PlaybackStatsSource.listenbrainzUser();
            function answer(json, why) {
                done(json || { error: 1, message: 'ListenBrainz: ' + (why || 'no data') });
            }
            method = String(method).toLowerCase();
            try {
                switch (method) {
                    case 'artist.getinfo': return artistInfo(params, handle, answer);
                    case 'album.getinfo': return albumInfo(params, handle, answer);
                    case 'track.getinfo': return trackInfo(params, handle, answer);
                    case 'artist.gettoptracks': return topTracks(params, handle, answer);
                    case 'artist.gettopalbums': return topAlbums(params, handle, answer);
                    case 'user.getinfo': return userInfo(user, answer);
                    case 'user.getrecenttracks': return recent(user, params, answer);
                    case 'user.gettopartists':
                    case 'user.gettoptracks':
                    case 'user.gettopalbums': return topList(user, method, params, answer);
                    case 'user.getweeklyalbumchart':
                        return topList(user, method, { limit: params.limit, period: '7day' }, answer);
                    default: answer(null, 'unsupported request ' + method);
                }
            } catch (e) {
                reportFailure('the request ' + method + ' failed', e);
                answer(null, 'request failed');
            }
        }

        return {
            request: request,
            artistUrl: function (name) { return artistUrl(name, artistIds[String(name).toLowerCase()]); },
            albumUrl: albumUrl,
            trackUrl: trackUrl,
            tagUrl: function (tag) { return 'https://musicbrainz.org/tag/' + enc(tag); },
            userUrl: function (user) { return 'https://listenbrainz.org/user/' + enc(user) + '/'; }
        };
    })();
}
