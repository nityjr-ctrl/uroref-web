// Structured data (schema.org) shared by the Astro pages. The homepage and /about/ are static
// files in public/, so scripts/inject-schema.mjs copies the same blocks into them at build time.
export const SITE_URL = 'https://uroref.com';
export const APP_STORE_URL = 'https://apps.apple.com/app/uroref/id6761680168';
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.nityg.uroref';

const ORG_ID = `${SITE_URL}/#organization`;
const PERSON_ID = `${SITE_URL}/nity/#person`;

export const organization = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  '@id': ORG_ID,
  name: 'UroRef',
  legalName: 'UroRef Ltd',
  url: `${SITE_URL}/`,
  logo: `${SITE_URL}/icon-512.png`,
  description: 'UroRef publishes a free urology reference app and short evidence summaries for UK urology trainees.',
  email: 'nity@uroref.com',
  founder: { '@type': 'Person', '@id': PERSON_ID, name: 'Nity G', url: `${SITE_URL}/nity/` },
  sameAs: [APP_STORE_URL, PLAY_STORE_URL],
};

export const website = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  '@id': `${SITE_URL}/#website`,
  name: 'UroRef',
  url: `${SITE_URL}/`,
  inLanguage: 'en-GB',
  publisher: { '@id': ORG_ID },
};

// No rating or review fields: add them only if real ratings are shown on the page.
export const mobileApp = {
  '@context': 'https://schema.org',
  '@type': 'MobileApplication',
  '@id': `${SITE_URL}/app/#app`,
  name: 'UroRef',
  description: 'Free urology reference app for trainees: on-call pathways, procedures, drug doses, calculators and links to BAUS patient leaflets. For professional education, not medical advice.',
  url: `${SITE_URL}/app/`,
  image: `${SITE_URL}/icon-512.png`,
  operatingSystem: 'iOS, Android',
  applicationCategory: 'EducationalApplication',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'GBP' },
  installUrl: [APP_STORE_URL, PLAY_STORE_URL],
  author: { '@id': PERSON_ID },
  publisher: { '@id': ORG_ID },
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "April 2026" becomes "2026-04": the articles record a month, so no day is claimed. */
export const isoMonth = (label: string) => {
  const [month, year] = label.split(' ');
  const index = MONTHS.indexOf(month);
  if (index < 0 || !/^\d{4}$/.test(year ?? '')) throw new Error(`Unrecognised article date: ${label}`);
  return `${year}-${String(index + 1).padStart(2, '0')}`;
};

interface ArticleInput {
  title: string;
  description: string;
  date: string;
  url: string;
  image: string;
  tags?: string[];
  /** Published in UroRef's name, with no named author. */
  byOrganisation?: boolean;
}

export const article = ({ title, description, date, url, image, tags = [], byOrganisation = false }: ArticleInput) => ({
  '@context': 'https://schema.org',
  '@type': 'Article',
  headline: title,
  description,
  datePublished: isoMonth(date),
  image: [new URL(image, SITE_URL).toString()],
  mainEntityOfPage: url,
  inLanguage: 'en-GB',
  keywords: tags.join(', '),
  author: byOrganisation
    ? { '@type': 'Organization', '@id': ORG_ID, name: 'UroRef', url: `${SITE_URL}/` }
    : { '@type': 'Person', '@id': PERSON_ID, name: 'Nity G', url: `${SITE_URL}/nity/`, jobTitle: 'ST5 Urology Registrar' },
  publisher: { '@id': ORG_ID },
});

export const breadcrumbs = (trail: { name: string; url: string }[]) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: trail.map((item, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    name: item.name,
    item: item.url,
  })),
});
