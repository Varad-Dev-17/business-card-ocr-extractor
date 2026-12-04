const KNOWN_COUNTRIES = [
  'India',
  'United States',
  'USA',
  'United Kingdom',
  'UK',
  'Canada',
  'Australia',
  'Singapore',
  'UAE',
  'United Arab Emirates',
  'Germany',
  'France',
  'Japan',
  'Netherlands',
  'Switzerland',
];

const KNOWN_STATES = [
  'Maharashtra',
  'Karnataka',
  'Tamil Nadu',
  'Telangana',
  'Andhra Pradesh',
  'Delhi',
  'New Delhi',
  'Gujarat',
  'Uttar Pradesh',
  'West Bengal',
  'Rajasthan',
  'Kerala',
  'Haryana',
  'Punjab',
  'Madhya Pradesh',
  'Bihar',
  'Odisha',
  'Assam',
  'Jharkhand',
  'Chhattisgarh',
  'Uttarakhand',
  'Goa',
  'Chandigarh',
  'California',
  'New York',
  'Texas',
  'Florida',
  'Washington',
  'Massachusetts',
  'Illinois',
  'Ontario',
];

const KNOWN_CITIES = [
  'Pune',
  'Mumbai',
  'Bengaluru',
  'Bangalore',
  'Hyderabad',
  'Chennai',
  'New Delhi',
  'Delhi',
  'Noida',
  'Gurugram',
  'Gurgaon',
  'Kolkata',
  'Ahmedabad',
  'Surat',
  'Jaipur',
  'Kochi',
  'Indore',
  'Nagpur',
  'Thane',
  'Navi Mumbai',
  'Vadodara',
  'Coimbatore',
  'Lucknow',
  'Bhopal',
  'Visakhapatnam',
  'Chandigarh',
  'San Francisco',
  'New York',
  'Seattle',
  'Austin',
  'London',
  'Singapore',
  'Dubai',
  'Toronto',
  'Sydney',
];

const DESIGNATION_KEYWORDS = [
  'ceo',
  'cto',
  'cfo',
  'coo',
  'cmo',
  'founder',
  'co-founder',
  'cofounder',
  'managing director',
  'director',
  'vice president',
  'vp',
  'president',
  'head of',
  'manager',
  'lead',
  'team lead',
  'architect',
  'engineer',
  'developer',
  'programmer',
  'consultant',
  'analyst',
  'designer',
  'specialist',
  'coordinator',
  'executive',
  'officer',
  'associate',
  'partner',
  'proprietor',
  'advisor',
  'strategist',
  'administrator',
  'representative',
  'supervisor',
  'intern',
  'professor',
  'doctor',
  'advocate',
  'chartered accountant',
];

const COMPANY_KEYWORDS = [
  'pvt',
  'ltd',
  'limited',
  'llp',
  'inc',
  'corp',
  'corporation',
  'technologies',
  'technology',
  'tech',
  'solutions',
  'systems',
  'services',
  'enterprises',
  'enterprise',
  'group',
  'studios',
  'studio',
  'labs',
  'consulting',
  'associates',
  'industries',
  'ventures',
  'agency',
  'works',
  'digital',
  'software',
  'infotech',
  'global',
  'international',
  'holdings',
  'partners',
  'co.',
];

const ADDRESS_KEYWORDS = [
  'office',
  'flat',
  'apt',
  'apartment',
  'heights',
  'residency',
  'arcade',
  'shop',
  'wing',
  'unit',
  'street',
  'st.',
  'road',
  'rd',
  'avenue',
  'ave',
  'lane',
  'sector',
  'plot',
  'floor',
  'flr',
  'suite',
  'ste',
  'building',
  'bldg',
  'tower',
  'park',
  'nagar',
  'colony',
  'marg',
  'complex',
  'phase',
  'block',
  'cross',
  'main',
  'near',
  'opp',
  'opposite',
  'plaza',
  'center',
  'centre',
  'chambers',
  'society',
  'layout',
  'enclave',
  'chowk',
  'vihar',
  'puram',
  'highway',
  'pin',
  'zip',
];

