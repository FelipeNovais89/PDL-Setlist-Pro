import { Note } from "../types";
import { NOTE_TO_INDEX, NOTE_SEQ_FLAT, NOTE_SEQ_SHARP } from "../constants";
import { transposeCavTabLine } from "./cavaquinhoUtils";

export function splitRootAndSuffix(chord: string): [string, string] {
  const match = chord.match(/^([A-G][#b]?)(.*)$/);
  if (!match) return [chord, ""];
  return [match[1], match[2]];
}

export function preferFlats(tone: string): boolean {
  const flatKeys = new Set([
    "F", "Bb", "Eb", "Ab", "Db", "Gb", "Cb",
    "Fm", "Bbm", "Ebm", "Abm", "Dbm", "Gbm", "Cbm",
  ]);
  return tone.includes("b") || flatKeys.has(tone);
}

export function getSemitoneDiff(fromTone: string, toTone: string): number {
  const a = fromTone.replace("m", "");
  const b = toTone.replace("m", "");
  
  const idxA = NOTE_TO_INDEX[a];
  const idxB = NOTE_TO_INDEX[b];
  
  if (idxA === undefined || idxB === undefined) return 0;
  return (idxB - idxA + 12) % 12;
}

export function transposeRoot(root: string, delta: number, useFlats: boolean): string {
  const idx = NOTE_TO_INDEX[root];
  if (idx === undefined) return root;
  const newIdx = (idx + delta) % 12;
  return (useFlats ? NOTE_SEQ_FLAT : NOTE_SEQ_SHARP)[newIdx];
}

export function transposeChordSymbol(chord: string, delta: number, useFlats: boolean): string {
  if (chord.includes("/")) {
    const [main, bass] = chord.split("/");
    const mainT = transposeChordSymbol(main, delta, useFlats);
    const [bassRoot, bassSuf] = splitRootAndSuffix(bass);
    const bassT = transposeRoot(bassRoot, delta, useFlats) + bassSuf;
    return `${mainT}/${bassT}`;
  }

  const [root, suffix] = splitRootAndSuffix(chord);
  const newRoot = transposeRoot(root, delta, useFlats);
  return newRoot + suffix;
}

export function transposeChordText(text: string, fromTone: string, toTone: string): string {
  const delta = getSemitoneDiff(fromTone, toTone);
  if (delta === 0) return text;

  const useFlats = preferFlats(toTone);
  const lines = text.split("\n");
  
  return lines.map(line => {
    if (line.startsWith("T|")) {
      return transposeCavTabLine(line, delta);
    }
    if (line.startsWith("|")) {
      const content = line.slice(1);
      // Regex to find chords: starts with A-G, optional # or b, followed by common chord suffixes
      // This is a simplified version of the Python regex
      return "|" + content.replace(/\b[A-G][#b]?[^\s]*\b/g, (match) => {
        return transposeChordSymbol(match, delta, useFlats);
      });
    }
    return line;
  }).join("\n");
}

export function stripChordMarkers(text: string): string {
  return text.split("\n").map(line => line.startsWith("|") ? line.slice(1) : line).join("\n");
}
