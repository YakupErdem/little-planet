/** Who lives on the planet and when they sing. The voices themselves are recordings (public/audio, sprite `sky`). */
export type Species = 'robin' | 'cardinal' | 'chickadee' | 'songSparrow' | 'dove' | 'meadowlark' | 'houseSparrow' | 'crow' | 'owl';
type Perch = 'canopy' | 'house' | 'meadow' | 'far';
export interface SpeciesDef {
  /** name in the sound library */ clip: string; perch: Perch; level: number;
  /** songs per bout, seconds between songs in a bout, mean rest between bouts */
  bout: [number, number]; gap: [number, number]; rest: number;
  /** chance that a neighbour answers */
  answer: number; night?: boolean; dawn: number;
}
export const SPECIES: Record<Species, SpeciesDef> = {
  robin: { clip: 'robin', perch: 'canopy', level: 0.8, bout: [1, 3], gap: [2.5, 6], rest: 26, answer: 0.45, dawn: 1 },
  cardinal: { clip: 'cardinal', perch: 'canopy', level: 0.85, bout: [3, 7], gap: [5, 10], rest: 55, answer: 0.5, dawn: 0.8 },
  chickadee: { clip: 'chickadee', perch: 'canopy', level: 0.6, bout: [2, 5], gap: [3.5, 7], rest: 34, answer: 0.5, dawn: 0.6 },
  songSparrow: { clip: 'sparrow', perch: 'meadow', level: 0.6, bout: [3, 8], gap: [5, 11], rest: 40, answer: 0.35, dawn: 0.9 },
  dove: { clip: 'dove', perch: 'house', level: 0.36, bout: [2, 6], gap: [6, 13], rest: 60, answer: 0.3, dawn: 0.5 },
  meadowlark: { clip: 'meadowlark', perch: 'meadow', level: 0.7, bout: [2, 5], gap: [7, 14], rest: 60, answer: 0.3, dawn: 0.6 },
  houseSparrow: { clip: 'housesparrow', perch: 'house', level: 0.42, bout: [2, 5], gap: [1.2, 4], rest: 20, answer: 0.5, dawn: 0.35 },
  crow: { clip: 'crow', perch: 'far', level: 0.5, bout: [1, 2], gap: [3, 8], rest: 95, answer: 0.35, dawn: 0.2 },
  owl: { clip: 'owl', perch: 'canopy', level: 0.42, bout: [1, 3], gap: [11, 24], rest: 45, answer: 0.5, night: true, dawn: 0 },
};
