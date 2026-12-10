# Zakupownik (biedrashop)

Otwórz: https://longgames.github.io/biedrashop/

Wspólna lista zakupów rodziny. Dopisujesz, czego brakuje, a aplikacja przypisuje produkty do sklepów.
Lista do sklepu układa się w kolejności alejek, możesz ją wydrukować albo odhaczać w sklepie.

## Wspólna lista rodziny

Lista jest zapisywana w bazie Firebase Realtime Database (`zakupownik-1807a`, region europe-west1).
Każda lista ma własny, długi i losowy link (`…#lista=…`). Kto ma link, widzi i zmienia tę listę.
Link wyślesz domownikom w zakładce **Planer → Rodzina → Udostępnij link**.
Bez internetu zmiany czekają w telefonie i wysyłają się po powrocie sieci.

Reguły bazy są w pliku `database.rules.json`. Wklej je w konsoli Firebase:
Realtime Database → Reguły → Opublikuj.

## Aplikacja na telefon

- **Android:** otwórz stronę w Chrome i stuknij „Zainstaluj” na banerze (albo ⋮ → Zainstaluj aplikację).
- **iPhone:** otwórz stronę w Safari, stuknij Udostępnij, a potem „Do ekranu początkowego”.
- **Komputer:** w Chrome lub Edge kliknij ikonę instalacji w pasku adresu.

Aplikacja działa offline. Gdy pojawi się „Dostępna nowa wersja”, stuknij „Odśwież”: lista zostanie zachowana.

## Struktura

- `index.html` – aplikacja (zbudowana wersja)
- `js/firebase.js` – połączenie z bazą (REST i strumień zdarzeń, bez biblioteki Firebase)
- `database.rules.json` – reguły bazy
- `manifest.webmanifest`, `sw.js`, `icons/` – PWA
- `tools/` – skrypty: wersja service workera, ikony, dostosowanie `index.html`
- `.github/workflows/pages.yml` – publikacja na GitHub Pages
