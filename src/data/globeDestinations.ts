export interface GlobeDestination {
  id: string;
  name: string;
  regionId: string;
  regionLabel: string;
  subtitle: string;
  isOcean?: boolean;
  isIndia?: boolean;
  lat: number;
  lon: number;
}

export interface GlideTarget {
  id: string;
  label: string;
  regionId: string;
  lat: number;
  lon: number;
  distance: number;
  subtitle: string;
}

export const GLIDE_TARGETS: GlideTarget[] = [
  {
    id: 'india',
    label: 'India',
    regionId: 'india',
    lat: 21.8,
    lon: 78.9,
    distance: 2.38,
    subtitle: '36 states & UTs · 847 study notes',
  },
  {
    id: 'asia',
    label: 'Asia',
    regionId: 'asia',
    lat: 34.0,
    lon: 96.0,
    distance: 2.85,
    subtitle: 'Countries, capitals & physical relief',
  },
  {
    id: 'europe',
    label: 'Europe',
    regionId: 'europe',
    lat: 51.0,
    lon: 14.0,
    distance: 2.55,
    subtitle: 'Rivers, unions & modern history',
  },
  {
    id: 'africa',
    label: 'Africa',
    regionId: 'africa',
    lat: 6.0,
    lon: 20.0,
    distance: 2.85,
    subtitle: 'Sahara, Nile, Rift Valley & minerals',
  },
  {
    id: 'north-america',
    label: 'N. America',
    regionId: 'north-america',
    lat: 41.0,
    lon: -98.0,
    distance: 2.85,
    subtitle: 'Rockies, Great Lakes & plains',
  },
  {
    id: 'south-america',
    label: 'S. America',
    regionId: 'south-america',
    lat: -16.0,
    lon: -59.0,
    distance: 2.75,
    subtitle: 'Amazon, Andes & Lithium Triangle',
  },
  {
    id: 'oceania',
    label: 'Oceania',
    regionId: 'oceania',
    lat: -25.0,
    lon: 136.0,
    distance: 2.75,
    subtitle: 'Outback, reefs & Pacific islands',
  },
];

// ISO 3166-1 numeric code -> AtlasQuiz continent / target region
const EUROPE_IDS = new Set([
  '008', '020', '040', '056', '070', '100', '112', '191', '203', '208', '233',
  '246', '250', '276', '292', '300', '336', '348', '352', '372', '380', '428',
  '438', '440', '442', '470', '492', '498', '499', '528', '578', '616', '620',
  '642', '674', '688', '703', '705', '724', '752', '756', '804', '807', '826',
  '831', '832', '833', '234',
]);

const AFRICA_IDS = new Set([
  '012', '024', '072', '108', '120', '132', '140', '148', '174', '178', '180',
  '204', '226', '231', '232', '262', '266', '270', '288', '324', '384', '404',
  '426', '430', '434', '450', '454', '466', '478', '480', '504', '508', '516',
  '562', '566', '624', '646', '678', '686', '690', '694', '706', '710', '716',
  '728', '729', '732', '748', '768', '788', '800', '818', '834', '854', '894',
]);

const ASIA_IDS = new Set([
  '004', '031', '048', '050', '051', '064', '096', '104', '116', '144', '156',
  '158', '196', '268', '356', '360', '364', '368', '376', '392', '398', '400',
  '408', '410', '414', '417', '418', '422', '458', '462', '496', '512', '524',
  '586', '608', '626', '634', '643', '682', '702', '704', '760', '762', '764',
  '784', '792', '795', '860', '887', '275',
]);

const NORTH_AMERICA_IDS = new Set([
  '028', '044', '052', '084', '124', '188', '192', '212', '214', '222', '304',
  '308', '320', '332', '340', '388', '484', '558', '591', '630', '659', '662',
  '670', '780', '840',
]);

const SOUTH_AMERICA_IDS = new Set([
  '032', '068', '076', '152', '170', '218', '238', '254', '328', '600', '604',
  '740', '858', '862',
]);

const OCEANIA_IDS = new Set([
  '036', '090', '242', '296', '520', '540', '548', '554', '583', '584', '585',
  '598', '776', '798', '882',
]);

