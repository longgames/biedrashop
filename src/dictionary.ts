// Wbudowany słownik produktów: nazwa, kategoria i inne nazwy (odpowiedniki, potoczne, literówki).
// Uzgodniony z użytkownikiem 10.12 (tabela https://claude.ai/artifact/LwUXiVLbMjRFRr9Z5vhssB).
// Zapis: kategoria → „Nazwa=inna nazwa=inna; Następny produkt; …”. Pierwsza nazwa jest główna –
// z nią powstaje nowy produkt („kartofle” → „Ziemniaki”).
import { matchAt, nearWord, sameWordsAnyOrder, words } from './model';

const RAW: Record<string, string> = {
  warzywa: `
    Ziemniaki=kartofle=ziemniak=ziemniaczki; Młode ziemniaki=ziemniaki młode; Buraki=burak=buraczki; Marchewka=marchew;
    Pietruszka=korzeń pietruszki; Natka pietruszki=natka; Seler=seler korzeniowy; Seler naciowy; Por=pory;
    Cebula=cebulka; Cebula czerwona; Czosnek; Pomidory=pomidor; Pomidorki=pomidorki koktajlowe=pomidory koktajlowe=cherry;
    Papryka=papryka czerwona=papryka żółta; Ogórek=ogórki=ogórki zielone=ogórek zielony; Ogórki gruntowe;
    Sałata=sałata masłowa; Sałata lodowa; Rukola; Roszponka; Szpinak=szpinak świeży=baby szpinak; Kapusta=kapusta biała;
    Kapusta pekinska=kapusta pekińska=pekinka; Kapusta czerwona; Kalafior; Brokuł=brokuły=brokul; Cukinia=cukinie;
    Bakłażan; Dynia; Kalarepa; Rzodkiewka=rzodkiewki; Szczypiorek=szczypior; Koperek=koper; Fasolka szparagowa;
    Szparagi; Pieczarki; Grzyby; Awokado; Imbir; Bataty=batat; Botwinka; Młoda kapusta; Banany=banan; Jabłka=jabłko;
    Gruszki=gruszka; Pomarańcze=pomarańcza; Mandarynki=mandarynka; Cytryny=cytryna; Limonki=limonka; Grejpfrut;
    Kiwi; Winogrona; Truskawki; Maliny; Borówki=jagody; Śliwki; Brzoskwinie; Nektarynki; Arbuz; Melon; Mango;
    Ananas świeży; Czereśnie; Wiśnie; Rabarbar`,
  przyprawy: `
    lubczyk; oregano; bazylia; majeranek; Sól=sól kuchenna; Sól morska; Pieprz=pieprz czarny; Papryka słodka=papryka w proszku;
    Papryka ostra; Cynamon; Liść laurowy=liście laurowe; Ziele angielskie; Curry; Kurkuma; Kminek; Gałka muszkatołowa;
    Tymianek; Rozmaryn; Zioła prowansalskie; Czosnek granulowany; Vegeta=przyprawa do zup; Kostki rosołowe=kostka rosołowa=bulion;
    Przyprawa do kurczaka; Przyprawa do mięsa; Koperek suszony; Goździki; Chili`,
  pieczywo: `
    Chleb=chlebek; Chleb żytni; Chleb razowy; Bułki=bułka=bułeczki; Bułka tarta; Bagietka; Rogale=rogal=rogaliki; Grahamki;
    Chleb tostowy=tostowy; Tortilla=tortille=wrapy; Bułki do hamburgerów; Bułki do hot dogów; Pumpernikiel; Chałka;
    Pączki=pączek; Drożdżówki=drożdżówka; Pieczywo chrupkie`,
  nabial: `
    Ser żółty w kostce; ser żółty plastry=ser w plastrach=ser żółty w plastrach; Ser żółty; Ser pleśniowy=camembert=brie=lazur;
    Ser topiony; Serki do smarowania=serek do smarowania=almette=philadelphia; Twaróg=ser biały=twarożek;
    Serek w kubełku; Serek wiejski; Serek homogenizowany; Mozzarella; Parmezan; ser feta=feta; Halloumi; Ricotta; Mascarpone;
    Masło; Margaryna; Drożdże; Mleko świeże=mleko; Mleko UHT; Śmietana=śmietanka; Śmietanka do ubijania=śmietanka 30;
    Jogurt=jogurty; Jogurt naturalny; Jogurt grecki; Kefir; Maślanka; Skyr; Serek danio=danio; Jajka=jaja=jajko`,
  mieso: `
    mielone=mięso mielone=mielone wieprzowe; karkówka; schab; kurczak pierś=pierś z kurczaka=filet z kurczaka=piersi z kurczaka;
    porcje rosołowe=rosołowe; szynka=szynka wieprzowa; Kurczak=cały kurczak; Udka=udka z kurczaka=podudzia; Skrzydełka;
    Boczek; Żeberka; Łopatka; Wołowina; Polędwica; Polędwiczka wieprzowa; Indyk=pierś z indyka; Wątróbka;
    Kiełbasa=kiełbasa wiejska; Kabanosy; Pasztet; Kaszanka; Salceson; Golonka; Baleron; Szynka gotowana; Smalec;
    Pasztetowa; Mięso na gulasz=gulasz; Tatar`,
  wedlinyb: `
    Kiełbasa ogniskowa=ogniskowa; wędlina; Żywiecka=kiełbasa żywiecka; Parówki=parówka; Krakowska=kiełbasa krakowska;
    Szynka konserwowa; Salami; Mortadela; Kiełbaski śląskie=śląska=kiełbasa śląska; Parówki cielęce; Frankfurterki`,
  mrozonki: `
    Szpinak mrożony; Mix warzyw=mieszanka warzyw=warzywa mrożone; Brokuł mrożony; fasolka mrozona=fasolka mrożona; pierogi;
    pizza=pizza mrożona; Paluszki rybne; Frytki; Lody; Truskawki mrożone; Owoce mrożone; Kopytka; Kluski śląskie;
    Warzywa na patelnię; Zapiekanki; Krokiety; Naleśniki; Ryba mrożona=mintaj=dorsz; Krewetki`,
  makaron: `
    Ryż; Ryż basmati; Ryż jaśminowy; Ryż brązowy; Spaghetti; Rurki=penne; Świderki; Kokardki;
    makaron rosołowy=nitki=makaron nitki; Wstążki=tagliatelle; Lasagne; Makaron; Makaron ryżowy; Kasza jęczmienna;
    Pęczak; Gryczana=kasza gryczana; Kasza manna=manna; Kasza jaglana; Kuskus; Bulgur; Komosa ryżowa=quinoa`,
  maka: `
    Mąka pszenna=mąka; Mąka żytnia; Mąka orkiszowa; Mąka kukurydziana; Mąka ziemniaczana=skrobia; cukier; Cukier puder;
    Cukier trzcinowy; Cukier wanilinowy; Proszek do pieczenia; Soda oczyszczona`,
  platki: `
    Musli=muesli; Crunchy; Płatki kukurydziane=corn flakes; Płatki owsiane=owsianka=płatki górskie; Otręby; Granola;
    Płatki jaglane; Siemię lniane; Nasiona chia=chia`,
  sloiki: `
    chrzan; Majonez; Keczup=ketchup; Musztarda; Pesto; Pomidory suszone; Olej rzepakowy=olej; Olej z pestek win.=olej z pestek winogron;
    Oliwa z oliwek=oliwa; Passata; Pomidory krojone=pomidory w puszce; Kukurydza=kukurydza konserwowa; Ananas=ananas w puszce;
    Fasola biała; Fasola czerwona; Tuńczyk; groszek=groszek konserwowy; Szprotki; Sardynki; Śledzie=śledź; Ogórki kiszone;
    Ogórki konserwowe; Koncentrat pomidorowy=koncentrat; Sos sojowy; Ocet; Dżem; Miód; Nutella=krem czekoladowy;
    Masło orzechowe; Mleko owsiane=napój owsiany; Mleko kokosowe; Ciecierzyca; Oliwki; Kapary; Sos do spaghetti; Kapusta kiszona`,
  kawa: `
    Kawa=kawa mielona; Kawa ziarnista; Kawa rozpuszczalna; Herbata czarna=herbata; Earl grey; Owocowa=herbata owocowa;
    Herbata zielona; Mięta=herbata miętowa; Rumianek; Melisa; filtry do kawy=filtry; kakao; Kapsułki do kawy`,
  slodycze: `
    Chipsy; Pringles; Ciastka duże; Ciastka małe; Ciastka; Czekolada; Wafle=wafelki; Paluszki; Orzeszki=orzeszki ziemne; Żelki;
    Batony=baton; Krakersy; Popcorn; Herbatniki; Biszkopty; Cukierki; Wafle ryżowe; Rodzynki; Orzechy włoskie; Migdały;
    Budyń; Kisiel; Galaretka`,
  napoje: `
    Piwo; Spirytus; Sok pomarańczowy; Sok jabłkowy; Sok=soki; Woda=woda mineralna=woda niegazowana; Woda gazowana;
    Cola=coca cola; Wino; Wódka; Nektar; Syrop; Lemoniada`,
  chemia: `
    Papier toaletowy=papier; Ręczniki=ręczniki papierowe; Kwiatki do kibla=kostka do wc; Tabletki zmywarka=tabletki do zmywarki;
    chusteczki 100; chusteczki 10x10=chusteczki higieniczne; Płyn do naczyń; Proszek do prania; Płyn do płukania;
    Kapsułki do prania; Worki na śmieci=worki; Gąbki=gąbka; Folia aluminiowa; Folia spożywcza; Papier do pieczenia; Mydło;
    Pasta do zębów; Szampon; Żel pod prysznic; Dezodorant; Płyn do wc; Mleczko do czyszczenia; Płyn do szyb;
    Sól do zmywarki; Nabłyszczacz; Ściereczki; Patyczki higieniczne; Waciki`,
};

