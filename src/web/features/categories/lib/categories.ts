export const colors = {
  blue: { label: "Azul", dot: "bg-chart-1", swatch: "before:bg-chart-1" },
  pink: { label: "Rosa", dot: "bg-chart-2", swatch: "before:bg-chart-2" },
  yellow: { label: "Amarelo", dot: "bg-chart-3", swatch: "before:bg-chart-3" },
  purple: { label: "Roxo", dot: "bg-chart-4", swatch: "before:bg-chart-4" },
  orange: { label: "Laranja", dot: "bg-chart-5", swatch: "before:bg-chart-5" },
  teal: { label: "Verde-água", dot: "bg-chart-6", swatch: "before:bg-chart-6" },
};

export type CategoryColor = keyof typeof colors;

export const categoryColors = Object.keys(colors) as CategoryColor[];

export interface Category {
  id: string;
  name: string;
  color: CategoryColor;
  transactionCount: number;
  ruleCount: number;
}

export const categoriesQueryKey = ["categories"] as const;
