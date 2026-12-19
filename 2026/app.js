"use strict";

/* ---------- Game constants ---------- */
const housingSpaceTroops = {
  "Barbarian": 1, "Archer": 1, "Goblin": 1, "Giant": 5,
  "Wall Breaker": 2, "Balloon": 5, "Wizard": 4, "Healer": 14,
  "Dragon": 20, "P.E.K.K.A": 25, "Minion": 2, "Hog Rider": 5,
  "Valkyrie": 8, "Golem": 30, "Witch": 12, "Lava Hound": 30,
  "Bowler": 6, "Baby Dragon": 10, "Miner": 6, "Super Barbarian": 5,
  "Super Archer": 12, "Super Wall Breaker": 8, "Super Giant": 10,
  "Wall Wrecker": 18, "Battle Blimp": 18, "Yeti": 18,
  "Sneaky Goblin": 3, "Super Miner": 24, "Rocket Balloon": 8,
  "Ice Golem": 15, "Electro Dragon": 30, "Stone Slammer": 18,
  "Inferno Dragon": 15, "Super Valkyrie": 20, "Dragon Rider": 25,
  "Super Witch": 40, "Siege Barracks": 18, "Ice Hound": 40,
  "Super Bowler": 30, "Super Dragon": 40, "Headhunter": 6,
  "Super Wizard": 10, "Super Minion": 12, "Log Launcher": 18,
  "Flame Flinger": 18, "Battle Drill": 18, "Electro Titan": 32,
  "Apprentice Warden": 20, "Super Hog Rider": 12, "Root Rider": 20,
  "Druid": 16, "Thrower": 16, "Troop Launcher": 18, "Super Yeti": 35,
  "Furnace": 18, "Meteor Golem": 40, "Sky Wagon": 18, "Ruin Witch": 26,
  "Barbarian King": 102, "Archer Queen": 102, "Minion Prince": 102,
  "Grand Warden": 102, "Royal Champion": 102, "Dragon Duke": 102
};

const housingSpaceSpells = {
  "Lightning Spell": 1, "Healing Spell": 2, "Rage Spell": 2, "Jump Spell": 2,
  "Freeze Spell": 1, "Poison Spell": 1, "Earthquake Spell": 1, "Haste Spell": 1,
  "Clone Spell": 3, "Skeleton Spell": 1, "Bat Spell": 1, "Revive Spell": 2,
  "Invisibility Spell": 1, "Recall Spell": 2, "Overgrowth Spell": 2,
  "Ice Block Spell": 1, "Totem Spell": 1, "Angry Spell": 1, "Heroic Spell": 2
};

const SPELL_MULTIPLIER = 27;
const DATA_URL = "./data.json";
const CATEGORY_COLORS = { Troop: "#75a7ff", Spell: "#b48cff", Hero: "#ffbd69" };

const $ = id => document.getElementById(id);

/* ---------- State ---------- */
let ARMIES = [];
let selectedNode = null;
let weightSliderReady = false;
const unknownNames = new Set();
const nodesDS = new vis.DataSet([]);
const edgesDS = new vis.DataSet([]);

const network = new vis.Network($("network"), { nodes: nodesDS, edges: edgesDS }, 
  {
    interaction: { hover: true, navigationButtons: false, keyboard: true, dragNodes: true, 
      hideEdgesOnDrag: false, hideNodesOnDrag: false, selectConnectedEdges: false },
    physics: { enabled: true, solver: "repulsion",
      repulsion: { centralGravity: 0.06, damping: 0.35, nodeDistance: 300, 
        springConstant: 0.025, springLength: 160 },
      stabilization: { enabled: true, iterations: 300, fit: true, updateInterval: 25}
    },
    nodes: { shape: "circularImage", scaling: { min: 20, max: 55 }, 
      borderWidth: 2, borderWidthSelected: 6, brokenImage: "./assets/placeholder.png" },
    edges: { smooth: { type: "dynamic" }, selectionWidth: 2, hoverWidth: 2,
      color: {
        color: "rgba(148, 167, 202, .34)",
        highlight: "rgba(148, 167, 202, .55)",
        hover: "rgba(148, 167, 202, .55)",
        inherit: false
      }
    }
  }
);

