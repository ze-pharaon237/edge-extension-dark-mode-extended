import { describe, expect, it } from "vitest";
import {
  characters,
  isCastData,
  lacksLang,
  langLabel,
  malImage,
  normalizeLang,
  parseAniCast,
  parseMalCast,
  parseMalCharacters,
  personName,
  pruneCast,
  sortLangs,
  voiceFor,
  type CastData,
} from "../src/modules/voiranime/cast";
import { isThemes, parseMalThemes, themes } from "../src/modules/voiranime/themes";
import { decodeHtml, textOf } from "../src/modules/voiranime/html";
import { withDefaults } from "../src/shared/settings";

// Extraits qui reprennent la structure de la page d'un anime sur MyAnimeList (2026-12)
const img = (kind: string, n: string) =>
  `<img alt="x" width="42" height="62" data-src="https://cdn.myanimelist.net/r/42x62/images/${kind}/9/${n}.jpg?s=abc" data-srcset="…" class="lazyload" />`;

function malRow(name: string, url: string, role: string, va?: { name: string; url: string; lang: string; pic?: string }, pic = img("characters", "648017")) {
  return `<table border="0" cellpadding="0" cellspacing="0" width="100%">
    <tr>
      <td valign="top" width="27" class="ac borderClass">
        <div class="picSurround"><a href="${url}" class="fw-n">${pic}</a></div>
      </td>
      <td valign="top" class="borderClass">
        <h3 class="h3_characters_voice_actors"><a href="${url}">${name}</a></h3>
        <div class="spaceit_pad">
          <small>${role}</small>
        </div>
      </td>
      <td align="right" valign="top" class="borderClass">
        ${
          va
            ? `<table border="0" cellpadding="0" cellspacing="0"><tr>
                <td class="va-t ar pl4 pr4">
                  <a href="${va.url}">${va.name}</a><br>
                  <small>${va.lang}</small>
                </td>
                <td valign="top"><div class="picSurround"><a href="${va.url}">${va.pic ?? img("voiceactors", "88813")}</a></div></td>
              </tr></table>`
            : ""
        }
      </td>
    </tr>
  </table>`;
}

const STAFF = `<h2>Staff</h2></div><div class="detail-characters-list clearfix">${malRow(
  "Director, Some",
  "https://myanimelist.net/people/1/Some_Director",
  "Director",
)}`;

function malPage(rows: string[]): string {
  return `<html><h2 id="synopsis">Synopsis</h2><p>…</p>
  <div><div class="floatRightHeader"><a href="/anime/59787/Romelia_Senki/characters">More characters</a></div><h2 id="characters">Characters & Voice Actors</h2></div>
  <div class="detail-characters-list clearfix"><div class="left-column fl-l divider">${rows.join("")}</div></div>
  ${STAFF}</html>`;
}

