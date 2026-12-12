import { describe, expect, it } from "vitest";
import {
  ANILIST_ITEMS,
  MAL_ITEMS,
  TTL,
  airedLabel,
  animeInfo,
  formatDay,
  parseMalAired,
  seasonLabel,
  findMatch,
  normalizeTitle,
  parseMalPage,
  parseStartDate,
  similarity,
  toAniInfo,
  typeKey,
  upcomingEpisode,
  type AniMedia,
  type PageAnime,
} from "../src/modules/voiranime/animeinfo";
import { DAY, HOUR } from "../src/shared/cache";
import { cleanOrder, readOrder, withDefaults } from "../src/shared/settings";

function media(id: number, romaji: string, more: Partial<AniMedia> & { from?: [number, number, number] } = {}): AniMedia {
  const { from, ...rest } = more;
  return {
    id,
    siteUrl: `https://anilist.co/anime/${id}`,
    title: { romaji },
    startDate: from ? { year: from[0], month: from[1], day: from[2] } : null,
    ...rest,
  };
}

const conan: PageAnime = {
  titles: ["Meitantei Conan", "Case Closed", "名探偵コナン", "Detective Conan"],
  type: "TV",
  start: { year: 1996, month: 1, day: 8 },
};

describe("fiche du site", () => {
  it("date de début", () => {
    expect(parseStartDate("Jan 8, 1996")).toEqual({ year: 1996, month: 1, day: 8 });
    expect(parseStartDate("Sep 26, 2026")).toEqual({ year: 2026, month: 9, day: 26 });
    expect(parseStartDate("Oct 2026")).toEqual({ year: 2026, month: 10, day: null });
    expect(parseStartDate("2024")).toEqual({ year: 2024, month: null, day: null });
    expect(parseStartDate("?")).toBeNull();
  });

  it("titres comparés sans casse ni ponctuation", () => {
    expect(normalizeTitle("Yasei no Last Boss ga Arawareta! 2nd Season")).toBe("yasei no last boss ga arawareta 2nd season");
    expect(normalizeTitle("野生のラスボスが現れた！ 第2期")).toBe(normalizeTitle("野生のラスボスが現れた! 第2期"));
  });

  it("types du site et d'AniList", () => {
    expect(typeKey("TV Short")).toBe("tv");
    expect(typeKey("TV_SHORT")).toBe("tv");
    expect(typeKey("ONA")).toBe(typeKey("ona"));
    expect(typeKey("")).toBeNull();
  });
});