/* ---------- Helpers ---------- */
const escapeHtml = value => String(value).replace(/[&<>"']/g, ch => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]
));
const fmt = n => Math.ceil(n).toLocaleString("en-US");

/** Turns one army record into a flat list of weighted items. */
function armyItems(army) {
  const items = [];
  const push = (name, category, amount, housing, extra) => {
    if (housing === undefined) { unknownNames.add(name); housing = 0; }
    items.push({ name, category, amount, weight: (amount * housing) / 100, ...extra });
  };
  for (const [name, equipment] of Object.entries(army.Heroes || {})) {
    push(name, "Hero", 1, housingSpaceTroops[name], { equipment: equipment || [] });
  }
  for (const [name, amount] of Object.entries(army.Spells || {})) {
    const base = housingSpaceSpells[name];
    push(name, "Spell", amount, base === undefined ? undefined : base * SPELL_MULTIPLIER);
  }
  for (const [name, amount] of Object.entries(army.Troops || {})) {
    push(name, "Troop", amount, housingSpaceTroops[name]);
  }
  return items;
}

const armyMultiplier = army => (Number(army.Stars) || 0) * ((Number(army.Destruction) || 0) / 100);

function getFilters() {
  return {
    team: $("team").value,
    minStars: Number($("minStars").value),
    minDestruction: Number($("minDestruction").value),
    minNodeWeight: Number($("minNodeWeight").value),
    minArmies: Number($("minArmies").value),
    query: $("search").value.trim().toLowerCase(),
    categories: {
      Troop: $("showTroops").checked,
      Spell: $("showSpells").checked,
      Hero: $("showHeroes").checked
    }
  };
}

/* ---------- Graph construction ---------- */
function aggregate(armies, categories) {
  const nodes = new Map();
  const edges = new Map();

  for (const army of armies) {
    const multiplier = armyMultiplier(army);
    const items = armyItems(army).filter(i => categories[i.category]);

    for (const item of items) {
      if (!nodes.has(item.name)) {
        nodes.set(item.name, {id: item.name, category: item.category, armies: 0, units: 0, equipment: new Map()});
      }
      const node = nodes.get(item.name);
      node.armies++;
      node.units += item.amount;
      for (const eq of item.equipment || []) node.equipment.set(eq, (node.equipment.get(eq) || 0) + 1);
    }

    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const [a, b] = items[i].name < items[j].name ? [items[i], items[j]] : [items[j], items[i]];
        const id = JSON.stringify([a.name, b.name]);
        if (!edges.has(id)) edges.set(id, { id, from: a.name, to: b.name, weight: 0, armies: 0 });
        const edge = edges.get(id);
        edge.weight += (a.weight + b.weight) * multiplier;
        edge.armies++;
      }
    }
  }
  return { nodes, edges };
}

function filterArmies(f) {
  return ARMIES.filter(a =>
    (f.team === "all" || a.Team === f.team) &&
    (Number(a.Stars) || 0) >= f.minStars &&
    (Number(a.Destruction) || 0) >= f.minDestruction);
}

function initNodeWeightSlider() {
    const all = { Troop: true, Spell: true, Hero: true };
    const { edges } = aggregate(ARMIES, all);

    const nodeWeights = new Map();

    for (const e of edges.values()) {
        nodeWeights.set(e.from, (nodeWeights.get(e.from) || 0) + e.weight);
        nodeWeights.set(e.to, (nodeWeights.get(e.to) || 0) + e.weight);
    }

    const max = Math.max(1, ...nodeWeights.values());
    const slider = $("minNodeWeight");

    slider.max = Math.ceil(max);
    slider.step = Math.max(0.001, max / 200);

    weightSliderReady = true;
}

