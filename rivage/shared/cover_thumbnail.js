'use strict';

// The cover drawn by the Top bar and the Mini Player, scaled once to fill its square and
// kept until the cover or the size changes. Plain globals: the panel supplies artImage,
// artKey, layoutRects.art and theme.track.

var artRenderImage = null;
var artRenderKey = "";
var artRenderW = 0;
var artRenderH = 0;

function getHandleKey(h) {
    if (!h) return "";
    try {
        return h.Path + "|" + h.SubSong;
    } catch (e) {
        return "";
    }
}

function clearArtRender() {
    artRenderImage = null;
    artRenderKey = "";
    artRenderW = 0;
    artRenderH = 0;
}

function rebuildArtRender() {
    var rect = layoutRects.art;
    var w, h, scale, srcW, srcH, srcX, srcY, image = null, graphics = null, rendered = false;
    if (!artImage || !rect || rect.w <= 0 || rect.h <= 0) {
        clearArtRender();
        return;
    }

    w = Math.max(1, Math.round(rect.w));
    h = Math.max(1, Math.round(rect.h));
    if (artRenderImage && artRenderKey === artKey && artRenderW === w && artRenderH === h) return;

    scale = Math.max(w / artImage.Width, h / artImage.Height);
    srcW = w / scale;
    srcH = h / scale;
    srcX = (artImage.Width - srcW) / 2;
    srcY = (artImage.Height - srcH) / 2;

    try {
        image = gdi.CreateImage(w, h);
        if (!image) throw new Error("Could not create artwork render surface");
        graphics = image.GetGraphics();
        if (!graphics) throw new Error("Could not acquire artwork render graphics");
        graphics.DrawImage(artImage, 0, 0, w, h, srcX, srcY, srcW, srcH, 0, 255);
        rendered = true;
    } catch (e) {
        rendered = false;
    } finally {
        if (image && graphics) {
            try {
                image.ReleaseGraphics(graphics);
            } catch (releaseError) {
                rendered = false;
            }
        }
    }

    if (!rendered) {
        clearArtRender();
        return;
    }

    artRenderImage = image;
    artRenderKey = artKey;
    artRenderW = w;
    artRenderH = h;
}

function drawArt(gr, rect) {
    gr.FillSolidRect(rect.x, rect.y, rect.w, rect.h, theme.track);
    if (!artImage) return;
    if (!artRenderImage || artRenderW !== Math.round(rect.w) || artRenderH !== Math.round(rect.h)) {
        rebuildArtRender();
    }
    if (artRenderImage) {
        gr.DrawImage(artRenderImage, rect.x, rect.y, rect.w, rect.h, 0, 0, artRenderW, artRenderH, 0, 255);
    }
}