export interface DictEntry {
  name: string;
  cat: string;
  /** wszystkie nazwy (główna + inne) */
  names: string[];
  /** słowa każdej nazwy */
  w: string[][];
}

let cache: DictEntry[] | null = null;

export function dictionary(): DictEntry[] {
  if (cache) return cache;
  cache = [];
  for (const [cat, raw] of Object.entries(RAW))
    for (const part of raw.split(';')) {
      const names = part
        .split('=')
        .map((s) => s.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      if (names.length) cache.push({ name: names[0], cat, names, w: names.map(words) });
    }
  return cache;
}

/**
 * Wpis słownika dla całej nazwy: dokładnie (z odmianą), potem w innej kolejności słów,
 * na końcu z jedną literówką w słowie („pomidr”, „mlekko”).
 */
export function dictLookup(name: string): DictEntry | undefined {
  const w = words(name);
  if (!w.length) return undefined;
  const all = dictionary();
  const ordered = (x: string[]) => x.length === w.length && matchAt(x, w, 0) === w.length;
  return (
    all.find((e) => e.w.some(ordered)) ??
    all.find((e) => e.w.some((x) => sameWordsAnyOrder(x, w))) ??
    all.find((e) => e.w.some((x) => x.length === w.length && x.every((xw, i) => nearWord(xw, w[i]))))
  );
}

/**
 * Najdłuższy wpis słownika zawarty w nazwie („pomidory koktajlowe z gałązką” → Pomidory);
 * przy remisie ten, który stoi wcześniej (w polskiej nazwie rzeczownik jest zwykle pierwszy).
 */
export function dictContained(name: string): DictEntry | undefined {
  const w = words(name);
  let best: { e: DictEntry; len: number; at: number } | undefined;
  for (const e of dictionary())
    for (const x of e.w)
      for (let i = 0; i + x.length <= w.length; i++)
        if (matchAt(x, w, i) && (!best || x.length > best.len || (x.length === best.len && i < best.at)))
          best = { e, len: x.length, at: i };
  return best?.e;
}