describe("correspondance", () => {
  it("un titre identique : sûre, même si ce n'est pas le titre principal", () => {
    const m = findMatch(conan, [media(1, "Something Else"), media(235, "X", { title: { english: "Case Closed" }, from: [1996, 1, 8] })]);
    expect(m).toMatchObject({ kind: "sure", media: { id: 235 } });
  });

  it("synonymes et titre natif comptent", () => {
    expect(findMatch(conan, [media(235, "X", { synonyms: ["Detective Conan"] })]).kind).toBe("sure");
    expect(findMatch(conan, [media(235, "X", { title: { native: "名探偵コナン" } })]).kind).toBe("sure");
  });

  it("plusieurs titres identiques : départagés par le type, puis l'année", () => {
    const page: PageAnime = { titles: ["Hotaru no Yomeiri"], type: "TV", start: { year: 2026, month: 10, day: 9 } };
    const tv = media(1, "Hotaru no Yomeiri", { format: "TV", from: [2026, 10, 9] });
    const movie = media(2, "Hotaru no Yomeiri", { format: "MOVIE", from: [2026, 3, 1] });
    expect(findMatch(page, [movie, tv])).toMatchObject({ kind: "sure", media: { id: 1 } });
    const tv2025 = media(3, "Hotaru no Yomeiri", { format: "TV", from: [2025, 12, 30] });
    expect(findMatch(page, [tv2025, tv])).toMatchObject({ kind: "sure", media: { id: 1 } });
  });

  it("titre identique mais autre époque : pas sûre (remake)", () => {
    const page: PageAnime = { titles: ["Fruits Basket"], type: "TV", start: { year: 2019, month: 4, day: 6 } };
    const m = findMatch(page, [
      media(120, "Fruits Basket", { format: "TV", from: [2001, 7, 5] }),
      media(105334, "Fruits Basket 1st Season", { format: "TV", from: [2019, 4, 6] }),
    ]);
    expect(m).toMatchObject({ kind: "close", media: { id: 105334 } });
  });

  it("titre proche : proposé ; trop différent : rien", () => {
    const page: PageAnime = { titles: ["Yasei no Last Boss ga Arawareta! Season 2"], type: "ONA", start: { year: 2026, month: 9, day: 26 } };
    const close = media(9, "Yasei no Last Boss ga Arawareta! 2nd Season", { format: "ONA", from: [2026, 9, 26] });
    expect(findMatch(page, [close])).toMatchObject({ kind: "close", media: { id: 9 } });
    expect(findMatch(page, [media(10, "Rilakkuma to Kaoru-san", { from: [2026, 1, 1] })])).toEqual({ kind: "none" });
    expect(findMatch(page, [])).toEqual({ kind: "none" });
  });

  it("résultats en double (deux recherches) : comptés une fois", () => {
    const a = media(235, "Meitantei Conan", { from: [1996, 1, 8] });
    expect(findMatch(conan, [a, { ...a }]).kind).toBe("sure");
  });

  it("ressemblance", () => {
    expect(similarity("abc", "abc")).toBe(1);
    expect(similarity("fruits basket", "fruits basket 1st season")).toBeGreaterThan(0.6);
    expect(similarity("conan", "rilakkuma")).toBeLessThan(0.2);
  });
});

describe("infos AniList", () => {
  it("réduites : rang de la saison, studio principal, prochain épisode en ms, liens", () => {
    const m = media(195571, "Shuiro no Kamen", {
      idMal: 61999,
      title: { romaji: "Shuiro no Kamen", english: "The Vermilion Mask" },
      format: "TV",
      status: "RELEASING",
      episodes: 12,
      from: [2026, 10, 10],
      averageScore: 67,
      popularity: 20606,
      season: "FALL",
      seasonYear: 2026,
      rankings: [
        { rank: 900, type: "RATED", allTime: true },
        { rank: 29, type: "RATED", allTime: false, season: "FALL", year: 2026 },
        { rank: 25, type: "POPULAR", allTime: false, season: "FALL", year: 2026 },
      ],
      studios: { nodes: [{ name: "100studio" }] },
      nextAiringEpisode: { airingAt: 1797669000, episode: 11 },
      externalLinks: [
        { site: "Official Site", url: "https://the-vermilion-mask.com/", type: "INFO", icon: null, color: null, language: "Japanese" },
        { site: "Twitter", url: "https://x.com/vermilion_PR", type: "SOCIAL", icon: "https://s4.anilist.co/file/x.png", color: "#000000", language: "Japanese" },
        { site: "Crunchyroll", url: "https://www.crunchyroll.com/series/GT00384015", type: "STREAMING", icon: "https://s4.anilist.co/file/c.png", color: "#F88B24", language: null },
        { site: "Twitter", url: "https://x.com/vermilion_EN", type: "SOCIAL", icon: "https://s4.anilist.co/file/x.png", color: "#000000", language: "English" },
        { site: "Wikipedia", url: "https://ja.wikipedia.org/x", type: "INFO", icon: null, color: null, language: "Japanese" },
        { site: "Evil", url: "javascript:alert(1)", type: "STREAMING", icon: "https://evil.example/i.png", color: "red", language: null },
      ],
    });
    expect(toAniInfo(m)).toEqual({
      id: 195571,
      idMal: 61999,
      url: "https://anilist.co/anime/195571",
      title: "Shuiro no Kamen",
      format: "TV",
      year: 2026,
      start: { year: 2026, month: 10, day: 10 },
      end: null,
      season: "FALL",
      seasonYear: 2026,
      score: 67,
      rank: { rank: 29, season: "FALL", year: 2026 },
      members: 20606,
      studios: ["100studio"],
      episodes: 12,
      status: "RELEASING",
      next: { at: 1797669000000, episode: 11 },
      links: [
        { site: "Site officiel", url: "https://the-vermilion-mask.com/", icon: null, color: null },
        { site: "X", url: "https://x.com/vermilion_EN", icon: "https://s4.anilist.co/file/x.png", color: "#000000" },
        { site: "Crunchyroll", url: "https://www.crunchyroll.com/series/GT00384015", icon: "https://s4.anilist.co/file/c.png", color: "#F88B24" },
      ],
    });
  });

  it("rang d'un film : celui de l'année, sinon toutes périodes", () => {
    const film = media(1, "Film", {
      format: "MOVIE",
      season: "SUMMER",
      seasonYear: 2018,
      rankings: [
        { rank: 32, type: "RATED", allTime: true, year: null, season: null },
        { rank: 1, type: "RATED", allTime: false, year: 2018, season: null },
      ],
    });
    expect(toAniInfo(film).rank).toEqual({ rank: 1, season: null, year: 2018 });
    expect(toAniInfo({ ...film, rankings: [{ rank: 32, type: "RATED", allTime: true }] }).rank).toEqual({ rank: 32, season: null, year: null });
    expect(toAniInfo({ ...film, rankings: [] }).rank).toBeNull();
  });

  it("prochain épisode : avancé d'une semaine par épisode si l'info est dépassée", () => {
    const next = { at: Date.UTC(2026, 11, 12, 8, 30), episode: 11 };
    expect(upcomingEpisode({ next, episodes: 12 }, next.at - HOUR)).toEqual(next);
    expect(upcomingEpisode({ next, episodes: 12 }, next.at + HOUR)).toEqual({ at: next.at + 7 * DAY, episode: 12 });
    expect(upcomingEpisode({ next, episodes: 12 }, next.at + 8 * DAY)).toBeNull();
    expect(upcomingEpisode({ next, episodes: null }, next.at + 8 * DAY)).toEqual({ at: next.at + 14 * DAY, episode: 13 });
    expect(upcomingEpisode({ next: null, episodes: 12 }, 0)).toBeNull();
  });
});

