// Shared foobar2000 commands/actions for controls, topbar, Mini Player, and custom buttons.
// Context actions prefer playlist selection; Last.fm actions prefer now playing.
var RivageCommands = typeof RivageCommands !== "undefined" ? RivageCommands : (function () {
    var DEFAULT_FLAGS = 8;

    // Narrow failure reporting. Most empty catches in this file guard
    // multi-candidate probing (trying several foobar2000 command/formatter
    // spellings until one works) that is expected to fail and stay silent on
    // purpose. This is for the few that mean a direct user action silently
    // did nothing. Repeats are counted and re-logged only at powers of ten.
    include(fb.ProfilePath + 'jsplitter\\rivage\\shared\\report_failure.js');
    var reportFailure = RivageFailure.reporter('[RivageCommands] ');
    var DEFAULT_TITLE = "RVG";

    var COMMANDS = Object.freeze({
        properties: "Properties",
        openFolder: "Open containing folder",
        showNowPlaying: "View/Show now playing in playlist",

        stopAfterCurrent: "Playback/Stop After Current",
        stopAfterQueue: "Playback/Stop After queue",

        albumArtSearch: "Run service/album art search",
        removePictures: "Remove all pictures",
        musicBrainz: "Tagging/Get tags from MusicBrainz (by artist & album)",
        musicBrainzByAlbumId: "Tagging/Get tags from MusicBrainz (by MB album ID)",

        lastfmLove: Object.freeze([
            "Scrobbler/Love", // foo_scrobbler: sends to Last.fm and ListenBrainz, whichever is set up
            "Last.fm Playcount Sync/Love",
            "Last.fm Playcount Sync/Love track",
            "Last.fm Playcount Sync/Love tracks",
            "Last.fm/Last.fm Love Track",
            "Last.fm/Love" // foo_scrobble, with its "Enable Love and Unlove" option on
        ]),
        lastfmUnlove: Object.freeze([
            "Scrobbler/Unlove",
            "Last.fm Playcount Sync/Unlove",
            "Last.fm Playcount Sync/Unlove track",
            "Last.fm Playcount Sync/Unlove tracks",
            "Last.fm/Last.fm Unlove Track",
            "Last.fm/Unlove"
        ]),
        lastfmImportLoved: "Library/Last.fm Playcount Sync/Import Last.fm loved tracks",

        replayGainTrack: "ReplayGain/Scan per-file track gain",
        replayGainAlbum: "ReplayGain/Scan as albums (by tags)",

        moveToMusic: "File operations/Move to/Move folder to my music",
        convertToV0: "Convert/v0 mp3 to my music",
        convertSettings: "Convert/..."
    });

    // Compiled per field name: which fields count follows the stats source.
    var lovedFormatters = {};

    // The loved functions below need PlaybackStatsSource, which every panel using them loads.
    // Candidates, first one that runs wins. Under Last.fm the mark stays on this computer, so
    // nothing reaches ListenBrainz (older Ultimate Playcount has only the plain command).
    // action: true/"Love", false/"Unlove" or "Hate" (Ultimate Playcount 0.18+; Unlove clears a hate).
    function ultimateLoveCommands(action) {
        if (action === true) action = "Love";
        else if (action === false) action = "Unlove";
        var plain = "Ultimate Playcount/" + action;
        if (PlaybackStatsSource.isListenBrainz()) return [plain];
        return PlaybackStatsSource.isUltimate() ? [plain + " (this computer only)", plain] : [];
    }

    function optionTitle(options) {
        return options && options.panelTitle ? String(options.panelTitle) : DEFAULT_TITLE;
    }

    function showPopup(message, options) {
        fb.ShowPopupMessage(String(message || ""), optionTitle(options));
    }

    function emptyHandleList() {
        return new FbMetadbHandleList();
    }

    function getSelectedPlaylistHandles() {
        try {
            var playlist = plman.ActivePlaylist;
            if (playlist < 0) return emptyHandleList();
            return plman.GetPlaylistSelectedItems(playlist) || emptyHandleList();
        } catch (e) {
            return emptyHandleList();
        }
    }

    function getHandleList(handle) {
        return handle ? new FbMetadbHandleList(handle) : emptyHandleList();
    }

    function getTargetHandles(currentHandle) {
        var selected = getSelectedPlaylistHandles();
        if (selected && selected.Count > 0) return selected;
        return getHandleList(currentHandle);
    }

    function runContextWithHandles(command, items, options) {
        var flags = options && options.flags !== undefined ? options.flags : DEFAULT_FLAGS;
        if (!items || !items.Count) return false;

        try {
            return !!fb.RunContextCommandWithMetadb(command, items, flags);
        } catch (e) {
            showPopup(
                "The command could not be executed.\n\n" + command + "\n\n" + (e.message || e),
                options
            );
            return false;
        }
    }

    function runContext(command, currentHandle, options) {
        return runContextWithHandles(command, getTargetHandles(currentHandle), options);
    }

    function runMain(command, options) {
        try {
            return !!fb.RunMainMenuCommand(command);
        } catch (e) {
            showPopup(
                "The main-menu command could not be executed.\n\n" + command + "\n\n" + (e.message || e),
                options
            );
            return false;
        }
    }

    function runFirstMain(candidates, label, options) {
        var list = Array.isArray(candidates) ? candidates : [candidates];
        var i;
        for (i = 0; i < list.length; i++) {
            try {
                if (fb.RunMainMenuCommand(list[i])) return true;
            } catch (e) {}
        }

        showPopup(
            "Could not find the " + label + " command in the main menu. Tried:\n\n" + list.join("\n"),
            options
        );
        return false;
    }

    function isMainMenuChecked(command) {
        try {
            return !!fb.IsMainMenuCommandChecked(command);
        } catch (e) {
            return false;
        }
    }

    function isAnyMainMenuChecked(candidates) {
        var i;
        for (i = 0; i < candidates.length; i++) {
            if (isMainMenuChecked(candidates[i])) return true;
        }
        return false;
    }

    function stopAfterCurrentIsChecked() {
        try {
            return !!fb.StopAfterCurrent;
        } catch (e) {
            return false;
        }
    }

    function stopAfterQueueIsChecked() {
        return isMainMenuChecked(COMMANDS.stopAfterQueue);
    }

    function getStopAfterState() {
        if (stopAfterCurrentIsChecked()) return "current";
        if (stopAfterQueueIsChecked()) return "queue";
        return "";
    }

    function runStopAfterCommand(command, label, options) {
        if (options && options.reportMissing) {
            return runFirstMain([command], label, options);
        }
        return runMain(command, options);
    }

    function toggleStopAfterCurrent(options) {
        var enabling = !stopAfterCurrentIsChecked();

        // Do not enable one stop-after mode unless the conflicting mode was disabled.
        if (enabling && stopAfterQueueIsChecked() &&
            !runStopAfterCommand(COMMANDS.stopAfterQueue, "Stop after queue", options)) return false;
        return runStopAfterCommand(COMMANDS.stopAfterCurrent, "Stop after current track", options);
    }

    function toggleStopAfterQueue(options) {
        var enabling = !stopAfterQueueIsChecked();

        if (enabling && stopAfterCurrentIsChecked() &&
            !runStopAfterCommand(COMMANDS.stopAfterCurrent, "Stop after current track", options)) return false;
        return runStopAfterCommand(COMMANDS.stopAfterQueue, "Stop after queue", options);
    }

    function getLastfmActionHandle(fallbackHandle) {
        try {
            return fb.GetNowPlaying() || fallbackHandle || null;
        } catch (e) {
            return fallbackHandle || null;
        }
    }

    // 1 loved, -1 hated, 0 neither. Any source's love beats a hate.
    function evaluateLoveStateHandle(metadb) {
        var fields, i, value, hated = false;
        if (!metadb) return 0;

        fields = PlaybackStatsSource.lovedFields();
        for (i = 0; i < fields.length; i++) {
            try {
                var tf = lovedFormatters[fields[i]] || (lovedFormatters[fields[i]] = fb.TitleFormat(fields[i]));
                value = tf.EvalWithMetadb(metadb);
                if (PlaybackStatsSource.isLovedValue(value)) return 1;
                if (PlaybackStatsSource.isHatedValue(value)) hated = true;
            } catch (e) {}
        }
        return hated && PlaybackStatsSource.canHate() ? -1 : 0;
    }

    function evaluateLovedHandle(metadb) {
        return evaluateLoveStateHandle(metadb) === 1;
    }

    function evaluateLoveState(fallbackHandle) {
        return evaluateLoveStateHandle(getLastfmActionHandle(fallbackHandle));
    }

    function evaluateLoved(fallbackHandle) {
        return evaluateLoveState(fallbackHandle) === 1;
    }

    function tryContextCommands(commands, metadb, options) {
        var items, i;
        var flags = options && options.flags !== undefined ? options.flags : DEFAULT_FLAGS;
        if (!metadb) return false;

        items = new FbMetadbHandleList(metadb);
        for (i = 0; i < commands.length; i++) {
            try {
                if (fb.RunContextCommandWithMetadb(commands[i], items, flags)) return true;
            } catch (e) {}
        }
        return false;
    }

    function toggleLoved(fallbackHandle, options) {
        var metadb = getLastfmActionHandle(fallbackHandle);
        var wasLoved, commands, ok;
        if (!metadb) return { ok: false, loved: false, metadb: null, noTarget: true };

        // Evaluate and act on the same snapshot so a track change cannot flip the command.
        wasLoved = evaluateLovedHandle(metadb);
        commands = wasLoved ? COMMANDS.lastfmUnlove : COMMANDS.lastfmLove;
        // Last.fm (and ListenBrainz through foo_scrobbler) whatever the online service; under
        // ListenBrainz, Ultimate Playcount's Love / Unlove below also sends it there.
        ok = tryContextCommands(commands, metadb, options);
        // Keep Ultimate Playcount's own mark in step, so the Playlist hearts agree.
        if (tryContextCommands(ultimateLoveCommands(!wasLoved), metadb, options)) ok = true;

        if (!ok) {
            showPopup(
                PlaybackStatsSource.isListenBrainz()
                    ? "Could not run Ultimate Playcount's Love / Unlove command. Check that foo_ultimate_playcount is installed."
                    : "Could not find the Last.fm love/unlove context command.\n\n" +
                    "Install foo_scrobbler or Last.fm Playcount Sync and sign in to Last.fm, then check the shared command labels in shared\\foobar_actions.js.\n\n" +
                    "Preferences path:\nFile > Preferences > Tools > Last.fm Playcount Sync",
                options
            );
            return { ok: false, loved: wasLoved, metadb: metadb, noTarget: false };
        }

        // Optimistic only; title-format fields remain authoritative.
        return { ok: true, loved: !wasLoved, state: wasLoved ? 0 : 1, metadb: metadb, noTarget: false };
    }

    // Hates the now-playing (else fallback) track, or clears the hate. Same result shape as toggleLoved.
    function toggleHated(fallbackHandle, options) {
        return toggleHatedHandle(getLastfmActionHandle(fallbackHandle), options);
    }

    // The same for exactly this track.
    function toggleHatedHandle(metadb, options) {
        var state, ok;
        if (!metadb) return { ok: false, loved: false, state: 0, metadb: null, noTarget: true };

        state = evaluateLoveStateHandle(metadb);
        if (!PlaybackStatsSource.canHate()) {
            showPopup("Hating a track needs Ultimate Playcount 0.18 or newer as the playback statistics source, or ListenBrainz as the online service.", options);
            return { ok: false, loved: state === 1, state: state, metadb: metadb, noTarget: false };
        }
        // Last.fm has no hate: a loved track is unloved there (foo_scrobbler unloves on ListenBrainz too).
        if (state === 1) tryContextCommands(COMMANDS.lastfmUnlove, metadb, options);
        ok = tryContextCommands(ultimateLoveCommands(state === -1 ? "Unlove" : "Hate"), metadb, options);
        if (!ok) {
            showPopup("Could not run Ultimate Playcount's Hate command. Hate needs Ultimate Playcount 0.18 or newer.", options);
            return { ok: false, loved: state === 1, state: state, metadb: metadb, noTarget: false };
        }
        return { ok: true, loved: false, state: state === -1 ? 0 : -1, metadb: metadb, noTarget: false };
    }

    function openLastfmPreferences(options) {
        if (typeof PlaybackStatsSource !== "undefined" && PlaybackStatsSource.isListenBrainz()) {
            showPopup("ListenBrainz is set up in:\n\nFile > Preferences > Tools > Ultimate Playcount > ListenBrainz\n\n" +
                "Enter your user name, and your user token to send Love / Unlove.", options);
            try { fb.ShowPreferences(); } catch (e) { reportFailure('Preferences could not be opened', e); }
            return;
        }
        showPopup(
            "Authorise Last.fm in:\n\nFile > Preferences > Tools > Last.fm Playcount Sync\n\n" +
            "Enter your username, click Authorise, grant access in the browser, then confirm the foobar2000 dialog.",
            options
        );

        try {
            fb.ShowPreferences();
        } catch (e) { reportFailure('Preferences could not be opened', e); }
    }

    function importLastfmLovedTracks(options) {
        if (typeof PlaybackStatsSource !== "undefined" && PlaybackStatsSource.isListenBrainz()) {
            return runMain("Library/Ultimate Playcount/Import loved tracks from ListenBrainz...", options);
        }
        var ok = runMain(COMMANDS.lastfmImportLoved, options);
        if (!ok) {
            showPopup(
                "Run this command manually:\n\nLibrary > Last.fm Playcount Sync > Import Last.fm loved tracks",
                options
            );
        }
        return ok;
    }

    function lovedTracksQuery() {
        return PlaybackStatsSource.lovedFields().map(function (field) { return field + " GREATER 0"; }).join(" OR ");
    }

    function showLovedTracks() {
        try {
            fb.ShowLibrarySearchUI(lovedTracksQuery());
            return true;
        } catch (e) {
            return false;
        }
    }

    return Object.freeze({
        COMMANDS: COMMANDS,
        ultimateLoveCommands: ultimateLoveCommands,
        getSelectedPlaylistHandles: getSelectedPlaylistHandles,
        getHandleList: getHandleList,
        getTargetHandles: getTargetHandles,
        runContextWithHandles: runContextWithHandles,
        runContext: runContext,
        runMain: runMain,
        runFirstMain: runFirstMain,
        isMainMenuChecked: isMainMenuChecked,
        isAnyMainMenuChecked: isAnyMainMenuChecked,
        stopAfterCurrentIsChecked: stopAfterCurrentIsChecked,
        stopAfterQueueIsChecked: stopAfterQueueIsChecked,
        getStopAfterState: getStopAfterState,
        toggleStopAfterCurrent: toggleStopAfterCurrent,
        toggleStopAfterQueue: toggleStopAfterQueue,
        getLastfmActionHandle: getLastfmActionHandle,
        evaluateLoved: evaluateLoved,
        evaluateLovedHandle: evaluateLovedHandle,
        evaluateLoveState: evaluateLoveState,
        evaluateLoveStateHandle: evaluateLoveStateHandle,
        tryContextCommands: tryContextCommands,
        toggleLoved: toggleLoved,
        toggleHated: toggleHated,
        toggleHatedHandle: toggleHatedHandle,
        openLastfmPreferences: openLastfmPreferences,
        importLastfmLovedTracks: importLastfmLovedTracks,
        lovedTracksQuery: lovedTracksQuery,
        showLovedTracks: showLovedTracks
    });
})();
