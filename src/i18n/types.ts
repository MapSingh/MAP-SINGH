export type Language = 'en' | 'hi';

export interface LanguageOption {
  code: Language;
  nativeLabel: string;
  shortLabel: string;
  englishLabel: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'en', nativeLabel: 'English', shortLabel: 'EN', englishLabel: 'English' },
  { code: 'hi', nativeLabel: 'हिन्दी', shortLabel: 'हिं', englishLabel: 'Hindi' },
];
