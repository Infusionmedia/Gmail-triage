/* Infusionmedia Print Estimator — front-end logic.
   The only block that needs editing when the printer's rate card changes is RATES. */
(function () {
  "use strict";

  /* =====================================================================
     RATES
     cost = what the printer charges us per copy: unit + perPage × pages.
     Our sell price per copy = cost + max(MIN_MARGIN, MARGIN_PCT × cost).
     Interior keys must match INTERIORS; trim groups must match TRIMS.
     ===================================================================== */
  var RATES = {
    placeholder: true,             // set to false once real numbers are in
    effective: "2026 rate card (placeholder values)",
    MIN_MARGIN: 1.00,              // dollars per copy, floor
    MARGIN_PCT: 0.20,              // 20% of print cost
    bindings: {
      paperback: {
        label: "Paperback", sub: "Perfect bound, matte or gloss cover",
        minPages: 18, maxPages: 1200,
        interiors: {
          bw:        { small: { unit: 1.00, perPage: 0.0150 }, medium: { unit: 1.00, perPage: 0.0170 }, large: { unit: 1.00, perPage: 0.0200 } },
          color_std: { small: { unit: 1.00, perPage: 0.0300 }, medium: { unit: 1.00, perPage: 0.0350 }, large: { unit: 1.00, perPage: 0.0400 } },
          color_prm: { small: { unit: 1.00, perPage: 0.0800 }, medium: { unit: 1.00, perPage: 0.0900 }, large: { unit: 1.00, perPage: 0.1000 } }
        }
      },
      hardcover: {
        label: "Hardcover", sub: "Case laminate, printed board cover",
        minPages: 18, maxPages: 1200,
        interiors: {
          bw:        { small: { unit: 7.50, perPage: 0.0150 }, medium: { unit: 7.50, perPage: 0.0170 }, large: { unit: 7.50, perPage: 0.0200 } },
          color_std: { small: { unit: 7.50, perPage: 0.0300 }, medium: { unit: 7.50, perPage: 0.0350 }, large: { unit: 7.50, perPage: 0.0400 } },
          color_prm: { small: { unit: 7.50, perPage: 0.0800 }, medium: { unit: 7.50, perPage: 0.0900 }, large: { unit: 7.50, perPage: 0.1000 } }
        }
      }
    }
  };

  var INTERIORS = [
    { key: "bw",        label: "Black & white",  sub: "Text, tables, line art" },
    { key: "color_std", label: "Standard color", sub: "Charts, spot illustrations" },
    { key: "color_prm", label: "Premium color",  sub: "Photographs, art books" }
  ];

  /* Trim sizes prospects will recognize, grouped the way the printer prices them. */
  var TRIMS = [
    { key: "5x8",     label: "5 × 8 in",                group: "small"  },
    { key: "5.5x8.5", label: "5.5 × 8.5 in",            group: "small"  },
    { key: "6x9",     label: "6 × 9 in (most common)",  group: "small"  },
    { key: "7x10",    label: "7 × 10 in",               group: "medium" },
    { key: "8x10",    label: "8 × 10 in",               group: "medium" },
    { key: "8.5x8.5", label: "8.5 × 8.5 in (square)",   group: "medium" },
    { key: "8.5x11",  label: "8.5 × 11 in",             group: "large"  }
  ];

  var QTY_PRESETS = [25, 50, 100, 250, 500];

  function money(n) {
    return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function find(list, key) {
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
    return null;
  }

  function init(root) {
    var q = function (role) { return root.querySelector('[data-role="' + role + '"]'); };
    var quoteEmail = root.getAttribute("data-quote-email") || "support@infusion.media";
    var state = { binding: "paperback", interior: "bw", trim: "6x9", pages: 240, qty: 100 };

    function printCost() {
      var b = RATES.bindings[state.binding];
      var r = b.interiors[state.interior][find(TRIMS, state.trim).group];
      return r.unit + r.perPage * state.pages;
    }
    function sellPerCopy(cost) {
      return cost + Math.max(RATES.MIN_MARGIN, RATES.MARGIN_PCT * cost);
    }
    function validate() {
      var b = RATES.bindings[state.binding];
      var errs = [];
      if (!isFinite(state.pages)) errs.push("Enter a page count.");
      else {
        if (state.pages < b.minPages) errs.push(b.label + " books need at least " + b.minPages + " pages.");
        if (state.pages > b.maxPages) errs.push(b.label + " books top out at " + b.maxPages + " pages.");
        if (state.pages % 2 !== 0) errs.push("Page count should be an even number (every sheet has two sides).");
      }
      if (!isFinite(state.qty) || state.qty < 1) errs.push("Enter how many copies you want.");
      return errs;
    }
    function labels() {
      return {
        trim: find(TRIMS, state.trim).label.replace(" (most common)", ""),
        interior: find(INTERIORS, state.interior).label,
        binding: RATES.bindings[state.binding].label
      };
    }

    function render() {
      var errs = validate();
      var note = q("invalid-note");
      var pagesNote = q("pages-note");
      var L = labels();

      pagesNote.textContent = "";
      pagesNote.classList.remove("is-error");
      if (errs.length) {
        note.hidden = false;
        note.textContent = errs[0];
        if (/page/i.test(errs[0])) { pagesNote.textContent = errs[0]; pagesNote.classList.add("is-error"); }
        q("per-copy").textContent = "$—";
        q("run-total").textContent = "$—";
        q("grand-total").textContent = "$—";
        q("run-label").textContent = "Copies";
      } else {
        note.hidden = true;
        var per = sellPerCopy(printCost());
        var run = per * state.qty;
        q("per-copy").textContent = money(per);
        q("run-label").textContent = state.qty.toLocaleString("en-US") + (state.qty === 1 ? " copy" : " copies");
        q("run-total").textContent = money(run);
        q("grand-total").textContent = money(run) + " + shipping";
      }
      q("spec-summary").textContent = L.binding + " · " + L.interior + " · " + L.trim + " · " + (isFinite(state.pages) ? state.pages : "—") + " pages";

      var presets = q("qty-presets").querySelectorAll("button");
      for (var i = 0; i < presets.length; i++) {
        presets[i].setAttribute("aria-pressed", String(Number(presets[i].getAttribute("data-qty")) === state.qty));
      }
      var choices = root.querySelectorAll(".imx-choice");
      for (var j = 0; j < choices.length; j++) {
        choices[j].classList.toggle("is-selected", choices[j].querySelector("input").checked);
      }
    }

    function summaryText() {
      var errs = validate();
      var L = labels();
      var lines = [
        "Book title: " + (q("q-title").value || "(untitled)"),
        "Binding: " + L.binding,
        "Interior: " + L.interior,
        "Trim size: " + L.trim,
        "Page count: " + state.pages,
        "Quantity: " + state.qty
      ];
      if (!errs.length) {
        var per = sellPerCopy(printCost());
        lines.push("Online estimate: " + money(per) + " per copy, " + money(per * state.qty) + " before shipping");
      }
      var notes = q("q-notes").value.trim();
      if (notes) lines.push("", "Notes:", notes);
      return lines.join("\n");
    }

    function buildChoices(container, name, items, current, onChange) {
      container.innerHTML = "";
      items.forEach(function (it) {
        var label = document.createElement("label");
        label.className = "imx-choice";
        var input = document.createElement("input");
        input.type = "radio"; input.name = "imx-" + name; input.value = it.key; input.checked = it.key === current;
        var body = document.createElement("span");
        body.className = "imx-choice-body";
        var t = document.createElement("span"); t.className = "imx-choice-title"; t.textContent = it.label;
        var s = document.createElement("span"); s.className = "imx-choice-sub"; s.textContent = it.sub;
        body.appendChild(t); body.appendChild(s);
        label.appendChild(input); label.appendChild(body);
        input.addEventListener("change", function (e) { onChange(e.target.value); render(); });
        container.appendChild(label);
      });
    }

    buildChoices(q("binding-choices"), "binding",
      Object.keys(RATES.bindings).map(function (key) { var b = RATES.bindings[key]; return { key: key, label: b.label, sub: b.sub }; }),
      state.binding, function (v) { state.binding = v; });

    buildChoices(q("interior-choices"), "interior", INTERIORS, state.interior, function (v) { state.interior = v; });

    var trimSel = q("trim");
    TRIMS.forEach(function (t) {
      var o = document.createElement("option");
      o.value = t.key; o.textContent = t.label; o.selected = t.key === state.trim;
      trimSel.appendChild(o);
    });
    trimSel.addEventListener("change", function (e) { state.trim = e.target.value; render(); });

    q("pages").addEventListener("input", function (e) { state.pages = parseInt(e.target.value, 10); render(); });
    q("qty").addEventListener("input", function (e) { state.qty = parseInt(e.target.value, 10); render(); });

    QTY_PRESETS.forEach(function (n) {
      var b = document.createElement("button");
      b.type = "button"; b.setAttribute("data-qty", n); b.textContent = n.toLocaleString("en-US");
      b.addEventListener("click", function () { state.qty = n; q("qty").value = n; render(); });
      q("qty-presets").appendChild(b);
    });

    q("quote-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var name = q("q-name").value.trim();
      var body = "Hi Infusionmedia,\n\nI'd like a quote to print my book.\n\n" + summaryText() + "\n\nThanks,\n" + name + "\n" + q("q-email").value.trim();
      var subject = "Print quote request: " + (q("q-title").value.trim() || "my book");
      window.location.href = "mailto:" + quoteEmail + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
    });

    q("copy").addEventListener("click", function () {
      var text = summaryText();
      var done = function () { q("copied").hidden = false; setTimeout(function () { q("copied").hidden = true; }, 2000); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { window.prompt("Copy your specs:", text); });
      } else {
        window.prompt("Copy your specs:", text);
      }
    });

    var canEdit = !!(window.IMPE_CONFIG && window.IMPE_CONFIG.canEdit);
    q("admin-banner").hidden = !(RATES.placeholder && canEdit);
    q("rate-stamp").textContent = "Rates current as of " + RATES.effective;
    render();
  }

  function boot() {
    var roots = document.querySelectorAll(".im-estimator");
    for (var i = 0; i < roots.length; i++) init(roots[i]);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
