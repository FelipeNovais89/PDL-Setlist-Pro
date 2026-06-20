import { Note } from "./types";

export const NOTE_SEQ_SHARP: Note[] = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const NOTE_SEQ_FLAT: Note[] = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

export const NOTE_TO_INDEX: Record<string, number> = {
  "C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4,
  "F": 5, "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8,
  "A": 9, "A#": 10, "Bb": 10, "B": 11,
};

export const CHROMATIC_ORDER = ["C", "C#", "Db", "D", "D#", "Eb", "E", "F", "F#", "Gb", "G", "G#", "Ab", "A", "A#", "Bb", "B"];
export const MAJOR_TONES: string[] = CHROMATIC_ORDER;
export const MINOR_TONES: string[] = CHROMATIC_ORDER.map(t => t + "m");

export const TONE_OPTIONS: string[] = [...MAJOR_TONES, ...MINOR_TONES];

export const PDL_GROUP_ID = "pdl-default";
export const PDL_GROUP_NAME = "PDL - Pagode do Vale";
