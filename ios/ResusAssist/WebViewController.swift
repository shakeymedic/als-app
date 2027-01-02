import AVFoundation
import UIKit
import UniformTypeIdentifiers
import WebKit

/// The whole web app is bundled inside the app (the "site" folder, made by copy-site.sh from ../index.html),
/// so it works with no signal. It is served to the web view from resus://localhost/, so it behaves like the
/// website, including local storage for the record in progress. ios-bridge.js gives the page the same
/// window.ResusAndroid interface as the Android app: speech, media volume, sharing and printing.
final class WebViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, AVSpeechSynthesizerDelegate {

    private static let scheme = "resus"
    private static let home = URL(string: "resus://localhost/index.html")!

    private var webView: WKWebView!
    private var lastReload = Date.distantPast
    private let speech = AVSpeechSynthesizer()
    private var volumeObservation: NSKeyValueObservation?
    private lazy var voice: AVSpeechSynthesisVoice? = AVSpeechSynthesisVoice(language: "en-GB") ?? AVSpeechSynthesisVoice(language: "en")

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .white
        speech.delegate = self

        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(SiteSchemeHandler(), forURLScheme: Self.scheme)
        config.websiteDataStore = .default()
        // The countdown beeps and metronome start from timers, not straight from a tap
        config.mediaTypesRequiringUserActionForPlayback = []
        config.allowsInlineMediaPlayback = true
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
        config.applicationNameForUserAgent = "ResusAssistApp/\(version) ResusAssistiOS"
        if let url = Bundle.main.url(forResource: "ios-bridge", withExtension: "js"), let bridge = try? String(contentsOf: url, encoding: .utf8) {
            config.userContentController.addUserScript(WKUserScript(source: bridge, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        config.userContentController.add(WeakHandler(self), name: "resus")

        webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        // One page only: a sideways swipe must not take the user away in the middle of an arrest
        webView.allowsBackForwardNavigationGestures = false
        webView.isOpaque = false
        webView.backgroundColor = .white
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)
        // Keep content clear of the status bar, the home indicator and the camera housing.
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: safe.topAnchor),
            webView.bottomAnchor.constraint(equalTo: safe.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
        ])