describe("page MyAnimeList", () => {
  // Extrait reconstitué de la structure d'une page d'anime MAL
  const page = (id: number) => `<html><head>
<link rel="canonical" href="https://myanimelist.net/anime/${id}/Shuiro_no_Kamen" />
</head><body>
<div class="score-label">Score</div><span itemprop="ratingValue" class="score-label score-6">6.82</span><sup>1</sup>
 (scored by <span itemprop="ratingCount" style="display: none">3608</span>3,608 users)
<div class="spaceit_pad">
  <span class="dark_text">Episodes:</span>
  Unknown
  </div>
<div class="spaceit_pad">
  <span class="dark_text">Status:</span>
  Currently Airing
  </div>
<div class="spaceit_pad">
  <span class="dark_text">Aired:</span>
  Oct 10, 2026 to ?
  </div>
  <div class="spaceit_pad">
    <span class="dark_text">Premiered:</span>
          <a href="https://myanimelist.net/anime/season/2026/fall">Fall 2026</a>
          </div>
<div class="spaceit_pad">
  <span class="dark_text">Ranked:</span>
  #6021<sup>2</sup>
    <div class="statistics-info info2"><small><sup>2</sup> based on the top anime page.</small></div>
</div>
<div class="spaceit_pad">
  <span class="dark_text">Popularity:</span>
  #4734
</div>
<div class="spaceit_pad">
  <span class="dark_text">Members:</span>
    31,332
</div></body></html>`;

  it("note, votants, rang, popularité, membres, diffusion", () =>
    expect(parseMalPage(page(61999), 61999)).toEqual({
      score: 6.82,
      scoredBy: 3608,
      rank: 6021,
      popularity: 4734,
      members: 31332,
      season: "Fall 2026",
      aired: "Oct 10, 2026 to ?",
      status: "Currently Airing",
      episodes: null,
    }));

  it("page d'un autre anime : rien", () => expect(parseMalPage(page(1), 61999)).toBeNull());

  it("pas encore noté : chiffres absents", () => {
    const html = page(5).replace("6.82", "N/A").replace("#6021", "N/A");
    expect(parseMalPage(html, 5)).toMatchObject({ score: null, rank: null, popularity: 4734 });
  });
});