describe("personnages MyAnimeList (page de l'anime)", () => {
  it("noms remis dans l'ordre, entités décodées", () => {
    expect(personName("von Graham, Romelia")).toBe("Romelia von Graham");
    expect(personName("Elisabeth")).toBe("Elisabeth");
    expect(personName("O&#039;Brien, Tom")).toBe("Tom O'Brien");
    expect(personName("A, B, C")).toBe("A, B, C");
  });

  it("image en grand, sans l'image « ? »", () => {
    expect(malImage("https://cdn.myanimelist.net/r/42x62/images/characters/9/648017.jpg?s=c82c")).toBe(
      "https://cdn.myanimelist.net/images/characters/9/648017.jpg",
    );
    expect(malImage("https://cdn.myanimelist.net/images/voiceactors/3/88813.jpg")).toBe("https://cdn.myanimelist.net/images/voiceactors/3/88813.jpg");
    expect(malImage("https://cdn.myanimelist.net/r/42x62/images/questionmark_23.gif?s=f7dc")).toBeNull();
    expect(malImage("https://evil.example/images/characters/1/2.jpg")).toBeNull();
    expect(malImage(undefined)).toBeNull();
  });

  it("personnages, rôles et doubleurs japonais ; le staff est ignoré", () => {
    const html = malPage([
      malRow("von Graham, Romelia", "https://myanimelist.net/character/245549/Romelia_von_Graham", "Main", {
        name: "Nemoto, Yuna",
        url: "https://myanimelist.net/people/55048/Yuna_Nemoto",
        lang: "Japanese",
      }),
      malRow(
        "Healer",
        "https://myanimelist.net/character/308273/Healer",
        "Supporting",
        undefined,
        `<img data-src="https://cdn.myanimelist.net/r/42x62/images/questionmark_23.gif?s=f7dc" />`,
      ),
    ]);
    expect(parseMalCast(html)).toEqual([
      {
        name: "Romelia von Graham",
        image: "https://cdn.myanimelist.net/images/characters/9/648017.jpg",
        url: "https://myanimelist.net/character/245549/Romelia_von_Graham",
        role: "main",
        vas: [
          {
            name: "Yuna Nemoto",
            image: "https://cdn.myanimelist.net/images/voiceactors/9/88813.jpg",
            url: "https://myanimelist.net/people/55048/Yuna_Nemoto",
            lang: "Japanese",
          },
        ],
      },
      { name: "Healer", image: null, url: "https://myanimelist.net/character/308273/Healer", role: "supporting", vas: [] },
    ]);
  });

  it("10 personnages au plus ; page sans bloc : aucun", () => {
    const rows = Array.from({ length: 12 }, (_, i) => malRow(`C${i}`, `https://myanimelist.net/character/${i}/C`, "Supporting"));
    expect(parseMalCast(malPage(rows))).toHaveLength(10);
    expect(parseMalCast("<html><h2>Staff</h2></html>")).toEqual([]);
  });
});

describe("personnages MyAnimeList (page « characters »)", () => {
  const va = (name: string, lang: string) => `<tr class="js-anime-character-va-lang">
      <td valign="top" align="right" nowrap="">
        <div class="spaceit_pad"><a href="https://myanimelist.net/people/8/${name}">${name}</a></div>
        <div class="spaceit_pad js-anime-character-language" style="color: #787878;">
          ${lang}
        </div>
      </td>
      <td valign="top"><div class="picSurround"><a href="https://myanimelist.net/people/8/${name}">${img("voiceactors", "63374")}</a></div></td>
    </tr>`;
  const row = (name: string, role: string, vas: string[]) => `<table class="js-anime-character-table">
    <tr>
      <td valign="top" width="27" class="ac borderClass bgColor2"><div class="picSurround">${img("characters", "54265")}</div></td>
      <td valign="top" class="borderClass bgColor2">
        <div class="spaceit_pad">
          <a href="https://myanimelist.net/character/12/X"><h3 class="h3_character_name">${name}</h3></a>
        </div>
        <div class="spaceit_pad">
          ${role}&nbsp;
        </div>
      </td>
      <td align="right" valign="top" class="borderClass bgColor2">
        <table class="js-anime-character-va">${vas.join("")}</table>
      </td>
    </tr></table>`;
  const page = (id: number, rows: string[]) => `<html><link rel="canonical" href="https://myanimelist.net/anime/${id}/Fullmetal/characters" />
    <h2 class="h2_overwrite">Characters & Voice Actors</h2>${rows.join("")}
    <h2 class="h2_overwrite">Staff</h2>${row("Staff, Person", "Director", [])}</html>`;

  it("tous les personnages, un doubleur par langue (Portuguese (BR) -> Portuguese)", () => {
    const html = page(5114, [
      row("Elric, Alphonse", "Main", [va("Kugimiya, Rie", "Japanese"), va("Pic, Audrey", "French"), va("Andreatto, Rodrigo", "Portuguese (BR)"), va("Autre, Voix", "French")]),
      row("Hughes, Maes", "Supporting", []),
    ]);
    const cast = parseMalCharacters(html, 5114)!;
    expect(cast.map((c) => [c.name, c.role, c.vas.map((v) => `${v.name} (${v.lang})`)])).toEqual([
      ["Alphonse Elric", "main", ["Rie Kugimiya (Japanese)", "Audrey Pic (French)", "Rodrigo Andreatto (Portuguese)"]],
      ["Maes Hughes", "supporting", []],
    ]);
    expect(cast[0]!.image).toBe("https://cdn.myanimelist.net/images/characters/9/54265.jpg");
  });

  it("page d'un autre anime : rien", () => {
    expect(parseMalCharacters(page(1, []), 5114)).toBeNull();
  });
});

