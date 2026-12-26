# Changelog

All notable changes to RVG (skin for foobar2000) are documented here.

## [Unreleased]

### Fixed

- Panels from other components, such as Atlas, stayed solid in the main tabs even when set to a transparent background. They now show the artwork behind them, also right after foobar2000 starts.
- **Playlist:** a star or heart changes only when you click it. Before, ending a drag or a selection over one could change the rating or love the track, and double-clicking a star set the rating and then cleared it.
- **Playlist:** dragging one playlist onto another could delete the other one, and the X could remove the wrong playlist.
- **Playlist:** turning off "Maintain play-history playlist" or "Maintain Media Library playlist", or importing settings with them off, no longer deletes the playlist.
- **Playlist:** sorting by group can be undone, and importing settings no longer re-sorts the open playlist when its grouping stays the same.
- **Playlist:** pressing Esc while dragging tracks onto another playlist now cancels it.
- **Playlist:** Cut in the right-click menu no longer removes the tracks if they could not be copied.
- **Playlist:** with "Write playback statistics to file tags" on, the play count went back to 1 from the second play on. It keeps counting now.
- **Lyrics:** "Save lyrics now" could write the previous track's lyrics to a track that has none.
- **Lyrics:** long lyrics already saved in a track's tags could be missed and replaced with ones from the internet.
- **Lyrics:** lyrics for a longer or shorter version of the song, such as a live take, are no longer picked automatically.
- **MusicBrainz tagger:** clicking a second release while the first was still loading could bring the first one back. The question before writing now also names the release.
- **MusicBrainz tagger:** files without track numbers are matched in the right order (1, 2, 10 instead of 1, 10, 2).
- **MusicBrainz tagger:** files whose tags cannot be read are left alone, so undo can no longer empty them.
- **Backup & Restore:** importing no longer re-applies settings that are already the same, changes the wrong playlist column, or switches the accent colour to custom. The bottom bar keeps the panels from the file.
- **Backup & Restore:** the warning that the file holds your API keys and tokens now comes before it is saved.
- **Compact Queue:** moving a track could put a different song in the queue if its playlist had been edited since.
- **Compact Queue:** dropped files could get lost when they took more than a few seconds to load, when the queue changed meanwhile, or when a second Compact Queue was open. Dropping also works with the recovery playlist turned off.
- **Rediscover:** if its settings file cannot be read, a copy is kept instead of losing your hidden items. Playing a mix no longer fails when the library cannot be read.
- **Playlist:** the list was empty after a restart with group headers off and groups set to start collapsed.
- **Playlist:** the apostrophe key (Э on a Russian keyboard) no longer closes the search or the rename box.
- **Playlist:** in a Rating column too narrow for five stars, a click now sets the star you clicked.
- **Player:** double-clicking Next skips two tracks, and double-clicking a star no longer sets the rating and clears it again. Stars and links react only when the click started on them.
- **Custom Buttons:** the button background and border settings work again, and the Hate button shows when a track is hated.
- **Last.fm:** "Refresh Last.fm data" now also refreshes the charts and lists, and they no longer stay the same until a restart.
- **Last.fm:** numbers that could not be loaded show as a dash instead of 0.
- **Last.fm charts:** a chart that failed to load is tried again on the next track. Albums or tracks with names like "Constructor" are counted correctly.
- **ListenBrainz:** when MusicBrainz is busy, RVG waits and tries again, and the other panels wait too.
- **Discography:** the previous artist's albums no longer stay on screen while a new artist is looked up, and a match by similar name is no longer remembered for good.
- **Album art:** when showing the selected track, stopping playback no longer leaves the wrong cover.
- **Playlist:** faster while music plays, while scrolling and with very large playlists, most of all with the blurred artwork background. Covers are no longer loaded again each time you switch playlists or add tracks.
- **Live shows and Rediscover:** adding many files to the library no longer makes them start over again and again. "Refresh everything" in Live shows now carries on after a library change.
- **Rewind and Rediscover:** covers no longer use more and more memory as you scroll.
- **Quick switcher:** searching for several words is faster in large libraries.
- Changing the tags of many files at once no longer slows down Track info and Lyrics.
- Cancelling a colour picker no longer switches the accent or a button to a custom colour.
- **Playlist:** editing tags regroups the list and updates the search right away, without losing your place.
- **Playlist:** a playlist can have a one-letter name in any alphabet, and files dropped on the cover column or the scrollbar are added at the end.
- **Mini Player:** it can be opened while the foobar2000 window is maximized, and the window is maximized again when you go back.
- **Spectrum:** the arrangements with bass in the centre or at the edges left out about half of the frequencies. They show all of them now.
- **VU meter:** surround channels are named by their real speaker position.
- **Track info:** clicking a date such as 1997-05-21 lists everything from that year, and clicking a file path with double spaces in it opens the folder.
- **Live shows:** an error from Ticketmaster is no longer remembered as "no shows", and clearing the cache looks the shows up again.
- **Rediscover:** tracks you play within 10 minutes of the last refresh are now picked up too, a little later.
- **MusicBrainz tagger:** it no longer searches while its panel is hidden.
- **Discography:** "Indexing the foobar2000 library..." no longer stays on screen after indexing has finished.
- **Top bar:** the title and artist update when you edit the tags of the playing track.
- Dragging the divider under the top bar or between the two sides no longer jumps at the start or sticks to the mouse.
- A new ListenBrainz token works at once in the Last.fm panel, and the Health page checks again after you change an account.

