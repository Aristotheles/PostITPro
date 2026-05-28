// 4 tema, her biri 6 renk palet
export type ThemeName = "cappuccino" | "matcha" | "lavender" | "espresso";

export interface ThemeColors {
  name: ThemeName;
  label: string;
  palette: string[]; // 6 renk
  text: string;
  textMuted: string;
  ui: string;       // başlık çubuğu, kenar
  uiHover: string;
  bg: string;       // yönetici pencere arka planı
}

export const THEMES: Record<ThemeName, ThemeColors> = {
  cappuccino: {
    name: "cappuccino",
    label: "Cappuccino",
    palette: ["#FFF8F0", "#FFE8CC", "#FFD4A8", "#F5C48A", "#E8A96E", "#C8845A"],
    text: "#3D2B1A",
    textMuted: "#8A6A52",
    ui: "#D4A574",
    uiHover: "#C8845A",
    bg: "#2C1A0E",
  },
  matcha: {
    name: "matcha",
    label: "Matcha",
    palette: ["#F0FFF4", "#CCFFE0", "#A8F5C4", "#7EE8A2", "#52D681", "#2EB85A"],
    text: "#1A3D28",
    textMuted: "#4A7A5A",
    ui: "#74C490",
    uiHover: "#52D681",
    bg: "#0E2C1A",
  },
  lavender: {
    name: "lavender",
    label: "Lavanta",
    palette: ["#F8F0FF", "#E8CCFF", "#D4A8FF", "#BA7EFF", "#A052F5", "#7C2ECC"],
    text: "#2A1A3D",
    textMuted: "#6A4A8A",
    ui: "#A074D4",
    uiHover: "#A052F5",
    bg: "#1A0E2C",
  },
  espresso: {
    name: "espresso",
    label: "Espresso",
    palette: ["#F5F0EB", "#E0D5C8", "#C8BAA8", "#A89478", "#887058", "#5A4030"],
    text: "#1A120A",
    textMuted: "#6A5040",
    ui: "#8A6A50",
    uiHover: "#6A5040",
    bg: "#120A04",
  },
};

export const DEFAULT_THEME: ThemeName = "cappuccino";