export function resolveCountryDestination(
  isoId: string,
  rawName: string,
  lat: number,
  lon: number,
): GlobeDestination {
  const padded = String(isoId ?? '').padStart(3, '0');
  const cleanName =
    rawName === 'United States of America'
      ? 'United States'
      : rawName === 'W. Sahara'
        ? 'Western Sahara'
        : rawName === 'Dem. Rep. Congo'
          ? 'DR Congo'
          : rawName === 'Central African Rep.'
            ? 'Central African Republic'
            : rawName === 'Bosnia and Herz.'
              ? 'Bosnia & Herzegovina'
              : rawName === 'Eq. Guinea'
                ? 'Equatorial Guinea'
                : rawName === 'S. Sudan'
                  ? 'South Sudan'
                  : rawName || 'World Atlas';

  if (padded === '356' || cleanName === 'India') {
    return {
      id: 'india',
      name: 'India',
      regionId: 'india',
      regionLabel: 'National Atlas',
      subtitle: '28 states, 8 UTs & 847 study notes',
      isIndia: true,
      lat,
      lon,
    };
  }

  // Russia spans Europe and Asia — route western half to Europe, eastern half to Asia
  if (padded === '643') {
    const isEuroRussia = lon < 60;
    return {
      id: 'ru',
      name: 'Russia',
      regionId: isEuroRussia ? 'europe' : 'asia',
      regionLabel: isEuroRussia ? 'Europe · Eurasia' : 'Asia · Eurasia',
      subtitle: isEuroRussia ? 'Explore Europe & Eurasia map' : 'Explore Asia & Siberia map',
      lat,
      lon,
    };
  }

  if (padded === '010' || cleanName === 'Antarctica') {
    return {
      id: 'antarctica',
      name: 'Antarctica',
      regionId: 'world',
      regionLabel: 'Polar Region',
      subtitle: 'Open full World Atlas',
      lat,
      lon,
    };
  }

  if (EUROPE_IDS.has(padded)) {
    return {
      id: padded,
      name: cleanName,
      regionId: 'europe',
      regionLabel: 'Europe',
      subtitle: 'Land in Europe map & study notes',
      lat,
      lon,
    };
  }
  if (AFRICA_IDS.has(padded)) {
    return {
      id: padded,
      name: cleanName,
      regionId: 'africa',
      regionLabel: 'Africa',
      subtitle: 'Land in Africa map & study notes',
      lat,
      lon,
    };
  }
  if (ASIA_IDS.has(padded)) {
    return {
      id: padded,
      name: cleanName,
      regionId: 'asia',
      regionLabel: 'Asia',
      subtitle: 'Land in Asia map & study notes',
      lat,
      lon,
    };
  }
  if (NORTH_AMERICA_IDS.has(padded)) {
    return {
      id: padded,
      name: cleanName,
      regionId: 'north-america',
      regionLabel: 'North America',
      subtitle: 'Land in North America map & notes',
      lat,
      lon,
    };
  }
  if (SOUTH_AMERICA_IDS.has(padded)) {
    return {
      id: padded,
      name: cleanName,
      regionId: 'south-america',
      regionLabel: 'South America',
      subtitle: 'Land in South America map & notes',
      lat,
      lon,
    };
  }
  if (OCEANIA_IDS.has(padded)) {
    return {
      id: padded,
      name: cleanName,
      regionId: 'oceania',
      regionLabel: 'Oceania',
      subtitle: 'Land in Oceania map & notes',
      lat,
      lon,
    };
  }

  return {
    id: padded || 'world',
    name: cleanName,
    regionId: 'world',
    regionLabel: 'World Atlas',
    subtitle: 'Open full interactive World Atlas',
    lat,
    lon,
  };
}

export function resolveOceanName(lat: number, lon: number): GlobeDestination {
  let name = 'Global Ocean';
  let subtitle = 'Open full 256-country World Atlas';

  if (lat > 66.5) {
    name = 'Arctic Ocean';
  } else if (lat < -60) {
    name = 'Southern Ocean';
  } else if (lon >= 20 && lon <= 146 && lat < 30 && lat >= -60) {
    name = 'Indian Ocean';
    subtitle = 'Monsoon routes, straits & World Atlas';
  } else if (lon > -70 && lon < 20) {
    name = 'Atlantic Ocean';
  } else if (lon <= -70 && lat > 18 && lon > -98) {
    name = 'Atlantic Ocean';
  } else {
    name = 'Pacific Ocean';
  }

  return {
    id: `ocean-${name.toLowerCase().replace(/\s+/g, '-')}`,
    name,
    regionId: 'world',
    regionLabel: 'Open World Atlas',
    subtitle,
    isOcean: true,
    lat,
    lon,
  };
}

export function formatCoordinates(lat: number, lon: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lonDir = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(1)}°${latDir} · ${Math.abs(lon).toFixed(1)}°${lonDir}`;
}