function buildGraph() {
  if (!weightSliderReady) return;
  const f = getFilters();
  const armies = filterArmies(f);
  const { nodes, edges } = aggregate(armies, f.categories);

  const edgeCandidates = [...edges.values()].filter(e => e.armies >= f.minArmies);
  const nodeWeights = new Map();

  for (const e of edgeCandidates) {
      nodeWeights.set(e.from, (nodeWeights.get(e.from) || 0) + e.weight);
      nodeWeights.set(e.to, (nodeWeights.get(e.to) || 0) + e.weight);
  }
  const activeIds = new Set(nodeWeights.keys());
  const visibleNodes = [...nodes.values()].filter(n =>
      activeIds.has(n.id) &&
      (nodeWeights.get(n.id) || 0) >= f.minNodeWeight
  );
  const visibleIds = new Set(visibleNodes.map(n => n.id));
  const visibleEdges = edgeCandidates.filter(e => visibleIds.has(e.from) && visibleIds.has(e.to));

  const degree = new Map();
  for (const e of visibleEdges) {
    degree.set(e.from, (degree.get(e.from) || 0) + e.weight);
    degree.set(e.to, (degree.get(e.to) || 0) + e.weight);
  }
  const maxDegree = Math.max(1, ...degree.values());
  const maxWeight = Math.max(1, ...visibleEdges.map(e => e.weight));

  const nodeData = visibleNodes.map(n => {
    const color = CATEGORY_COLORS[n.category];
    const score = degree.get(n.id) || 0;
    return {
      id: n.id,
      label: n.id,
      image: `./assets/${n.id.replace(/\s+/g, "")}.png`,
      value: 10 + (score / maxDegree) * 30,
      color: { background: color, border: "#000000", highlight: { background: "#ffffff", border: color } },
      font: {
        color: "#ffffff",
        size: 16,
        face: "Inter, system-ui, sans-serif",
        strokeWidth: 3,
        strokeColor: "#0b1020"
      },
      title: (() => {
        const div = document.createElement("div");
        div.innerHTML = `<b>${escapeHtml(n.id)}</b> (${n.category})<br>Armies: ${n.armies}<br>Units used: ${n.units}<br>Total weight: ${fmt(score)}`;
        return div;
      })(),
      _stats: { ...n, degree: score }
    };
  });

  const edgeData = visibleEdges.map(e => ({
    id: e.id,
    from: e.from,
    to: e.to,
    value: e.weight,
    width: 0.5 + Math.sqrt(e.weight / maxWeight) * 7,
    color: { color: "rgba(148, 167, 202, .34)", highlight: "#ffffff", hover: "#a9c5ff" },
    title: `${e.from} + ${e.to}\nTotal weight: ${fmt(e.weight)}\nShared armies: ${e.armies}`,
    _armies: e.armies
  }));

  nodesDS.clear(); edgesDS.clear();
  nodesDS.add(nodeData); edgesDS.add(edgeData);

  $("armyCount").textContent = armies.length;
  $("nodeCount").textContent = visibleNodes.length;
  $("edgeCount").textContent = visibleEdges.length;
  $("weightTotal").textContent = fmt(visibleEdges.reduce((s, e) => s + e.weight, 0));
  $("graphStatus").textContent = `${visibleNodes.length} nodes · ${visibleEdges.length} links`;
  $("minDestructionValue").textContent = f.minDestruction;
  $("minNodeWeightValue").textContent = fmt(f.minNodeWeight);
  $("minArmiesValue").textContent = f.minArmies;

  if (selectedNode && !visibleIds.has(selectedNode)) {
    selectedNode = null;
    $("details").innerHTML = "<p>Selected node is hidden by the current filters.</p>";
  }
  network.fit({ animation: { duration: 350, easingFunction: "easeInOutQuad" }});
  network.moveTo({ scale: network.getScale() * 0.5, animation: false });
}

