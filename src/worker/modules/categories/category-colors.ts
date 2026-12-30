export const categoryColors = [
  "blue",
  "pink",
  "yellow",
  "purple",
  "orange",
  "teal",
  "forest",
  "plum",
  "brown",
  "mint",
  "indigo",
  "salmon",
  "lavender",
  "sky",
  "green",
  "lime",
  "magenta",
  "wine",
] as const;

export type CategoryColor = (typeof categoryColors)[number];
