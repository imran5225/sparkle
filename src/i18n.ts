import type { AppLanguage, HealthProfileOption } from './types';

export const PROFILE_OPTIONS: HealthProfileOption[] = [
  'Diabetic',
  'High BP',
  'Nut allergy',
  'Lactose intolerant',
  'Vegan',
  'Vegetarian',
  'Gluten-free',
  'None',
];

export const LANGUAGES: AppLanguage[] = ['English', 'Tamil', 'Hindi'];

export interface UIStrings {
  tagline: string;
  problemStatement: string;
  selectProfile: string;
  profileHint: string;
  scanLabelBtn: string;
  scanLabelSub: string;
  lieDetectorBtn: string;
  lieDetectorSub: string;
  trySampleBtn: string;
  howItWorks: string;
  step1Title: string;
  step1Desc: string;
  step2Title: string;
  step2Desc: string;
  step3Title: string;
  step3Desc: string;
  footerLine: string;
  verdictSafe: string;
  verdictCaution: string;
  verdictAvoid: string;
  readAloud: string;
  stopReading: string;
  whyScore: string;
  allergenAlert: string;
  redFlagsTitle: string;
  nutritionTitle: string;
  alternativesTitle: string;
  ingredientsTitle: string;
  additivesTitle: string;
  highContrast: string;
  navHome: string;
  navScan: string;
  navTruth: string;
  navCompare: string;
  navHistory: string;
  revealTruth: string;
  disclaimer: string;
}

