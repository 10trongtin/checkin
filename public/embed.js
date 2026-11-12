/**
 * Picity Check-in 1-Line Embed Script (§26.2, §26.6)
 * Automatically instantiates an iframe and dynamically manages iframe height and conversion events.
 */
(function () {
  "use strict";

  // 1. Identify the current script tag and extract parameters
  var currentScript =
    document.currentScript ||
    (function () {
      var scripts = document.getElementsByTagName("script");
      return scripts[scripts.length - 1];
    })();

  if (!currentScript) return;

  var eventSlug = currentScript.getAttribute("data-event");
  if (!eventSlug) {
    console.error("[Picity Check-in] data-event attribute is required on script tag.");
    return;
  }

  // Derive origin safely from script URL (§26.2 step 1)
  var scriptUrl = new URL(currentScript.src, window.location.href);
  var embedOrigin = scriptUrl.origin;
  var iframeSrc = embedOrigin + "/e/" + encodeURIComponent(eventSlug) + "/embed";

  // 2. Create the container and iframe
  var iframe = document.createElement("iframe");
  iframe.src = iframeSrc;
  iframe.title = "Form đăng ký sự kiện Picity";
  iframe.style.width = "100%";
  iframe.style.height = "720px"; // Initial default height (§26.2 step 3)
  iframe.style.border = "0";
  iframe.style.display = "block";
  iframe.style.overflow = "hidden";
  iframe.style.transition = "height 0.2s ease";
  iframe.setAttribute("loading", "lazy");
  iframe.setAttribute("scrolling", "no");

  // Insert iframe directly after the script tag
  if (currentScript.parentNode) {
    currentScript.parentNode.insertBefore(iframe, currentScript.nextSibling);
  }

  // 3. Listen for postMessage from the iframe (§26.2, §26.6)
  window.addEventListener("message", function (event) {
    // Only accept messages originating from the expected embed source (§26.6)
    if (event.origin !== embedOrigin) return;
    if (!iframe.contentWindow || event.source !== iframe.contentWindow) return;

    var data = event.data || {};
    if (data.eventSlug !== eventSlug) return;

    // Resize height event
    if (data.type === "picity:embed:height" && typeof data.height === "number") {
      iframe.style.height = Math.max(300, data.height + 16) + "px";
    }

    // Conversion submitted event - forward to customer's hosting window
    if (data.type === "picity:registration:submitted") {
      try {
        var forwardEvent = new CustomEvent("picity:registration:submitted", {
          detail: {
            eventSlug: data.eventSlug,
            outcome: data.outcome,
          },
        });
        window.dispatchEvent(forwardEvent);
      } catch (e) {
        // Fallback for older browsers
      }
    }
  });
})();
