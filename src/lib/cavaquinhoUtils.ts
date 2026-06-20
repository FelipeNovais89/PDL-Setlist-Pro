
export interface CavNote {
  string: number;
  fret: number;
  semitone: number;
  original: string;
}

const TUNING = [50, 47, 43, 38]; // Corda 1 (D4), 2 (B3), 3 (G3), 4 (D3)

export function getSemitone(string: number, fret: number): number {
  return TUNING[string - 1] + fret;
}

export function getAllPositions(targetSemitone: number): { string: number; fret: number }[] {
  const positions: { string: number; fret: number }[] = [];
  for (let s = 1; s <= 4; s++) {
    const f = targetSemitone - TUNING[s - 1];
    if (f >= 0 && f <= 22) {
      positions.push({ string: s, fret: f });
    }
  }
  return positions;
}

export function transposeCavTabLine(line: string, semitones: number): string {
  if (!line.startsWith("T|")) return line;

  const parts = line.slice(2).split(/(\s+)/);
  const notes: CavNote[] = [];
  const partMap: { type: 'note' | 'space', value: string, index?: number }[] = [];

  parts.forEach(part => {
    if (part.trim() === "") {
      partMap.push({ type: 'space', value: part });
    } else {
      const match = part.match(/^([1-4])(\d{1,2})$/);
      if (match) {
        const string = parseInt(match[1]);
        const fret = parseInt(match[2]);
        const semitone = getSemitone(string, fret);
        notes.push({ string, fret, semitone, original: part });
        partMap.push({ type: 'note', value: part, index: notes.length - 1 });
      } else {
        partMap.push({ type: 'space', value: part }); // Non-note content treated as space/static
      }
    }
  });

  if (notes.length === 0) return line;

  // Find all possible positions for each note
  const possiblePositions = notes.map(note => {
    const target = note.semitone + semitones;
    let positions = getAllPositions(target);
    
    if (positions.length === 0) {
      // Try octaves
      for (let offset = 1; offset <= 2; offset++) {
        positions = getAllPositions(target + offset * 12);
        if (positions.length > 0) break;
        positions = getAllPositions(target - offset * 12);
        if (positions.length > 0) break;
      }
    }

    return {
      note: note,
      positions: positions
    };
  });

  const n = possiblePositions.length;
  // Initialize DP table
  // dp[i][j] = min cost to reach note i with position j
  const dp: number[][] = Array.from({ length: n }, () => []);
  const parent: number[][] = Array.from({ length: n }, () => []);

  // Base case: first note
  possiblePositions[0].positions.forEach((_, idx) => {
    dp[0][idx] = 0;
  });
  if (possiblePositions[0].positions.length === 0) {
    dp[0][0] = 0; // Error state
  }

  // Iterate notes
  for (let i = 1; i < n; i++) {
    const currPool = possiblePositions[i].positions;
    const prevPool = possiblePositions[i-1].positions;

    if (currPool.length === 0) {
        // Current note is an error, carry over min cost from previous
        dp[i][0] = Math.min(...(dp[i-1].length > 0 ? dp[i-1] : [0]));
        parent[i][0] = dp[i-1].indexOf(dp[i][0]);
        continue;
    }

    currPool.forEach((curr, currIdx) => {
        let minCost = Infinity;
        let bestPrevIdx = -1;

        if (prevPool.length === 0) {
            minCost = 0;
            bestPrevIdx = 0;
        } else {
            prevPool.forEach((prev, prevIdx) => {
                const cost = dp[i-1][prevIdx] + Math.abs(curr.fret - prev.fret);
                if (cost < minCost) {
                    minCost = cost;
                    bestPrevIdx = prevIdx;
                } else if (cost === minCost) {
                    // Tie-breaker: prefer same string as original
                    if (curr.string === notes[i].string) {
                        bestPrevIdx = prevIdx;
                    }
                }
            });
        }
        dp[i][currIdx] = minCost;
        parent[i][currIdx] = bestPrevIdx;
    });
  }

  // Find best final state
  let lastIdx = 0;
  let minFinalCost = Infinity;
  const finalPool = possiblePositions[n-1].positions;
  if (finalPool.length > 0) {
    finalPool.forEach((_, idx) => {
      if (dp[n-1][idx] < minFinalCost) {
        minFinalCost = dp[n-1][idx];
        lastIdx = idx;
      }
    });
  }

  // Backtrack
  const chosenPositions: ({ string: number; fret: number, error?: boolean } | null)[] = new Array(n).fill(null);
  for (let i = n - 1; i >= 0; i--) {
    const pool = possiblePositions[i].positions;
    if (pool.length > 0) {
      chosenPositions[i] = pool[lastIdx];
      lastIdx = parent[i][lastIdx];
    } else {
      chosenPositions[i] = { string: notes[i].string, fret: notes[i].fret, error: true };
      lastIdx = parent[i] ? parent[i][0] : 0;
    }
  }

  // Reconstruct line
  let result = "T|";
  partMap.forEach(part => {
    if (part.type === 'space') {
      result += part.value;
    } else if (part.index !== undefined) {
      const pos = chosenPositions[part.index];
      if (!pos) {
          result += notes[part.index].original;
      } else if (pos.error) {
        result += `[ERR:${notes[part.index].original}]`;
      } else {
        result += `${pos.string}${pos.fret}`;
      }
    }
  });

  return result;
}
