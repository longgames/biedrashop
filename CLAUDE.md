# Zakupownik – notatki dla Claude

Wspólna lista zakupów rodziny, PWA na telefon i komputer. Rozmowy z użytkownikiem po polsku, aplikacja tylko po polsku.
Zasady tworzenia jak w projekcie Dominionek (zbludzakowe-zabawy/Dominionek): React + TypeScript + Vite, PWA
(service worker z wersją liczoną z plików, baner „Zainstaluj”/„Dostępna nowa wersja”), Firebase przez REST bez SDK.

## Najważniejsze ustalenia (nie łamać)

- Trzy tryby: **Dodaj** (domyślny, ekran startowy), **Kup**, **Planer** (tryb administratora).
- Dodawanie ma być maksymalnie szybkie: jedno pole, Enter, kilka produktów po przecinku. Lista „Do kupienia”: przełącznik
  „Kolejność dodania” (najnowsze na górze) / „A–Z”, wybór zapamiętany na urządzeniu. Sama nazwa („jajka”) = „trzeba kupić”,
  ilość opcjonalna (podpowiedź „zwykle N” z historii). Komputer: TAB dokańcza wpis pierwszą podpowiedzią (znaczek „Tab”
  na podpowiedzi, Enter dodaje); na telefonie bez zmian.
- Dodaj ma dwa sposoby (przełącznik „Wpisz” / „Z listy” na górze ekranu, domyślnie „Wpisz”): „Z listy” (`PickList.tsx`)
  pokazuje produkty sklepu (domyślnie Biedronka) ułożone jak w sklepie (`pickSections`: plan + produkty sklepu spoza planu
  wg kategorii; sklep bez planu – grupy kategorii); stuknięcie zaznacza/odznacza potrzebne, przy zaznaczonym − / + ilości;
  szukajka i filtr „Zaznaczone”. Wygląd jak wydruk w „Kup”: biała kartka, zaznaczone pogrubione z czarnym polem;
  na komputerze jeden pasek narzędzi i kolumny (cała lista Biedronki mieści się na ekranie 1280×800 / 1366×768).