describe("personnages AniList", () => {
  const person = (name: string, lang?: string, image = `https://s4.anilist.co/file/anilistcdn/staff/large/${name}.jpg`) => ({
    name: { full: name },
    image: { large: image },
    siteUrl: `https://anilist.co/staff/1/${name}`,
    ...(lang ? { languageV2: lang } : {}),
  });

  it("un doubleur par langue ; images par défaut retirées", () => {
    const data = {
      Media: {
        characters: {
          pageInfo: { hasNextPage: true },
          edges: [
            { role: "MAIN", node: person("Edward"), voiceActors: [person("Romi", "Japanese"), person("Arthur", "French"), person("Autre", "French")] },
            { role: "SUPPORTING", node: person("Pinako", undefined, "https://s4.anilist.co/file/anilistcdn/character/large/default.jpg"), voiceActors: [person("Mami", "Japanese")] },
            { role: "BACKGROUND", node: person("Extra"), voiceActors: [] },
            { role: "MAIN", node: { name: { full: " " } }, voiceActors: [] },
          ],
        },
      },
    };
    const { cast, more } = parseAniCast(data);
    expect(more).toBe(true);
    expect(cast.map((c) => [c.name, c.role, c.vas.map((v) => `${v.name} (${v.lang})`)])).toEqual([
      ["Edward", "main", ["Romi (Japanese)", "Arthur (French)"]],
      ["Pinako", "supporting", ["Mami (Japanese)"]],
      ["Extra", "background", []],
    ]);
    expect(cast[1]!.image).toBeNull();
    expect(isCastData({ cast, langs: ["Japanese", "French"], page: 1, more, kept: null })).toBe(true);
  });

  it("réponse vide ou illisible : rien", () => {
    expect(parseAniCast(null)).toEqual({ cast: [], more: false });
    expect(parseAniCast({ Media: null })).toEqual({ cast: [], more: false });
    // Ancien format du cache (va au lieu de vas) : relu
    expect(isCastData({ cast: [{ name: "x", image: null, url: null, va: null }], langs: [], page: 1, more: false, kept: null })).toBe(false);
  });
});

describe("langues des doubleurs", () => {
  const v = (name: string, lang: string) => ({ name, image: null, url: null, lang });
  const data: CastData = {
    cast: [
      { name: "Ed", image: null, url: null, role: "main", vas: [v("Romi", "Japanese"), v("Arthur", "French"), v("Vic", "English")] },
      { name: "Pinako", image: null, url: null, role: "supporting", vas: [v("Mami", "Japanese")] },
    ],
    langs: ["Japanese", "English", "French"],
    page: 1,
    more: false,
    kept: null,
  };

  it("doubleur de la langue, sinon japonais", () => {
    expect(voiceFor(data.cast[0]!, "French")?.name).toBe("Arthur");
    expect(voiceFor(data.cast[1]!, "French")?.name).toBe("Mami");
    expect(voiceFor({ ...data.cast[1]!, vas: [] }, "French")).toBeNull();
  });

  it("cache allégé : langues gardées, les autres à relire", () => {
    const small = pruneCast(data, ["French", "Japanese"]);
    expect(small.kept).toEqual(["French", "Japanese"]);
    expect(small.cast[0]!.vas.map((x) => x.lang)).toEqual(["Japanese", "French"]);
    expect(small.langs).toEqual(data.langs);
    expect(lacksLang(small, "English")).toBe(true);
    expect(lacksLang(small, "French")).toBe(false);
    expect(lacksLang(small, "German")).toBe(false); // l'anime n'en a pas
    expect(lacksLang(data, "English")).toBe(false);
    expect(pruneCast(small, ["English", "Japanese"]).kept).toEqual(["Japanese"]);
  });

  it("noms et ordre des langues", () => {
    expect(normalizeLang(" Portuguese (BR) ")).toBe("Portuguese");
    expect(langLabel("French")).toBe("Français");
    expect(langLabel("Klingon")).toBe("Klingon");
    expect(sortLangs(["Spanish", "French", "Japanese", "English", "French"])).toEqual(["Japanese", "English", "Spanish", "French"]);
  });
});

