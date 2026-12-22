'use strict';

// Child-panel and colour helpers shared by the four splitters. Plain globals. Include it
// after design_system.js, dynamic_theme_protocol.js and mica_backdrop.js; the splitter
// itself supplies logDiagnostic() and repaintDivider().

var backgroundColour = getBackgroundColour();

function preparePanel(panel) {
    if (!panel) return false;

    try {
        if (panel.ShowCaption !== false) panel.ShowCaption = false;
        if (panel.Locked !== true) panel.Locked = true;
        RivageBackdrop.configureChildPanel(panel);
        return true;
    } catch (e) {
        return false;
    }
}

function movePanel(panel, x, y, width, height) {
    if (!panel) return false;

    try {
        if (
            Number(panel.X) !== x || Number(panel.Y) !== y ||
            Number(panel.Width) !== width || Number(panel.Height) !== height
        ) {
            panel.Move(x, y, width, height);
        }
        RivageBackdrop.noteChildPanel(panel);
        return true;
    } catch (e) {
        return false;
    }
}

function getBackgroundColour() {
    try {
        return RivageUI.createTheme({ mode: 'host' }).background;
    } catch (e) { }

    try {
        return window.GetColourCUI(3);
    } catch (e2) { }

    try {
        return window.GetColourDUI(1);
    } catch (e) { }

    logDiagnostic('neither GetColourCUI nor GetColourDUI is available; ' +
        'the divider is using a hardcoded fallback colour.', true);
    return 0xff202124;
}

function on_colours_changed() {
    backgroundColour = getBackgroundColour();
    if (RivageBackdrop.isSharedArtworkSurfaceMode()) SharedThemeProtocol.requestRepaint();
    else repaintDivider();
}