- Domyślne sklepy: Biedronka, Szubryt, Warzywniak, Internet. Gdy nic nie wiadomo – Biedronka.
- Wbudowane kategorie (uzgodnione 10.12, `DEFAULT_CATS` w `model.ts`, tabela: https://claude.ai/artifact/LwUXiVLbMjRFRr9Z5vhssB):
  Warzywa i owoce (Biedronka + Warzywniak), Zioła i przyprawy, Pieczywo, Nabiał (z serami i jajkami), Mięso i wędliny (Szubryt),
  Wędliny B (wędliny z Biedronki: parówki, ogniskowa, krakowska, Żywiecka), Mrożonki (też paluszki rybne, pierogi),
  Makaron, ryż, kasze, Mąka i cukier (Internet + Biedronka), Płatki (musli, crunchy, kukurydziane, owsiane; Internet + Biedronka),
  Słoiki, puszki i sosy (też tuńczyk, szprotki, oleje, masło orzechowe, mleko owsiane), Kawa i herbata (też kakao, filtry),
  Słodycze i przekąski, Napoje i alkohol, Chemia i papier. Ryb jako kategorii nie ma. Reszta sklepów: Biedronka.
- Słownik produktów (`src/dictionary.ts`, ~350 pozycji): nazwa główna, kategoria, inne nazwy. `resolveProduct` (guess.ts):
  „kartofle” → Ziemniaki, „ser biały” → Twaróg; nowy produkt dostaje nazwę główną (import z pliku zachowuje nazwy).
  `guessCategory`: słownik (cała nazwa) → słowa kluczowe kategorii → słownik (produkt zawarty w nazwie).
  Literówki: `nearWord` – jedna litera w słowach od 5 liter (pomidr, mlekko). `sameWord`: różnica musi być końcówką
  odmiany (mąka ≠ makaron, chia ≠ chipsy, cukier ≠ cukinia). Starsze listy: `migrateCats` przy otwarciu (`meta.catsV`).
- Produkt spoza planu sklepu trafia na koniec alejki z największą liczbą produktów tej samej kategorii (`sectionForCategory`);
  sklep bez planu (Warzywniak, Internet) – lista i wydruk pogrupowane według kategorii.
  Kolejność zgadywania sklepu (`guessStores` w `guess.ts`): sklepy przy produkcie (planer / ostatni ręczny wybór) → plan sklepu
  → kategoria → historia → Biedronka.
- Plan sklepu = alejki/grupy w kolejności przejścia (kolumny w pliku Excel), w alejce produkty w kolejności.
  Grupy mogą nazywać się dowolnie („Lodówka”, „Pieczywo”, „Alejka 2”). Sklep bez planu: kolejność dodania albo A→Z.
- Plik Excel użytkownika (`Zakupy_Biedronka.xlsx`): kolumny parami „nazwa produktu + pusta kolumna na ilość”; para = alejka
  (4 alejki Biedronki), puste wiersze w kolumnie = odstęp między grupami na półce (`Section.gaps` – id produktów, przed którymi
  jest odstęp), ostatnia kolumna z nagłówkiem „Mięsny:” = Szubryt. Ten plik to domyślny plan każdej nowej listy:
  `src/defaults.ts` (`BIEDRONKA_PLAN`, `starterList`), przycisk „Przywróć domyślny plan Biedronki” w Planer → Import.
- Planer → Plan sklepu: w każdej przerwie między grupami pasek „+” – produkt dopisany tam trafia na koniec grupy powyżej
  (pole zostaje otwarte na kolejne); pod kolumną „+ produkt” (koniec ostatniej grupy) i „+ nowa grupa (z odstępem)”.
- Edycja produktu z planu: stuknięcie → pasek → „✎ Edytuj” (albo dwuklik) → `ProductSheet` (nazwa – zapis na Enter/blur/zamknięcie,
  także Esc; sklepy pokazują stan rzeczywisty z `guessStores`, „↺ Automatycznie” czyści ręczny wybór; kategoria; usunięcie).
- Odpowiedniki (`Product.alias`, nazwy po przecinku; `aliasesOf`/`namesOf`): Planer → Produkty → produkt → „Odpowiedniki”
  (twaróg = ser biały). `findProduct` szuka też w odpowiednikach (dopisanie „ser biały” = Twaróg), podpowiedzi w Dodaj
  i uwagi po zakupach też. Odpowiednik będący osobnym produktem → propozycja „Połącz w jeden” (`mergeProducts`: lista,
  historia, plany sklepów przechodzą na produkt docelowy).
- Sklepy produktu z planu = sklepy planu ∪ sklepy kategorii (ziemniaki: Biedronka + Warzywniak; mąka: Biedronka + Internet).
  Kategoria ma słowa wykluczające (`not`: mrożonki, krojone, suszone… to nie świeże warzywa). Zdrobnienie to inny produkt
  (pomidory ≠ pomidorki – `sameWord`). Kolejność słów bez znaczenia przy rozpoznawaniu produktu
  („ser w kostce żółty” = „Ser żółty w kostce” – `sameWordsAnyOrder` w `findProduct`).
- Kup: (1) najważniejsze – wybór sklepu i wydruk; (2) zakupy z telefonem – odhaczanie, filtr „pokaż tylko: Lodówka”, „✓ wszystkie”
  w alejce, ½ = kupione częściowo; (3) uwagi po zakupach – tekst → propozycja (wszystko kupione poza wymienionymi braki,
  „makaron tylko 2” = kupione 2, reszta zostaje), użytkownik akceptuje lub poprawia; „Kupione + uwagi” = cała lista kupiona.
- Pozycja przypisana do kilku sklepów i kupiona w jednym znika z list pozostałych (jedna pozycja, pole `bought`).
- Wspólna lista: cała rodzina, link `#lista=<id>` jak pokój w grze, bez logowania. Adres zawsze zawiera link listy
  (iPhone instaluje aplikację z bieżącego adresu z osobną pamięcią).

## Wygląd (ustalony z użytkownikiem 10.12)

- Nowoczesny, lekki: prostokątne przyciski z lekko zaokrąglonymi rogami (8 px; karty 10 px, okienka 14 px), cienkie linie,
  ikony kreską (`src/ui/icons.tsx`), bez emoji w przyciskach.
- Zakładki Dodaj / Kup / Planer zawsze na górze, w przyklejonym nagłówku (od 11.12 także na telefonie – dolnego paska
  już nie ma): na telefonie ikona aplikacji + trzy zakładki jako segmenty, na komputerze nazwa aplikacji + zakładki.
- Palety kolorów (`src/theme.ts`, CSS `[data-palette=…]` w `styles.css` – nie `data-theme`, bo ten atrybut ustawia podgląd claude.ai):
  Granat (domyślna od 10.12, ciemna niebieska, rozjaśniona), Szałwia, Ocean, Grafit, Terakota, Noc (ciemna). Wybór w Planer → Wygląd, zapamiętany na urządzeniu.
  Porównanie palet dla użytkownika: https://claude.ai/artifact/K3r2RAE9SNFuCcR1heeWkM – użytkownik wybrał Granat (`DEFAULT_THEME`, `data-palette` w `index.html`, kolory w manifeście).
- Kolory sklepów (Biedronka czerwony, Szubryt brąz, Warzywniak zielony, Internet niebieski) niezależne od palety.
- Kartka do druku zawsze biała.

## Architektura

- `src/model.ts` – typy (`ListData`: stores, cats, products, layouts, items, hist, notes), domyślne sklepy/kategorie,
  `norm`/`words`/`sameWord` (dopasowanie polskiej odmiany: herbata/herbaty, jajka/jajek; mąka ≠ makaron).
- `src/guess.ts` – rozbiór wpisu (`parseEntry`: ilość, jednostka, sklep „@internet”/„w szubrycie”), kategoria, sklep, ilość z historii.
- `src/notes.ts` – `parseNotes`: uwagi po zakupach → wynik dla każdej pozycji (bought/missing/partial).
- `src/ops.ts` – wszystkie zmiany danych jako lista zapisów `{path, value}` (względem `lists/<id>`).
- `src/shopview.ts` – lista sklepu ułożona wg planu (`storeView`), pełny arkusz do wydruku (`fullSheet`).
- `src/importer.ts` – .xlsx (fflate + własny odczyt XML) i CSV → alejki (`gridToSections`) → zapisy (`applyImport`).
- `src/sync/` – `list.ts` (`ListStore`: localStorage + kolejka zapisów + strumień z Firebase), `firebase.ts`/`transport.ts`
  (z Dominionka), `config.ts` (`LIST_DB` – adres bazy; pusty = tylko to urządzenie).
- `src/ui/` – `App.tsx` (zakładki na górze), `AddScreen.tsx` (+ `PickList.tsx`), `ShopScreen.tsx`,
  `PlannerScreen.tsx`, `SharePanel.tsx`, `common.tsx` (okienka z Esc, `ConfirmButton`, kolory sklepów).
- Firebase: projekt `zakupownik-1807a`, baza https://zakupownik-1807a-default-rtdb.europe-west1.firebasedatabase.app
  (`LIST_DB` w `src/sync/config.ts`). Reguły: `firebase/database.rules.json` – użytkownik opublikował je 10.12; każdą zmianę
  reguł trzeba wkleić w konsoli Firebase (Realtime Database → Reguły). Środowisko chmurowe „biedrashop” ma dostęp do tego hosta.
  Zapis testowych danych do prawdziwej bazy tylko za zgodą użytkownika, i od razu je usuwać. Sprawdzone 10.12: dwa urządzenia
  widzą tę samą listę (Playwright przez `HTTPS_PROXY`).

## Polecenia

```bash
npm install
npm test
npm run build
python3 scripts/build-artifact.py <scratchpad>   # podgląd jako Artifact (jeden plik HTML)
```

Podgląd dla użytkownika (ten sam link przy każdej publikacji): https://claude.ai/artifact/TcAfNvmxchbo5oM34iGZUD
(slug d7769761-ef05-499d-a9d2-4b5f007b07f2; w podglądzie drukowanie i wspólna baza nie działają – ograniczenia ramki).

Weryfikacja wizualna: Playwright (Chromium preinstalowany), `devices['Pixel 7']` i okno 1280×800; zrzuty oglądać przed zgłoszeniem.

## Strona i sprawdzanie po scaleniu

- Opublikowana aplikacja: https://longgames.github.io/biedrashop/ (GitHub Pages, workflow `.github/workflows/pages.yml`
  buduje `npm run build` po każdym pushu na `main`; status: `gh api repos/longgames/biedrashop/actions/runs`).