describe("saisons et dates", () => {
  it("saison AniList ou MAL, en français", () => {
    expect(seasonLabel("FALL", 2026)).toBe("Automne 2026");
    expect(seasonLabel("Spring 2025")).toBe("Printemps 2025");
    expect(seasonLabel("WINTER")).toBe("Hiver");
    expect(seasonLabel(null)).toBeNull();
    expect(seasonLabel("Unknown")).toBeNull();
  });

  it("dates : jour, mois, année selon ce qu'on sait", () => {
    expect(formatDay({ year: 2026, month: 10, day: 10 })).toBe("10 oct. 2026");
    expect(formatDay({ year: 2026, month: 10, day: null })).toBe("oct. 2026");
    expect(formatDay({ year: 2026, month: null, day: null })).toBe("2026");
  });

  it("période de diffusion", () => {
    const start = { year: 2026, month: 10, day: 10 };
    expect(airedLabel(start, null, true)).toBe("depuis le 10 oct. 2026");
    expect(airedLabel(start, { year: 2026, month: 12, day: 26 }, false)).toBe("10 oct. 2026 – 26 déc. 2026");
    expect(airedLabel(start, start, false)).toBe("10 oct. 2026");
    expect(airedLabel(null, null, true)).toBeNull();
  });

  it("dates de diffusion MAL", () => {
    expect(parseMalAired("Oct 10, 2026 to ?")).toEqual({ start: { year: 2026, month: 10, day: 10 }, end: null });
    expect(parseMalAired("Apr 6, 2019 to Sep 21, 2019").end).toEqual({ year: 2019, month: 9, day: 21 });
    expect(parseMalAired("Aug 25, 2017")).toEqual({ start: { year: 2017, month: 8, day: 25 }, end: null });
  });
});

describe("réglage « order »", () => {
  const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
  it("lu : identifiant et coché", () =>
    expect(readOrder(["b", "-a", "c"])).toEqual([
      { id: "b", on: true },
      { id: "a", on: false },
      { id: "c", on: true },
    ]));

  it("nettoyé : inconnus et doublons retirés, absents ajoutés à leur place par défaut", () => {
    expect(cleanOrder(items, ["c", "x", "c", "-a"], ["a", "b", "-c"])).toEqual(["c", "-a", "b"]);
    expect(cleanOrder(items, ["b"], ["a", "b", "-c"])).toEqual(["a", "b", "-c"]);
    expect(cleanOrder(items, "nimporte", ["a", "-b", "c"])).toEqual(["a", "-b", "c"]);
  });

  it("défauts des lignes : tous les éléments, une fois", () => {
    const s = withDefaults({});
    const values = s.modules.voiranime!.features.animeinfo!.values;
    expect(readOrder(values.malItems).map((e) => e.id).sort()).toEqual(MAL_ITEMS.map((i) => i.id).sort());
    expect(readOrder(values.alItems).map((e) => e.id).sort()).toEqual(ANILIST_ITEMS.map((i) => i.id).sort());
  });
});

describe("réglages", () => {
  it("chaque durée proposée est connue", () => {
    for (const o of animeInfo.options ?? [])
      if (o.id.startsWith("ttl") && o.type === "choice") for (const c of o.choices) expect(TTL[c.value]).toBeTypeOf("number");
  });

  it("les conditions visent le réglage des sources et ses valeurs", () => {
    const source = animeInfo.options?.find((o) => o.id === "source");
    const values = source?.type === "choice" ? source.choices.map((c) => c.value) : [];
    for (const o of animeInfo.options ?? [])
      if (o.requires) {
        expect(o.requires.option).toBe("source");
        for (const v of o.requires.values) expect(values).toContain(v);
      }
  });
});
