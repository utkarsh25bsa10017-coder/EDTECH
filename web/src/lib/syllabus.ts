import type { Bi, Exam } from './exams.ts';

/**
 * What each exam tests, stage by stage. Checked on 8 Dec 2026 against each exam's
 * latest official notice, syllabus and printed papers; the sources and the
 * confidence of every line are in output/exam-focus/<exam>/PATTERN.md.
 * Question counts and marks per paper come from lib/focus.ts (Pattern.astro);
 * this file holds the subjects and the rules that sit with them.
 */
export interface Paper {
  name: Bi;
  /** e.g. "qualifying", "counts for merit" */
  note?: Bi;
  subjects: Bi[];
}

export interface Stage {
  name: Bi;
  /** One line under the stage name, e.g. "pattern not published yet". */
  note?: Bi;
  papers: Paper[];
}

const b = (en: string, hi: string): Bi => ({ en, hi });

const QUALIFYING = b('Qualifying', 'क्वालिफ़ाइंग');
const COUNTS = b('Counts for merit', 'मेधा में गिना जाता है');

export const SYLLABUS: Record<Exam, { stages: Stage[]; note?: Bi }> = {
  'bpsc-tre': {
    stages: [
      {
        name: b('Stage 1: Preliminary test (PT)', 'चरण 1: प्रारंभिक परीक्षा (पीटी)'),
        note: b(
          'BPSC’s exam calendar (20 Nov 2026) lists TRE 4.0 as a two-phase exam, PT and Mains. The PT pattern and syllabus have not been published yet.',
          'बीपीएससी के परीक्षा कैलेंडर (20 नवंबर 2026) में टीआरई 4.0 दो चरणों में है: पीटी और मुख्य परीक्षा। पीटी का पैटर्न और पाठ्यक्रम अभी प्रकाशित नहीं हुआ है।',
        ),
        papers: [],
      },
      {
        name: b('Stage 2: Main written exam, one paper per class level', 'चरण 2: मुख्य लिखित परीक्षा, हर कक्षा स्तर का एक प्रश्नपत्र'),
        note: b(
          'As in Advertisement 15/2026: 150 questions, Parts I–III below. Syllabus at SCERT/NCERT level, matched to the minimum qualification for the post.',
          'विज्ञापन 15/2026 के अनुसार: 150 प्रश्न, नीचे दिए भाग I–III। पाठ्यक्रम एससीईआरटी/एनसीईआरटी स्तर का, पद की न्यूनतम योग्यता के अनुसार।',
        ),
        papers: [
          {
            name: b('Part I: Language, 30 questions (all levels)', 'भाग I: भाषा, 30 प्रश्न (सभी स्तर)'),
            note: b('Qualifying: 30%', 'क्वालिफ़ाइंग: 30%'),
            subjects: [b('English (compulsory)', 'अंग्रेज़ी (अनिवार्य)'), b('One of Hindi, Urdu or Bangla', 'हिन्दी, उर्दू या बांग्ला में से एक')],
          },
          {
            name: b('Part II: General Studies, classes 1–5 (120 questions)', 'भाग II: सामान्य अध्ययन, कक्षा 1–5 (120 प्रश्न)'),
            note: COUNTS,
            subjects: [
              b('Elementary maths', 'प्रारंभिक गणित'),
              b('Mental ability', 'मानसिक योग्यता'),
              b('General awareness, incl. Bihar and current affairs', 'सामान्य जागरूकता, बिहार एवं समसामयिकी सहित'),
              b('General science', 'सामान्य विज्ञान'),
              b('Social science, incl. polity', 'सामाजिक विज्ञान, राजव्यवस्था सहित'),
              b('Indian national movement', 'भारतीय राष्ट्रीय आंदोलन'),
              b('Geography and environment', 'भूगोल एवं पर्यावरण'),
            ],
          },
          {
            name: b('Part II: General Studies, classes 6–12 (40 questions)', 'भाग II: सामान्य अध्ययन, कक्षा 6–12 (40 प्रश्न)'),
            note: COUNTS,
            subjects: [
              b('Elementary maths', 'प्रारंभिक गणित'),
              b('General awareness, incl. Bihar and current affairs', 'सामान्य जागरूकता, बिहार एवं समसामयिकी सहित'),
              b('General science', 'सामान्य विज्ञान'),
              b('Indian national movement', 'भारतीय राष्ट्रीय आंदोलन'),
              b('Geography', 'भूगोल'),
            ],
          },
          {
            name: b('Part III: Subject, classes 6–8 (80 questions)', 'भाग III: विषय, कक्षा 6–8 (80 प्रश्न)'),
            note: COUNTS,
            subjects: [b('Maths & science', 'गणित एवं विज्ञान'), b('Social science', 'सामाजिक विज्ञान'), b('Hindi', 'हिन्दी'), b('English', 'अंग्रेज़ी'), b('Sanskrit', 'संस्कृत'), b('Urdu', 'उर्दू')],
          },
          {
            name: b('Part III: Subject, classes 9–10 (80 questions)', 'भाग III: विषय, कक्षा 9–10 (80 प्रश्न)'),
            note: COUNTS,
            subjects: [
              b('Hindi', 'हिन्दी'),
              b('English', 'अंग्रेज़ी'),
              b('Sanskrit', 'संस्कृत'),
              b('Urdu', 'उर्दू'),
              b('Bangla', 'बांग्ला'),
              b('Maithili', 'मैथिली'),
              b('Arabic', 'अरबी'),
              b('Persian', 'फ़ारसी'),
              b('Mathematics', 'गणित'),
              b('Science', 'विज्ञान'),
              b('Social science', 'सामाजिक विज्ञान'),
              b('Physical education', 'शारीरिक शिक्षा'),
              b('Music', 'संगीत'),
              b('Fine arts', 'ललित कला'),
              b('Dance', 'नृत्य'),
              b('Special school teacher', 'विशेष विद्यालय अध्यापक'),
            ],
          },
          {
            name: b('Part III: Subject, classes 11–12 (80 questions)', 'भाग III: विषय, कक्षा 11–12 (80 प्रश्न)'),
            note: COUNTS,
            subjects: [
              b('Physics', 'भौतिकी'),
              b('Chemistry', 'रसायन'),
              b('Mathematics', 'गणित'),
              b('Botany', 'वनस्पति विज्ञान'),
              b('Zoology', 'जंतु विज्ञान'),
              b('History', 'इतिहास'),
              b('Geography', 'भूगोल'),
              b('Economics', 'अर्थशास्त्र'),
              b('Political science', 'राजनीति विज्ञान'),
              b('Sociology', 'समाजशास्त्र'),
              b('Psychology', 'मनोविज्ञान'),
              b('Philosophy', 'दर्शनशास्त्र'),
              b('Home science', 'गृह विज्ञान'),
              b('Computer science', 'कंप्यूटर विज्ञान'),
              b('Accountancy', 'लेखाशास्त्र'),
              b('Business studies', 'व्यवसाय अध्ययन'),
              b('Entrepreneurship', 'उद्यमिता'),
              b('Music', 'संगीत'),
              b('Hindi', 'हिन्दी'),
              b('English', 'अंग्रेज़ी'),
              b('Sanskrit', 'संस्कृत'),
              b('Urdu', 'उर्दू'),
              b('Bangla', 'बांग्ला'),
              b('Maithili', 'मैथिली'),
              b('Bhojpuri', 'भोजपुरी'),
              b('Magahi', 'मगही'),
              b('Pali', 'पालि'),
              b('Prakrit', 'प्राकृत'),
              b('Arabic', 'अरबी'),
              b('Persian', 'फ़ारसी'),
            ],
          },
        ],
      },
    ],
    note: b(
      'Classes 1–5: Part I (30) + Part II (120); merit on Part II. Classes 6–12: Part I (30) + Part II (40) + Part III (80); merit on Parts II and III. There is no child development and pedagogy section. Social science (classes 6–10) has four 40-question blocks (history, geography, economics, political science): answer two, at least one of history or geography. The language chosen in Part I applies to every class level applied for. The 8 English + 22 Hindi/Urdu/Bangla split of Part I was used in 2023–2024; the TRE 4.0 notice gives only the total of 30.',
      'कक्षा 1–5: भाग I (30) + भाग II (120); मेधा भाग II पर। कक्षा 6–12: भाग I (30) + भाग II (40) + भाग III (80); मेधा भाग II और III पर। बाल विकास एवं शिक्षाशास्त्र का कोई खण्ड नहीं है। सामाजिक विज्ञान (कक्षा 6–10) में 40-40 प्रश्नों के चार खण्ड हैं (इतिहास, भूगोल, अर्थशास्त्र, राजनीति विज्ञान): दो हल करें, जिनमें कम से कम एक इतिहास या भूगोल हो। भाग I में चुनी गई भाषा आवेदन किए गए हर कक्षा स्तर पर लागू होती है। भाग I में 8 अंग्रेज़ी + 22 हिन्दी/उर्दू/बांग्ला का बंटवारा 2023–2024 में था; टीआरई 4.0 की सूचना में केवल कुल 30 दिए हैं।',
    ),
  },
  'bpsc-cce': {
    stages: [
      {
        name: b('Prelims', 'प्रारंभिक परीक्षा'),
        papers: [
          {
            name: b('General Studies', 'सामान्य अध्ययन'),
            note: b('Screening only', 'केवल छंटनी'),
            subjects: [
              b('General science', 'सामान्य विज्ञान'),
              b('Current events of national and international importance', 'राष्ट्रीय एवं अंतरराष्ट्रीय महत्व की समसामयिक घटनाएं'),
              b('History of India and main features of Bihar’s history', 'भारत का इतिहास एवं बिहार के इतिहास की प्रमुख विशेषताएं'),
              b('General geography', 'सामान्य भूगोल'),
              b('Bihar’s main geographical divisions and rivers', 'बिहार के प्रमुख भौगोलिक प्रभाग एवं नदियां'),
              b('Indian polity and economy', 'भारतीय राजव्यवस्था एवं अर्थव्यवस्था'),
              b('Main changes in Bihar’s economy since independence', 'स्वतंत्रता के बाद बिहार की अर्थव्यवस्था के प्रमुख परिवर्तन'),
              b('Indian national movement and Bihar’s part in it', 'भारतीय राष्ट्रीय आंदोलन एवं उसमें बिहार का योगदान'),
              b('General mental ability', 'सामान्य मानसिक योग्यता'),
            ],
          },
        ],
      },
      {
        name: b('Mains', 'मुख्य परीक्षा'),
        papers: [
          {
            name: b('General Hindi (100 marks)', 'सामान्य हिन्दी (100 अंक)'),
            note: b('Qualifying: 30%', 'क्वालिफ़ाइंग: 30%'),
            subjects: [b('Essay', 'निबंध'), b('Grammar', 'व्याकरण'), b('Syntax', 'वाक्य विन्यास'), b('Précis and comprehension', 'संक्षेपण एवं अवबोध')],
          },
          {
            name: b('GS Paper I (300 marks)', 'सामान्य अध्ययन पत्र I (300 अंक)'),
            note: COUNTS,
            subjects: [b('Modern Indian history and Indian culture', 'आधुनिक भारत का इतिहास एवं भारतीय संस्कृति'), b('Current events', 'समसामयिक घटनाएं'), b('Statistical analysis, graphs and diagrams', 'सांख्यिकीय विश्लेषण, आलेख एवं आरेख')],
          },
          {
            name: b('GS Paper II (300 marks)', 'सामान्य अध्ययन पत्र II (300 अंक)'),
            note: COUNTS,
            subjects: [b('Indian polity', 'भारतीय राजव्यवस्था'), b('Indian and Bihar economy', 'भारत एवं बिहार की अर्थव्यवस्था'), b('Geography', 'भूगोल'), b('Science and technology in India’s development', 'भारत के विकास में विज्ञान एवं प्रौद्योगिकी')],
          },
          {
            name: b('Essay (300 marks)', 'निबंध (300 अंक)'),
            note: COUNTS,
            subjects: [b('Three sections, one essay of 700–800 words from each', 'तीन खण्ड, हर खण्ड से 700–800 शब्दों का एक निबंध')],
          },
          {
            name: b('Optional subject (100 marks)', 'वैकल्पिक विषय (100 अंक)'),
            note: QUALIFYING,
            subjects: [b('One subject from the list; 100 objective questions, 2 hours', 'सूची से एक विषय; 100 वस्तुनिष्ठ प्रश्न, 2 घंटे')],
          },
        ],
      },
      {
        name: b('Interview', 'साक्षात्कार'),
        papers: [{ name: b('Personality test (120 marks)', 'व्यक्तित्व परीक्षण (120 अंक)'), note: COUNTS, subjects: [b('Interview', 'साक्षात्कार')] }],
      },
    ],
    note: b(
      'Integrated 72nd CCE. Final merit = GS I + GS II + Essay + interview = 1,020 marks. For the Table II posts in the notice (CDPO, Financial Administrative Officer, Sub-divisional Protection Officer) a 300-mark written optional counts in place of the essay. Our practice sets cover the prelims.',
      'एकीकृत 72वीं संयुक्त प्रतियोगी परीक्षा। अंतिम मेधा = सामान्य अध्ययन I + II + निबंध + साक्षात्कार = 1,020 अंक। सूचना की तालिका II के पदों (बाल विकास परियोजना पदाधिकारी, वित्तीय प्रशासनिक पदाधिकारी, अनुमंडल संरक्षण पदाधिकारी) के लिए निबंध की जगह 300 अंकों का लिखित वैकल्पिक विषय गिना जाता है। हमारे अभ्यास सेट प्रारंभिक परीक्षा पर आधारित हैं।',
    ),
  },
  mppsc: {
    stages: [
      {
        name: b('Prelims: two objective papers', 'प्रारंभिक परीक्षा: दो वस्तुनिष्ठ प्रश्नपत्र'),
        papers: [
          {
            name: b('Paper I: General Studies', 'प्रश्नपत्र I: सामान्य अध्ययन'),
            note: b('Decides the mains shortlist', 'मुख्य परीक्षा की सूची इसी से'),
            subjects: [
              b('History of India, incl. the Indian knowledge tradition', 'भारत का इतिहास, भारतीय ज्ञान परंपरा सहित'),
              b('History, culture and literature of MP', 'मध्यप्रदेश का इतिहास, संस्कृति एवं साहित्य'),
              b('Geography of India', 'भारत का भूगोल'),
              b('Geography of MP', 'मध्यप्रदेश का भूगोल'),
              b('Constitutional system of India and MP', 'भारत एवं मध्यप्रदेश की संवैधानिक व्यवस्था'),
              b('Economy of India and MP', 'भारत एवं मध्यप्रदेश की अर्थव्यवस्था'),
              b('Science, environment and health', 'विज्ञान, पर्यावरण एवं स्वास्थ्य'),
              b('Current events: international, national and MP', 'अंतरराष्ट्रीय, राष्ट्रीय एवं मध्यप्रदेश की समसामयिक घटनाएं'),
              b('Information and communication technology', 'सूचना एवं संचार प्रौद्योगिकी'),
              b('Tribes of MP: heritage, folk culture and folk literature', 'मध्यप्रदेश की जनजातियां: विरासत, लोक संस्कृति एवं लोक साहित्य'),
            ],
          },
          {
            name: b('Paper II: General Aptitude Test (CSAT)', 'प्रश्नपत्र II: सामान्य अभिरुचि परीक्षण (सीसैट)'),
            note: QUALIFYING,
            subjects: [
              b('Comprehension', 'बोधगम्यता'),
              b('Communication skills', 'संचार कौशल'),
              b('Logical reasoning and analytical ability', 'तार्किक योग्यता एवं विश्लेषणात्मक क्षमता'),
              b('Decision making and problem solving', 'निर्णय लेना एवं समस्या समाधान'),
              b('General mental ability', 'सामान्य मानसिक योग्यता'),
              b('Basic numeracy and data interpretation (Class 10 level)', 'आधारभूत संख्यात्मकता एवं आंकड़ों का निर्वचन (कक्षा 10 स्तर)'),
              b('Hindi comprehension (Class 10 level, Hindi only, no English translation)', 'हिन्दी भाषा में बोधगम्यता (कक्षा 10 स्तर, केवल हिन्दी, अंग्रेज़ी अनुवाद नहीं)'),
            ],
          },
        ],
      },
      {
        name: b('Mains: six written papers, 1,500 marks', 'मुख्य परीक्षा: छह लिखित प्रश्नपत्र, 1,500 अंक'),
        papers: [
          {
            name: b('GS I (300)', 'सामान्य अध्ययन I (300)'),
            subjects: [b('Part A: History', 'भाग अ: इतिहास'), b('Part B: Geography', 'भाग ब: भूगोल')],
          },
          {
            name: b('GS II (300)', 'सामान्य अध्ययन II (300)'),
            subjects: [b('Part A: Constitution, governance, political and administrative system', 'भाग अ: संविधान, शासन, राजनीतिक एवं प्रशासनिक व्यवस्था'), b('Part B: Sociology', 'भाग ब: समाजशास्त्र')],
          },
          {
            name: b('GS III (300)', 'सामान्य अध्ययन III (300)'),
            subjects: [b('Part A: Economics', 'भाग अ: अर्थशास्त्र'), b('Part B: Science, technology and public health', 'भाग ब: विज्ञान, प्रौद्योगिकी एवं लोक स्वास्थ्य')],
          },
          {
            name: b('GS IV (300)', 'सामान्य अध्ययन IV (300)'),
            subjects: [
              b('Part A: Philosophy, psychology and public administration, with a case study', 'भाग अ: दर्शनशास्त्र, मनोविज्ञान एवं लोक प्रशासन, केस स्टडी सहित'),
              b('Part B: Entrepreneurship, management and personality development, with a case study', 'भाग ब: उद्यमिता, प्रबंधन एवं व्यक्तित्व विकास, केस स्टडी सहित'),
            ],
          },
          {
            name: b('Paper V: General Hindi and grammar (200)', 'प्रश्नपत्र V: सामान्य हिन्दी एवं व्याकरण (200)'),
            subjects: [b('Grammar, translation, MP dialects, unseen passage', 'व्याकरण, अनुवाद, मध्यप्रदेश की बोलियां, अपठित गद्यांश')],
          },
          {
            name: b('Paper VI: Hindi essay and draft writing (100)', 'प्रश्नपत्र VI: हिन्दी निबंध एवं प्रारूप लेखन (100)'),
            subjects: [b('Two essays', 'दो निबंध'), b('Draft writing: letters, orders, reports, notes', 'प्रारूप लेखन: पत्र, आदेश, प्रतिवेदन, टिप्पणी')],
          },
        ],
      },
      { name: b('Interview', 'साक्षात्कार'), papers: [{ name: b('Personality test (185 marks)', 'व्यक्तित्व परीक्षण (185 अंक)'), subjects: [b('Interview', 'साक्षात्कार')] }] },
    ],
    note: b(
      'Prelims: 100 questions per paper, 3 marks each, 1 mark off per wrong answer, nothing off for a blank. You need at least 40% in each paper (30% for SC, ST, OBC, EWS and Divyang candidates). Paper II is only qualifying for State Service; for State Forest Service both papers count. Prelims marks are not added to the final list. In 2021–2026, 40 of the 100 Paper II questions were Hindi comprehension. Mains papers I–IV may be written in Hindi or English, papers V and VI in Hindi. Final total with the interview: 1,685.',
      'प्रारंभिक: हर प्रश्नपत्र में 100 प्रश्न, प्रत्येक 3 अंक, गलत उत्तर पर 1 अंक की कटौती, खाली छोड़ने पर कटौती नहीं। हर प्रश्नपत्र में कम से कम 40% अंक चाहिए (अनुसूचित जाति, जनजाति, अन्य पिछड़ा वर्ग, ईडब्ल्यूएस एवं दिव्यांग के लिए 30%)। राज्य सेवा के लिए प्रश्नपत्र II केवल क्वालिफ़ाइंग है; राज्य वन सेवा में दोनों प्रश्नपत्र गिने जाते हैं। प्रारंभिक के अंक अंतिम सूची में नहीं जुड़ते। 2021–2026 में प्रश्नपत्र II के 100 में से 40 प्रश्न हिन्दी बोधगम्यता के थे। मुख्य परीक्षा के प्रश्नपत्र I–IV हिन्दी या अंग्रेज़ी में, V और VI हिन्दी में। साक्षात्कार सहित कुल अंक: 1,685।',
    ),
  },
  ras: {
    stages: [
      {
        name: b('Prelims', 'प्रारंभिक परीक्षा'),
        papers: [
          {
            name: b('General Knowledge & General Science', 'सामान्य ज्ञान एवं सामान्य विज्ञान'),
            note: b('Screening for the mains', 'मुख्य परीक्षा के लिए छंटनी'),
            subjects: [
              b('History, art, culture, literature, tradition and heritage of Rajasthan', 'राजस्थान का इतिहास, कला, संस्कृति, साहित्य, परंपरा एवं विरासत'),
              b('Indian history, to 2000, incl. the Indian knowledge and value system', 'भारत का इतिहास, वर्ष 2000 तक, भारतीय ज्ञान एवं मूल्य परंपरा सहित'),
              b('Geography of the world and India; geography of Rajasthan', 'विश्व एवं भारत का भूगोल; राजस्थान का भूगोल'),
              b('Indian Constitution, political system and governance', 'भारतीय संविधान, राजनीतिक व्यवस्था एवं शासन'),
              b('Political and administrative system of Rajasthan', 'राजस्थान की राजनीतिक एवं प्रशासनिक व्यवस्था'),
              b('Economic concepts, Indian economy and economy of Rajasthan', 'आर्थिक अवधारणाएं, भारतीय अर्थव्यवस्था एवं राजस्थान की अर्थव्यवस्था'),
              b('Science and technology', 'विज्ञान एवं प्रौद्योगिकी'),
              b('Reasoning, mental ability and basic numeracy', 'तार्किक योग्यता, मानसिक योग्यता एवं आधारभूत संख्यात्मकता'),
              b('Current affairs and issues, with special reference to Rajasthan', 'समसामयिक घटनाएं एवं मुद्दे, राजस्थान के विशेष संदर्भ में'),
            ],
          },
        ],
      },
      {
        name: b('Mains: four written papers, 200 marks and 3 hours each', 'मुख्य परीक्षा: चार लिखित प्रश्नपत्र, प्रत्येक 200 अंक और 3 घंटे'),
        note: b(
          'From the 2026 cycle the GS papers have only 5-mark (50 words) and 10-mark (150 words) questions.',
          '2026 के चक्र से सामान्य अध्ययन के प्रश्नपत्रों में केवल 5 अंक (50 शब्द) और 10 अंक (150 शब्द) के प्रश्न हैं।',
        ),
        papers: [
          {
            name: b('Paper I: General Studies I', 'प्रश्नपत्र I: सामान्य अध्ययन I'),
            note: COUNTS,
            subjects: [b('History', 'इतिहास'), b('Economics', 'अर्थशास्त्र'), b('Sociology, management, accounting and auditing', 'समाजशास्त्र, प्रबंधन, लेखांकन एवं अंकेक्षण')],
          },
          {
            name: b('Paper II: General Studies II', 'प्रश्नपत्र II: सामान्य अध्ययन II'),
            note: COUNTS,
            subjects: [b('Administrative ethics', 'प्रशासनिक नीतिशास्त्र'), b('General science and technology', 'सामान्य विज्ञान एवं प्रौद्योगिकी'), b('Earth science: geography and geology', 'पृथ्वी विज्ञान: भूगोल एवं भूविज्ञान')],
          },
          {
            name: b('Paper III: General Studies III', 'प्रश्नपत्र III: सामान्य अध्ययन III'),
            note: COUNTS,
            subjects: [b('Indian polity, governance, India and the world', 'भारतीय राजव्यवस्था, शासन, भारत एवं विश्व'), b('Public administration', 'लोक प्रशासन'), b('Behaviour and law', 'व्यवहार एवं विधि')],
          },
          {
            name: b('Paper IV: General Hindi, General English and Essay', 'प्रश्नपत्र IV: सामान्य हिन्दी, सामान्य अंग्रेज़ी एवं निबंध'),
            note: COUNTS,
            subjects: [b('General Hindi (90)', 'सामान्य हिन्दी (90)'), b('General English (70)', 'सामान्य अंग्रेज़ी (70)'), b('Essay, about 600 words, in Hindi or English (40)', 'निबंध, लगभग 600 शब्द, हिन्दी या अंग्रेज़ी में (40)')],
          },
        ],
      },
      { name: b('Interview', 'साक्षात्कार'), papers: [{ name: b('Personality and viva-voce test', 'व्यक्तित्व एवं मौखिक परीक्षण'), subjects: [b('Interview', 'साक्षात्कार')] }] },
    ],
    note: b(
      'Prelims choices: 1–4 are answers and 5 means “question not attempted”. Marking 5 costs nothing; a wrong answer, or a question with no bubble filled, loses 1/3 of its marks. A candidate who leaves more than 10% of the questions with no bubble filled is disqualified. Prelims marks do not count in the final merit.',
      'प्रारंभिक में विकल्प: 1–4 उत्तर हैं और 5 का अर्थ है “अनुत्तरित प्रश्न”। 5 भरने पर कोई कटौती नहीं; गलत उत्तर पर, या जिस प्रश्न का कोई गोला न भरा हो, उस पर प्रश्न के अंकों का 1/3 कटता है। 10% से अधिक प्रश्नों में कोई गोला न भरने पर अभ्यर्थी अयोग्य माना जाता है। प्रारंभिक के अंक अंतिम मेधा में नहीं गिने जाते।',
    ),
  },
  'bihar-stet': {
    stages: [
      {
        name: b('Eligibility test (computer-based)', 'पात्रता परीक्षा (कंप्यूटर आधारित)'),
        note: b(
          'Each paper: 100 questions on the chosen subject + 50 on Art of Teaching and Other Skills. Take one paper or both.',
          'हर प्रश्नपत्र: चुने गए विषय के 100 प्रश्न + शिक्षण कला एवं अन्य दक्षता के 50 प्रश्न। एक या दोनों प्रश्नपत्र दे सकते हैं।',
        ),
        papers: [
          {
            name: b('Paper I: Secondary (classes 9–10)', 'प्रश्नपत्र I: माध्यमिक (कक्षा 9–10)'),
            subjects: [b('Chosen subject (100)', 'चुना गया विषय (100)'), b('Art of Teaching and Other Skills (50)', 'शिक्षण कला एवं अन्य दक्षता (50)')],
          },
          {
            name: b('Paper II: Senior secondary (classes 11–12)', 'प्रश्नपत्र II: उच्च माध्यमिक (कक्षा 11–12)'),
            subjects: [b('Chosen subject (100)', 'चुना गया विषय (100)'), b('Art of Teaching and Other Skills (50)', 'शिक्षण कला एवं अन्य दक्षता (50)')],
          },
          {
            name: b('Art of Teaching and Other Skills (50)', 'शिक्षण कला एवं अन्य दक्षता (50)'),
            note: b('About 30 + 20 in 2023–2025 papers', '2023–2025 के प्रश्नपत्रों में लगभग 30 + 20'),
            subjects: [
              b('Teaching methods', 'शिक्षण विधियां'),
              b('Classroom management and the teacher’s role', 'कक्षा प्रबंधन एवं शिक्षक की भूमिका'),
              b('Assessment and evaluation', 'आकलन एवं मूल्यांकन'),
              b('Objectives and lesson planning', 'उद्देश्य एवं पाठ योजना'),
              b('Nature, levels and maxims of teaching', 'शिक्षण की प्रकृति, स्तर एवं सूत्र'),
              b('Learning and motivation', 'अधिगम एवं अभिप्रेरणा'),
              b('Curriculum, textbooks and micro-teaching', 'पाठ्यक्रम, पाठ्यपुस्तकें एवं सूक्ष्म शिक्षण'),
              b('Other skills: reasoning', 'अन्य दक्षता: तर्कशक्ति'),
              b('Other skills: numerical ability', 'अन्य दक्षता: संख्यात्मक योग्यता'),
              b('Other skills: general knowledge, science and environment', 'अन्य दक्षता: सामान्य ज्ञान, विज्ञान एवं पर्यावरण'),
            ],
          },
          {
            name: b('Paper I subjects (16)', 'प्रश्नपत्र I के विषय (16)'),
            subjects: [
              b('Hindi', 'हिन्दी'),
              b('Urdu', 'उर्दू'),
              b('Bangla', 'बांग्ला'),
              b('Maithili', 'मैथिली'),
              b('Sanskrit', 'संस्कृत'),
              b('Arabic', 'अरबी'),
              b('Persian', 'फ़ारसी'),
              b('Bhojpuri', 'भोजपुरी'),
              b('English', 'अंग्रेज़ी'),
              b('Mathematics', 'गणित'),
              b('Science', 'विज्ञान'),
              b('Social science', 'सामाजिक विज्ञान'),
              b('Physical education', 'शारीरिक शिक्षा'),
              b('Music', 'संगीत'),
              b('Fine arts', 'ललित कला'),
              b('Dance', 'नृत्य'),
            ],
          },
          {
            name: b('Paper II subjects (29)', 'प्रश्नपत्र II के विषय (29)'),
            subjects: [
              b('Hindi', 'हिन्दी'),
              b('Urdu', 'उर्दू'),
              b('English', 'अंग्रेज़ी'),
              b('Sanskrit', 'संस्कृत'),
              b('Bangla', 'बांग्ला'),
              b('Maithili', 'मैथिली'),
              b('Magahi', 'मगही'),
              b('Arabic', 'अरबी'),
              b('Persian', 'फ़ारसी'),
              b('Bhojpuri', 'भोजपुरी'),
              b('Pali', 'पालि'),
              b('Prakrit', 'प्राकृत'),
              b('Mathematics', 'गणित'),
              b('Physics', 'भौतिकी'),
              b('Chemistry', 'रसायन'),
              b('Botany', 'वनस्पति विज्ञान'),
              b('Zoology', 'जंतु विज्ञान'),
              b('History', 'इतिहास'),
              b('Geography', 'भूगोल'),
              b('Political science', 'राजनीति विज्ञान'),
              b('Sociology', 'समाजशास्त्र'),
              b('Economics', 'अर्थशास्त्र'),
              b('Philosophy', 'दर्शनशास्त्र'),
              b('Psychology', 'मनोविज्ञान'),
              b('Home science', 'गृह विज्ञान'),
              b('Commerce', 'वाणिज्य'),
              b('Computer science', 'कंप्यूटर विज्ञान'),
              b('Agriculture', 'कृषि'),
              b('Music', 'संगीत'),
            ],
          },
        ],
      },
    ],
    note: b(
      'The notice sets the subject syllabus at graduation level (Paper I) and graduation honours level (Paper II); in 2023–2025 most Paper I subject questions were at class 9–10 level. Since 2025 the subject part also asks a few questions on teaching that subject. The 30 + 20 split of the 50 (about 30 on teaching, 20 on other skills) comes from past papers, not from the notice. STET is an eligibility test: teacher posts are filled through BPSC TRE.',
      'सूचना के अनुसार विषय का पाठ्यक्रम स्नातक स्तर (प्रश्नपत्र I) और स्नातक प्रतिष्ठा स्तर (प्रश्नपत्र II) का है; 2023–2025 में प्रश्नपत्र I के अधिकांश विषय-प्रश्न कक्षा 9–10 स्तर के थे। 2025 से विषय वाले भाग में उस विषय के शिक्षण पर भी कुछ प्रश्न आते हैं। 50 प्रश्नों का 30 + 20 बंटवारा (लगभग 30 शिक्षण पर, 20 अन्य दक्षता पर) पिछले प्रश्नपत्रों से है, सूचना में नहीं। एसटीईटी पात्रता परीक्षा है: शिक्षक पद बीपीएससी टीआरई से भरे जाते हैं।',
    ),
  },
  uptet: {
    stages: [
      {
        name: b('Two papers (take one or both)', 'दो प्रश्नपत्र (एक या दोनों)'),
        papers: [
          {
            name: b('Paper I: Classes 1–5', 'प्रश्नपत्र I: कक्षा 1–5'),
            subjects: [
              b('Child development and teaching methods (30)', 'बाल विकास एवं शिक्षण विधि (30)'),
              b('Language I: Hindi (30)', 'भाषा I: हिन्दी (30)'),
              b('Language II: English, Urdu or Sanskrit (30)', 'भाषा II: अंग्रेज़ी, उर्दू या संस्कृत (30)'),
              b('Mathematics (30)', 'गणित (30)'),
              b('Environmental studies (30)', 'पर्यावरणीय अध्ययन (30)'),
            ],
          },
          {
            name: b('Paper II: Classes 6–8', 'प्रश्नपत्र II: कक्षा 6–8'),
            subjects: [
              b('Child development and teaching methods (30)', 'बाल विकास एवं शिक्षण विधि (30)'),
              b('Language I: Hindi (30)', 'भाषा I: हिन्दी (30)'),
              b('Language II: English, Urdu or Sanskrit (30)', 'भाषा II: अंग्रेज़ी, उर्दू या संस्कृत (30)'),
              b('Mathematics and Science (60)', 'गणित एवं विज्ञान (60)'),
              b('or Social Studies (60): history, civics, geography, environment, home science, physical education, music, horticulture', 'या सामाजिक अध्ययन (60): इतिहास, नागरिक शास्त्र, भूगोल, पर्यावरण, गृह विज्ञान, शारीरिक शिक्षा, संगीत, उद्यान विज्ञान'),
            ],
          },
        ],
      },
    ],
    note: b(
      'Each question carries 1 mark and wrong answers cost nothing. Maths and science teachers take Maths and Science, social studies teachers take Social Studies, others may take either. Source: UPESSC advertisement 10/2026 of 24 November 2026 and its syllabus.',
      'हर प्रश्न 1 अंक का है, गलत उत्तर पर अंक नहीं कटता। गणित एवं विज्ञान के शिक्षक गणित एवं विज्ञान, सामाजिक अध्ययन के शिक्षक सामाजिक अध्ययन, अन्य कोई भी चुन सकते हैं। स्रोत: यूपीईएसएससी विज्ञापन 10/2026 (24 नवंबर 2026) और उसका पाठ्यक्रम।',
    ),
  },
  ctet: {
    stages: [
      {
        name: b('Two papers (take one or both)', 'दो प्रश्नपत्र (एक या दोनों)'),
        papers: [
          {
            name: b('Paper 1: Classes 1–5', 'प्रश्नपत्र 1: कक्षा 1–5'),
            subjects: [
              b('Child development and pedagogy (30)', 'बाल विकास एवं शिक्षाशास्त्र (30)'),
              b('Mathematics (30: content 15, pedagogy 15)', 'गणित (30: विषयवस्तु 15, शिक्षाशास्त्र 15)'),
              b('Environmental studies (30: content 15, pedagogy 15)', 'पर्यावरण अध्ययन (30: विषयवस्तु 15, शिक्षाशास्त्र 15)'),
              b('Language I (30: comprehension 15, pedagogy 15)', 'भाषा I (30: बोध 15, शिक्षाशास्त्र 15)'),
              b('Language II (30: comprehension 15, pedagogy 15)', 'भाषा II (30: बोध 15, शिक्षाशास्त्र 15)'),
            ],
          },
          {
            name: b('Paper 2: Classes 6–8', 'प्रश्नपत्र 2: कक्षा 6–8'),
            subjects: [
              b('Child development and pedagogy (30)', 'बाल विकास एवं शिक्षाशास्त्र (30)'),
              b('Maths and science (60: maths 20 + 10 pedagogy, science 20 + 10 pedagogy)', 'गणित एवं विज्ञान (60: गणित 20 + 10 शिक्षाशास्त्र, विज्ञान 20 + 10 शिक्षाशास्त्र)'),
              b('or Social studies / social science (60: content 40, pedagogy 20)', 'या सामाजिक अध्ययन / सामाजिक विज्ञान (60: विषयवस्तु 40, शिक्षाशास्त्र 20)'),
              b('Language I (30: comprehension 15, pedagogy 15)', 'भाषा I (30: बोध 15, शिक्षाशास्त्र 15)'),
              b('Language II (30: comprehension 15, pedagogy 15)', 'भाषा II (30: बोध 15, शिक्षाशास्त्र 15)'),
            ],
          },
        ],
      },
    ],
    note: b(
      'Sections in booklet order. Child development and pedagogy: development 15, inclusive education 5, learning and pedagogy 10. Language I and II are chosen from the listed languages and must differ; Language I uses one prose or drama passage and one poem, Language II two unseen prose passages. Paper 2: maths and science teachers take Maths and Science, social studies teachers take Social Studies, others may take either. 60% (90 of 150) qualifies. Recent papers also ask about NEP 2020, NIPUN Bharat and the NCFs, which the bulletin syllabus does not yet list.',
      'खण्ड प्रश्न-पुस्तिका के क्रम में। बाल विकास एवं शिक्षाशास्त्र: विकास 15, समावेशी शिक्षा 5, अधिगम एवं शिक्षाशास्त्र 10। भाषा I और II सूची की भाषाओं में से चुनी जाती हैं और अलग होनी चाहिए; भाषा I में एक गद्य या नाटक अंश और एक कविता, भाषा II में दो अपठित गद्यांश। प्रश्नपत्र 2: गणित एवं विज्ञान के शिक्षक गणित एवं विज्ञान, सामाजिक अध्ययन के शिक्षक सामाजिक अध्ययन, अन्य शिक्षक कोई भी। 60% (150 में 90) पर उत्तीर्ण। हाल के प्रश्नपत्रों में एनईपी 2020, निपुण भारत और राष्ट्रीय पाठ्यचर्या रूपरेखाओं पर भी प्रश्न आते हैं, जो बुलेटिन के पाठ्यक्रम में अभी नहीं हैं।',
    ),
  },
  'cg-tet': {
    stages: [
      {
        name: b('Two papers (take one or both)', 'दो प्रश्नपत्र (एक या दोनों)'),
        papers: [
          {
            name: b('Paper 1: Classes 1–5', 'प्रश्नपत्र 1: कक्षा 1–5'),
            subjects: [
              b('Child development and pedagogy (30)', 'बाल विकास एवं शिक्षाशास्त्र (30)'),
              b('Hindi, Language I (30: language 21, pedagogy 9)', 'हिन्दी, भाषा I (30: भाषा 21, शिक्षाशास्त्र 9)'),
              b('English, Language II (30: passages 15, pedagogy 15)', 'अंग्रेज़ी, भाषा II (30: गद्यांश 15, शिक्षाशास्त्र 15)'),
              b('Mathematics (30: arithmetic 16, pedagogy 14)', 'गणित (30: अंकगणित 16, शिक्षाशास्त्र 14)'),
              b('Environmental studies (30: content 12, pedagogy 18)', 'पर्यावरण अध्ययन (30: विषयवस्तु 12, शिक्षाशास्त्र 18)'),
            ],
          },
          {
            name: b('Paper 2: Classes 6–8', 'प्रश्नपत्र 2: कक्षा 6–8'),
            subjects: [
              b('Child development and pedagogy (30)', 'बाल विकास एवं शिक्षाशास्त्र (30)'),
              b('Hindi, Language I (30: language 27, pedagogy 3)', 'हिन्दी, भाषा I (30: भाषा 27, शिक्षाशास्त्र 3)'),
              b('English, Language II (30: passage and poem 15, pedagogy 15)', 'अंग्रेज़ी, भाषा II (30: गद्यांश एवं कविता 15, शिक्षाशास्त्र 15)'),
              b('Maths and science (60: maths 30, science 30)', 'गणित एवं विज्ञान (60: गणित 30, विज्ञान 30)'),
              b('or Social studies (60, incl. Chhattisgarh geography 5 and history and culture 5)', 'या सामाजिक अध्ययन (60, छत्तीसगढ़ का भूगोल 5 एवं इतिहास-संस्कृति 5 सहित)'),
            ],
          },
        ],
      },
    ],
    note: b(
      'Weights from the 2024 syllabus, the latest one published. Language II is English only. Chhattisgarh has its own units only in the Paper 2 social studies part; Paper 1 has no Chhattisgarh unit. To qualify: 60% (90 of 150) for General, 50% (75) for OBC (non-creamy layer), SC, ST and Divyang candidates.',
      'अंक-भार 2024 के पाठ्यक्रम से, जो प्रकाशित नवीनतम पाठ्यक्रम है। भाषा II केवल अंग्रेज़ी है। छत्तीसगढ़ की अलग इकाइयां केवल प्रश्नपत्र 2 के सामाजिक अध्ययन में हैं; प्रश्नपत्र 1 में छत्तीसगढ़ की कोई इकाई नहीं है। उत्तीर्णता: सामान्य के लिए 60% (150 में 90), अन्य पिछड़ा वर्ग (नॉन-क्रीमी लेयर), अनुसूचित जाति, जनजाति एवं दिव्यांग के लिए 50% (75)।',
    ),
  },
};