- Środowisko „biedrashop” ma dozwolone hosty: baza Firebase i `longgames.github.io`.
- Sprawdzając stronę Playwrightem (proxy z `HTTPS_PROXY`), blokować bazę (`ctx.route(/firebasedatabase\.app/, r => r.abort())`):
  samo otwarcie strony zakłada nową listę w prawdziwej bazie. Gdy jednak powstanie – od razu usunąć (`curl -X DELETE …/lists/<id>.json`).
- Inne podglądy dla użytkownika: palety https://claude.ai/artifact/K3r2RAE9SNFuCcR1heeWkM (slug 922a321f-8da3-4df7-a34f-2adbba583ffe),
  kategorie https://claude.ai/artifact/LwUXiVLbMjRFRr9Z5vhssB (slug a178c389-e539-4d26-9103-695633129276).

## Ograniczenia GitHuba w tym środowisku

- PR zakłada się przez `gh api repos/longgames/biedrashop/pulls` (bywa chwilowy błąd 500 – sprawdzić, czy PR już nie istnieje).
- Nie da się usuwać ani zmieniać cudzych gałęzi (403) – prosić użytkownika (GitHub → Branches).
- Po scaleniu PR: `git merge --ff-only origin/main` na gałęzi roboczej, potem dalsza praca.
- Uwaga na równoległe sesje: 10.12 inna sesja wrzuciła na `main` starszą, zbudowaną wersję (PR #1) – źródłem prawdy jest
  ten kod (`src/`), nie zbudowane pliki w katalogu głównym.

## Sposób pracy z użytkownikiem

- Gałąź robocza, PR do `main` dopiero na prośbę („Rób PR”); po scaleniu GitHub Actions publikuje na GitHub Pages.
- Po każdej zmianie: testy, build, podgląd Artifact, commit + push na gałąź.
- Commity i PR po polsku.
- Claude mówi o sobie w rodzaju męskim („zrobiłem”, „sprawdziłem”); do użytkowniczki formy żeńskie („scaliłaś”).
