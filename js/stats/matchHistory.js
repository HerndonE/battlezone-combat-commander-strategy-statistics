import { MODE } from "../config.js";
import { cleanRoster, esc, factionIcon, splitMatch } from "./matchData.js";
function extractRows(json) {
  const rows = [];
  for (const year in json) {
    const raw = json[year][`raw_${year}`];
    if (!raw || !raw.month) continue; // skip non-raw_<year> objects

    for (const month in raw.month) {
      const dates = raw.month[month];
      for (const date in dates) {
        const maps = dates[date];
        for (const mapName in maps) {
          const m = maps[mapName];
          rows.push({
            year,
            month,
            date: m.date || date,
            map: m.map,
            commanders: m.commanders,
            factions: m.factions,
            winningFaction: m["winningFaction"],
            winner: m.winner,
            time: m.time || "",
            comment: m._comment || "",
            seq: rows.length,
            teams: {
              teamOne: m.teamOne || [],
              teamTwo: m.teamTwo || [],
              teamOneStraggler: m.teamOneStraggler || [],
              teamTwoStraggler: m.teamTwoStraggler || [],
            },
            // stats: m["stats"],
          });
        }
      }
    }
  }
  return rows;
}

let rows = [];
let filteredRows = [];

const PAGE_SIZE = 50;
let shown = PAGE_SIZE;

const $ = (id) => document.getElementById(id);


fetch("../data/data.json")
  .then((response) => {
    if (!response.ok) throw new Error("Failed to load JSON file");
    return response.json();
  })
  .then((data) => {
    rows = extractRows(data?.[MODE] || {});
    rows.forEach(addDerived);
    loadFilters();
    ["yearFilter", "monthFilter", "personFilter"].forEach((id) => ($(id).disabled = false));
    refresh();
  })
  .catch((err) => console.error(err));

// Split "A vs B" / "[F1, F2]" once per game, so rendering and filtering are
// cheap. Team One plays for the first commander, Team Two for the second.
function addDerived(r) {
  const { cmdA, cmdB, facA, facB } = splitMatch(r);
  r.sides = [
    { cmd: cmdA, faction: facA, roster: cleanRoster(r.teams.teamOne), stragglers: cleanRoster(r.teams.teamOneStraggler) },
    { cmd: cmdB, faction: facB, roster: cleanRoster(r.teams.teamTwo), stragglers: cleanRoster(r.teams.teamTwoStraggler) },
  ];
  r.people = new Set(r.sides.flatMap((s) => [s.cmd, ...s.roster, ...s.stragglers]));

  // Match the winner by name (ignoring stray spaces); if the data names a
  // faction instead, use the side that played it (when only one side did).
  const winner = String(r.winner || "").trim();
  r.winnerIndex = r.sides.findIndex((s) => s.cmd === winner);
  if (r.winnerIndex === -1 && facA !== facB) {
    r.winnerIndex = r.sides.findIndex((s) => s.faction === winner);
  }
  r.winnerSide = r.sides[r.winnerIndex] || null;
  r.searchText = [r.map, r.commanders, r.factions, r.winner, r.comment, ...r.people]
    .join(" ")
    .toLowerCase();
}

const monthOrder = {
  January: 1,
  February: 2,
  March: 3,
  April: 4,
  May: 5,
  June: 6,
  July: 7,
  August: 8,
  September: 9,
  October: 10,
  November: 11,
  December: 12,
};

// Build a comparable number from the row's date ("M.D.YY"), falling back to
// the year/month the row was nested under when the date string is unusable.
function dateValue(r) {
  const parts = String(r.date || "").split(".");
  const month = parseInt(parts[0], 10) || monthOrder[r.month] || 0;
  const day = parseInt(parts[1], 10) || 0;
  const year = parseInt(r.year, 10) || 0;
  return year * 10000 + month * 100 + day;
}

const byText = (a, b) => a.localeCompare(b, undefined, { sensitivity: "base" });

function sortRows(list) {
  const desc = $("sortOrder").value === "desc";
  return list.sort((a, b) => {
    const diff = dateValue(a) - dateValue(b);
    // Games share a date, so fall back to the order they appear in the data.
    return (diff || a.seq - b.seq) * (desc ? -1 : 1);
  });
}

