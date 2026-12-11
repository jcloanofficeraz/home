/* Lead form: jcloanofficer.com (EN + ES)
 * Used on: home, book a call, contact.
 * Sends the form to the Cloudflare Worker (which creates the lead in
 * Follow Up Boss), fires the GA4 generate_lead event, then shows Calendly
 * with the name and email already filled in.
 */
(function () {
  "use strict";

  // Cloudflare Worker URL (one place for every page)
  var ENDPOINT = "https://jc-leads.jcloanofficer-az.workers.dev";

  var form = document.getElementById("lead-form");
  if (!form) return;

  var lang = form.getAttribute("data-lang") === "es" ? "es" : "en";
  var formName = form.getAttribute("data-form") || "book_a_call";
  var startedAt = Date.now();

  var T = {
    es: {
      sending: "Enviando...",
      error: "No pudimos enviar tu información. Intenta de nuevo o llámame al ",
      success: function (n) { return "¡Listo, " + n + "! Ya recibí tu información. Ahora escoge el día y la hora que mejor te quede."; }
    },
    en: {
      sending: "Sending...",
      error: "We couldn't send your information. Please try again or call me at ",
      success: function (n) { return "You're all set, " + n + "! I got your information. Now pick the day and time that works best for you."; }
    }
  }[lang];

  var btn = form.querySelector('button[type="submit"]');
  var btnText = btn ? btn.textContent : "";
  var statusEl = document.getElementById("lead-form-status");

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (!form.reportValidity()) return;

    var fd = new FormData(form);
    var payload = {
      firstName: (fd.get("firstName") || "").trim(),
      lastName: (fd.get("lastName") || "").trim(),
      phone: (fd.get("phone") || "").trim(),
      email: (fd.get("email") || "").trim(),
      firstTimeBuyer: fd.get("firstTimeBuyer") || "",
      creditRange: fd.get("creditRange") || "",
      concern: (fd.get("concern") || "").trim(),
      consent: fd.get("consent") === "yes",
      website: fd.get("website") || "",
      form: formName,
      lang: lang,
      pageUrl: location.href,
      elapsed: Date.now() - startedAt
    };

    if (btn) { btn.disabled = true; btn.textContent = T.sending; }
    if (statusEl) { statusEl.textContent = ""; statusEl.className = "lead-form-status"; }

    fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok || !j.ok) throw new Error("send_failed");
        });
      })
      .then(function () {
        if (typeof window.gtag === "function") {
          window.gtag("event", "generate_lead", {
            form_name: formName,
            language: lang,
            first_time_buyer: payload.firstTimeBuyer,
            credit_range: payload.creditRange
          });
        }
        form.hidden = true;
        var ok = document.getElementById("lead-form-success");
        if (ok) {
          var custom = form.getAttribute("data-success");
          ok.querySelector("p").textContent = custom
            ? custom.replace("{name}", payload.firstName)
            : T.success(payload.firstName);
          ok.hidden = false;
        }
        var dl = form.getAttribute("data-download");
        if (dl) {
          var dlBox = document.getElementById("lead-download");
          if (dlBox) {
            dlBox.hidden = false;
            var a = dlBox.querySelector("a");
            if (a) a.href = dl;
            if (typeof window.gtag === "function") {
              a.addEventListener("click", function () {
                window.gtag("event", "guide_download", { language: lang });
              });
            }
            dlBox.scrollIntoView({ behavior: "smooth", block: "center" });
          }
        } else {
          showCalendly(payload);
        }
      })
      .catch(function () {
        if (btn) { btn.disabled = false; btn.textContent = btnText; }
        if (statusEl) {
          statusEl.className = "lead-form-status is-error";
          statusEl.innerHTML = "";
          statusEl.appendChild(document.createTextNode(T.error));
          var a = document.createElement("a");
          a.href = "tel:+14807403626";
          a.textContent = "480-740-3626";
          statusEl.appendChild(a);
        }
      });
  });

  function showCalendly(p) {
    var box = document.getElementById("lead-calendly");
    if (!box) return;
    box.hidden = false;
    var target = box.querySelector(".calendly-target");
    // Grow the widget to fit Calendly's content (no inner scrollbar)
    window.addEventListener("message", function (ev) {
      if (typeof ev.origin !== "string" || ev.origin.indexOf("calendly.com") === -1) return;
      var d = ev.data;
      if (d && d.event === "calendly.page_height" && d.payload && d.payload.height) {
        target.style.height = parseInt(d.payload.height, 10) + "px";
      }
    });
    var init = function () {
      window.Calendly.initInlineWidget({
        url: box.getAttribute("data-url"),
        parentElement: target,
        prefill: {
          name: p.firstName + " " + p.lastName,
          firstName: p.firstName,
          lastName: p.lastName,
          email: p.email
        }
      });
    };
    if (window.Calendly && window.Calendly.initInlineWidget) {
      init();
    } else {
      var s = document.createElement("script");
      s.src = "https://assets.calendly.com/assets/external/widget.js";
      s.async = true;
      s.onload = init;
      document.head.appendChild(s);
    }
    var card = document.getElementById("lead-form-success") || box;
    card.scrollIntoView({ behavior: "smooth", block: "start" });
  }
})();
