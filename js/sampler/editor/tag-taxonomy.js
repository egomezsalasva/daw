/** Hardcoded slice category tree (path = nested labels). */
export const SLICE_CATEGORY_TREE = [
  {
    label: "drums",
    children: [
      {
        label: "lows",
        children: [{ label: "kicks" }, { label: "subs" }],
      },
      {
        label: "mids",
        children: [
          { label: "snares" },
          { label: "claps" },
          { label: "toms" },
          { label: "rims" },
        ],
      },
      {
        label: "highs",
        children: [
          {
            label: "hihats",
            children: [
              { label: "open hihats" },
              { label: "closed hihats" },
              { label: "pedal hihats" },
            ],
          },
          { label: "shaker" },
          { label: "rides" },
          { label: "crashes" },
          { label: "cymbals" },
          { label: "tambourine" },
          { label: "triangles" },
        ],
      },
      {
        label: "perc",
        children: [
          { label: "bongos" },
          { label: "congas" },
          { label: "cowbell" },
          { label: "woodblocks" },
          { label: "clave" },
          { label: "foley" },
        ],
      },
      { label: "breaks" },
      { label: "fills" },
      { label: "loops" },
    ],
  },
  {
    label: "bass",
    children: [
      { label: "subs" },
      { label: "synth bass" },
      { label: "electric bass" },
      { label: "acoustic bass" },
      { label: "808 bass" },
    ],
  },
  {
    label: "instruments",
    children: [
      {
        label: "keys",
        children: [
          { label: "piano" },
          { label: "electric piano" },
          { label: "organ" },
          { label: "synth keys" },
        ],
      },
      {
        label: "synths",
        children: [
          { label: "leads" },
          { label: "pads" },
          { label: "plucks" },
          { label: "arp" },
          { label: "stabs" },
        ],
      },
      {
        label: "guitars",
        children: [
          { label: "electric" },
          { label: "acoustic" },
          { label: "muted" },
        ],
      },
      { label: "strings" },
      { label: "brass" },
      { label: "winds" },
      { label: "mallet" },
    ],
  },
  {
    label: "vocals",
    children: [
      { label: "leads" },
      { label: "hooks" },
      { label: "adlibs" },
      { label: "chops" },
      { label: "choir" },
      { label: "spoken" },
    ],
  },
  {
    label: "fx",
    children: [
      { label: "risers" },
      { label: "impacts" },
      { label: "sweeps" },
      { label: "downers" },
      { label: "noise" },
      { label: "textures" },
      { label: "ambience" },
      { label: "transitions" },
      { label: "glitches" },
      { label: "reverse" },
    ],
  },
];

/** Built-in descriptors; more can be added from the tag modal and persisted. */
export const SLICE_DESCRIPTOR_PRESETS = [
  "perc",
  "dark",
  "darkwave",
  "bright",
  "dry",
  "wet",
  "short",
  "long",
  "soft",
  "hard",
  "lofi",
  "clean",
];

export function findCategoryChildren(path = []) {
  let nodes = SLICE_CATEGORY_TREE;
  for (const label of path) {
    const next = nodes.find(
      (node) => node.label.toLowerCase() === String(label).toLowerCase()
    );
    if (!next) {
      return [];
    }
    nodes = next.children || [];
  }
  return nodes;
}

export function categoryPathKey(path) {
  return (Array.isArray(path) ? path : [])
    .map((part) =>
      String(part || "")
        .trim()
        .toLowerCase()
    )
    .filter(Boolean)
    .join("/");
}

export function formatCategoryPath(path) {
  return (Array.isArray(path) ? path : []).filter(Boolean).join(" › ");
}
