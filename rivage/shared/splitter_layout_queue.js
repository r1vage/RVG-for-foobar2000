'use strict';

// When a splitter lays out its child panels: right after a change, retried while
// JSplitter is still rebuilding its children, and paused while hidden. Plain globals for
// the body, middle and bottom splitters, which supply layoutPanels() - true once every
// child is in place. The root splitter keeps its own version, which also measures.

var MAX_TRANSIENT_RETRIES = 4;
var TRANSIENT_RETRY_DELAY = 30;
var RECOVERY_RETRY_DELAY = 1500;

var scriptActive = true;
var layoutPending = true;
var layoutBusy = false;
var workScheduled = false;
var workTimer = null;
var retryScheduled = false;
var retryTimer = null;
var transientRetryCount = 0;
var recoveryRetryMode = false;

function getPanel(caption) {
    try {
        return window.GetPanel(caption);
    } catch (e) {
        return null;
    }
}

function hostIsVisible() {
    try {
        return window.IsVisible !== false;
    } catch (e) {
        return true;
    }
}

function cancelRetryTimer() {
    if (retryTimer !== null) {
        try { window.ClearTimeout(retryTimer); } catch (e) { }
    }
    retryTimer = null;
    retryScheduled = false;
}

function resetRetryLane() {
    transientRetryCount = 0;
    recoveryRetryMode = false;
}

function scheduleRetry() {
    if (!scriptActive || retryScheduled || !layoutPending || !hostIsVisible()) {
        return false;
    }

    const delay = recoveryRetryMode ? RECOVERY_RETRY_DELAY : TRANSIENT_RETRY_DELAY;
    if (!recoveryRetryMode) {
        transientRetryCount++;
        if (transientRetryCount >= MAX_TRANSIENT_RETRIES) {
            recoveryRetryMode = true;
        }
    }

    retryScheduled = true;
    try {
        retryTimer = window.SetTimeout(function () {
            retryTimer = null;
            retryScheduled = false;
            if (!scriptActive || !hostIsVisible()) return;
            scheduleLayoutWork();
        }, delay);
        return true;
    } catch (e) {
        retryTimer = null;
        retryScheduled = false;
        return false;
    }
}

function runPendingLayout() {
    if (layoutBusy || !layoutPending) {
        return !layoutPending;
    }

    layoutBusy = true;
    let complete = false;
    try {
        complete = layoutPanels();
        layoutPending = !complete;
        return complete;
    } finally {
        layoutBusy = false;
    }
}

function scheduleLayoutWork() {
    if (!scriptActive || workScheduled || layoutBusy || !layoutPending || !hostIsVisible()) {
        return false;
    }

    workScheduled = true;
    try {
        workTimer = window.SetTimeout(function () {
            workTimer = null;
            workScheduled = false;
            if (!scriptActive || !hostIsVisible()) return;

            if (runPendingLayout()) {
                resetRetryLane();
                cancelRetryTimer();
            } else {
                scheduleRetry();
            }
        }, 0);
        return true;
    } catch (e) {
        workTimer = null;
        workScheduled = false;
        return false;
    }
}

function requestDeferredLayout(resetRetries) {
    layoutPending = true;
    if (resetRetries) {
        resetRetryLane();
        cancelRetryTimer();
    }
    scheduleLayoutWork();
}

// Dragging remains synchronous for pointer responsiveness; a failed native move
// falls back into the same deferred recovery lane as ordinary resize work.
function layoutDuringDrag() {
    layoutPending = true;
    if (runPendingLayout()) {
        resetRetryLane();
        cancelRetryTimer();
        return true;
    }

    scheduleRetry();
    return false;
}

function on_size() {
    // JSplitter can dispatch on_size while its native child collection is mutating.
    requestDeferredLayout(true);
}