        // The page warns when the volume is at zero, because the countdown would then be silent
        volumeObservation = AVAudioSession.sharedInstance().observe(\.outputVolume, options: [.new]) { [weak self] _, _ in
            DispatchQueue.main.async { self?.pushVolume() }
        }
        webView.load(URLRequest(url: Self.home))
    }

    private func pushVolume() {
        let volume = AVAudioSession.sharedInstance().outputVolume
        let percent = volume <= 0 ? 0 : max(1, Int((volume * 100).rounded()))
        webView.evaluateJavaScript("window.__resusNative && (window.__resusNative.volume = \(percent));", completionHandler: nil)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        pushVolume()
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-selftest") { runSelfTest() }
        #endif
    }

    #if DEBUG
    /// Used only by the GitHub build (.github/workflows/ios.yml), which has no iPhone to look at: checks that the
    /// page loaded, that local storage keeps the record, and that the bridge is in place, then writes the answer
    /// to selftest.json in the app's Documents folder for the build to read.
    private func runSelfTest() {
        let script = """
        (function () {
          var r = {};
          try { localStorage.setItem('__selftest', 'ok'); r.localStorage = localStorage.getItem('__selftest') === 'ok'; localStorage.removeItem('__selftest'); } catch (e) { r.localStorage = false; r.localStorageError = String(e); }
          r.title = document.title;
          r.bridge = !!(window.ResusAndroid && typeof window.ResusAndroid.share === 'function');
          r.speechIsNative = !!(window.speechSynthesis && window.speechSynthesis.getVoices()[0] && window.speechSynthesis.getVoices()[0].voiceURI === 'ios');
          r.volume = window.ResusAndroid ? window.ResusAndroid.mediaVolume() : null;
          r.appVersion = (document.body.innerText.match(/v?1\\.\\d+/) || [''])[0];
          r.bodyLength = document.body.innerText.length;
          r.serviceWorker = document.documentElement.outerHTML.indexOf('sw-register.js') !== -1;
          return JSON.stringify(r);
        })()
        """
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in
            self?.webView.evaluateJavaScript(script) { result, error in
                let text = (result as? String) ?? "{\"error\": \"\(String(describing: error))\"}"
                if let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first {
                    try? text.write(to: dir.appendingPathComponent("selftest.json"), atomically: true, encoding: .utf8)
                }
            }
        }
    }
    #endif

    // MARK: Links

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { decisionHandler(.cancel); return }
        // Only the bundled pages are ever shown in this web view
        if url.scheme == Self.scheme && url.host == "localhost" {
            decisionHandler(.allow)
            return
        }
        if url.scheme == "about" || url.scheme == "blob" || url.scheme == "data" {
            decisionHandler(navigationAction.targetFrame?.isMainFrame == true ? .cancel : .allow)
            return
        }
        // Every link in the app is https: the RCUK guideline PDFs and other links open in Safari
        if url.scheme == "https" {
            UIApplication.shared.open(url, options: [:]) { [weak self] opened in
                if !opened { self?.say("Nothing on this device can open that link.") }
            }
        }
        decisionHandler(.cancel)
    }

    /// Links that ask for a new tab are opened in Safari too.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url, url.scheme == "https" {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
        }
        return nil
    }

    /// iOS can stop the web view's process when memory is short. The page restores the record in progress from
    /// local storage and its timers run from saved clock times, so load it again, but not in a loop.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if Date().timeIntervalSince(lastReload) < 10 {
            say("Resus Assist could not be shown. The record is saved: close the app and open it again.")
            return
        }
        lastReload = Date()
        webView.load(URLRequest(url: Self.home))
    }

    // MARK: Questions the page asks with confirm() and alert()

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        present(alert, animated: true)
    }

    // MARK: What ios-bridge.js asks for

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let body = message.body as? [String: Any], let type = body["type"] as? String else { return }
        switch type {
        case "speak":
            if let text = body["text"] as? String {
                let rate = (body["rate"] as? Double) ?? 1
                speak(text, rate: rate)
            }
        case "stopSpeaking":
            speech.stopSpeaking(at: .immediate)
        case "share":
            if let text = body["text"] as? String { share(text) }
        case "print":
            printPage()
        default:
            break
        }
    }

    private func speak(_ text: String, rate: Double) {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        let utterance = AVSpeechUtterance(string: trimmed)
        utterance.voice = voice
        // The page's rate 1 is normal speed, which is iOS's default rate; 0.5 to 2 map around it
        let scaled = Double(AVSpeechUtteranceDefaultSpeechRate) * min(max(rate, 0.5), 2)
        utterance.rate = Float(min(max(scaled, Double(AVSpeechUtteranceMinimumSpeechRate)), Double(AVSpeechUtteranceMaximumSpeechRate)))
        speech.speak(utterance)
    }

    /// Hands the record (plain text) to the share sheet: email, notes, messages and so on.
    private func share(_ text: String) {
        let sheet = UIActivityViewController(activityItems: [text], applicationActivities: nil)
        sheet.setValue("Resus Assist record", forKey: "subject")
        // On an iPad the share sheet must be anchored to something on screen.
        sheet.popoverPresentationController?.sourceView = view
        sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        sheet.popoverPresentationController?.permittedArrowDirections = []
        present(sheet, animated: true)
    }

    private func printPage() {
        let controller = UIPrintInteractionController.shared
        let info = UIPrintInfo(dictionary: nil)
        info.jobName = "Resus Assist record"
        info.outputType = .general
        controller.printInfo = info
        controller.printFormatter = webView.viewPrintFormatter()
        controller.present(animated: true, completionHandler: nil)
    }

    private func say(_ text: String) {
        let alert = UIAlertController(title: nil, message: text, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default))
        present(alert, animated: true)
    }
}

/// Stops the web view's script handler from keeping the screen alive for ever.
private final class WeakHandler: NSObject, WKScriptMessageHandler {
    private weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

/// Serves the bundled web app to the web view. Nothing outside the "site" folder can be reached.
private final class SiteSchemeHandler: NSObject, WKURLSchemeHandler {
    private let root: URL? = Bundle.main.resourceURL?.appendingPathComponent("site", isDirectory: true).standardizedFileURL

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let root, let url = task.request.url else { fail(task, 404); return }
        var path = url.path
        if path.isEmpty || path == "/" { path = "/index.html" }
        let file = root.appendingPathComponent(String(path.dropFirst())).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else { fail(task, 404); return }
        let type = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        let headers = [
            "Content-Type": type.hasPrefix("text/") || type.contains("javascript") || type.contains("json") ? "\(type); charset=utf-8" : type,
            "Content-Length": String(data.count),
            "Cache-Control": "no-cache",
            "X-Content-Type-Options": "nosniff",
        ]
        guard let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers) else { fail(task, 500); return }
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    private func fail(_ task: WKURLSchemeTask, _ status: Int) {
        if let url = task.request.url, let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": "text/plain"]) {
            task.didReceive(response)
            task.didReceive(Data())
            task.didFinish()
        } else {
            task.didFailWithError(URLError(.fileDoesNotExist))
        }
    }
}
