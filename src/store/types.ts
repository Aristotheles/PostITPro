import { DEFAULT_THEME, ThemeName } from "../themes/theme";

export type NoteType = "text" | "checklist" | "code";
export type PaperStyle = "blank" | "lined" | "squared" | "dotted";

export interface ChecklistItem {
  id: string;
  text: string;
  checked: boolean;
}

export interface Note {
  id: string;
  type: NoteType;
  title: string;
  contentHtml: string;
  items?: ChecklistItem[];
  colorIndex: number;
  paper: PaperStyle;
  win: { x: number; y: number; w: number; h: number };
  opacity: number;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
  deleted: boolean;
  isOpen: boolean;
  brightness?: number;
}

export interface Settings {
  theme: ThemeName;
  defaultPaper: PaperStyle;
  alwaysOnTopDefault: boolean;
  localNtePath: string;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: DEFAULT_THEME,
  defaultPaper: "blank",
  alwaysOnTopDefault: false,
  localNtePath: "",
};

export function createNote(overrides?: Partial<Note>): Note {
  return {
    id: crypto.randomUUID(),
    type: "text",
    title: "",
    contentHtml: "",
    items: [],
    colorIndex: 0,
    paper: "blank",
    win: { x: 100, y: 100, w: 280, h: 320 },
    opacity: 100,
    pinned: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    deleted: false,
    isOpen: true,
    ...overrides,
  };
}
