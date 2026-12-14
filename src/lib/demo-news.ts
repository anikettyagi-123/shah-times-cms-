export type DemoStory = {
  slug: string;
  category: string;
  categories: string[];
  tags: string[];
  title: string;
  summary: string;
  body: string[];
  image: string;
  imageAlt: string;
  location: string;
  publishedAt: string;
  readTime: string;
  author: string;
  sourceLabel: string;
  sourceUrl: string;
  imageNote: string;
};

export const DEMO_MODE = true;

export const DEMO_NEWS: DemoStory[] = [
  {
    slug: "pm-modi-canada-visit-trade-talks-december-2026",
    category: "देश",
    categories: ["देश", "राजनीति", "व्यापार"],
    tags: ["भारत", "कनाडा", "प्रधानमंत्री", "व्यापार"],
    title: "कनाडा में प्रधानमंत्री मोदी का संबोधन, भारत-कनाडा व्यापार समझौते पर बातचीत अंतिम चरण में",
    summary: "प्रधानमंत्री नरेंद्र मोदी की कनाडा यात्रा के दौरान दोनों देशों के बीच व्यापक आर्थिक साझेदारी समझौते को लेकर बातचीत और द्विपक्षीय संबंधों पर ध्यान रहा।",
    body: [
      "12 दिसंबर 2026 को प्रकाशित रिपोर्ट के अनुसार, प्रधानमंत्री नरेंद्र मोदी की कनाडा यात्रा के दौरान भारत और कनाडा के बीच व्यापारिक रिश्तों को आगे बढ़ाने पर जोर रहा। प्रधानमंत्री ने कहा कि व्यापक आर्थिक साझेदारी समझौते (CEPA) पर बातचीत अंतिम चरण में है।",
      "यात्रा में व्यापार, निवेश, ऊर्जा, महत्वपूर्ण खनिज, रक्षा और शिक्षा जैसे क्षेत्रों में सहयोग पर चर्चा शामिल रही। समझौते की अंतिम शर्तों और औपचारिक हस्ताक्षर की समय-सीमा के बारे में दोनों देशों की आधिकारिक घोषणाओं को ही निर्णायक माना जाना चाहिए।",
      "यह शाह टाइम्स का डेमो सारांश है। प्रकाशन से पहले मूल रिपोर्ट और आधिकारिक बयान दोबारा जांचें।"
    ],
    image: "/images/news-government.webp",
    imageAlt: "भारत के एक सरकारी भवन का प्रतिनिधि दृश्य",
    location: "टोरंटो / नई दिल्ली",
    publishedAt: "2026-12-12T08:15:00+05:30",
    readTime: "3 मिनट पढ़ें",
    author: "शाह टाइम्स डेस्क",
    sourceLabel: "Hindustan Times",
    sourceUrl: "https://www.hindustantimes.com/india-news/ht-morning-news-brief-december-12-pm-modi-in-canada-lalu-reaches-out-to-sonia-rahul-amid-rjd-cross-voting-row-and-more-101797041910425-amp.html",
    imageNote: "प्रतीकात्मक तस्वीर"
  },
  {
    slug: "muzaffarnagar-unauthorised-colonies-constructions-dec-2026",
    category: "उत्तर प्रदेश",
    categories: ["उत्तर प्रदेश", "अपराध", "व्यापार"],
    tags: ["मुजफ्फरनगर", "विकास प्राधिकरण", "अवैध निर्माण"],
    title: "मुजफ्फरनगर में 92 अवैध कॉलोनियां और 338 निर्माण चिह्नित",
    summary: "स्थानीय रिपोर्ट के अनुसार जिले में अनधिकृत कॉलोनियों और निर्माणों की पहचान की गई है, जिससे नियोजित शहरी विकास और कार्रवाई पर फिर चर्चा तेज हुई है।",
    body: [
      "11 दिसंबर 2026 को प्रकाशित अमर उजाला की रिपोर्ट के अनुसार, मुजफ्फरनगर में 92 अवैध कॉलोनियों और 338 निर्माणों को चिह्नित किए जाने की जानकारी सामने आई। रिपोर्ट में कहा गया है कि अनधिकृत निर्माणों का दायरा विकास प्राधिकरण के लिए चुनौती बना हुआ है।",
      "तेजी से बढ़ते शहरी क्षेत्र में सड़क, जल निकासी, पेयजल और अन्य नागरिक सुविधाओं की योजना महत्वपूर्ण है। आगे की कार्रवाई और आधिकारिक स्थिति के लिए संबंधित विकास प्राधिकरण की सूचना देखना जरूरी होगा।",
      "यह शाह टाइम्स का डेमो सारांश है। इसे प्रकाशित करने से पहले स्थानीय प्रशासन से ताजा स्थिति की पुष्टि करें।"
    ],
    image: "/images/news-city.webp",
    imageAlt: "शहर की सड़क और इमारतों का प्रतिनिधि दृश्य",
    location: "मुजफ्फरनगर",
    publishedAt: "2026-12-11T01:23:00+05:30",
    readTime: "4 मिनट पढ़ें",
    author: "शाह टाइम्स डेस्क",
    sourceLabel: "अमर उजाला",
    sourceUrl: "https://www.amarujala.com/uttar-pradesh/muzaffarnagar/illegal-constructions-pose-a-challenge-with-92-illegal-colonies-and-338-constructions-identified-muzaffarnagar-news-c-29-1-mng1005-187068-2026-12-11",
    imageNote: "प्रतीकात्मक तस्वीर"
  },
  {
    slug: "up-weather-rain-fog-december-2026",
    category: "उत्तर प्रदेश",
    categories: ["उत्तर प्रदेश", "स्वास्थ्य", "कृषि"],
    tags: ["मौसम", "कोहरा", "पश्चिमी उत्तर प्रदेश"],
    title: "पश्चिमी यूपी में 12 और 13 दिसंबर को घने कोहरे की चेतावनी",
    summary: "भारत मौसम विज्ञान विभाग की 11 दिसंबर की चेतावनी में पश्चिमी उत्तर प्रदेश में 12 और 13 दिसंबर को घने कोहरे की संभावना जताई गई है।",
    body: [
      "भारत मौसम विज्ञान विभाग की 11 दिसंबर 2026 को जारी उप-मंडलवार चेतावनी में पश्चिमी उत्तर प्रदेश के लिए 12 और 13 दिसंबर को घने कोहरे का उल्लेख किया गया है। कम दृश्यता का असर सुबह के समय सड़क और रेल यातायात पर पड़ सकता है।",
      "यात्रियों को गति नियंत्रित रखने, आगे चल रहे वाहन से पर्याप्त दूरी बनाए रखने और कम दृश्यता में उपयुक्त लाइट का इस्तेमाल करने की सलाह दी जाती है। मौसम की स्थिति बदल सकती है, इसलिए यात्रा से पहले IMD की नवीनतम चेतावनी देखना उचित है।",
      "यह शाह टाइम्स का डेमो सारांश है। मौसम संबंधी निर्णय के लिए विभाग की सबसे ताजा चेतावनी देखें।"
    ],
    image: "/images/news-weather.webp",
    imageAlt: "कोहरे और बारिश से ढकी सड़क का प्रतिनिधि दृश्य",
    location: "पश्चिमी उत्तर प्रदेश",
    publishedAt: "2026-12-11T11:00:00+05:30",
    readTime: "3 मिनट पढ़ें",
    author: "शाह टाइम्स डेस्क",
    sourceLabel: "भारत मौसम विज्ञान विभाग",
    sourceUrl: "https://mausam.imd.gov.in/imd_latest/contents/subdivisionwise-warning_mc.php?id=25",
    imageNote: "प्रतीकात्मक तस्वीर"
  },
  {
    slug: "up-board-qr-code-answer-booklets-2027",
    category: "शिक्षा",
    categories: ["शिक्षा", "उत्तर प्रदेश", "तकनीक"],
    tags: ["यूपी बोर्ड", "परीक्षा", "उत्तर पुस्तिका", "कासगंज"],
    title: "यूपी बोर्ड परीक्षा की तैयारियां तेज, कासगंज पहुंचीं उत्तर पुस्तिकाओं की पहली खेप",
    summary: "कासगंज में हाईस्कूल और इंटरमीडिएट परीक्षा के लिए उत्तर पुस्तिकाओं की पहली खेप पहुंची। इस बार कॉपियों पर अलग रंग-पैटर्न और QR कोड की व्यवस्था बताई गई है।",
    body: [
      "9 दिसंबर 2026 को प्रकाशित अमर उजाला की रिपोर्ट के अनुसार, यूपी बोर्ड परीक्षा की तैयारियों के बीच कासगंज जिले में उत्तर पुस्तिकाओं की पहली खेप पहुंच गई। रिपोर्ट में हाईस्कूल और इंटरमीडिएट की कॉपियों पर अलग-अलग रंग और विशेष पैटर्न के साथ QR कोड अंकित होने की जानकारी दी गई।",
      "रिपोर्ट के अनुसार कॉपियों को सुरक्षित भंडारण में रखा गया है। जिले में परीक्षा से पहले उपलब्धता और प्रबंधन संबंधी तैयारियां की जा रही हैं। विद्यार्थियों को परीक्षा तिथि, केंद्र और निर्देशों के लिए बोर्ड की आधिकारिक सूचना को प्राथमिकता देनी चाहिए।",
      "यह शाह टाइम्स का डेमो सारांश है।"
    ],
    image: "/images/news-education.webp",
    imageAlt: "कक्षा में पढ़ाई करते विद्यार्थियों का प्रतिनिधि दृश्य",
    location: "कासगंज, उत्तर प्रदेश",
    publishedAt: "2026-12-09T23:43:00+05:30",
    readTime: "3 मिनट पढ़ें",
    author: "शाह टाइम्स शिक्षा डेस्क",
    sourceLabel: "अमर उजाला",
    sourceUrl: "https://www.amarujala.com/uttar-pradesh/kasganj/preparations-for-up-board-exams-intensify-first-batch-of-answer-booklets-arrives-kasganj-news-c-175-1-sagr1032-158439-2026-12-09",
    imageNote: "प्रतीकात्मक तस्वीर"
  },
  {
    slug: "sagarmala-2-cabinet-approval-ports-december-2026",
    category: "व्यापार",
    categories: ["व्यापार", "देश", "तकनीक", "राजनीति"],
    tags: ["सागरमाला 2.0", "बंदरगाह", "अर्थव्यवस्था", "केंद्र सरकार"],
    title: "सागरमाला 2.0 को मंजूरी, 10 साल में ₹8,872.85 करोड़ खर्च की योजना",
    summary: "केंद्रीय मंत्रिमंडल ने बंदरगाह आधारित विकास और समुद्री बुनियादी ढांचे को बढ़ावा देने के लिए दस वर्षीय सागरमाला 2.0 योजना को मंजूरी दी।",
    body: [
      "भारत सरकार के प्रेस सूचना ब्यूरो के अनुसार, केंद्रीय मंत्रिमंडल ने 9 दिसंबर 2026 को सागरमाला 2.0 योजना को मंजूरी दी। इस योजना के लिए वित्त वर्ष 2026-27 से 2035-36 तक दस वर्षों में ₹8,872.85 करोड़ का कुल बजटीय प्रावधान रखा गया है।",
      "योजना का उद्देश्य बंदरगाहों का आधुनिकीकरण, कनेक्टिविटी, द्वीप विकास और बंदरगाह आधारित औद्योगिक गतिविधियों को प्रोत्साहित करना है। राज्यों, केंद्रशासित प्रदेशों और संबंधित सरकारी एजेंसियों को निर्धारित मानकों के अनुसार सहायता दी जाएगी।",
      "यह सरकारी प्रेस विज्ञप्ति पर आधारित डेमो सारांश है।"
    ],
    image: "/images/news-government.webp",
    imageAlt: "सरकारी भवन का प्रतिनिधि दृश्य",
    location: "नई दिल्ली",
    publishedAt: "2026-12-09T15:38:00+05:30",
    readTime: "3 मिनट पढ़ें",
    author: "शाह टाइम्स बिजनेस डेस्क",
    sourceLabel: "प्रेस सूचना ब्यूरो",
    sourceUrl: "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2347430&lang=1&reg=3",
    imageNote: "प्रतीकात्मक तस्वीर"
  },
  {
    slug: "india-wins-saba-championship-december-2026",
    category: "खेल",
    categories: ["खेल", "देश", "युवा"],
    tags: ["बास्केटबॉल", "SABA चैंपियनशिप", "भारतीय टीम"],
    title: "भारत ने भूटान को हराकर सातवीं बार SABA बास्केटबॉल खिताब जीता",
    summary: "आकाशवाणी की रिपोर्ट के अनुसार भारतीय पुरुष बास्केटबॉल टीम ने चेन्नई में भूटान को 121–64 से हराकर 10वीं SABA चैंपियनशिप अपने नाम की।",
    body: [
      "आकाशवाणी समाचार की 11 दिसंबर 2026 की रिपोर्ट के अनुसार, भारतीय पुरुष बास्केटबॉल टीम ने चेन्नई में अपने अंतिम राउंड-रॉबिन मुकाबले में भूटान को 121–64 से हराया। इस जीत के साथ भारत ने 10वीं SABA चैंपियनशिप में सातवीं बार खिताब जीता।",
      "रिपोर्ट के मुताबिक भारतीय टीम ने प्रतियोगिता के अपने चारों मुकाबले जीते। यह प्रदर्शन क्षेत्रीय बास्केटबॉल में भारत की निरंतरता को दर्शाता है।",
      "यह शाह टाइम्स का डेमो सारांश है।"
    ],
    image: "/images/news-sports.webp",
    imageAlt: "बास्केटबॉल खेलते खिलाड़ियों का प्रतिनिधि दृश्य",
    location: "चेन्नई",
    publishedAt: "2026-12-11T13:45:00+05:30",
    readTime: "2 मिनट पढ़ें",
    author: "शाह टाइम्स खेल डेस्क",
    sourceLabel: "आकाशवाणी समाचार",
    sourceUrl: "https://newsonair.gov.in/category/sports/?filter_by=featured",
    imageNote: "प्रतीकात्मक तस्वीर"
  }
];

