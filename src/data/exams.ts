export type ExamTag = 'ncert' | 'cbse-10' | 'cbse-12' | 'upsc' | 'ssc' | 'nda-cds';

export type ExamTrackId =
  | 'all'
  | 'class-7'
  | 'class-8'
  | 'class-9'
  | 'class-10'
  | 'class-11'
  | 'class-12'
  | 'upsc'
  | 'ssc'
  | 'nda-cds';

export interface ExamTrack {
  id: ExamTrackId;
  label: string;
  shortLabel: string;
  group: 'class' | 'exam';
  classLevel?: number;
  examTag?: ExamTag;
  description: string;
}

export const EXAM_TRACKS: ExamTrack[] = [
  {
    id: 'class-7',
    label: 'Class 7 (NCERT)',
    shortLabel: 'Class 7',
    group: 'class',
    classLevel: 7,
    examTag: 'ncert',
    description: 'Medieval India, environment, and state governments',
  },
  {
    id: 'class-8',
    label: 'Class 8 (NCERT)',
    shortLabel: 'Class 8',
    group: 'class',
    classLevel: 8,
    examTag: 'ncert',
    description: 'Resources, 1857 revolt, modern history, and Constitution',
  },
  {
    id: 'class-9',
    label: 'Class 9 (NCERT)',
    shortLabel: 'Class 9',
    group: 'class',
    classLevel: 9,
    examTag: 'ncert',
    description: 'India size, drainage, climate, democracy, and modern Europe',
  },
  {
    id: 'class-10',
    label: 'Class 10 Board (NCERT)',
    shortLabel: 'Class 10 Board',
    group: 'class',
    classLevel: 10,
    examTag: 'cbse-10',
    description: 'Complete CBSE 10th map work, nationalism, mines, dams & ports',
  },
  {
    id: 'class-11',
    label: 'Class 11 (NCERT)',
    shortLabel: 'Class 11',
    group: 'class',
    classLevel: 11,
    examTag: 'ncert',
    description: 'Indian physical geography, rivers, soils, and Indian Constitution',
  },
  {
    id: 'class-12',
    label: 'Class 12 Board (NCERT)',
    shortLabel: 'Class 12 Board',
    group: 'class',
    classLevel: 12,
    examTag: 'cbse-12',
    description: 'India People & Economy, minerals, steel plants, and Themes in History',
  },
  {
    id: 'upsc',
    label: 'UPSC Prelims (CSE)',
    shortLabel: 'UPSC Prelims',
    group: 'exam',
    examTag: 'upsc',
    description: 'High-yield passes, parks, wetlands, articles, edicts & chronology',
  },
  {
    id: 'ssc',
    label: 'SSC / State PSC',
    shortLabel: 'SSC / State PSC',
    group: 'exam',
    examTag: 'ssc',
    description: 'Capitals, dams, national parks, ports, polity & static GK',
  },
  {
    id: 'nda-cds',
    label: 'NDA / CDS Defence',
    shortLabel: 'NDA / CDS',
    group: 'exam',
    examTag: 'nda-cds',
    description: 'Frontiers, channels, straits, physical relief & modern history',
  },
];

export const EXAM_TRACK_BY_ID: Record<string, ExamTrack> = EXAM_TRACKS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<string, ExamTrack>,
);

export function getExamTrackLabel(id: ExamTrackId): string {
  if (id === 'all') return 'All Classes & Exams';
  return EXAM_TRACK_BY_ID[id]?.shortLabel ?? id;
}

export function isCompetitiveExam(id: ExamTrackId): boolean {
  return id === 'upsc' || id === 'ssc' || id === 'nda-cds';
}
