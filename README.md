# Zakupownik

Wspólna lista zakupów rodziny – aplikacja na telefon i komputer (PWA, działa też bez internetu).

- **Dodaj** (ekran startowy) – szybkie dopisywanie: „jajka”, „jajka 10”, „2 kg ziemniaki”, kilka naraz po przecinku.
  Aplikacja sama zgaduje sklep (plan sklepu, kategoria, historia; domyślnie Biedronka) i podpowiada ilość z historii.
- **Kup** – wydruk listy dla sklepu (w kolejności alejek), zakupy z telefonem (odhaczanie, całe alejki naraz),
  uwagi po zakupach („nie było herbaty i jajek, a makaron tylko 2” → propozycja do zatwierdzenia).
  Kupione w jednym sklepie znika z list pozostałych.
- **Planer** – plan sklepu (alejki/grupy i kolejność produktów), produkty, sklepy i kategorie, import listy z Excela,
  wspólna lista rodziny (link).

```bash
npm install
npm test
npm run build
```
