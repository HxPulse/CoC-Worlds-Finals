"use strict";

/* ---------- Config ---------- */
const DATA_URL = "./data.json";
const CATEGORY_COLORS = { Hero: "#ffbd69", Equipment: "#75a7ff", Pet: "#b48cff" };

const $ = id => document.getElementById(id);

/* ---------- State ---------- */
let ARMIES = [];
let selectedNode = null;
let slidersReady = false;
const nodesDS = new vis.DataSet([]);
const edgesDS = new vis.DataSet([]);

const network = new vis.Network($("network"), { nodes: nodesDS, edges: edgesDS }, {
  interaction: {
    hover: true, navigationButtons: false, keyboard: true, dragNodes: true,
    hideEdgesOnDrag: false, hideNodesOnDrag: false, selectConnectedEdges: false
  },
  physics: {
    enabled: true, solver: "repulsion",
    repulsion: { centralGravity: 0.06, damping: 0.35, nodeDistance: 300, springConstant: 0.025, springLength: 160 },
    stabilization: { enabled: true, iterations: 300, fit: true, updateInterval: 25 }
  },
  nodes: {
    shape: "circularImage", scaling: { min: 20, max: 55 },
    borderWidth: 3, borderWidthSelected: 6, brokenImage: "./assets/placeholder.png"
  },
  edges: {
    smooth: { type: "dynamic" }, selectionWidth: 2, hoverWidth: 2,
    color: {
      color: "rgba(148, 167, 202, .34)",
      highlight: "rgba(148, 167, 202, .55)",
      hover: "rgba(148, 167, 202, .55)",
      inherit: false
    }
  }
});

/* ---------- Helpers ---------- */
const escapeHtml = value => String(value).replace(/[&<>"']/g, ch => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]
));
const fmt = n => n.toFixed(1);

const armyMultiplier = army => (Number(army.Stars) || 0) * ((Number(army.Destruction) || 0) / 100);

/**
 * Extracts the entities and links of one army.
 * Each hero entry is [equipment1, equipment2, pet].
 * Links: hero–eq1, hero–eq2, hero–pet, eq1–eq2 (per hero) and hero–hero (all pairs).
 */
function armyLinks(army) {
  const categories = new Map();
  const links = [];
  const heroNames = [];

  for (const [hero, parts] of Object.entries(army.Heroes || {})) {
    const [eq1, eq2, pet] = parts || [];
    const equipment = [eq1, eq2].filter(Boolean);
    categories.set(hero, "Hero");
    heroNames.push(hero);

    for (const eq of equipment) {
      categories.set(eq, "Equipment");
      links.push([hero, eq]);
    }
    if (pet) {
      categories.set(pet, "Pet");
      links.push([hero, pet]);
    }
    if (equipment.length === 2) links.push([equipment[0], equipment[1]]);
  }
  for (let i = 0; i < heroNames.length; i++) {
    for (let j = i + 1; j < heroNames.length; j++) links.push([heroNames[i], heroNames[j]]);
  }
  return { categories, links: links.filter(([a, b]) => a !== b) };
}

function getFilters() {
  return {
    team: $("team").value,
    minStars: Number($("minStars").value),
    minDestruction: Number($("minDestruction").value),
    minWeight: Number($("minWeight").value),
    minArmies: Number($("minArmies").value),
    categories: {
      Hero: $("showHeroes").checked,
      Pet: $("showPets").checked,
      Equipment: $("showEquipments").checked
    }
  };
}

function filterArmies(f) {
  return ARMIES.filter(a =>
    (f.team === "all" || a.Team === f.team) &&
    (Number(a.Stars) || 0) >= f.minStars &&
    (Number(a.Destruction) || 0) >= f.minDestruction);
}