describe("génériques MyAnimeList", () => {
  const cell = (inner: string, id: number, spotify = "") =>
    `<tr><td width="8%"><div class="oped-preview-button"></div></td>
     <td width="84%">${inner}<input type="hidden" id="spotify_url_${id}" value="${spotify}" />
       <input type="hidden" id="apple_url_${id}" value="https://music.apple.com/jp/album/again/1?i=2" />
       <input type="hidden" id="amazon_url_${id}" value="https://music.amazon.co.jp/search/again" />
       <input type="hidden" id="youtube_url_${id}" value="" />
     </td><td width="8%"><div class="oped-video-button"></div></td></tr>`;

  const page = (op: string[], ed: string[]) => `<html>
    <div><h2>Opening Theme</h2></div>
    <div class="theme-songs js-theme-songs opnening"><script>var td = '<td width="84%">';</script>
      <table border="0" width="100%">${op.join("")}</table></div>
    </td><td><div><h2>Ending Theme</h2></div>
    <div class="theme-songs js-theme-songs ending"><table border="0" width="100%">${ed.join("")}</table></div>
    <div><h2>Reviews</h2></div></html>`;

  it("numéro, titre (dans un lien ou non), artiste, épisodes, liens d'écoute", () => {
    const html = page(
      [
        cell(
          `<span class="theme-song-index">1:</span>&nbsp;<a href="javascript:openMusicLinkPopup('21177');"><span class="theme-song-title">"again"</span></a><span class="theme-song-artist"> by YUI</span>&nbsp;<span class="theme-song-episode">(eps 1-14)</span>`,
          21177,
          "https://open.spotify.com/track/4OQq",
        ),
      ],
      [
        cell(
          `"Nightfall feat. Maika Loubté"<span class="theme-song-artist"> by KOHTA YAMAMOTO</span>&nbsp;<span class="theme-song-episode">(eps 1-8,10)</span>`,
          87091,
        ),
        cell(`"Akatsuki ni Naru (暁に鳴る) &amp; co"<span class="theme-song-artist"> by Chogakusei (超学生)</span>`, 86500),
      ],
    );
    const t = parseMalThemes(html);
    expect(t.op).toEqual([
      {
        index: 1,
        title: "again",
        artist: "YUI",
        episodes: "ép. 1-14",
        links: [
          { site: "Spotify", url: "https://open.spotify.com/track/4OQq" },
          { site: "Apple Music", url: "https://music.apple.com/jp/album/again/1?i=2" },
        ],
      },
    ]);
    expect(t.ed.map((s) => [s.index, s.title, s.artist, s.episodes])).toEqual([
      [null, "Nightfall feat. Maika Loubté", "KOHTA YAMAMOTO", "ép. 1-8, 10"],
      [null, "Akatsuki ni Naru (暁に鳴る) & co", "Chogakusei (超学生)", null],
    ]);
    expect(isThemes(t)).toBe(true);
  });

  it("sans génériques : listes vides", () => {
    expect(parseMalThemes("<html><h2>Reviews</h2></html>")).toEqual({ op: [], ed: [] });
    expect(isThemes({ op: [{ title: 1 }], ed: [] })).toBe(false);
  });
});

describe("html", () => {
  it("entités et balises", () => {
    expect(decodeHtml("a &amp; b &#039;c&#x27; &nbsp;&unknown;")).toBe("a & b 'c'  &unknown;");
    expect(textOf("<b>a</b>\n  <i>b</i>")).toBe("a b");
  });
});

describe("réglages", () => {
  it("valeurs par défaut des personnages et des génériques", () => {
    const s = withDefaults({});
    const f = s.modules.voiranime!.features;
    expect(f[characters.id]).toEqual({
      enabled: true,
      values: { source: "mal", load: "auto", lang: "Japanese", roles: "all", count: "10", ttl: "7d" },
    });
    expect(f[themes.id]).toEqual({ enabled: false, values: { load: "auto", links: true, ttl: "7d" } });
  });
});