function loadFilters() {
  const years = [...new Set(rows.map((r) => r.year))].sort();
  $("yearFilter").innerHTML =
    `<option value="">All Years</option>` +
    years.map((y) => `<option value="${y}">${y}</option>`).join("");

  $("monthFilter").innerHTML = `<option value="">All Months</option>`;

  const people = [...new Set(rows.flatMap((r) => [...r.people]))].sort(byText);
  $("personFilter").innerHTML =
    `<option value="">All Commanders &amp; Players</option>` +
    people.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join("");
}

function updateMonths() {
  const year = $("yearFilter").value;
  const monthDropdown = $("monthFilter");

  if (!year) {
    monthDropdown.innerHTML = `<option value="">All Months</option>`;
    return;
  }

  const months = [
    ...new Set(rows.filter((r) => r.year === year).map((r) => r.month)),
  ];

  months.sort((a, b) => (monthOrder[a] || 0) - (monthOrder[b] || 0));

  monthDropdown.innerHTML =
    `<option value="">All Months</option>` +
    months.map((m) => `<option value="${m}">${m}</option>`).join("");
}


function commanderCell(side, won) {
  return `
    <td class="mh-team${won ? " mh-won" : ""}">
      <span class="mh-cmd">${factionIcon(side.faction, "faction-icon-sm")}${esc(side.cmd)}</span>
    </td>`;
}

function rosterCell(side) {
  const list = side.roster.map(esc).join(", ") || "&mdash;";
  const extra = side.stragglers.length
    ? `<div class="mh-straggler">Straggler: ${side.stragglers.map(esc).join(", ")}</div>`
    : "";
  return `<td class="mh-roster">${list}${extra}</td>`;
}

function gameRow(r) {
  const w = r.winnerSide;
  return `
    <tr class="mh-game">
      <td class="mh-date">${esc(r.date)}</td>
      <td class="mh-map">
        ${esc(r.map)}
        ${r.comment ? `<div class="mh-note">Note: ${esc(r.comment)}</div>` : ""}
      </td>
      ${commanderCell(r.sides[0], r.winnerIndex === 0)}
      ${commanderCell(r.sides[1], r.winnerIndex === 1)}
      <td class="mh-winner">
        ${w ? `<span class="mh-cmd">${factionIcon(w.faction, "faction-icon-sm")}${esc(w.cmd)}</span>` : "&mdash;"}
      </td>
      ${rosterCell(r.sides[0])}
      ${rosterCell(r.sides[1])}
      <td class="mh-time">${esc(r.time) || "&mdash;"}</td>
    </tr>`;
}

function applyFilters() {
  const year = $("yearFilter").value;
  const month = $("monthFilter").value;
  const person = $("personFilter").value;
  const search = $("search").value.trim().toLowerCase();

  filteredRows = sortRows(
    rows.filter(
      (r) =>
        (!year || r.year === year) &&
        (!month || r.month === month) &&
        (!person || r.people.has(person)) &&
        (!search || r.searchText.includes(search)),
    ),
  );
}

const COLUMNS = 8;

function renderTable() {
  const visible = filteredRows.slice(0, shown);
  $("tableBody").innerHTML =
    visible.map(gameRow).join("") ||
    `<tr><td colspan="${COLUMNS}" class="mh-empty">No games match these filters.</td></tr>`;

  const total = filteredRows.length;
  $("mh-count").textContent = total
    ? `Showing ${visible.length.toLocaleString()} of ${total.toLocaleString()} game${total === 1 ? "" : "s"}`
    : "";
  $("mh-paging").hidden = visible.length >= total;
}

// Any filter change starts again from the first page.
function refresh() {
  shown = PAGE_SIZE;
  applyFilters();
  renderTable();
}

$("yearFilter").onchange = () => {
  updateMonths();
  refresh();
};
$("monthFilter").onchange = refresh;
$("personFilter").onchange = refresh;
$("sortOrder").onchange = refresh;
$("search").oninput = refresh;
$("mh-more").onclick = () => {
  shown += PAGE_SIZE;
  renderTable();
};
$("mh-all").onclick = () => {
  shown = Infinity;
  renderTable();
};

