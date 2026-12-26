export type UniverseStopId = 'overview' | 'earth' | 'continents' | 'mastery';

export interface UniverseStopMeta {
  id: UniverseStopId;
  order: number;
  labelEn: string;
  labelHi: string;
  kickerEn: string;
  kickerHi: string;
  titleEn: string;
  titleHi: string;
  subtitleEn: string;
  subtitleHi: string;
  ctaLabelEn: string;
  ctaLabelHi: string;
  cameraPos: [number, number, number];
  lookAt: [number, number, number];
}

// 3 living galaxies arranged in deep space (inspired by orbital solar-system tour choreography)
export const GALAXY_CENTERS = {
  earth: [-4.6, -0.35, 0.4] as [number, number, number],
  continents: [6.0, 2.3, -4.6] as [number, number, number],
  mastery: [4.2, -3.1, 2.6] as [number, number, number],
} as const;

export const UNIVERSE_STOPS: UniverseStopMeta[] = [
  {
    id: 'overview',
    order: 0,
    labelEn: 'Universe',
    labelHi: 'यूनिवर्स',
    kickerEn: '1 Lakh+ students already using · Class 7–12 & UPSC',
    kickerHi: '1 लाख+ छात्र पहले से उपयोग कर रहे हैं · कक्षा 7–12 और UPSC',
    titleEn: 'Explore the MapSingh Universe',
    titleHi: 'MapSingh यूनिवर्स की यात्रा करें',
    subtitleEn:
      'Three living galaxies connecting 45 interactive SVG maps, 36 Indian state dossiers, NCERT & PYQ drills, and your AI Geography Coach.',
    subtitleHi:
      '45 इंटरैक्टिव मानचित्रों, 36 राज्य डोज़ियर, NCERT व PYQ अभ्यास और AI भूगोल कोच से जुड़ी तीन जीवंत आकाशगंगाएँ।',
    ctaLabelEn: 'Start the tour',
    ctaLabelHi: 'यात्रा शुरू करें',
    cameraPos: [-3.4, 4.6, 25.0],
    lookAt: [-3.8, -0.4, -0.4],
  },
  {
    id: 'earth',
    order: 1,
    labelEn: 'Earth & India',
    labelHi: 'पृथ्वी और भारत',
    kickerEn: 'System 01 · MapSingh India & Physical',
    kickerHi: 'सौरमंडल 01 · MapSingh भारत एवं भौतिक',
    titleEn: 'India & Earth · MapSingh',
    titleHi: 'भारत और पृथ्वी · MapSingh',
    subtitleEn:
      'Master all 36 Indian states and UTs, major rivers, mountain passes, and capitals with active map recall and live relief.',
    subtitleHi:
      'सभी 36 भारतीय राज्यों व केंद्र शासित प्रदेशों, प्रमुख नदियों, दर्रों और राजधानियों का इंटरैक्टिव अभ्यास करें।',
    ctaLabelEn: 'Start Studying India',
    ctaLabelHi: 'भारत अध्ययन शुरू करें',
    cameraPos: [-4.6, 0.9, 8.2],
    lookAt: [-4.8, -0.55, 0.4],
  },
  {
    id: 'continents',
    order: 2,
    labelEn: 'World & AI',
    labelHi: 'विश्व और AI',
    kickerEn: 'System 02 · Global Continents & AI Coach',
    kickerHi: 'सौरमंडल 02 · विश्व महाद्वीप और AI कोच',
    titleEn: 'World Continents & Coach',
    titleHi: 'विश्व महाद्वीप और AI कोच',
    subtitleEn:
      'Orbit from Asia and Europe to the Americas, Africa, and Oceania — backed by instant bilingual explanations from your AI Geography Coach.',
    subtitleHi:
      'एशिया और यूरोप से अमेरिका, अफ्रीका और ओशिनिया तक अभ्यास करें — अपने द्विभाषी AI भूगोल कोच के साथ।',
    ctaLabelEn: 'Open World Map',
    ctaLabelHi: 'विश्व मानचित्र खोलें',
    cameraPos: [5.4, 4.9, 7.2],
    lookAt: [5.2, 1.5, -4.6],
  },
  {
    id: 'mastery',
    order: 3,
    labelEn: 'Exam Orbit',
    labelHi: 'परीक्षा कक्षा',
    kickerEn: 'System 03 · NCERT, PYQs & Progress Orbit',
    kickerHi: 'सौरमंडल 03 · NCERT, PYQ और प्रगति कक्षा',
    titleEn: 'Your Journey Around the Sun',
    titleHi: 'सूर्य के चारों ओर आपकी यात्रा',
    subtitleEn:
      'Track daily quiz streaks, accuracy, and exam readiness across CBSE Class 7–12, UPSC Prelims, SSC, and Defence PYQs.',
    subtitleHi:
      'CBSE कक्षा 7–12, UPSC प्रीलिम्स, SSC और रक्षा परीक्षाओं के लिए अपनी दैनिक स्ट्रीक व सटीकता ट्रैक करें।',
    ctaLabelEn: 'Open NCERT & PYQs',
    ctaLabelHi: 'NCERT व PYQ बैंक खोलें',
    cameraPos: [0.6, -1.0, 14.0],
    lookAt: [2.7, -4.15, 2.6],
  },
];

export const UNIVERSE_STOP_ORDER: UniverseStopId[] = ['overview', 'earth', 'continents', 'mastery'];

export interface OrbitalBarDatum {
  height: number; // 0.12 to 1.45
  highlighted: boolean;
}

/**
 * Generates deterministic orbital bar heights for Galaxy 3.
 * Uses real student attempt timestamps when signed in; otherwise renders
 * a balanced curriculum readiness silhouette (zero fabricated user stats).
 */
export function buildOrbitalBars(attemptTimestamps?: number[], count = 48): OrbitalBarDatum[] {
  if (attemptTimestamps && attemptTimestamps.length > 0) {
    const now = Date.now();
    const dayMs = 86400000;
    const buckets = new Array<number>(count).fill(0);
    for (const ts of attemptTimestamps) {
      const daysAgo = Math.floor((now - ts) / dayMs);
      if (daysAgo >= 0 && daysAgo < count) {
        const idx = count - 1 - daysAgo;
        buckets[idx] += 1;
      }
    }
    const maxVal = Math.max(1, ...buckets);
    return buckets.map((val, i) => ({
      height: val > 0 ? 0.28 + (val / maxVal) * 1.18 : 0.11 + ((i * 7) % 5) * 0.018,
      highlighted: val > 0,
    }));
  }

  // Calm curriculum silhouette representing 45 interactive maps across 4 exam tracks
  const bars: OrbitalBarDatum[] = [];
  for (let i = 0; i < count; i++) {
    const wave =
      0.5 +
      0.34 * Math.sin(i * 0.42) +
      0.24 * Math.cos(i * 0.91 + 0.6) +
      0.14 * Math.sin(i * 1.7 + 1.2);
    const peak = i === 11 || i === 23 || i === 35 || i === 44;
    const height = peak ? 1.18 : 0.14 + Math.max(0, wave) * 0.64;
    bars.push({
      height,
      highlighted: peak || i % 9 === 3,
    });
  }
  return bars;
}
