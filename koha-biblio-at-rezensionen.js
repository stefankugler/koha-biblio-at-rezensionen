/**
 * koha-biblio-at-rezensionen.js
 * Biblio.at Rezensionen Online - Koha MARC-Editor Integration
 *
 * Copyright (C) 2026 koha-biblio-at-rezensionen
 * https://github.com/stefankugler/koha-biblio-at-rezensionen
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * Installation:
 * 1. API-Key in BIBLIO_API_KEY setzen.
 * 2. Diesen Skriptinhalt in Koha -> Administration -> System preferences ->
 *    IntranetUserJS einfuegen (kompletter Inhalt in die Textbox kopieren).
 * 3. MARC-Editor (addbiblio.pl) neu laden; Auswahl erscheint bei 520$a, Status-Icon am Tab 5.
 *
 * Voraussetzung: jQuery (Koha), Font Awesome (fa-book / fa-globe).
 *
 * Hinweis: Der API-Key in BIBLIO_API_KEY ist fuer alle Intranet-Benutzer
 * auslesbar (Browser, Seitenquelltext, IntranetUserJS).
 * Der API-Aufruf koennte ueber ein Server-Skript als Proxy laufen, das den
 * API-Key fuer das Bibliothekspersonal verbirgt. Fuer den Einsatz in
 * Kleinbibliotheken wird davon abgesehen: die einfache Nutzung des Plugins
 * soll ueberwiegen.
 *
 * API: https://www.biblio.at/literatur/rezensionen/api.html
 * Doku/Nutzungsbedingungen: https://www.biblio.at/medien/pdf/api-rezensionen-online.pdf
 */
