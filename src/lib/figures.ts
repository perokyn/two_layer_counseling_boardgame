export type ClientFigureId = "fox" | "bunny" | "bear" | "otter";

export type FigureMeta = {
  id: string;
  name: string;
  tagline: string;
  src: string;
  accent: string;
};

export const COUNSELOR_FIGURE: FigureMeta = {
  id: "counselor",
  name: "Owl",
  tagline: "Calm guide",
  src: "/assets/game/figures/counselor.png",
  accent: "#305e62",
};

export const CLIENT_FIGURES: readonly (FigureMeta & { id: ClientFigureId })[] =
  [
    {
      id: "fox",
      name: "Fox",
      tagline: "Curious & warm",
      src: "/assets/game/figures/fox.png",
      accent: "#c9643b",
    },
    {
      id: "bunny",
      name: "Bunny",
      tagline: "Gentle & steady",
      src: "/assets/game/figures/bunny.png",
      accent: "#b58562",
    },
    {
      id: "bear",
      name: "Bear",
      tagline: "Grounded & kind",
      src: "/assets/game/figures/bear.png",
      accent: "#7a8c5e",
    },
    {
      id: "otter",
      name: "Otter",
      tagline: "Playful & bright",
      src: "/assets/game/figures/otter.png",
      accent: "#5e8694",
    },
  ];

export function isClientFigureId(value: unknown): value is ClientFigureId {
  return (
    value === "fox" ||
    value === "bunny" ||
    value === "bear" ||
    value === "otter"
  );
}

export function getClientFigure(id?: ClientFigureId | null) {
  return CLIENT_FIGURES.find((f) => f.id === id) ?? CLIENT_FIGURES[0];
}