/* ---------- Graph construction ---------- */
function aggregate(armies, categoriesShown) {
  const nodes = new Map();
  const edges = new Map();

  for (const army of armies) {
    const multiplier = armyMultiplier(army);
    const { categories, links } = armyLinks(army);

    for (const [name, category] of categories) {
      if (!categoriesShown[category]) continue;
      if (!nodes.has(name)) nodes.set(name, { id: name, category, armies: 0 });
      nodes.get(name).armies++;
    }

    const seen = new Set(); // count each pair once per army
    for (const [x, y] of links) {
      if (!categoriesShown[categories.get(x)] || !categoriesShown[categories.get(y)]) continue;
      const [a, b] = x < y ? [x, y] : [y, x];
      const id = JSON.stringify([a, b]);
      if (seen.has(id)) continue;
      seen.add(id);
      if (!edges.has(id)) edges.set(id, { id, from: a, to: b, weight: 0, armies: 0 });
      const edge = edges.get(id);
      edge.weight += multiplier;
      edge.armies++;
    }
  }
  return { nodes, edges };
}

/** Sets slider ranges from the full, unfiltered dataset. */
function initSliders() {
  const { edges } = aggregate(ARMIES, { Hero: true, Pet: true, Equipment: true });
  const all = [...edges.values()];
  const maxWeight = Math.max(1, ...all.map(e => e.weight));
  const maxArmies = Math.max(1, ...all.map(e => e.armies));

  const weight = $("minWeight");
  weight.max = Math.ceil(maxWeight);
  weight.step = Math.max(0.1, Number((maxWeight / 200).toFixed(1)));

  $("minArmies").max = maxArmies;
  slidersReady = true;
}

