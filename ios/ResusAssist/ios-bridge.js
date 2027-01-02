// Added to the page by the iPhone/iPad app (WebViewController.swift) before the page's own scripts run.
// It gives the page the same window.ResusAndroid interface as the Android app (see
// android/app/src/web/android-bridge.js), so index.html needs no iPhone-only code:
// spoken prompts through iOS's own speech (heard with the silent switch on), the media volume, sharing
// and printing. The app keeps the screen awake itself, which the page expects when ResusAndroid exists.
(function () {
    var handler = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.resus;
    if (!handler) return;
    var post = function (m) { try { handler.postMessage(m); } catch (e) { /* ignore */ } };
    // Kept up to date by the app (volume changes, speech failures), because the page asks synchronously
    var native = window.__resusNative = { volume: 100, speechReady: true };

    window.ResusAndroid = {
        speak: function (text, rate) { post({ type: 'speak', text: String(text).slice(0, 4000), rate: Number(rate) || 1 }); return true; },
        speechReady: function () { return native.speechReady === true; },
        mediaVolume: function () { return native.volume; },
        stopSpeaking: function () { post({ type: 'stopSpeaking' }); },
        share: function (text) { post({ type: 'share', text: String(text).slice(0, 100000) }); },
        print: function () { post({ type: 'print' }); }
    };

    window.print = function () { post({ type: 'print' }); };

    // iOS's own speech replaces the web view's, so the page's prompts follow the app's audio settings
    window.SpeechSynthesisUtterance = function (text) {
        this.text = text; this.lang = 'en-GB'; this.voice = null; this.rate = 1; this.pitch = 1; this.volume = 1;
    };
    var synth = {
        speaking: false, pending: false, paused: false,
        speak: function (u) {
            // The page primes speech with a silent, blank utterance on the first tap; skip that one
            if (!u || !u.text || !String(u.text).trim() || u.volume === 0) return;
            window.ResusAndroid.speak(String(u.text), Number(u.rate) || 1);
        },
        cancel: function () { window.ResusAndroid.stopSpeaking(); },
        pause: function () {}, resume: function () {},
        getVoices: function () { return [{ name: 'iOS', lang: 'en-GB', default: true, localService: true, voiceURI: 'ios' }]; },
        addEventListener: function () {}, removeEventListener: function () {}
    };
    try {
        Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true, writable: true });
    } catch (e) {
        window.speechSynthesis = synth;
    }
})();