/* ---------- Sidebar ---------- */
function showNodeDetails(id) {
  const node = nodesDS.get(id);
  if (!node) return;
  selectedNode = id;
  const s = node._stats;

  const related = edgesDS.get()
    .filter(e => e.from === id || e.to === id)
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);
  const links = related.map(e => {
    const other = e.from === id ? e.to : e.from;
    return `<li>${escapeHtml(other)} — <strong>${fmt(e.value)}</strong>, ${e._armies} armies</li>`;
  }).join("");

  let equipment = "";
  if (s.category === "Hero" && s.equipment.size) {
    const top = [...s.equipment.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6)
      .map(([name, count]) => `<li>${escapeHtml(name)} — ${count}×</li>`).join("");
    equipment = `<p><strong>Most used equipments & pets</strong></p><ol>${top}</ol>`;
  }

  $("details").innerHTML = `
    <p><strong>${escapeHtml(node.label)}</strong> · ${s.category}</p>
    <p>Appears in <strong>${s.armies}</strong> armies<br>Total units: <strong>${s.units}</strong><br>Total weight: <strong>${fmt(s.degree)}</strong></p>
    ${equipment}
    <p><strong>Strongest links</strong></p>
    <ol>${links || "<li>No visible connections</li>"}</ol>`;
}

function resetView() {
  $("team").value = "all";
  $("minStars").value = 0;
  $("minDestruction").value = $("minDestruction").defaultValue;
  $("minNodeWeight").value = $("minNodeWeight").defaultValue;
  $("minArmies").value = $("minArmies").defaultValue;
  $("search").value = "";
  ["showTroops", "showSpells", "showHeroes"].forEach(id => { $(id).checked = true;});
  selectedNode = null;
  $("details").innerHTML = "<p>Click a node to see its usage and strongest connections.</p>";
  buildGraph();
}

/* ---------- Events ---------- */

// Node clicks: show details and highlight connected edges.
network.on("click", params => {
  if (params.nodes.length) {
    const id = params.nodes[0];
    showNodeDetails(id);
    network.selectNodes([id]);
    network.selectEdges(network.getConnectedEdges(id));
  } else {
    network.unselectAll();
    selectedNode = null;
  }
});

// Sliders: rebuild graph while moving.
["minStars", "minDestruction", "minNodeWeight", "minArmies"]
  .forEach(id => $(id).addEventListener("input", buildGraph));

// Team selection: reset sliders to their minimum values.
$("team").addEventListener("change", () => {
  ["minDestruction", "minNodeWeight", "minArmies"].forEach(id => {
    const slider = $(id);
    slider.value = slider.min;
  });
  buildGraph();
});

// Other filters
["showTroops", "showSpells", "showHeroes"]
  .forEach(id => $(id).addEventListener("change", buildGraph));

// Reset button.
$("reset").addEventListener("click", resetView);

// Search: only execute when pressing Enter.
$("search").addEventListener("keydown", e => {
  if (e.key !== "Enter") return;
  e.preventDefault();

  const query = e.target.value.trim().toLowerCase();
  if (!query) return;

  const allNodes = nodesDS.get();

  const match =
    allNodes.find(n => n.id.toLowerCase() === query) ||
    allNodes.find(n => n.id.toLowerCase().includes(query));

  if (!match) return;

  showNodeDetails(match.id);
  network.selectNodes([match.id]);
  network.selectEdges(network.getConnectedEdges(match.id));
  network.focus(match.id, {
    scale: 1.5,
    animation: {
      duration: 500,
      easingFunction: "easeInOutQuad"
    }
  });
});

/* ---------- Boot ---------- */
async function init() {
  try {
    const res = await fetch(DATA_URL);
    const payload = await res.json();
    if (!res.ok) throw new Error(payload.error || `HTTP ${res.status}`);
    ARMIES = payload;

    const teams = [...new Set(ARMIES.map(a => a.Team).filter(Boolean))].sort();
    $("team").insertAdjacentHTML("beforeend",
      teams.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join(""));

    ARMIES.forEach(armyItems); // populates unknownNames
    if (unknownNames.size) {
      const warning = $("warning");
      warning.hidden = false;
      warning.textContent = `No housing space defined for: ${[...unknownNames].sort().join(", ")}. They are treated as weight 0.`;
    }
    initNodeWeightSlider();
    buildGraph();
  } catch (err) {
    $("graphStatus").textContent = `Failed to load data: ${err.message}`;
    console.error(err);
  }
}
init();
