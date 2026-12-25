import fs from 'node:fs';
import path from 'node:path';
import type { MapQuestion, McqQuestion } from '../data/questions';
import { sql, usesDatabase } from '../lib/db';
import {
  focusesAreSameRequest,
  normalizeFocusKey,
  questionPromptOverlap,
  studentPromptLooksProper,
} from './generatedQuestionFocus';
import { questionIsBankReady } from './hindiQuality';

export interface StoredQuestionSet {
  id: string;
  regionId: string;
  mode: 'map' | 'mcq' | 'both';
  studentPrompt: string;
  customFocus: string;
  examTrack: string;
  mapQuestions: MapQuestion[];
  mcqQuestions: McqQuestion[];
  createdAt: string;
}

const TABLE_SQL = `
create table if not exists generated_question_sets (
  id text primary key,
  region_id text not null,
  mode text not null,
  focus_key text not null,
  student_prompt text not null,
  custom_focus text not null,
  exam_track text not null default 'all',
  payload jsonb not null,
  created_at timestamptz not null default now()
)`;

export class GeneratedQuestionStore {
  private readonly filePath: string;
  private readonly useDatabase: boolean;
  private memory: StoredQuestionSet[] = [];
  private ready: Promise<void> | null = null;

  constructor(storeDir?: string) {
    const dir = storeDir ?? process.env.BILLING_STORE_PATH?.trim() ?? path.resolve(process.cwd(), '.data');
    this.filePath = path.join(dir, 'generated-question-sets.json');
    this.useDatabase = !storeDir && usesDatabase();
    if (!this.useDatabase) this.memory = this.loadFile();
  }

  async findReusable(params: {
    regionId: string;
    mode: 'map' | 'mcq' | 'both';
    studentPrompt: string;
    customFocus?: string;
    examTrack?: string;
  }): Promise<StoredQuestionSet | null> {
    await this.ensureReady();
    const sets = await this.listForRegion(params.regionId);
    const matches = sets.filter((set) => {
      if (params.mode !== 'both' && set.mode !== 'both' && set.mode !== params.mode) return false;
      if (params.examTrack && set.examTrack && params.examTrack !== set.examTrack) return false;
      if (!studentPromptLooksProper(set.studentPrompt)) return false;
      if (![...set.mapQuestions, ...set.mcqQuestions].every(questionIsBankReady)) return false;
      return focusesAreSameRequest(params.studentPrompt, set.studentPrompt);
    });
    matches.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return matches[0] ?? null;
  }

  async findConflictingSet(params: {
    regionId: string;
    studentPrompt: string;
    prompts: readonly string[];
  }): Promise<StoredQuestionSet | null> {
    await this.ensureReady();
    const sets = await this.listForRegion(params.regionId);
    for (const set of sets) {
      if (focusesAreSameRequest(params.studentPrompt, set.studentPrompt)) continue;
      const storedPrompts = [
        ...set.mapQuestions.map((q) => q.prompt),
        ...set.mcqQuestions.map((q) => q.prompt),
      ];
      if (questionPromptOverlap(params.prompts, storedPrompts) >= 0.5) return set;
    }
    return null;
  }

  async save(set: StoredQuestionSet): Promise<void> {
    const questions = [...set.mapQuestions, ...set.mcqQuestions];
    if (!studentPromptLooksProper(set.studentPrompt) || questions.length === 0 || !questions.every(questionIsBankReady)) {
      throw new Error('Refusing to store AI questions that are incomplete or not proper quiz questions.');
    }
    await this.ensureReady();
    if (this.useDatabase) {
      await sql(
        `insert into generated_question_sets
          (id, region_id, mode, focus_key, student_prompt, custom_focus, exam_track, payload, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::timestamptz)
         on conflict (id) do update set payload = excluded.payload`,
        [
          set.id,
          set.regionId,
          set.mode,
          normalizeFocusKey(set.studentPrompt),
          set.studentPrompt,
          set.customFocus,
          set.examTrack,
          JSON.stringify({
            mapQuestions: set.mapQuestions,
            mcqQuestions: set.mcqQuestions,
          }),
          set.createdAt,
        ],
      );
      return;
    }
    this.memory = [...this.memory.filter((item) => item.id !== set.id), set];
    this.persistFile();
  }

  private async ensureReady(): Promise<void> {
    if (!this.ready) {
      this.ready = this.prepare().catch((error) => {
        this.ready = null;
        throw error;
      });
    }
    await this.ready;
  }

  private async prepare(): Promise<void> {
    if (!this.useDatabase) return;
    await sql(TABLE_SQL);
  }

  private async listForRegion(regionId: string): Promise<StoredQuestionSet[]> {
    if (this.useDatabase) {
      const rows = await sql<{
        id: string;
        region_id: string;
        mode: StoredQuestionSet['mode'];
        student_prompt: string;
        custom_focus: string;
        exam_track: string;
        payload: { mapQuestions?: MapQuestion[]; mcqQuestions?: McqQuestion[] } | string;
        created_at: string | Date;
      }>(
        `select id, region_id, mode, student_prompt, custom_focus, exam_track, payload, created_at
         from generated_question_sets
         where region_id = $1
         order by created_at asc`,
        [regionId],
      );
      return rows.map((row) => {
        const payload = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
        return {
          id: row.id,
          regionId: row.region_id,
          mode: row.mode,
          studentPrompt: row.student_prompt,
          customFocus: row.custom_focus,
          examTrack: row.exam_track,
          mapQuestions: Array.isArray(payload?.mapQuestions) ? payload.mapQuestions : [],
          mcqQuestions: Array.isArray(payload?.mcqQuestions) ? payload.mcqQuestions : [],
          createdAt: new Date(row.created_at).toISOString(),
        };
      });
    }
    return this.memory.filter((set) => set.regionId === regionId);
  }

  private loadFile(): StoredQuestionSet[] {
    try {
      if (!fs.existsSync(this.filePath)) return [];
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as StoredQuestionSet[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private persistFile(): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.memory), 'utf8');
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      console.warn(
        '[questions] Could not persist generated questions:',
        err instanceof Error ? err.message : err,
      );
    }
  }
}
