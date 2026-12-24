export type FactSubject = 'Geography' | 'History' | 'Civics' | 'Economy & Culture';

export interface UnitFact {
  capital?: string;
  clue: string;
  fact: string;
  /** Purpose-crafted, non-spoiler educational hint used during quizzes. */
  hint?: string;
  subject?: FactSubject;
  topic?: string;
  /** Relief, peaks, passes, plateaus, deserts, coasts, or straits. */
  physical?: string;
  /** Major rivers, dams, multipurpose projects, lakes, or waterfalls. */
  rivers?: string[];
  /** Named mines, mineral belts, coal fields, oil fields, and ores. */
  minerals?: string[];
  /** Soil types, leading crops, plantations, and notable GI-tagged produce. */
  crops?: string[];
  /** Steel plants, refineries, power plants, ports, textile/IT hubs. */
  industries?: string[];
  /** National parks, tiger/biosphere reserves, and Ramsar wetlands. */
  parks?: string[];
  /** Indus Valley, ancient, medieval, freedom movement, and UNESCO sites. */
  history?: string[];
  /** Key polity, capital, legislature, or administrative notes. */
  polity?: string;
  /** Bordering states, countries, or seas for geographic elimination. */
  neighbors?: string[];
  /** Concise Class 10/12 Board or UPSC exam memory anchor. */
  examTip?: string;
}