export const UI_COPY: Record<AppLanguage, UIStrings> = {
  English: {
    tagline: 'Understand any food label in 5 seconds.',
    problemStatement: 'Spot hidden sugars, allergens, and misleading front-of-pack claims before you buy.',
    selectProfile: 'Your Health & Diet Profile',
    profileHint: 'Select any that apply. Every scan adapts to your choices.',
    scanLabelBtn: 'Scan a label',
    scanLabelSub: 'Snap or upload the back nutrition & ingredients',
    lieDetectorBtn: 'Label Lie Detector',
    lieDetectorSub: 'Compare front claims vs. back reality',
    trySampleBtn: 'Try sample label',
    howItWorks: 'How it works',
    step1Title: '1. Pick your profile',
    step1Desc: 'Choose dietary needs like Diabetic, High BP, Nut allergy, or Vegan.',
    step2Title: '2. Photograph the pack',
    step2Desc: 'Take a quick photo of the back label or both front and back.',
    step3Title: '3. Get instant clarity',
    step3Desc: 'See a clear green, amber, or red verdict and hidden sugar traps.',
    footerLine: 'Built for Hack Odyssey: SmartPack.',
    verdictSafe: 'Safe for me',
    verdictCaution: 'Caution',
    verdictAvoid: 'Avoid',
    readAloud: 'Read verdict aloud',
    stopReading: 'Stop reading',
    whyScore: 'Why this score?',
    allergenAlert: 'Profile & Allergen Conflict',
    redFlagsTitle: 'Red-Flag Ingredients',
    nutritionTitle: 'Nutrition Summary',
    alternativesTitle: 'Healthier Alternatives',
    ingredientsTitle: 'Ingredients List (In Order)',
    additivesTitle: 'Additives & E-Numbers',
    highContrast: 'High Contrast',
    navHome: 'Home',
    navScan: 'Scan',
    navTruth: 'Lie Detector',
    navCompare: 'Compare',
    navHistory: 'History',
    revealTruth: 'Reveal the truth',
    disclaimer: 'Based on label data, not a regulatory ruling.',
  },
  Tamil: {
    tagline: 'எந்த உணவு லேபிளையும் 5 வினாடிகளில் புரிந்துகொள்ளுங்கள்.',
    problemStatement: 'மறைந்திருக்கும் சர்க்கரை, ஒவ்வாமை மற்றும் தவறான விளம்பரங்களை வாங்கும் முன் கண்டறியுங்கள்.',
    selectProfile: 'உங்கள் உடல்நல மற்றும் உணவு சுயவிவரம்',
    profileHint: 'பொருத்தமானவற்றைத் தேர்ந்தெடுக்கவும். ஒவ்வொரு சோதனையும் இதற்கு ஏற்ப அமையும்.',
    scanLabelBtn: 'லேபிளை ஸ்கேன் செய்',
    scanLabelSub: 'பின்புற ஊட்டச்சத்து மற்றும் பொருட்களை படம் பிடிக்கவும்',
    lieDetectorBtn: 'லேபிள் உண்மை சோதனை',
    lieDetectorSub: 'முன்புற விளம்பரங்களை பின்புற உண்மையுடன் ஒப்பிடுங்கள்',
    trySampleBtn: 'மாதிரி லேபிளை முயற்சி செய்',
    howItWorks: 'எப்படி வேலை செய்கிறது',
    step1Title: '1. சுயவிவரத்தைத் தேர்ந்தெடுங்கள்',
    step1Desc: 'நீரிழிவு, உயர் இரத்த அழுத்தம், நட்ஸ் ஒவ்வாமை அல்லது சைவம் போன்றவற்றைத் தேர்வு செய்யவும்.',
    step2Title: '2. பாக்கெட்டை படம் பிடிக்கவும்',
    step2Desc: 'பின்புற லேபிள் அல்லது முன் மற்றும் பின்புறப் படங்களை எடுக்கவும்.',
    step3Title: '3. உடனடி தெளிவு பெறுங்கள்',
    step3Desc: 'பச்சை, மஞ்சள் அல்லது சிவப்பு முடிவையும் மறைந்த சர்க்கரை அளவையும் காண்க.',
    footerLine: 'Built for Hack Odyssey: SmartPack.',
    verdictSafe: 'எனக்கு பாதுகாப்பானது',
    verdictCaution: 'கவனம் தேவை',
    verdictAvoid: 'தவிர்க்கவும்',
    readAloud: 'முடிவை வாசித்துக் காட்டு',
    stopReading: 'நிறுத்து',
    whyScore: 'இந்த மதிப்பெண் ஏன்?',
    allergenAlert: 'ஒவ்வாமை மற்றும் உணவு எச்சரிக்கை',
    redFlagsTitle: 'கவனிக்க வேண்டிய பொருட்கள்',
    nutritionTitle: 'ஊட்டச்சத்து சுருக்கம்',
    alternativesTitle: 'ஆரோக்கியமான மாற்றுகள்',
    ingredientsTitle: 'பொருட்கள் பட்டியல்',
    additivesTitle: 'சேர்க்கைகள் & E-எண்கள்',
    highContrast: 'அதிக மாறுபாடு',
    navHome: 'முகப்பு',
    navScan: 'ஸ்கேன்',
    navTruth: 'உண்மை',
    navCompare: 'ஒப்பிடு',
    navHistory: 'வரலாறு',
    revealTruth: 'உண்மையை வெளிப்படுத்து',
    disclaimer: 'லேபிள் தரவின் அடிப்படையில் மட்டுமே, இது சட்டப்பூர்வ தீர்ப்பு அல்ல.',
  },
  Hindi: {
    tagline: 'किसी भी फूड लेबल को 5 सेकंड में समझें।',
    problemStatement: 'खरीदने से पहले छिपी हुई चीनी, एलर्जी और भ्रामक दावों को तुरंत पहचानें।',
    selectProfile: 'आपकी स्वास्थ्य और आहार प्रोफ़ाइल',
    profileHint: 'जो लागू हो उसे चुनें। हर स्कैन आपकी प्रोफ़ाइल के अनुसार जाँचा जाएगा।',
    scanLabelBtn: 'लेबल स्कैन करें',
    scanLabelSub: 'पीछे की सामग्री और पोषण तालिका की फोटो लें',
    lieDetectorBtn: 'लेबल झूठ पकड़ें',
    lieDetectorSub: 'सामने के दावों की पीछे की सच्चाई से तुलना करें',
    trySampleBtn: 'सैंपल लेबल आज़माएँ',
    howItWorks: 'यह कैसे काम करता है',
    step1Title: '1. अपनी प्रोफ़ाइल चुनें',
    step1Desc: 'डायबिटिक, हाई बीपी, नट एलर्जी या वीगन जैसी ज़रूरतें चुनें।',
    step2Title: '2. पैक की फोटो लें',
    step2Desc: 'पीछे के लेबल या आगे और पीछे दोनों तरफ की फोटो अपलोड करें।',
    step3Title: '3. तुरंत नतीजा पाएँ',
    step3Desc: 'हरा, पीला या लाल परिणाम और छिपी चीनी की जानकारी देखें।',
    footerLine: 'Built for Hack Odyssey: SmartPack.',
    verdictSafe: 'मेरे लिए सुरक्षित',
    verdictCaution: 'सावधानी बरतें',
    verdictAvoid: 'बचें',
    readAloud: 'नतीजा सुनें',
    stopReading: 'रोकें',
    whyScore: 'यह स्कोर क्यों?',
    allergenAlert: 'एलर्जी और प्रोफ़ाइल चेतावनी',
    redFlagsTitle: 'चेतावनी वाली सामग्री',
    nutritionTitle: 'पोषण सारांश',
    alternativesTitle: 'स्वास्थ्यवर्धक विकल्प',
    ingredientsTitle: 'सामग्री सूची (क्रम में)',
    additivesTitle: 'एडिटिव्स और E-कोड',
    highContrast: 'हाई कंट्रास्ट',
    navHome: 'होम',
    navScan: 'स्कैन',
    navTruth: 'सच्चाई',
    navCompare: 'तुलना',
    navHistory: 'इतिहास',
    revealTruth: 'सच्चाई दिखाएँ',
    disclaimer: 'यह केवल लेबल डेटा पर आधारित है, कोई नियामक निर्णय नहीं।',
  },
};

export const PROFILE_LABELS: Record<AppLanguage, Record<HealthProfileOption, string>> = {
  English: {
    Diabetic: 'Diabetic',
    'High BP': 'High BP',
    'Nut allergy': 'Nut allergy',
    'Lactose intolerant': 'Lactose intolerant',
    Vegan: 'Vegan',
    Vegetarian: 'Vegetarian',
    'Gluten-free': 'Gluten-free',
    None: 'None',
  },
  Tamil: {
    Diabetic: 'நீரிழிவு (Diabetic)',
    'High BP': 'உயர் இரத்த அழுத்தம்',
    'Nut allergy': 'நட்ஸ் ஒவ்வாமை',
    'Lactose intolerant': 'பால் ஒவ்வாமை',
    Vegan: 'வீகன் (Vegan)',
    Vegetarian: 'சைவம்',
    'Gluten-free': 'குளூட்டன் இல்லாதது',
    None: 'எதுவுமில்லை',
  },
  Hindi: {
    Diabetic: 'डायबिटिक',
    'High BP': 'हाई बीपी',
    'Nut allergy': 'नट एलर्जी',
    'Lactose intolerant': 'लैक्टोज़ असहिष्णुता',
    Vegan: 'वीगन',
    Vegetarian: 'शाकाहारी',
    'Gluten-free': 'ग्लूटेन-फ्री',
    None: 'कोई नहीं',
  },
};