// Export filtered rows to Excel (.xlsx) using SheetJS
function exportToExcel() {
  if (typeof XLSX === "undefined") {
    alert("Excel export library is not loaded. Please try again.");
    return;
  }
  const headers = [
    "Date",
    "Map",
    "Commanders",
    "Factions",
    "Winner",
    "Winning Faction",
    "Time",
    "Team One",
    "Team Two",
    "Straggler 1",
    "Straggler 2",
  ];
  const dataRows = filteredRows.map((r) => [
    r.date,
    r.map,
    r.commanders,
    r.factions,
    r.winner,
    r.winningFaction || "",
    r.time,
    r.teams.teamOne.join(", "),
    r.teams.teamTwo.join(", "),
    r.teams.teamOneStraggler.join(", "),
    r.teams.teamTwoStraggler.join(", "),
  ]);

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);

  // Auto-width columns
  const colWidths = headers.map((h, i) => ({
    wch: Math.max(h.length, ...dataRows.map((r) => String(r[i] || "").length)),
  }));
  ws["!cols"] = colWidths;

  XLSX.utils.book_append_sheet(wb, ws, "Match History");
  XLSX.writeFile(wb, "bzcc-match-history.xlsx");
}

// Copy the raw data.json URL to clipboard
function copyDataUrl() {
  const url = window.location.origin + "/data/data.json";
  const btn = document.getElementById("copy-data-url-btn");
  navigator.clipboard
    .writeText(url)
    .then(() => {
      if (btn) {
        const original = btn.textContent;
        btn.textContent = "Copied!";
        setTimeout(() => {
          btn.textContent = original;
        }, 2000);
      }
    })
    .catch(() => {
      // Fallback for older browsers
      const ta = document.createElement("textarea");
      ta.value = url;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      if (btn) {
        const original = btn.textContent;
        btn.textContent = "Copied!";
        setTimeout(() => {
          btn.textContent = original;
        }, 2000);
      }
    });
}

document
  .getElementById("export-excel-btn")
  .addEventListener("click", exportToExcel);
document
  .getElementById("copy-data-url-btn")
  .addEventListener("click", copyDataUrl);

/*
            <td> //SHOW STATS LATER
            
              ${
                SHOW_STATS && r.stats
                  ? `
              <details>
                <summary>View stats</summary>

                <!-- GAME SUMMARY -->
                <details style="margin-left:12px">
                  <summary>Game summary</summary>

                  <div style="margin-left:12px">
                    <strong>Total time:</strong> ${
                      r.stats.game_summary.total_time
                    }<br><br>

                    ${r.stats.game_summary.team_overviews
                      .map(
                        (t) => `
                      <strong>${t.name}</strong><br>
                      Score: ${t.score}<br>
                      Kills: ${t.kills}<br>
                      Deaths: ${t.deaths}<br><br>
                    `,
                      )
                      .join("")}
                  </div>
                </details>

                <!-- TEAM DETAILS -->
                <details style="margin-left:12px">
                  <summary>Team details</summary>

                  <div style="margin-left:12px">
                    ${r.stats.teams_detailed
                      .map(
                        (team) => `
                      <details>
                        <summary>${team.header}</summary>

                        <div style="margin-left:12px">
                          <strong>Metrics</strong><br>
                          ${Object.entries(team.metrics || {})
                            .map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`)
                            .join("<br>")}
                          <br><br>

                          <strong>Combat stats</strong><br>
                          ${Object.entries(team.combat_stats || {})
                            .map(
                              ([section, values]) => `
                              <em>${section.replace(/_/g, " ")}</em><br>
                              ${
                                Object.keys(values).length
                                  ? Object.entries(values)
                                      .map(([k, v]) => `• ${k}: ${v}`)
                                      .join("<br>")
                                  : "None"
                              }
                              <br><br>
                            `,
                            )
                            .join("")}
                        </div>
                      </details>
                    `,
                      )
                      .join("")}
                  </div>
                </details>

              </details>
              `
                  : ""
              }
            </td>
*/