(function ($) {
    "use strict";

    if (!/\/cataloguing\/addbiblio\.pl/.test(window.location.pathname)) {
        if (typeof console !== "undefined" && console.log) {
            console.log("[biblio.at] skip: not addbiblio.pl", window.location.pathname);
        }
        return;
    }

    var BIBLIO_API_KEY = "MyAPIKey";
    var BIBLIO_API_URL = "https://ws.biblio.at/rezensionen/v1/suche";

    var PANEL_ID = "biblio-rezensionen-panel";
    var STATUS_ID = "biblio-rezensionen-status";
    var DEBUG = true;
    var LOG_PREFIX = "[biblio.at]";

    var original520 = null;
    var reviews = [];
    var textareaMinHeight = 0;

    function debugLog() {
        if (!DEBUG || typeof console === "undefined" || !console.log) {
            return;
        }
        var args = Array.prototype.slice.call(arguments);
        args.unshift(LOG_PREFIX);
        console.log.apply(console, args);
    }

    function debugWarn() {
        if (!DEBUG || typeof console === "undefined" || !console.warn) {
            return;
        }
        var args = Array.prototype.slice.call(arguments);
        args.unshift(LOG_PREFIX);
        console.warn.apply(console, args);
    }

    function debugError() {
        if (!DEBUG || typeof console === "undefined" || !console.error) {
            return;
        }
        var args = Array.prototype.slice.call(arguments);
        args.unshift(LOG_PREFIX);
        console.error.apply(console, args);
    }

    function getIsbnFields() {
        return $('input[name^="tag_020_subfield_a_"]');
    }

    function getIsbnField() {
        // Prefer the field matching the chosen ISBN (978… / longest)
        var chosen = getIsbn();
        var $fields = getIsbnFields();
        var $match = $();
        $fields.each(function () {
            if (normalizeIsbn($(this).val()) === chosen) {
                $match = $(this);
                return false;
            }
        });
        return $match.length ? $match : $fields.first();
    }

    function get520Field() {
        return $('textarea[name^="tag_520_subfield_a_"]').first();
    }

    function measureTextHeight($ta, text) {
        var el = $ta[0];
        var prev = el.value;
        el.value = text == null ? "" : text;
        el.style.height = "auto";
        var h = el.scrollHeight;
        el.value = prev;
        return h;
    }

    function resize520Textarea() {
        var $ta = get520Field();
        if (!$ta.length) {
            return;
        }

        var el = $ta[0];
        if (!textareaMinHeight) {
            // At least twice Koha's default height (rows=4 -> ~8)
            var base = el.offsetHeight || 80;
            textareaMinHeight = Math.max(base * 2, 160);
            $ta.css("min-height", textareaMinHeight + "px");
            $ta.attr("rows", Math.max(parseInt($ta.attr("rows"), 10) || 4, 8));
        }

        el.style.height = "auto";
        var needed = el.scrollHeight;
        // Also fit the longest available choice (original / reviews)
        needed = Math.max(needed, measureTextHeight($ta, original520 || ""));
        reviews.forEach(function (r) {
            needed = Math.max(needed, measureTextHeight($ta, r.text || ""));
        });

        $ta.css("height", Math.max(textareaMinHeight, needed) + "px");
    }

    function get520Controls() {
        var $ta = get520Field();
        if (!$ta.length) {
            return $();
        }
        return $ta.closest(".subfield_line").find(".subfield_controls").first();
    }

    function normalizeIsbn(raw) {
        if (!raw) {
            return "";
        }
        return String(raw).replace(/[\s\-]/g, "");
    }

    function isValidIsbn(isbn) {
        if (!isbn) {
            return false;
        }
        if (!/^\d{9}[\dXx]$/.test(isbn) && !/^\d{13}$/.test(isbn)) {
            return false;
        }
        return true;
    }

    function getIsbn() {
        var candidates = [];
        getIsbnFields().each(function () {
            var isbn = normalizeIsbn($(this).val());
            if (isbn) {
                candidates.push(isbn);
            }
        });

        if (!candidates.length) {
            return "";
        }

        // Prefer ISBN-13 starting with 978 (longer); else longest valid candidate
        var with978 = candidates.filter(function (isbn) {
            return /^978\d{10}$/.test(isbn);
        });
        if (with978.length) {
            with978.sort(function (a, b) {
                return b.length - a.length;
            });
            debugLog("ISBN candidates", { candidates: candidates, chosen: with978[0], reason: "978…" });
            return with978[0];
        }

        var valid = candidates.filter(isValidIsbn);
        var pool = valid.length ? valid : candidates;
        pool.sort(function (a, b) {
            return b.length - a.length;
        });
        debugLog("ISBN candidates", { candidates: candidates, chosen: pool[0], reason: "longest" });
        return pool[0];
    }

    function saveOriginal() {
        var $ta = get520Field();
        if ($ta.length) {
            original520 = $ta.val();
        } else {
            original520 = "";
        }
        debugLog("original 520$a saved", {
            length: (original520 || "").length,
            newlines: ((original520 || "").match(/\n/g) || []).length,
            preview: (original520 || "").slice(0, 120)
        });
    }

    function formatQuelleLine(rez) {
        var quelle = (rez.quelle_name_lang || rez.quelle_name || "").trim();
        var autor = (rez.autor || "").trim().replace(/\.+$/, "");
        if (quelle && autor) {
            return "Quelle: " + quelle + ", " + autor + ".";
        }
        if (quelle) {
            return "Quelle: " + quelle + ".";
        }
        if (autor) {
            return "Quelle: " + autor + ".";
        }
        return "";
    }

    function truncateLabel(text, limit) {
        var s = String(text || "").trim();
        if (!s) {
            return "";
        }
        if (s.length <= limit) {
            return s;
        }
        return s.slice(0, limit - 1) + "…";
    }

    function formatChoiceLabel(rez, index) {
        var quelle = (rez.quelle_name_lang || rez.quelle_name || "").trim();
        var autor = (rez.autor || "").trim().replace(/\.+$/, "");
        var label;
        if (quelle && autor) {
            label = quelle + " · " + autor;
        } else if (quelle) {
            label = quelle;
        } else if (autor) {
            label = autor;
        } else {
            label = "biblio.at (" + index + ")";
        }
        return truncateLabel(label, 36);
    }

    function normalizeServerText(raw) {
        var text = String(raw == null ? "" : raw);

        // Literal escaped newlines from some payloads
        text = text.replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n").replace(/\\r/g, "\n");

        // Real CR/LF
        text = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

        // HTML line/paragraph breaks if the API ever sends markup
        text = text.replace(/<\s*br\s*\/?\s*>/gi, "\n");
        text = text.replace(/<\s*\/\s*p\s*>\s*<\s*p[^>]*>/gi, "\n\n");
        text = text.replace(/<\s*p[^>]*>/gi, "");
        text = text.replace(/<\s*\/\s*p\s*>/gi, "\n\n");
        text = text.replace(/<[^>]+>/g, "");

        // Decode a few common entities
        text = text
            .replace(/&nbsp;/gi, " ")
            .replace(/&amp;/gi, "&")
            .replace(/&lt;/gi, "<")
            .replace(/&gt;/gi, ">")
            .replace(/&quot;/gi, '"');

        // Keep Absätze: collapse 3+ blank lines to one empty line, preserve \n\n
        text = text.replace(/\n{3,}/g, "\n\n");

        // Trim only outer whitespace, never flatten inner newlines
        text = text.replace(/^[ \t]+/, "").replace(/[ \t]+$/, "");
        text = text.replace(/^\n+/, "").replace(/\n+$/, "");

        return text;
    }

    function formatReviewText(rez) {
        var body = normalizeServerText(rez.text);
        var quelle = formatQuelleLine(rez);
        if (quelle) {
            return quelle + "\n" + body;
        }
        return body;
    }

    function setStatus(state, title) {
        var $tab = $("#tab5XX-tab");
        if (!$tab.length) {
            return;
        }

        // Remove previous 520 jump-link wrapper if present
        $("#biblio-rezensionen-status-link").remove();

        var $icon = $("#" + STATUS_ID);
        if (!$icon.length) {
            $icon = $('<i id="' + STATUS_ID + '" class="fa fa-book" aria-hidden="true"></i>').css({
                "margin-left": "0.35rem"
            });
            $tab.append($icon);
        }

        var color = "#6c757d";
        var defaultTitle = "Rezensionen: unbekannt";

        if (state === "loading") {
            color = "#6c757d";
            defaultTitle = "Rezensionen werden geladen...";
        } else if (state === "ok") {
            color = "#198754";
            defaultTitle = "Rezensionen gefunden";
        } else if (state === "error") {
            color = "#dc3545";
            defaultTitle = "Keine Rezensionen / Fehler";
        }

        // White outline so green/red icon stays visible on Koha's green tab background
        $icon.css({
            color: color,
            "-webkit-text-stroke": "1px #fff",
            "paint-order": "stroke fill",
            "text-shadow":
                "-1px -1px 0 #fff, 1px -1px 0 #fff, -1px 1px 0 #fff, 1px 1px 0 #fff"
        });
        $icon.attr("title", title || defaultTitle);
        debugLog("status", state, title || defaultTitle);
    }

    function flattenReviews(data) {
        var result = [];
        var list = (data && data.list) || [];
        var n = 0;
        var skipped = 0;

        debugLog("API raw", {
            total: data && data.total,
            listLength: list.length
        });

        list.forEach(function (medium) {
            var rezensionen = (medium && medium.rezensionen) || [];
            rezensionen.forEach(function (rez) {
                if (!rez || !rez.text || !String(rez.text).trim()) {
                    skipped += 1;
                    debugWarn("skip rezension without text", rez && rez.id);
                    return;
                }
                n += 1;
                var formatted = formatReviewText(rez);
                debugLog("rezension", n, {
                    id: rez.id,
                    autor: rez.autor,
                    quelle: rez.quelle_name_lang || rez.quelle_name,
                    textLength: String(rez.text).length,
                    textNewlines: (String(rez.text).match(/\n/g) || []).length,
                    formattedLength: formatted.length,
                    formattedNewlines: (formatted.match(/\n/g) || []).length,
                    preview: formatted.slice(0, 160)
                });
                result.push({
                    id: rez.id != null ? String(rez.id) : "r" + n,
                    index: n,
                    shortLabel: formatChoiceLabel(rez, n),
                    fullLabel: formatted,
                    text: formatted
                });
            });
        });

        debugLog("flatten done", { usable: result.length, skipped: skipped });
        return result;
    }

    function applyChoice(value) {
        var $ta = get520Field();
        if (!$ta.length) {
            debugWarn("applyChoice: 520$a not found");
            return;
        }

        var next;
        if (value === "__empty__") {
            next = "";
        } else if (value === "__original__") {
            next = original520;
        } else {
            var found = null;
            reviews.forEach(function (r) {
                if (r.id === value) {
                    found = r;
                }
            });
            if (!found) {
                debugWarn("applyChoice: unknown value", value);
                return;
            }
            next = found.text;
        }

        debugLog("applyChoice", {
            value: value,
            length: (next || "").length,
            newlines: ((next || "").match(/\n/g) || []).length,
            preview: (next || "").slice(0, 160)
        });

        $ta.val(next);
        resize520Textarea();
        $ta.trigger("input").trigger("change");
    }

    function addChoice($panel, value, iconClass, shortLabel, fullLabel, checked) {
        var id = PANEL_ID + "-" + value.replace(/[^a-zA-Z0-9_-]/g, "_");
        var $row = $('<label></label>').attr("for", id).css({
            display: "flex",
            "align-items": "center",
            gap: "0.3rem",
            margin: "0 0 0.15rem 0",
            "font-size": "11px",
            "line-height": "1.2",
            cursor: "pointer",
            "white-space": "nowrap",
            overflow: "hidden",
            "max-width": "100%"
        });

        var $radio = $('<input type="radio">')
            .attr({
                id: id,
                name: "biblio-rezensionen-choice",
                value: value,
                title: fullLabel
            })
            .prop("checked", !!checked)
            .css({
                margin: "0",
                "flex-shrink": "0"
            });

        var $icon = $('<i aria-hidden="true"></i>')
            .addClass(iconClass)
            .css({
                width: "12px",
                "text-align": "center",
                "flex-shrink": "0"
            });

        var $text = $('<span></span>')
            .text(shortLabel)
            .attr("title", fullLabel)
            .css({
                overflow: "hidden",
                "text-overflow": "ellipsis",
                "min-width": "0"
            });

        $row.append($radio).append($icon).append($text);
        $panel.append($row);
    }

    function buildChoices() {
        var $controls = get520Controls();
        if (!$controls.length) {
            debugWarn("buildChoices: .subfield_controls not found");
            return;
        }

        debugLog("buildChoices", {
            reviews: reviews.length,
            labels: ["Original"].concat(
                reviews.map(function (r) {
                    return r.shortLabel;
                })
            ).concat(["Leer"])
        });

        $("#" + PANEL_ID).remove();

        $controls.css({
            width: "auto",
            "min-width": "0",
            "max-width": "220px",
            "flex-shrink": "0",
            "align-self": "flex-start",
            "padding-top": "0.25rem"
        });

        var $panel = $('<div id="' + PANEL_ID + '" class="biblio-rezensionen-panel"></div>').css({
            "margin-left": "0.15rem"
        });

        addChoice(
            $panel,
            "__original__",
            "fa fa-file-alt",
            "Original",
            original520 || "Original Eintrag aus 520$a",
            true
        );

        reviews.forEach(function (r) {
            addChoice(
                $panel,
                r.id,
                "fa fa-globe",
                r.shortLabel,
                r.fullLabel,
                false
            );
        });

        addChoice($panel, "__empty__", "fa fa-eraser", "Leer", "Leer", false);

        $panel.on("change", 'input[type="radio"]', function () {
            applyChoice($(this).val());
        });

        $controls.append($panel);
    }

    function fetchRezensionen(isbn) {
        setStatus("loading");
        debugLog("API request", { url: BIBLIO_API_URL, isbn: isbn, mittext: 1 });

        return $.ajax({
            url: BIBLIO_API_URL,
            data: {
                key: BIBLIO_API_KEY,
                isbn: isbn,
                mittext: 1
            },
            dataType: "jsonp",
            jsonp: "callback",
            timeout: 20000
        }).then(
            function (data) {
                debugLog("API response OK", data);
                reviews = flattenReviews(data);
                if (!reviews.length) {
                    setStatus("error", "Keine Rezensionen gefunden");
                    buildChoices();
                    resize520Textarea();
                    return reviews;
                }
                setStatus("ok", reviews.length + " Rezension(en) gefunden");
                buildChoices();
                resize520Textarea();
                return reviews;
            },
            function (jqXHR, textStatus, errorThrown) {
                debugError("API request failed", {
                    textStatus: textStatus,
                    errorThrown: errorThrown,
                    status: jqXHR && jqXHR.status
                });
                reviews = [];
                setStatus("error", "API-Abfrage fehlgeschlagen");
                buildChoices();
                resize520Textarea();
                return $.Deferred().reject().promise();
            }
        );
    }

    function init() {
        debugLog("init start", { path: window.location.pathname, href: window.location.href });

        var $ta = get520Field();
        if (!$ta.length) {
            debugWarn("init abort: 520$a textarea missing");
            return;
        }

        saveOriginal();
        resize520Textarea();
        $ta.off("input.biblio520").on("input.biblio520", resize520Textarea);
        setStatus("loading", "Rezensionen: bereit");

        var allRaw = [];
        getIsbnFields().each(function () {
            allRaw.push($(this).val());
        });
        var isbn = getIsbn();
        debugLog("ISBN from 020$a", {
            fields: allRaw,
            chosen: isbn,
            valid: isValidIsbn(isbn)
        });

        if (!isbn) {
            debugWarn("no ISBN in 020$a");
            setStatus("error", "Keine ISBN in 020$a");
            reviews = [];
            buildChoices();
            resize520Textarea();
            return;
        }
        if (!isValidIsbn(isbn)) {
            debugWarn("invalid ISBN", isbn);
            setStatus("error", "Ungueltige ISBN in 020$a");
            reviews = [];
            buildChoices();
            resize520Textarea();
            return;
        }

        fetchRezensionen(isbn);
    }

    $(function () {
        debugLog("DOM ready, starting biblio.at integration");
        init();
    });
})(jQuery);