function buildGraph() {
  if (!slidersReady) return;
  const f = getFilters();
  const armies = filterArmies(f);
  const { nodes, edges } = aggregate(armies, f.categories);

  const visibleEdges = [...edges.values()].filter(e => e.weight >= f.minWeight && e.armies >= f.minArmies);
  const degree = new Map();
  for (const e of visibleEdges) {
    degree.set(e.from, (degree.get(e.from) || 0) + e.weight);
    degree.set(e.to, (degree.get(e.to) || 0) + e.weight);
  }
  const visibleNodes = [...nodes.values()].filter(n => degree.has(n.id));
  const visibleIds = new Set(visibleNodes.map(n => n.id));

  const maxDegree = Math.max(1, ...degree.values());
  const maxWeight = Math.max(1, ...visibleEdges.map(e => e.weight));

  const nodeData = visibleNodes.map(n => {
    const color = CATEGORY_COLORS[n.category];
    const score = degree.get(n.id) || 0;
    const tooltip = document.createElement("div");
    tooltip.innerHTML = `<b>${escapeHtml(n.id)}</b> (${n.category})<br>Armies: ${n.armies}<br>Total weight: ${fmt(score)}`;
    return {
      id: n.id,
      label: n.id,
      image: `./assets/${n.id.replace(/\s+/g, "")}.png`,
      value: 10 + (score / maxDegree) * 30,
      color: {
        background: color, border: color,
        highlight: { background: "#ffffff", border: "#ffffff" },
        hover: { background: color, border: "#ffffff" }
      },
      font: { color: "#ffffff", size: 16, face: "Inter, system-ui, sans-serif", strokeWidth: 3, strokeColor: "#0b1020" },
      title: tooltip,
      _stats: { ...n, degree: score }
    };
  });

  const edgeData = visibleEdges.map(e => ({
    id: e.id,
    from: e.from,
    to: e.to,
    value: e.weight,
    width: 0.5 + Math.sqrt(e.weight / maxWeight) * 7,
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
  $("minWeightValue").textContent = fmt(f.minWeight);
  $("minArmiesValue").textContent = f.minArmies;

  if (selectedNode && !visibleIds.has(selectedNode)) {
    selectedNode = null;
    $("details").innerHTML = "<p>Selected node is hidden by the current filters.</p>";
  }
  network.fit({ animation: { duration: 350, easingFunction: "easeInOutQuad" } });
  network.moveTo({ scale: network.getScale() * 0.4, animation: false });
}

/* ---------- Sidebar ---------- */
function showNodeDetails(id) {
  const node = nodesDS.get(id);
  if (!node) return;
  selectedNode = id;
  const s = node._stats;

  // Group strongest neighbours by category.
  const groups = { Hero: [], Equipment: [], Pet: [] };
  for (const e of edgesDS.get().filter(e => e.from === id || e.to === id)) {
    const other = e.from === id ? e.to : e.from;
    const otherNode = nodesDS.get(other);
    if (otherNode) groups[otherNode._stats.category].push({ name: other, weight: e.value, armies: e._armies });
  }
  const titles = { Hero: "Played with", Equipment: "Equipments", Pet: "Pets" };
  const sections = Object.entries(groups)
    .filter(([, list]) => list.length)
    .map(([category, list]) => {
      const items = list.sort((a, b) => b.weight - a.weight).slice(0, 5)
        .map(x => `<li>${escapeHtml(x.name)} — <strong>${fmt(x.weight)}</strong>, ${x.armies} armies</li>`).join("");
      return `<p><strong>${titles[category]}</strong></p><ol>${items}</ol>`;
    }).join("");

  $("details").innerHTML = `
    <p><strong>${escapeHtml(node.label)}</strong> · ${s.category}</p>
    <p>Appears in <strong>${s.armies}</strong> armies<br>Total weight: ${fmt(s.degree)}</p>
    ${sections || "<p>No visible connections</p>"}`;
}

function resetView() {
  $("team").value = "all";
  $("minStars").value = $("minStars").options[0].value;
  ["minDestruction", "minWeight", "minArmies"].forEach(id => { $(id).value = $(id).defaultValue; });
  $("search").value = "";
  ["showHeroes", "showPets", "showEquipments"].forEach(id => { $(id).checked = true; });
  selectedNode = null;
  $("details").innerHTML = "<p>Click a node to see its usage and strongest connections.</p>";
  buildGraph();
}

function selectNode(id) {
  showNodeDetails(id);
  network.selectNodes([id]);
  network.selectEdges(network.getConnectedEdges(id));
}

/* ---------- Events ---------- */
network.on("click", params => {
  if (params.nodes.length) {
    selectNode(params.nodes[0]);
  } else {
    network.unselectAll();
    selectedNode = null;
  }
});

["minStars", "minDestruction", "minWeight", "minArmies"]
  .forEach(id => $(id).addEventListener("input", buildGraph));
["team", "showHeroes", "showPets", "showEquipments"]
  .forEach(id => $(id).addEventListener("change", buildGraph));
$("reset").addEventListener("click", resetView);

// Search: runs on Enter, focuses the best match.
$("search").addEventListener("keydown", e => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const query = e.target.value.trim().toLowerCase();
  if (!query) return;
  const all = nodesDS.get();
  const match = all.find(n => n.id.toLowerCase() === query) || all.find(n => n.id.toLowerCase().includes(query));
  if (!match) return;
  selectNode(match.id);
  network.focus(match.id, { scale: 1.5, animation: { duration: 500, easingFunction: "easeInOutQuad" } });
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

    // Surface IDs the Python decoder couldn't map (e.g. "Unknown Equipment 58").
    const unknown = new Set();
    for (const army of ARMIES) {
      for (const [hero, parts] of Object.entries(army.Heroes || {})) {
        [hero, ...(parts || [])].filter(n => /^Unknown/.test(n)).forEach(n => unknown.add(n));
      }
    }
    if (unknown.size) {
      const warning = $("warning");
      warning.hidden = false;
      warning.textContent = `Unmapped IDs in data: ${[...unknown].sort().join(", ")}. Add them to the dictionaries in your decoder script.`;
    }

    initSliders();
    buildGraph();
  } catch (err) {
    $("graphStatus").textContent = `Failed to load data: ${err.message}`;
    console.error(err);
  }
}
init();
