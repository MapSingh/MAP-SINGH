import type { ExamTrackId } from './exams';

export interface StudyPreset {
  id: string;
  title: string;
  subtitle: string;
  action: 'pyq-view' | 'quiz';
  regionId: string;
  mode: 'map' | 'mcq';
  subject: string;
  topic: string;
  classLevel: number | 'all';
  examTrack?: ExamTrackId;
  desiredCount: number | 'all';
}

export const STUDY_PRESETS: StudyPreset[] = [
  {
    id: 'ncert-pyq-bank',
    title: 'NCERT & PYQ Mode',
    subtitle: 'Board & competitive exam bank',
    action: 'pyq-view',
    regionId: 'india',
    mode: 'map',
    subject: 'all',
    topic: 'all',
    classLevel: 'all',
    examTrack: 'all',
    desiredCount: 'all',
  },
  {
    id: 'cbse-10-india',
    title: 'Class 10 Board Work',
    subtitle: 'India · Dams, mines, INC & ports',
    action: 'quiz',
    regionId: 'india',
    mode: 'map',
    subject: 'all',
    topic: 'all',
    classLevel: 10,
    examTrack: 'class-10',
    desiredCount: 15,
  },
  {
    id: 'upsc-class-12',
    title: 'Class 12 & UPSC Prep',
    subtitle: 'India · History, polity & minerals',
    action: 'quiz',
    regionId: 'india',
    mode: 'mcq',
    subject: 'all',
    topic: 'all',
    classLevel: 12,
    examTrack: 'upsc',
    desiredCount: 12,
  },
  {
    id: 'world-capitals',
    title: 'World Atlas Challenge',
    subtitle: 'Global · Capitals, rivers & minerals',
    action: 'quiz',
    regionId: 'world',
    mode: 'mcq',
    subject: 'all',
    topic: 'all',
    classLevel: 'all',
    desiredCount: 10,
  },
];