const SOCIAL_DOMAINS = [
  'twitter.com',
  'x.com',
  'facebook.com',
  'fb.com',
  'instagram.com',
  'youtube.com',
  'github.com',
  't.me',
  'wa.me',
];

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findFirstMatchFromList(text, list) {
  for (const item of list) {
    const regex = new RegExp(`\\b${escapeRegex(item)}\\b`, 'i');
    if (regex.test(text)) {
      return item;
    }
  }
  return null;
}

function cleanUrl(url) {
  return url.replace(/[.,;:)\]]+$/, '');
}

function cleanIconNoise(line) {
  return line
    .replace(/^[\s|•·©®™@~«»—–-]+/, '')
    .replace(/[\s|•·©®™@~«»—–]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function getDomainBrandHint(website, emails) {
  const source = website || (emails && emails[0]) || '';
  if (!source) return null;
  const host = source.includes('@') ? source.split('@')[1] : source;
  const cleaned = host.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0];
  const primary = cleaned.split('.')[0];
  return primary && primary.length >= 3 ? primary.toLowerCase() : null;
}

function isLikelyCompanyLine(line) {
  const lower = line.toLowerCase();
  if (/\bp[uv]t\.?\s*l[ti]d\.?\b/i.test(lower)) return true;
  return COMPANY_KEYWORDS.some((kw) => {
    const regex = new RegExp(`\\b${escapeRegex(kw.replace('.', ''))}\\b`, 'i');
    return regex.test(lower);
  });
}

function isLikelyDesignationLine(line) {
  const lower = line.toLowerCase();
  return DESIGNATION_KEYWORDS.some((kw) => {
    const regex = new RegExp(`\\b${escapeRegex(kw)}\\b`, 'i');
    return regex.test(lower);
  });
}

function isLikelyAddressLine(line, city, state, country, pinCode) {
  const lower = line.toLowerCase();
  if (pinCode && line.includes(pinCode)) return true;
  if (city && new RegExp(`\\b${escapeRegex(city)}\\b`, 'i').test(line)) return true;
  if (state && new RegExp(`\\b${escapeRegex(state)}\\b`, 'i').test(line)) return true;
  if (country && new RegExp(`\\b${escapeRegex(country)}\\b`, 'i').test(line)) return true;

  return ADDRESS_KEYWORDS.some((kw) => {
    const regex = new RegExp(`\\b${escapeRegex(kw.replace('.', ''))}\\b`, 'i');
    return regex.test(lower);
  });
}

function isLikelyPersonName(line) {
  if (!line || line.length < 3 || line.length > 50) return false;
  if (/\d/.test(line)) return false;
  if (/@|www\.|http/i.test(line)) return false;
  if (isLikelyCompanyLine(line) || isLikelyDesignationLine(line)) return false;

  const cleaned = line.replace(/^(mr\.?|ms\.?|mrs\.?|dr\.?|prof\.?)\s+/i, '').trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 4) return false;

  return words.every((w) => /^[A-Za-z][A-Za-z.'-]*$/.test(w));
}

export function extractContactInfo(rawText) {
  const text = (rawText || '').trim();
  if (!text) {
    return {
      fullName: null,
      companyName: null,
      designation: null,
      email: null,
      emails: null,
      phone: null,
      alternatePhone: null,
      phoneNumbers: null,
      website: null,
      address: null,
      city: null,
      state: null,
      country: null,
      pinCode: null,
      linkedin: null,
      otherSocialLinks: null,
    };
  }

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  // 1. Emails
  const emailMatches = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
  const emails = [];
  const seenEmails = new Set();
  for (const em of emailMatches) {
    const cleaned = cleanUrl(em);
    const key = cleaned.toLowerCase();
    if (!seenEmails.has(key)) {
      seenEmails.add(key);
      emails.push(cleaned);
    }
  }

  // 2. LinkedIn & Other Social Media Links
  const linkedinMatches =
    text.match(/(?:https?:\/\/)?(?:[a-z]{2,3}\.)?(?:www\.)?linkedin\.com\/[^\s,;)]+/gi) || [];
  const linkedin = linkedinMatches.length > 0 ? cleanUrl(linkedinMatches[0]) : null;

  const otherSocialLinks = [];
  const seenSocials = new Set();
  for (const domain of SOCIAL_DOMAINS) {
    const regex = new RegExp(
      `(?:https?:\\/\\/)?(?:www\\.)?${escapeRegex(domain)}\\/[^\\s,;)]+`,
      'gi'
    );
    const matches = text.match(regex) || [];
    for (const m of matches) {
      const cleaned = cleanUrl(m);
      const key = cleaned.toLowerCase();
      if (!seenSocials.has(key)) {
        seenSocials.add(key);
        otherSocialLinks.push(cleaned);
      }
    }
  }

  // 3. Websites (excluding emails & social links)
  const urlRegex =
    /(?:https?:\/\/)?(?:www\.)?[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*\.(?:com|in|co\.in|org|net|io|ai|tech|co|uk|us|biz|info|dev|app)(?:\/[^\s,;)]*)?/gi;
  const rawUrls = text.match(urlRegex) || [];
  let website = null;
  for (const candidate of rawUrls) {
    const cleaned = cleanUrl(candidate);
    const lower = cleaned.toLowerCase();
    // Skip if part of an email
    const idx = text.indexOf(cleaned);
    if (idx > 0 && text[idx - 1] === '@') continue;
    if (emails.some((e) => e.toLowerCase().includes(lower))) continue;
    if (lower.includes('linkedin.com')) continue;
    if (SOCIAL_DOMAINS.some((d) => lower.includes(d))) continue;
    website = cleaned;
    break;
  }

  // 4. Phone Numbers
  const phoneRegex = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,5}\)?[\s.-]?)\d{3,5}[\s.-]?\d{3,6}/g;
  const phoneMatches = text.match(phoneRegex) || [];
  const phoneNumbers = [];
  const seenPhoneDigits = new Set();

  for (const rawPhone of phoneMatches) {
    const trimmed = rawPhone.trim();
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) continue;
    // Skip 6-digit numbers (likely PIN codes)
    if (digits.length === 6) continue;
    // Skip if it looks like a year range or date
    if (/^(19|20)\d{2}$/.test(digits)) continue;

    if (!seenPhoneDigits.has(digits)) {
      seenPhoneDigits.add(digits);
      phoneNumbers.push(trimmed);
    }
  }

  // 5. PIN / Postal Code
  let pinCode = null;
  const pinMatches = text.match(/\b[1-9]\d{5}\b/g) || [];
  for (const pin of pinMatches) {
    const isInsidePhone = phoneNumbers.some((p) => p.replace(/\D/g, '').includes(pin));
    if (!isInsidePhone) {
      pinCode = pin;
      break;
    }
  }

  // 6. Country, State, City
  const country = findFirstMatchFromList(text, KNOWN_COUNTRIES);
  const state = findFirstMatchFromList(text, KNOWN_STATES);
  const city = findFirstMatchFromList(text, KNOWN_CITIES);

  // 7. Address, Full Name, Company Name, Designation
  let fullName = null;
  let companyName = null;
  let designation = null;
  const addressLines = [];
  const unusedLines = [];
  const brandHint = getDomainBrandHint(website, emails);

  for (const rawLine of lines) {
    const line = cleanIconNoise(rawLine);
    if (!line) continue;
    const lower = line.toLowerCase();

    // Check if line is purely contact/URL/phone metadata
    const hasEmail = emails.some((e) => lower.includes(e.toLowerCase()));
    const hasSocial =
      (linkedin && lower.includes(linkedin.toLowerCase())) ||
      otherSocialLinks.some((s) => lower.includes(s.toLowerCase()));
    const hasWebsite = website && lower.includes(website.toLowerCase());
    const hasPhone = phoneNumbers.some((p) => line.includes(p));

    // Strip known tokens to see if meaningful text remains
    let stripped = line;
    for (const e of emails) stripped = stripped.replace(e, '');
    if (linkedin) stripped = stripped.replace(linkedin, '');
    for (const s of otherSocialLinks) stripped = stripped.replace(s, '');
    if (website) stripped = stripped.replace(website, '');
    for (const p of phoneNumbers) stripped = stripped.replace(p, '');
    stripped = stripped
      .replace(/\b(?:email|e-mail|mail|mob|mobile|tel|phone|ph|cell|fax|web|website|linkedin)\b[:\s-]*/gi, '')
      .replace(/[|;:/]+/g, ' ')
      .trim();
    stripped = cleanIconNoise(stripped);

    if ((hasEmail || hasSocial || hasWebsite || hasPhone) && stripped.length < 3) {
      continue;
    }

    const targetLine = stripped.length >= 3 && (hasEmail || hasWebsite || hasPhone) ? stripped : line;

    if (isLikelyAddressLine(targetLine, city, state, country, pinCode)) {
      addressLines.push(targetLine.replace(/,+$/, '').trim());
      continue;
    }

    if (!designation && isLikelyDesignationLine(targetLine)) {
      designation = targetLine;
      continue;
    }

    if (isLikelyCompanyLine(targetLine)) {
      if (!companyName) {
        companyName = targetLine;
      } else if (!companyName.toLowerCase().includes(targetLine.toLowerCase())) {
        companyName = `${companyName} ${targetLine}`;
      }
      continue;
    }

    unusedLines.push(targetLine);
  }

  // Pick fullName from unusedLines first
  for (let i = 0; i < unusedLines.length; i += 1) {
    if (isLikelyPersonName(unusedLines[i])) {
      fullName = unusedLines[i];
      unusedLines.splice(i, 1);
      break;
    }
  }

  // If a remaining unused line matches the domain/email brand (e.g. "AevoraTech"),
  // prepend it to companyName (e.g. "AevoraTech Solutions Pvt. Ltd.") or use it as companyName
  if (brandHint) {
    const brandIdx = unusedLines.findIndex((l) => {
      const compact = l.toLowerCase().replace(/[^a-z0-9]/g, '');
      return compact.length >= 3 && (compact.includes(brandHint) || brandHint.includes(compact));
    });
    if (brandIdx !== -1) {
      const brandLine = unusedLines.splice(brandIdx, 1)[0];
      if (!companyName) {
        companyName = brandLine;
      } else if (!companyName.toLowerCase().includes(brandLine.toLowerCase())) {
        companyName = `${brandLine} ${companyName}`;
      }
    }
  }

  // Fallback for companyName if still null and an unused line remains
  if (!companyName && unusedLines.length > 0) {
    const candidate = unusedLines.find(
      (l) => l.length >= 2 && !/^\d+$/.test(l) && l !== fullName
    );
    if (candidate) {
      companyName = candidate;
    }
  }

  const address = addressLines.length > 0 ? addressLines.join(', ') : null;

  return {
    fullName: fullName || null,
    companyName: companyName || null,
    designation: designation || null,
    email: emails[0] || null,
    emails: emails.length > 0 ? emails : null,
    phone: phoneNumbers[0] || null,
    alternatePhone: phoneNumbers[1] || null,
    phoneNumbers: phoneNumbers.length > 0 ? phoneNumbers : null,
    website: website || null,
    address: address || null,
    city: city || null,
    state: state || null,
    country: country || null,
    pinCode: pinCode || null,
    linkedin: linkedin || null,
    otherSocialLinks: otherSocialLinks.length > 0 ? otherSocialLinks : null,
  };
}