export type NewsCategory = { slug: string; name: string; icon: string; english: string };

export const NEWS_CATEGORIES: NewsCategory[] = [
  { slug: "uttar-pradesh", name: "उत्तर प्रदेश", icon: "map", english: "Uttar Pradesh" },
  { slug: "desh", name: "देश", icon: "india", english: "India" },
  { slug: "rajniti", name: "राजनीति", icon: "politics", english: "Politics" },
  { slug: "apraadh", name: "अपराध", icon: "crime", english: "Crime" },
  { slug: "shiksha", name: "शिक्षा", icon: "education", english: "Education" },
  { slug: "swasthya", name: "स्वास्थ्य", icon: "health", english: "Health" },
  { slug: "krishi", name: "कृषि", icon: "agriculture", english: "Agriculture" },
  { slug: "vyapar", name: "व्यापार", icon: "business", english: "Business" },
  { slug: "khel", name: "खेल", icon: "sports", english: "Sports" },
  { slug: "dharma-sanskriti", name: "धर्म-संस्कृति", icon: "culture", english: "Culture" },
  { slug: "manoranjan", name: "मनोरंजन", icon: "entertainment", english: "Entertainment" },
  { slug: "takneek", name: "तकनीक", icon: "technology", english: "Technology" },
  { slug: "sampadkiya", name: "संपादकीय", icon: "editorial", english: "Editorial" }
];

export const DEMO_CATEGORY_STORIES = [...DEMO_NEWS].sort(
  (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
);

export function getDemoStory(slug: string) {
  return DEMO_NEWS.find((story) => story.slug === slug);
}

export function getStoriesForCategory(_categorySlug: string) {
  return DEMO_CATEGORY_STORIES.slice(0, 6);
}

export function formatHindiDate(dateString: string) {
  return new Intl.DateTimeFormat("hi-IN", {
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(new Date(dateString));
}
