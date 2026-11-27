import { CONFIG, FACTIONICONS, FACTION_COLORS, MODE } from "../config.js";
import {
  activityStatus,
  bump,
  buildQuarterRange,
  esc,
  fmtDate,
  forEachMatch,
  openProfile,
  parseDate,
  quarterKeyOf,
  splitMatch,
  topRows,
} from "./profileModal.js";

/* ==========================================================================
 * Maps tab: a short card per map (name + favored faction); "Map Details"
 * opens the shared profile modal (profileModal.js).
 * ========================================================================== */

function formatPercent(value) {
  return (value * 100).toFixed(1) + "%";
}

// Same faction order on every card: the order factions are listed in
// FACTION_COLORS (config.js). Any unknown faction goes last, A-Z.
const FACTION_ORDER = Object.keys(FACTION_COLORS);
function factionRank(name) {
  const i = FACTION_ORDER.indexOf(name);
  return i === -1 ? FACTION_ORDER.length : i;
}
function sortFactions(factions) {
  return Object.entries(factions).sort(
    ([a], [b]) => factionRank(a) - factionRank(b) || a.localeCompare(b),
  );
}

function getBaseFaction(faction) {
  return faction
    .replace(/\s*\(.*?\)\s*/, "")
    .trim()
    .toLowerCase();
}

function renderFactionWithIcon(faction) {
  const key = getBaseFaction(faction);
  const icon = FACTIONICONS?.[key];
  if (!icon) return faction;
  return `
    <span class="faction">
      <img src="${icon}" alt="${faction}" class="faction-icon">
      ${faction}
    </span>
  `;
}

const MAP_LIST_FILE = "../data/maplist.json";

// Map name (lowercase) -> preview image URL, from data/maplist.json.
async function loadMapImages() {
  try {
    const response = await fetch(MAP_LIST_FILE);
    if (!response.ok) throw new Error("Failed to load map list");
    const list = await response.json();
    return new Map(
      list
        .filter((m) => m.Name && m.Image)
        .map((m) => [m.Name.trim().toLowerCase(), m.Image]),
    );
  } catch (err) {
    console.error(err);
    return new Map(); // cards still render, just without images
  }
}

