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
      fields: {
        firstName: "Escribe tu nombre.",
        lastName: "Escribe tu apellido.",
        phone: "Revisa tu teléfono: deben ser 10 dígitos, por ejemplo 480 555 1234.",
        email: "Revisa tu correo: debe ser como nombre@gmail.com.",
        firstTimeBuyer: "Dinos si eres primer comprador.",
        creditRange: "Elige el rango de tu crédito (si no sabes, marca \u201cNo lo sé\u201d)."
      },
      fallbackGuide: "Tu guía está lista para descargar. Si quieres que te contacte, escríbeme o llámame al ",
      fallbackBook: "Escoge aquí el día y la hora para tu llamada. Si prefieres, llámame al ",
      success: function (n) { return "¡Listo, " + n + "! Ya recibí tu información. Ahora escoge el día y la hora que mejor te quede."; }
    },
    en: {
      sending: "Sending...",
      fields: {
        firstName: "Please enter your first name.",
        lastName: "Please enter your last name.",
        phone: "Please check your phone number: it should have 10 digits, like 480 555 1234.",
        email: "Please check your email: it should look like name@gmail.com.",
        firstTimeBuyer: "Let us know if you are a first time buyer.",
        creditRange: "Pick your credit range (if you are not sure, choose \u201cNot sure\u201d)."
      },
      fallbackGuide: "Your guide is ready to download. If you want me to reach out, text or call me at ",
      fallbackBook: "Pick the day and time for your call below. You can also call me at ",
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
          if (!r.ok || !j.ok) {
            var err = new Error("send_failed");
            err.status = r.status;
            err.info = j || {};
            throw err;
          }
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
        // Guide pages: go to the thank you page (js/guide-thanks.js)
        var next = form.getAttribute("data-thanks");
        if (next) {
          goToThanks(next, payload);
          return;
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
          }
          showCalendly(payload, true);
          var okCard = document.getElementById("lead-form-success");
          if (okCard) okCard.scrollIntoView({ behavior: "smooth", block: "start" });
        } else {
          showCalendly(payload);
        }
      })
      .catch(function (err) {
        if (btn) { btn.disabled = false; btn.textContent = btnText; }
        var info = (err && err.info) || {};
        var fields = info.fields || [];

        // 1) Something the person can fix: say exactly what and where
        if (info.error === "validation" && fields.length) {
          var msgs = fields.map(function (f) { return T.fields[f]; }).filter(Boolean);
          showStatus(msgs.join(" "), false);
          var first = form.querySelector('[name="' + fields[0] + '"]');
          if (first) first.focus();
          return;
        }

        // 2) Problem on our side: don't block the person
        track("lead_error", { form_name: formName, reason: info.error || ("http_" + (err && err.status || "network")) });
        var dl = form.getAttribute("data-download");
        form.hidden = true;
        if (dl) {
          var dlBox = document.getElementById("lead-download");
          if (dlBox) {
            dlBox.hidden = false;
            var a = dlBox.querySelector("a");
            if (a) a.href = dl;
          }
          showNote(T.fallbackGuide);
          showCalendly(payload, true);
        } else {
          showNote(T.fallbackBook);
          showCalendly(payload);
        }
      });
  });

  // Name and email travel in sessionStorage, never in the URL
  function goToThanks(path, p) {
    try {
      sessionStorage.setItem("jcGuideLead", JSON.stringify({
        firstName: p.firstName, lastName: p.lastName, email: p.email
      }));
    } catch (e) { /* the page still works without the name */ }
    var base = location.pathname.indexOf("/dev/") === 0 ? "/dev" : ""; // keeps the /dev preview inside /dev
    // Short pause so Analytics can send generate_lead before leaving
    setTimeout(function () { location.href = base + path; }, 300);
  }

  // Coming back with the browser's Back button: make the form usable again
  window.addEventListener("pageshow", function (e) {
    if (e.persisted && btn) { btn.disabled = false; btn.textContent = btnText; }
  });

  function track(name, params) {
    if (typeof window.gtag === "function") window.gtag("event", name, params || {});
  }

  function showStatus(text, withPhone) {
    if (!statusEl) return;
    statusEl.className = "lead-form-status is-error";
    statusEl.innerHTML = "";
    statusEl.appendChild(document.createTextNode(text));
    if (withPhone) appendPhone(statusEl);
  }

  function showNote(text) {
    var ok = document.getElementById("lead-form-success");
    if (!ok) return;
    var p = ok.querySelector("p");
    p.innerHTML = "";
    p.appendChild(document.createTextNode(text));
    appendPhone(p);
    p.appendChild(document.createTextNode("."));
    ok.hidden = false;
  }

  function appendPhone(el) {
    var a = document.createElement("a");
    a.href = "tel:+14807403626";
    a.textContent = "480-740-3626";
    el.appendChild(a);
  }

  function showCalendly(p, noScroll) {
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
    if (!noScroll) {
      var card = document.getElementById("lead-form-success") || box;
      card.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }
})();
