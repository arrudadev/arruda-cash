export const colors = {
  blue: { label: "Azul", dot: "bg-chart-1", swatch: "before:bg-chart-1" },
  pink: { label: "Rosa", dot: "bg-chart-2", swatch: "before:bg-chart-2" },
  yellow: { label: "Amarelo", dot: "bg-chart-3", swatch: "before:bg-chart-3" },
  purple: { label: "Roxo", dot: "bg-chart-4", swatch: "before:bg-chart-4" },
  orange: { label: "Laranja", dot: "bg-chart-5", swatch: "before:bg-chart-5" },
  teal: { label: "Verde-água", dot: "bg-chart-6", swatch: "before:bg-chart-6" },
  forest: { label: "Verde-escuro", dot: "bg-chart-7", swatch: "before:bg-chart-7" },
  plum: { label: "Ameixa", dot: "bg-chart-8", swatch: "before:bg-chart-8" },
  brown: { label: "Marrom", dot: "bg-chart-9", swatch: "before:bg-chart-9" },
  mint: { label: "Verde-menta", dot: "bg-chart-10", swatch: "before:bg-chart-10" },
  indigo: { label: "Azul-escuro", dot: "bg-chart-11", swatch: "before:bg-chart-11" },
  salmon: { label: "Salmão", dot: "bg-chart-12", swatch: "before:bg-chart-12" },
  lavender: { label: "Lilás", dot: "bg-chart-13", swatch: "before:bg-chart-13" },
  sky: { label: "Azul-claro", dot: "bg-chart-14", swatch: "before:bg-chart-14" },
  green: { label: "Verde", dot: "bg-chart-15", swatch: "before:bg-chart-15" },
  lime: { label: "Verde-limão", dot: "bg-chart-16", swatch: "before:bg-chart-16" },
  magenta: { label: "Magenta", dot: "bg-chart-17", swatch: "before:bg-chart-17" },
  wine: { label: "Vinho", dot: "bg-chart-18", swatch: "before:bg-chart-18" },
};

export type CategoryColor = keyof typeof colors;

export const categoryColors = Object.keys(colors) as CategoryColor[];

export interface Category {
  id: string;
  name: string;
  color: CategoryColor;
  commitment: boolean;
  transactionCount: number;
  ruleCount: number;
}

export function leastUsedColor(categories: Category[]) {
  const uses = (color: CategoryColor) =>
    categories.filter((category) => category.color === color).length;
  return categoryColors.reduce((least, color) => (uses(color) < uses(least) ? color : least));
}

export const categoriesQueryKey = ["categories"] as const;
