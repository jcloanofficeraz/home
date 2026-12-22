/* Guide thank you page: es/gracias-guia + guide-thank-you
 * Greets the person by name, counts clicks in GA4, and opens Calendly
 * (already filled in) only when they ask for the call.
 */
(function () {
  "use strict";
  var lang = (document.documentElement.lang || "").indexOf("es") === 0 ? "es" : "en";
  var lead = {};
  try { lead = JSON.parse(sessionStorage.getItem("jcGuideLead")) || {}; } catch (e) { lead = {}; }

  var title = document.getElementById("thanks-title");
  if (title && lead.firstName) {
    title.textContent = title.getAttribute("data-named").split("{name}").join(lead.firstName);
  }

  document.addEventListener("click", function (e) {
    var a = e.target.closest ? e.target.closest("[data-track]") : null;
    if (a && typeof window.gtag === "function") {
      window.gtag("event", a.getAttribute("data-track"), { language: lang });
    }
  });

  var btn = document.getElementById("thanks-call");
  var box = document.getElementById("thanks-calendly");
  if (!btn || !box) return;

  btn.addEventListener("click", function () {
    btn.hidden = true;
    box.hidden = false;
    var target = box.querySelector(".calendly-target");
    window.addEventListener("message", function (ev) {
      if (ev.origin !== "https://calendly.com") return;
      var d = ev.data;
      if (d && d.event === "calendly.page_height" && d.payload && d.payload.height) {
        target.style.height = parseInt(d.payload.height, 10) + "px";
      }
    });
    var s = document.createElement("script");
    s.src = "https://assets.calendly.com/assets/external/widget.js";
    s.async = true;
    s.onload = function () {
      window.Calendly.initInlineWidget({
        url: box.getAttribute("data-url"),
        parentElement: target,
        prefill: lead.firstName ? {
          name: (lead.firstName + " " + (lead.lastName || "")).trim(),
          firstName: lead.firstName,
          lastName: lead.lastName,
          email: lead.email
        } : {}
      });
    };
    // Calendly blocked or offline: open the booking page directly
    s.onerror = function () { location.href = box.getAttribute("data-url"); };
    document.head.appendChild(s);
  });
})();