## [1.2.0] - 2026-12-22

### Added

- **MusicBrainz tagger:** new "Use plain punctuation" option. It writes curly quotes and apostrophes as straight ones (I'm), the single "…" character as three periods, and special dashes as an ordinary hyphen. It is off by default.

### Changed

- **Rewind:** "Save as image" now saves one long picture with much more in it: twice as many figures, at least ten entries per list instead of five, top genres, new artists, comebacks, what moved up or down, the days and hours you listen most, plays per month or year, and the heatmap, which was missing before. Save from the Heatmap tab and the heatmap comes first. foobar2000 stays usable while it is being made, and you get a message if the picture cannot be saved.

## [1.1.0] - 2026-12-22

### Changed

- **Track info:** with Ultimate Playcount, the Enhanced section lists every Ultimate Playcount field, including play and skip counts, plays in the last 7, 30 and 365 days, the loved or hated mark, and its Last.fm and ListenBrainz numbers.
- The heart in the Playlist only loves or unloves a track. If you have no component that can love tracks, clicking it does nothing.
- With ListenBrainz, artist lookups on MusicBrainz take turns with the Discography panel and the tagger, so they are refused less often. The artist you are playing now goes first.

### Fixed

- **Discography and Live shows** mixed up artists whose names are not in Latin letters (Russian, Japanese, Greek and so on), or could not find them. The place filter in Live shows also works in every alphabet now. Artist IDs you set by hand are kept.
- Clicking the heart in the Playlist could replace a track's star rating with 5 stars, or remove the rating.
- The Clear buttons for caches in RVG Settings did nothing.
- The "Loved tracks" autoplaylist stayed empty. If you already made one, delete it and create it again.
- With ListenBrainz, an artist's top tracks and albums could stay empty for hours when MusicBrainz was busy. You now see an error, and RVG tries again the next time.
- Exporting your settings said "Export complete" even when the file could not be saved.

## [1.0.9] - 2026-12-17

### Added

- **Hate a track** with Ultimate Playcount 0.18 or newer: right-click the heart in the Mini Player, the Playlist's Loved column or the Love button. A hated track shows a broken heart; right-click again to clear it, or click to love it instead. Last.fm has no hate, so a loved track is unloved there. If you changed your Love button before, Hate is in its Last.fm tools menu.

### Changed

- The Health check now suggests JSplitter 4.4.8 or newer.

## [1.0.8] - 2026-12-17

### Changed

- With foo_scrobbler installed, the Love button and the Playlist hearts love or unlove the track on both Last.fm and ListenBrainz (whichever you have set up in foo_scrobbler), whichever online service you picked in RVG.
- On JSplitter 4.4.8 or newer, the Last.fm, Lyrics and ListenBrainz lookups use JSplitter's own web requests, and the Spectrum, VU meter and playback controls stop animating the moment they are hidden.

## [1.0.7] - 2026-12-10

### Changed

- With ListenBrainz, the **Last.fm** and **Last.fm Charts** panels now use the same periods as the ListenBrainz website (This week, This month, This year, Last week, Last month, Last year, All time), so the lists match what you see there. Albums are counted the way the website counts them, with all editions of an album together.
- With ListenBrainz, the Last.fm panel's header and both panels' names in RVG Settings say ListenBrainz.

### Fixed

- **Last.fm Charts** with ListenBrainz showed "HTTP 401" instead of an artist's top tracks and albums, because ListenBrainz now asks for your user token. Enter it under "ListenBrainz user token" in Global settings.
- After you switched between Last.fm and ListenBrainz, some panels kept using the old one until they were reloaded, and the choice could fall back to Last.fm.

## [1.0.6] - 2026-12-10

### Added

- You can pick ListenBrainz instead of Last.fm under General settings ("Online listening statistics"). The online panels, play history, loved hearts and the love button then use your ListenBrainz account. It needs Ultimate Playcount 0.15.0 or newer.
- **Spectrum:** with "JSplitter native analysis" on, you can now choose the FFT window, how much sound each frame looks at, and how often the analysis runs (less often saves CPU). Needs JSplitter 4.4.6 or newer.
- **Album art:** new "Soft shadow under artwork" option, off by default. It shows with the Centre layout, where the picture leaves room around it.

### Fixed

- Rewind counted a play more than once when you had the same song in your library more than once, so its total could be higher than on Last.fm.

## [1.0.5] - 2026-11-13

### Added

- **Spectrum:** new "JSplitter native analysis" option. When it is on, JSplitter analyses the sound instead of the panel. It is off by default and needs a JSplitter version that has the Visualization API.
- **Lyrics:** new "Force redownload lyrics and save" in the right-click menu. It downloads the lyrics again and saves them over the ones you have. Synced lyrics are never replaced with plain text.
- After you export your settings, RVG now reminds you that the file contains your API keys, so you can remove them before sharing it.

### Changed

- RVG Settings does less work in the background while it is open.

### Fixed

- The MusicBrainz tagger wrote track numbers like "A1" or "B2" for vinyl and cassette releases. It now writes plain numbers.
- A Last.fm Charts section could show "loading" forever when Last.fm did not answer. It now gives up after 20 seconds.
- The Last.fm panel showed big counts as "1000.0K" instead of "1M".
- Importing settings now tells you how many settings were really imported, and how many panels were skipped because they were not loaded.

## [1.0.4] - 2026-11-01

### Added

- The MusicBrainz tagger now marks the tracks whose title will change. In the track pairing list they get a coloured bar and the new title is shown in the accent colour, so you can see which ones are meant by "6 of 20".

### Fixed

- The MusicBrainz tagger could write titles and track numbers to the wrong files if you sorted the playlist and then selected the same album again. It now starts over from the release list whenever the selected tracks or their order change.
- The MusicBrainz tagger's Search button no longer stays stuck on "Working" after you paste a release ID while a search is still running.
- On MP3 files that have both spellings of a tag (for example ALBUMARTIST and ALBUM ARTIST), the MusicBrainz tagger now updates the one foobar2000 actually shows, so the new album artist, label or sort order appears.
- Fixed a bug in the MusicBrainz tagger which could result in wrong titles on multi-disc albums.
- Fixed a bug in the Lyrics panel which could save lyrics from a different song.
- Fixed a bug in the Lyrics panel which could overwrite lyrics you already had.
- Fixed a bug in the Live shows panel which could hide concerts for weeks after a failed lookup.
- Fixed a bug in the MusicBrainz tagger where undo could change tags slightly or stop working after a failure.
- Fixed older `.lrc` files showing as unreadable text in the Lyrics panel.
- Fixed the Lyrics panel ignoring or reversing the timing offset in `.lrc` files.
- Fixed the Playlist hearts, the Show loved tracks button and Rediscover disagreeing about which tracks are loved.
- Track information now only opens web links from the file path row, not any program a playlist entry points to.

### Removed

- **Lyrics:** removed Musixmatch as a source.

## [1.0.3] - 2026-10-25

### Added

- **Ultimate Playcount is out.** [Ultimate Playcount](https://github.com/r1vage/ultimate-playcount) can now take the place of both Playcount 2003 and Enhanced Playback Statistics. It keeps your local plays, Last.fm play counts, play dates and loved marks in one place. Turn on its "Also provide Enhanced Playback Statistics fields" option and Rewind and the Playback timeline keep working without Enhanced Playback Statistics.
- If you changed Ultimate Playcount's field prefix, enter the same prefix in RVG Settings › General (next to the playback statistics source) and everything keeps working.
- Clicking a heart in the Playlist can now love or unlove the track on Last.fm through foo_scrobble, not only through Last.fm Playcount Sync. Turn on "Love" and "Unlove" in foo_scrobble's preferences first.

### Changed

- The health check in RVG Settings no longer asks for Enhanced Playback Statistics when Ultimate Playcount is installed, or for Last.fm Playcount Sync when foo_scrobble is.

### Fixed

- With Ultimate Playcount, Track information shows the Last.fm card next to Playback statistics again (scrobbles, first and last scrobble), even without Enhanced Playback Statistics installed.
- The Playback statistics panel's Last.fm and Smart play history views use Ultimate Playcount's Last.fm numbers when it is your statistics source.
- The Playlist's hearts work with Ultimate Playcount: they show its loved mark, and clicking one loves or unloves the track there (and on Last.fm, if "Sync to Last.fm" is on).
- The Love custom button, the Mini Player heart and the Playlist hearts now agree. They all see tracks loved with foo_scrobble (right-click › Last.fm › Love) or in Ultimate Playcount, and the Love button updates Ultimate Playcount too.

## [1.0.2] - 2026-10-21

### Added

- **Word-by-word lyrics.** Synced lyrics that have timings for each word now light up word by word as they are sung, like karaoke. Saving lyrics keeps those word timings.
- Right-click the Stop button in the Player to turn "Stop after current" on or off. The square turns red while it's on, like the Stop after current custom button.
- **Ultimate Playcount support.** RVG now also works with Ultimate Playcount, a newer take on Playcount 2003 that doesn't lose plays when a track's tags change while it's playing. You don't have to switch: Playcount 2003 and foo_playcount keep working as before. If you have Ultimate Playcount installed, the play counts, dates and star ratings use it automatically.
- The Playlist's Rating and Plays columns, sorting by them, and the "unrated / rated / never played / played recently" auto-playlists now follow your playback statistics source. Before, they always used foo_playcount, even with Playcount 2003 selected.

### Fixed

- Holding Up or Down in the Playlist for a few seconds no longer gets stuck scrolling and freezes foobar2000 on very large playlists. Page Up and Page Down are fixed too. The row you stop on is selected when you let go of the key.
- The Search button works again in foobar2000 2.26 and newer, where the menu item is called "Search" instead of "Search...".
- Playback history now counts what you listen to while foobar2000 is minimised or in the background. Before, those plays could be missing or show too little listening time.

## [1.0.1] - 2026-10-11

### Added

- **Borderless Mini Player** — the Mini Player can drop its title bar and frame. Drag any empty spot, or the cover, to move it around; the edges still resize it. On by default; switch it off in RVG Settings › Mini Player. Needs JSplitter 4.2.2 or newer.

### Changed

- **One main font.** RVG now takes both the font and its size from Columns UI's **Core: Default**. Make it bigger and the text in Settings, Lyrics, Last.fm, the history and statistics panels, the Queue, Discography and the rest grows with it. Before, the size came from the playlist font instead. The Playlist keeps using **Common (list items)**.
- **UI scale now applies everywhere.** Lyrics, Last.fm, Track information, Settings, Discography, the Playlist and several other panels used to ignore it. Tooltips and the Seekbar follow it too.
- The Playlist's own font choice now also covers column headers, the search bar and the rename box. The Bottom bar frame labels and the empty tab message use the main font instead of a fixed Segoe UI.

## [1.0.0] - 2026-09-27

### Added

- **Rewind** — your year in music, whenever you want it. See your top artists, albums, tracks and genres for the last 12 months, any month, any year or all time, with ▲▼ showing what moved up or down since the period before. You also get listening time, streaks, plays per month, and which days and hours you listen most. Switch to a **Heatmap** of every day you listened, or to **Current artist** to see your history with whoever is playing. **Comebacks** lists albums you went back to after a year or more. Every entry has its cover or artist picture, and long periods start from your first listen instead of showing years of nothing. Click an artist to see more about them, click anything else to select it in your playlist, or right-click to play it. **Save as image** (right-click) saves a 1080×1350 picture of the period that you can share. It works from your Last.fm scrobbles or your local play counts, updates as you listen, and stays fast even with a very large library.
- **Rediscover** — albums (or tracks) you loved and then stopped playing: ones you played a lot or rated highly, but haven't heard in months. It shows covers, play counts and how long it's been, and hovering explains why something was picked. **Play a mix** puts 25 of them in a playlist and shuffles it; you can also do this from the Quick switcher (*Rediscover: play forgotten favourites*). Right-click anything you don't want suggested again.
- **Quick switcher** — press a shortcut and start typing. Artists, albums, tracks, playlists and commands show up as you type, and it doesn't care about capital letters or accents. Play, queue, play next or add to a playlist without touching the mouse. The README explains how to set up the shortcut.
- **Artwork Mica** — a blurred copy of the current cover sits behind the whole skin, with see-through panels on top. The entire layout changes colour at once when the track changes. Turn on **Acrylic noise** for the fine grain Windows uses on its own acrylic surfaces.
- **Live shows** — upcoming concerts for every artist in your library, grouped by month and filtered to where you live. Artists are matched by their MusicBrainz ID, so a different band with the same name won't show up. Concert data comes from Ticketmaster.
- **MusicBrainz tagger** — tag the selected tracks from a MusicBrainz release. Before anything is written you see each field's current and new value side by side, you choose which ones to write, and one click undoes it. It never empties a tag, and never writes without showing you first.
- **Health check** — Global settings › Health lists every component, font and setting RVG uses, what each one is for, and a **Get** button for anything missing. If something is missing on first start, it opens by itself.
- **Low-power mode** — one switch for laptops and older PCs. Mica becomes a plain artwork-coloured background, the visualisers and lyrics animation run at 20 fps at most, and titles stop scrolling. Switch it off and everything goes back to how it was.
- **Discography**: the Calendar now shows releases from the last three months together with upcoming ones in one timeline, and can include artists without MusicBrainz IDs.
- **Playlist**: drag-to-reorder is back, and it's instant. New **Inset card** group headers with rounded cover art. Middle-click a group header to queue the whole album.
- **Player**: a **Next** line shows what's in the queue; click it to see and edit the queue. The No ReplayGain warning can now be turned off.
- **Mini Player Design 2** — full-height cover art, with the title, artist, love button and rating next to it.
- **UI scale** — follow Windows' scaling, ignore it, or pick any size from 50 to 300%.
- **Storage** — see how much disk space each panel's cache takes up, and clear it. **Memory use** shows how much memory each panel is using.
- **Bottom bar** has a new, minimal **Mica line** style, and the **preset buttons** can go on either side.
- **Playback timeline** can start from the date a track was added, instead of only from its first listen.
- **VU meter** can be renamed in Settings, like Spectrum.

### Changed

- **Faster track changes**: working out the artwork colours and the Mica blur now happens in the background, and the Player, Top bar and Mini Player only redraw what actually changed.
- **Playlist**: much smoother scrolling. Quick search finds words in any order, ignores accents, and lets you step through the matches with highlights and a preview. Cover art uses less memory.
- **Playlist flyout** redesigned: it now follows your theme (light, dark, artwork colours and Mica), its rows are rounded like Inset card rows, and it's half as wide as the playlist. The current playlist is always easy to read, even when it's also the one playing, which now has a speaker icon. The remove button only appears when you hover a playlist, and the bottom bar has A–Z / Z–A sorting.
- **Global settings**: theme, accent, Mica and UI scale are now on their own **Appearance** tab.
- **Defaults**: new installs start with Artwork Mica (blur 70, tint 62, light noise) and Inset card group headers. Artwork Mica is now first in the Global theme list, and **Panel defaults** is now called **Accent dark**.
- **Playback history** adds a track after you've listened for a minute (or when a shorter track ends), instead of after 10 seconds.
- **Discography**: the Calendar now looks up each artist separately, so albums no longer go missing when there are too many results. A refresh that gets interrupted picks up where it left off, and results are kept for 30 days. Your own search links replace the built-in trackers.
- **Player**: a **No ReplayGain** label replaces the red stripe nobody could make sense of, and the text has a little more space.
- **Artwork Mica**: cards in every panel are a bit more see-through (66% instead of 72%), so more of the artwork shows through.
- **Seekbar**: the time labels now line up with the ends of the bar.
- **RVG now needs JSplitter 4.2.1** or newer. Older versions are missing drawing features several panels use, and show script errors. The Health check flags anything older.
- **Lyrics** now keeps its Musixmatch token in a cache file instead of in the panel's settings, so it no longer ends up in exported layouts. An existing token is moved over the first time you start foobar2000.
- Smaller changes: Compact Queue shading and font size; double-click the left-side divider to reset it; smoother Last.fm lists; the MusicBrainz button searches artist and album; font dialogs open on the right panel; scrolling titles use half the memory.
- **Clicks work the same everywhere** in Rewind, Rediscover, Playback history and the Last.fm panels. Left-click opens an artist or selects the item in your playlist (Last.fm rows still open on Last.fm), middle-click adds it to the queue, and right-click opens the same menu everywhere: Play, Play next, Add to playback queue, Add to playlist, Show in playlist and Search library. In Rediscover and the Quick switcher, clicking a cover plays it. When the music is already in your current playlist, playback starts there, so that playlist keeps going afterwards; the menu's Play does the same. Clicking a row in the Quick switcher now selects it instead of playing it.
- **OpenLyrics** is no longer needed: the layout that comes with RVG uses ESLyric instead, and the Health check no longer asks for it.

### Fixed

- **Playback history**: clicking a track that isn't in the current playlist now selects it where it is (or in RVG Search), instead of doing nothing.
- **Live shows** only opens event and ticket links that are proper web addresses.
- Discography, Live shows and MusicBrainz tagger: if a request never got a reply, the panel could stop working until you restarted foobar2000.
- Using Discography and MusicBrainz tagger at the same time could send MusicBrainz too many requests, which it rejected (503 errors).
- On a track change, colours changed one panel at a time instead of all at once, and the Playlist changed last.
- Artwork colour themes didn't apply to third-party Columns UI panels under **Extra**.
- Bottom bar: dark lines between panels under Accent dark, blurry frame edges, and rounded corners that got cut off.
- "Arc argument has invalid value" errors from rounded borders, and from Discography with large fonts.
- Settings: the sub-tab scroll arrows had solid boxes behind them under Mica.
- Custom Buttons: right-clicking the MusicBrainz button and choosing "by album ID" did nothing.
- The "…" in the Spectrum and Extra menus showed up as broken characters.

## [0.9.5] - 2026-08-23

### Added

- RVG Settings: **Backup & Restore** — save the settings of every open panel to a JSON file, and load them back later.
- Mini Player: a new compact view that shrinks the foobar2000 window itself (album art, playback buttons, seekbar, Last.fm love, rating stars). Options put always-on-top and the window-size lock back the way they were when you leave it.
- Playback Timeline: **Density style** (Area / Bars), and a choice of how listens are marked along the bottom (Off / Ticks / Dots / Heat strip).
- Custom Buttons: the MusicBrainz Tags button now does something on right- and middle-click, and right-clicking Select All opens Properties.
- Playback History: right-click › "Reset listening stats..." clears the daily and all-time listening totals in one go, after asking you first.

### Changed

- Discography: the header now looks like the ones in Playback timeline and Playback history.
- Clearer, more consistent wording across all panels — accents, themes, track sources, panel names, empty screens and prompts. Some settings were reorganised, and the README was updated to match.

### Fixed

- Discography: Redacted/Orpheus searches now include the artist, not just the album title.
- Last.fm Charts: the cache file is smaller, because it only keeps what the panel actually uses.
- Playback Statistics no longer keeps recalculating while it's hidden behind another tab.

## [0.9.0] - 2026-08-20

The first release with a version number.

### Added

- New Custom Buttons and Playback Timeline panels.
- Seekbar: a mode that handles both seeking and volume (Top bar and Controls).
- Global accent: choose album art, the default colour, or your own.
- Last.fm Charts: a local "All time" view, based on your own play counts.
- Custom Buttons: Preferences and ReplayGain buttons out of the box.
- Queue Manager: one shared recovery playlist, which you can delete or switch off.
- Album Art: a placeholder picture when there's no artist image, and clicking the placeholder plays or pauses.

### Changed

- Your Last.fm API key and username are now set once in Global settings and used by both Last.fm panels.
- Playlist: `F2` renames the current playlist (it used to be `F4`), and `F4` now always re-sorts by the current grouping.
- Lyrics panel now draws with Direct2D, and can fall back to Musixmatch.

### Fixed

- Spectrum: the bars stuttered.
- Middle splitter: resizing keeps proportions again, some spacing that had broken is fixed, and custom sizes are remembered.
- Album accent colours: behind-the-scenes clean-up.
- Seekbar: its settings could keep updating each other in a loop.
- Top bar: a problem with the album art cache.
