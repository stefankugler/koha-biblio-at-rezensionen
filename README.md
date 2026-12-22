# koha-biblio-at-rezensionen

Koha-Integration für [biblio.at Rezensionen Online](https://www.biblio.at/literatur/rezensionen/api.html):
Im MARC-Editor (`addbiblio.pl`) wird die ISBN aus `020$a` an die API geschickt.
Gefundene Rezensionen können bei `520$a` für eine Übernahme ausgewählt werden.

Repository: https://github.com/stefankugler/koha-biblio-at-rezensionen

## Dateien

| Datei | Zweck |
|-------|--------|
| [`koha-biblio-at-rezensionen.js`](koha-biblio-at-rezensionen.js) | Lesbare Quelle |
| [`koha-biblio-at-rezensionen.min.js`](koha-biblio-at-rezensionen.min.js) | Komprimierte Fassung für Koha (Variablen bleiben lesbar) |

## Installation

1. API-Key in `BIBLIO_API_KEY` eintragen (Platzhalter: `MyAPIKey`).
2. Inhalt von `koha-biblio-at-rezensionen.js` **oder** `koha-biblio-at-rezensionen.min.js` in Koha unter
   **Administration → System preferences → IntranetUserJS** einfügen.
3. MARC-Editor neu laden. Die Auswahl erscheint bei `520$a`, ein Buch-Icon am Tab 5 zeigt den Status.

Voraussetzung: jQuery (Koha) und Font Awesome.

## API-Key

**Der API-Key ist für alle Intranet-Benutzer auslesbar.**
`IntranetUserJS` wird im Browser jedes Staff-Kontos ausgeführt; der Key steht im
Seitenquelltext bzw. in den geladenen Skripten und in den API-Aufrufen.

Der API-Aufruf könnte über ein Server-Skript als Proxy laufen, das den API-Key
für das Bibliothekspersonal verbirgt. Für den Einsatz in Kleinbibliotheken wird davon
abgesehen: die einfache Nutzung des Plugins soll überwiegen.

Key anfordern: siehe Nutzungsbedingungen der API.

## API

- Hinweis zur API: https://www.biblio.at/literatur/rezensionen/api.html
- API-Dokumentation und Nutzungsbedingungen: https://www.biblio.at/medien/pdf/api-rezensionen-online.pdf

Das Skript nutzt JSONP (`callback`) und bei ISBN-Suche `mittext=1`.
Die Rezensionstexte stehen unter Creative Commons BY-NC-SA 2.0.

## Lizenz

Dieses Projekt steht unter der **GNU General Public License v3.0** (oder später).
Siehe [`LICENSE`](LICENSE).