// Loads one image off-page. Resolves with the <img> once it has loaded,
// rejects if the URL is missing or the image fails.
function preloadImage(url, alt) {
  return new Promise((resolve, reject) => {
    if (!url) return reject(new Error(`No image for ${alt}`));
    const img = new Image();
    img.className = "map-image";
    img.alt = alt;
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Image failed: ${url}`));
    img.src = url;
  });
}

// All or nothing: images are only added once every card's image has loaded.
// If any one is missing or fails, no card gets an image, so the cards stay
// uniform and no broken-image icons appear.
async function addMapImages(cards) {
  try {
    const imgs = await Promise.all(
      cards.map(({ name, url }) => preloadImage(url, `${name} map preview`)),
    );
    imgs.forEach((img, i) => cards[i].card.prepend(img));
  } catch (err) {
    console.warn("Map images skipped:", err.message);
  }
}

function createCard(mapName, map) {
  const div = document.createElement("div");
  // Every listed map has passed the 20-game minimum, so all get the glow.
  div.className = "card active";

  div.innerHTML = `
    <div class="name">${esc(mapName)}</div>

    <div class="section-title">Favored</div>
    <div class="stat map-favored">${renderFactionWithIcon(map.favoredFaction)}</div>

    <button type="button" class="card-details-btn">Map Details</button>
  `;

  div.addEventListener("click", () => openProfile(mapProfileConfig(mapName)));
  return div;
}

// ------------------------------------------------------------------ Profiles
// Map name -> { name, games, quarters, commanders, factions, matches, ... }
// built from every raw match, joined with the processed per-map stats.
const maps = {};
let quarterKeys = [];

function buildMapEntities(data, processed) {
  Object.entries(processed).forEach(([name, info]) => {
    maps[name] = {
      name,
      info,
      games: 0,
      wins: 0, // maps have no wins; profile hides win rate (showWinRate: false)
      quarters: {},
      commanders: {}, // commander -> { games, wins } on this map
      factions: info.factions, // mirror matchups already removed
      matches: [],
      lastActive: null,
    };
  });

  forEachMatch(data, (match) => {
    const m = maps[match.map];
    if (!m) return;
    const { cmdA, cmdB, facA, facB, aWon } = splitMatch(match);
    const date = parseDate(match.date);
    m.games++;
    bump(m.quarters, quarterKeyOf(date), false);
    bump(m.commanders, cmdA, aWon);
    bump(m.commanders, cmdB, !aWon);
    if (!m.lastActive || date > m.lastActive) m.lastActive = date;
    m.matches.push({
      date,
      winner: aWon ? cmdA : cmdB,
      loser: aWon ? cmdB : cmdA,
      winFaction: aWon ? facA : facB,
      loseFaction: aWon ? facB : facA,
      time: match.time || "",
    });
  });

  Object.values(maps).forEach((m) => m.matches.sort((a, b) => a.date - b.date));
  quarterKeys = buildQuarterRange(Object.values(maps));
}

function mapProfileConfig(name) {
  const m = maps[name];
  const { info } = m;
  const status = activityStatus(m.lastActive);
  const tops = topRows(m.commanders);
  const factionLine = sortFactions(info.factions)
    .map(([f, r]) => `${f} ${r.wins}-${r.games - r.wins} (${formatPercent(r.winRate)})`)
    .join(" | ");

  return {
    entity: m,
    all: maps,
    kindSingular: "map",
    kindPlural: "maps",
    filePrefix: "map",
    showWinRate: false,
    status,
    quarterKeys,
    tiles: [
      {
        label: "Games",
        value: m.games,
        sub: `${info.totalGames} without mirror matchups`,
      },
      { label: "Author", value: esc(info.author) },
      { label: "Map Size", value: esc(info.mapSize) },
      { label: "Base to Base", value: esc(info.basetoBase) },
      { label: "Pools", value: esc(info.pools) },
      { label: "Last Played", value: fmtDate(m.lastActive) },
      {
        label: "Favored Faction",
        value: renderFactionWithIcon(info.favoredFaction),
        wide: true,
      },
      {
        label: "Most Played Commanders",
        value: tops.length
          ? tops.map((c) => `${esc(c.name)} (${c.games})`).join(", ")
          : "None",
        wide: true,
      },
    ],
    lists: [
      {
        key: "factions",
        title: "Faction Results",
        itemLabel: "Faction",
        icons: true,
        sortable: false,
        note: "Mirror matchups removed.",
      },
      { key: "commanders", title: "Commanders", itemLabel: "Commander", topN: 3, discord: true },
    ],
    compareColumns: [
      { label: "Favored", value: (o) => o.info.favoredFaction },
      { label: "Map Size", value: (o) => o.info.mapSize },
      { label: "Last Played", value: (o) => fmtDate(o.lastActive) },
    ],
    summaryRows: [
      ["Map", m.name],
      ["Status", status.label],
      ["Games", m.games],
      ["Games without mirror matchups", info.totalGames],
      ["Author", info.author],
      ["Map Size", info.mapSize],
      ["Base to Base", info.basetoBase],
      ["Pools", info.pools],
      ["Last Played", fmtDate(m.lastActive)],
      ["Favored Faction", info.favoredFaction],
      ["Most Played Commanders", tops.map((c) => `${c.name} (${c.games})`).join(", ") || "None"],
    ],
    matchSheet: {
      headers: ["Date", "Winner", "Winner Faction", "Loser", "Loser Faction", "Time"],
      rows: m.matches.map((x) => [
        fmtDate(x.date),
        x.winner,
        x.winFaction,
        x.loser,
        x.loseFaction,
        x.time,
      ]),
    },
    discordLines: [
      `Games ${m.games} | Last played ${fmtDate(m.lastActive)}`,
      `Author ${info.author} | Size ${info.mapSize} | Base to base ${info.basetoBase} | Pools ${info.pools}`,
      `Favored faction: ${info.favoredFaction}`,
      factionLine,
    ],
  };
}

function renderCardsFromData(
  maps,
  mapImages = new Map(),
  containerId = "map-card-container",
  headingClass = "total-commanders-heading",
) {
  const container = document.getElementById(containerId);
  if (!container) return;

  container.innerHTML = "";

  // Remove existing heading/description if present
  container.parentNode
    .querySelectorAll(`.${headingClass}, .maps-description`)
    .forEach((el) => el.remove());

  // Add heading
  const heading = document.createElement("h3");
  heading.textContent =
    "Minimum Games: 20 | Win Rate Gap: 5% | Mirror Matchups Removed";
  heading.classList.add(headingClass);
  container.parentNode.insertBefore(heading, container);

  // Plain-language explanation of the heading (values match
  // get_faction_map_win_chance in scripts/combine_json.py).
  const description = document.createElement("p");
  description.className = "maps-description";
  description.innerHTML = `
    This shows which faction tends to win on each map.
  `;
  container.parentNode.insertBefore(description, container);

  // Sort maps by totalGames descending
  const cards = Object.entries(maps)
    .sort((a, b) => b[1].totalGames - a[1].totalGames)
    .map(([name, map]) => {
      const card = createCard(name, map);
      container.appendChild(card);
      return { card, name, url: mapImages.get(name.trim().toLowerCase()) };
    });

  if (cards.length) addMapImages(cards);
}

async function initMaps() {
  try {
    const [response, mapImages] = await Promise.all([
      fetch(CONFIG.jsonFile),
      loadMapImages(),
    ]);
    if (!response.ok) throw new Error("Failed to load JSON file");

    const data = await response.json();
    const totalMaps =
      data?.[MODE]?.processed_data?.processed_faction_favorite_maps;

    if (!totalMaps) {
      console.error("No map data found in JSON");
      return;
    }

    buildMapEntities(data, totalMaps);
    renderCardsFromData(totalMaps, mapImages);
  } catch (err) {
    console.error(err);
  }
}

initMaps();
