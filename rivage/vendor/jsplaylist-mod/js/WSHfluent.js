// *****************************************************************************************************************************************
// Fluent icon + font layer
// Brings jssp's visual language to JSPlaylist: Segoe Fluent Icons glyphs, a custom font
// family with independent per-element sizes, and the scale() helper jssp sizes everything with.
//
// Icon font resolution, in order:
//   1. Segoe Fluent Icons   (Windows 11)
//   2. Segoe MDL2 Assets    (Windows 10)
//   3. none: callers check ICONS.available() and draw their own Wingdings / GuiFx glyph
// *****************************************************************************************************************************************

var FLUENT_FONT_NAME = "Segoe Fluent Icons";
var MDL2_FONT_NAME = "Segoe MDL2 Assets";

var g_has_fluent = utils.CheckFont(FLUENT_FONT_NAME);
var g_has_mdl2 = utils.CheckFont(MDL2_FONT_NAME);
// icon_mode: 2 = Segoe Fluent Icons, 1 = Segoe MDL2 Assets, 0 = legacy Wingdings/GuiFx
var g_icon_mode = g_has_fluent ? 2 : (g_has_mdl2 ? 1 : 0);
var g_icon_font_name = g_icon_mode == 2 ? FLUENT_FONT_NAME : (g_icon_mode == 1 ? MDL2_FONT_NAME : "wingdings 2");

// Segoe Fluent Icons / MDL2 share these code points, so one table covers both.
// Values lifted from jssp's helpers.txt so the icons match exactly.
// Code points are written explicitly rather than as literal private-use characters,
// so the file survives any encoding round-trip. Values taken from jssp's helpers.txt.
function _icon(code) {
	return String.fromCharCode(code);
};

var chars = {
	check_on:    _icon(0xE73A),
	check_off:   _icon(0xE739),
	heart_on:    _icon(0xEB52),
	heart_off:   _icon(0xEB51),
	heart_broken: _icon(0xEA92),
	radio_on:    _icon(0xECCB),
	radio_off:   _icon(0xECCA),
	rating_on:   _icon(0xE735),
	rating_off:  _icon(0xE734),
	list:        _icon(0xEA37),
	lock:        _icon(0xE72E),
	working:     _icon(0xE916),
	up:          _icon(0xE70E),
	down:        _icon(0xE70D),
	left:        _icon(0xE76B),
	right:       _icon(0xE76C),
	close:       _icon(0xEF2C),
	stop:        _icon(0xE71A),
	prev:        _icon(0xE892),
	play:        _icon(0xE768),
	pause:       _icon(0xE769),
	next:        _icon(0xE893),
	search:      _icon(0xE721),
	preferences: _icon(0xE713),
	menu:        _icon(0xE700),
	music:       _icon(0xEC4F),
	volume:      _icon(0xE767),
	album:       _icon(0xE93C),
	folder:      _icon(0xED25),
	page:        _icon(0xE7C3),
	filter:      _icon(0xE71C),
	add:         _icon(0xE710),
	remove:      _icon(0xE738),
	pin:         _icon(0xE718),
	queue:       _icon(0xE90B)
};

// Segoe MDL2 Assets (Windows 10) is missing a few of the newer code points.
// Map those to the closest MDL2 equivalent so Win10 still shows real icons.
var chars_mdl2_overrides = {
	close:     _icon(0xE711),
	heart_on:  _icon(0xEB52),
	heart_off: _icon(0xEB51),
	queue:     _icon(0xE90B),
	filter:    _icon(0xE71C)
};

ICONS = {

	mode: g_icon_mode,
	fontName: g_icon_font_name,

	available: function () {
		return g_icon_mode > 0;
	},

	// Glyph for a logical icon name. Only for available() icons.
	get: function (name) {
		return (g_icon_mode == 1 && chars_mdl2_overrides[name]) || chars[name] || "";
	},

	// The gdi font a glyph must be drawn with. On Fluent/MDL2 every glyph shares one
	// font; on the legacy path each glyph has its own Wingdings variant.
	// Convenience: draw a centred glyph in a box.
	describe: function () {
		return g_icon_mode == 2 ? "Segoe Fluent Icons"
			 : (g_icon_mode == 1 ? "Segoe MDL2 Assets (Windows 10 fallback)"
			 : "Wingdings / GuiFx (no icon font found)");
	}
};
