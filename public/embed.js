(function () {
  "use strict";

  // 1. Identify current executing script tag and parameters (§26.2)
  var currentScript =
    document.currentScript ||
    (function () {
      var scripts = document.getElementsByTagName("script");
      return scripts[scripts.length - 1];
    })();

  if (!currentScript) return;

  var eventSlug = currentScript.getAttribute("data-event");
  if (!eventSlug) {
    console.error("[Picity Embed] Missing data-event attribute on embed script.");
    return;
  }

  // Derive origin from script's own URL (never trust host page parameters)
  var scriptUrl = new URL(currentScript.src, window.location.href);
  var appOrigin = scriptUrl.origin;

  // 2. Create the responsive iframe element
  var iframe = document.createElement("iframe");
  iframe.src = appOrigin + "/e/" + encodeURIComponent(eventSlug) + "/embed";
  iframe.title = "Form đăng ký sự kiện Picity";
  iframe.style.width = "100%";
  iframe.style.height = "720px"; // Initial height before first measurement (§26.2 #3)
  iframe.style.border = "0";
  iframe.style.display = "block";
  iframe.style.overflow = "hidden";
  iframe.setAttribute("scrolling", "no");
  iframe.setAttribute("loading", "lazy");

  // Insert iframe immediately following the script tag
  if (currentScript.parentNode) {
    currentScript.parentNode.insertBefore(iframe, currentScript.nextSibling);
  }

  // 3. Listen for postMessage events from this specific iframe (§26.2 #2, §26.6)
  function handleMessage(event) {
    // Only accept events from the verified app origin and from this specific iframe's window
    if (event.origin !== appOrigin) return;
    if (event.source !== iframe.contentWindow) return;

    var data = event.data || {};
    if (!data.type) return;

    // Handle dynamic height resizing
    if (data.type === "picity:embed:height" && typeof data.height === "number") {
      iframe.style.height = Math.max(300, data.height + 8) + "px";
    }

    // Forward registration success event to host page without any PII (§26.6)
    if (data.type === "picity:registration:submitted") {
      try {
        var forwardEvent = new CustomEvent("picity:registration:submitted", {
          detail: {
            type: "picity:registration:submitted",
            eventSlug: data.eventSlug,
            outcome: data.outcome,
          },
          bubbles: true,
          cancelable: false,
        });
        window.dispatchEvent(forwardEvent);
      } catch (e) {
        // Fallback for older browsers
      }
    }
  }

  window.addEventListener("message", handleMessage, false);
})();
