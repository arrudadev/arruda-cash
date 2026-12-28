export const categoryColors = ["blue", "pink", "yellow", "purple", "orange", "teal"] as const;

export type CategoryColor = (typeof categoryColors)[number];
