"""UPTET question pool: every usable question we hold, sorted into UPTET subjects and topics (pipeline/uptet.py uses it).

Sources: questions written for UPTET (output/exam-build/uptet/src) and unpublished or live questions of the other teacher exams.
The July 2026 papers (output/exam-focus/uptet/weights-*.md) are about 95% direct questions, so only `single` and `numeric` items are taken.
Left out: held, rejected and teacher-flagged items, items on another state's facts, items that can go out of date,
long case-study stems, and teaching-method items in the languages and maths (the real papers have none).
"""
from __future__ import annotations

import collections
import glob
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / "output/exam-build"
sys.path.insert(0, str(BUILD))
import check  # noqa: E402  (the writers' parser)

DROP = BUILD / "uptet/notes/drop.txt"  # ids left out after checking, one per line with a reason

# subject key -> name shown on the site
SUBJECTS = {
    "cdp": ("Child Development and Teaching Methods", "बाल विकास एवं शिक्षण विधि"),
    "hindi": ("Hindi", "हिन्दी"),
    "english": ("Language II: English", "भाषा II: अंग्रेज़ी"),
    "sanskrit": ("Language II: Sanskrit", "भाषा II: संस्कृत"),
    "urdu": ("Language II: Urdu", "भाषा II: उर्दू"),
    "p1maths": ("Paper I: Mathematics", "प्रश्नपत्र I: गणित"),
    "evs": ("Paper I: Environmental Studies", "प्रश्नपत्र I: पर्यावरणीय अध्ययन"),
    "p2maths": ("Paper II: Mathematics", "प्रश्नपत्र II: गणित"),
    "sci": ("Paper II: Science", "प्रश्नपत्र II: विज्ञान"),
    "sst": ("Paper II: Social Studies", "प्रश्नपत्र II: सामाजिक अध्ययन"),
}
# subject -> [(topic key, English, Hindi, questions in a paper)]. Weights: average of the July 2026 papers, with the
# official syllabus filling topics those papers skipped (Uttar Pradesh, music, home science ...).
TOPICS: dict[str, list[tuple[str, str, str, int]]] = {
    "cdp": [
        ("thorndike", "Thorndike and laws of learning", "थॉर्नडाइक एवं अधिगम के नियम", 2),
        ("behav", "Pavlov, Skinner, Kohler and Gestalt", "पावलोव, स्किनर, कोहलर एवं गेस्टाल्ट", 3),
        ("cogn", "Piaget, Vygotsky, Bruner and Kohlberg", "पियाजे, वाइगोत्स्की, ब्रूनर एवं कोहलबर्ग", 4),
        ("learn", "Learning, its curve and transfer", "अधिगम, अधिगम वक्र एवं स्थानांतरण", 3),
        ("dev", "Growth, development and heredity", "वृद्धि, विकास एवं आनुवंशिकता", 4),
        ("incl", "Inclusive education", "समावेशी शिक्षा", 4),
        ("guid", "Guidance and counselling", "निर्देशन एवं परामर्श", 2),
        ("teach", "Teaching methods, maxims and micro-teaching", "शिक्षण विधियां, सूत्र एवं सूक्ष्म शिक्षण", 5),
        ("motiv", "Motivation, thinking and emotions", "अभिप्रेरणा, चिंतन एवं संवेग", 2),
        ("assess", "Intelligence and assessment", "बुद्धि एवं मूल्यांकन", 1),
    ],
    "hindi": [
        ("passage", "Unseen passage", "अपठित गद्यांश", 3),
        ("varna", "Sounds, letters and spelling", "वर्ण विचार एवं वर्तनी", 4),
        ("matra", "Matras, conjuncts and forms of र", "मात्राएं, संयुक्ताक्षर एवं र के रूप", 2),
        ("sandhi", "Sandhi", "संधि", 3),
        ("samas", "Samas", "समास", 2),
        ("affix", "Prefixes and suffixes", "उपसर्ग एवं प्रत्यय", 2),
        ("origin", "Tatsam, tadbhav and loan words", "तत्सम, तद्भव, देशज एवं विदेशी शब्द", 1),
        ("vocab", "Synonyms, antonyms and one-word terms", "पर्यायवाची, विलोम एवं वाक्यांश के लिए एक शब्द", 3),
        ("idiom", "Idioms and proverbs", "मुहावरे एवं लोकोक्तियां", 2),
        ("parts", "Parts of speech, number, gender, case and tense", "शब्द भेद, वचन, लिंग, कारक एवं काल", 4),
        ("sentence", "Sentences, voice and punctuation", "वाक्य, वाच्य एवं विराम चिह्न", 2),
        ("poetics", "Figures of speech, rasa and chhand", "अलंकार, रस एवं छंद", 1),
        ("writers", "Poets, writers and works", "कवि, लेखक एवं रचनाएं", 1),
    ],
    "english": [
        ("passage", "Unseen passage", "अपठित गद्यांश", 3),
        ("tense", "Tenses, voice and narration", "काल, वाच्य एवं कथन", 5),
        ("noun", "Nouns, pronouns, articles and determiners", "संज्ञा, सर्वनाम एवं आर्टिकल", 4),
        ("adj", "Adjectives, adverbs, prepositions and conjunctions", "विशेषण, क्रिया विशेषण, पूर्वसर्ग एवं संयोजक", 6),
        ("verb", "Kinds of verbs and agreement", "क्रिया के प्रकार एवं सामंजस्य", 3),
        ("sentence", "Sentences and punctuation", "वाक्य एवं विराम चिह्न", 4),
        ("vocab", "Vocabulary, word formation and spelling", "शब्द भंडार, शब्द निर्माण एवं वर्तनी", 5),
    ],
    "sanskrit": [
        ("passage", "Unseen passage", "अपठित गद्यांश", 3),
        ("shabd", "Shabd roop", "शब्द रूप", 3),
        ("dhatu", "Dhatu roop and lakar", "धातु रूप एवं लकार", 3),
        ("sandhi", "Sandhi", "संधि", 3),
        ("samas", "Samas", "समास", 2),
        ("karak", "Karak and vibhakti", "कारक एवं विभक्ति", 3),
        ("pratyay", "Pratyay, upsarg and avyay", "प्रत्यय, उपसर्ग एवं अव्यय", 4),
        ("vachya", "Vachya and translation", "वाच्य एवं अनुवाद", 2),
        ("number", "Numbers, gender, pronouns and adjectives", "संख्या, लिंग, सर्वनाम एवं विशेषण", 2),
        ("varna", "Sounds and pratyahar", "वर्ण एवं प्रत्याहार", 1),
        ("vocab", "Synonyms, opposites and everyday names", "पर्याय, विलोम एवं दैनिक नाम", 2),
        ("lit", "Figures of speech, poets and works", "अलंकार, कवि एवं रचनाएं", 2),
    ],
    "urdu": [
        ("passage", "Unseen passage", "अपठित गद्यांश", 3),
        ("grammar", "Urdu grammar", "उर्दू व्याकरण", 13),
        ("vocab", "Vocabulary, idioms and correct sentences", "शब्द भंडार, मुहावरे एवं शुद्ध वाक्य", 5),
        ("sanat", "Figures of speech and prosody", "सनअत एवं अरूज़", 3),
        ("lit", "Poets, writers and genres", "शायर, लेखक एवं विधाएं", 6),
    ],
    "p1maths": [
        ("number", "Numbers and operations", "संख्याएं एवं संक्रियाएं", 4),
        ("lcm", "LCM and HCF", "लघुत्तम एवं महत्तम समापवर्तक", 2),
        ("fraction", "Fractions and decimals", "भिन्न एवं दशमलव", 3),
        ("commerce", "Percentage, profit, loss and interest", "प्रतिशत, लाभ-हानि एवं ब्याज", 7),
        ("ratio", "Average, ratio and unitary method", "औसत, अनुपात एवं ऐकिक नियम", 3),
        ("geometry", "Geometry, perimeter, area and volume", "ज्यामिति, परिमाप, क्षेत्रफल एवं आयतन", 6),
        ("time", "Calendar, time and measurement", "कैलेंडर, समय एवं मापन", 3),
        ("data", "Tables and data", "सारणी एवं आंकड़े", 2),
    ],
    "evs": [
        ("nature", "Plants and animals", "पौधे एवं जंतु", 4),
        ("body", "Food, body, health and hygiene", "भोजन, शरीर, स्वास्थ्य एवं स्वच्छता", 4),
        ("env", "Environment and conservation", "पर्यावरण एवं संरक्षण", 5),
        ("life", "Family, shelter, work, fairs and sports", "परिवार, आवास, व्यवसाय, मेले एवं खेल", 3),
        ("travel", "Water, transport and communication", "जल, परिवहन एवं संचार", 1),
        ("india", "India: land, rivers and climate", "भारत: भूमि, नदियां एवं जलवायु", 3),
        ("up", "Uttar Pradesh", "उत्तर प्रदेश", 1),
        ("civics", "Constitution, government, symbols and schemes", "संविधान, शासन, प्रतीक एवं योजनाएं", 5),
        ("ped", "Teaching of environmental studies", "पर्यावरण अध्ययन का शिक्षण", 4),
    ],
    "p2maths": [
        ("number", "Number system and exponents", "संख्या पद्धति एवं घातांक", 7),
        ("algebra", "Algebra, identities and equations", "बीजगणित, सर्वसमिकाएं एवं समीकरण", 8),
        ("commerce", "Commercial maths", "वाणिज्य गणित", 3),
        ("geometry", "Lines, triangles, quadrilaterals and circles", "रेखाएं, त्रिभुज, चतुर्भुज एवं वृत्त", 6),
        ("mens", "Mensuration", "क्षेत्रमिति", 3),
        ("stats", "Statistics and probability", "सांख्यिकी एवं प्रायिकता", 2),
        ("coord", "Cartesian plane", "कार्तीय तल", 1),
    ],
    "sci": [
        ("phys", "Physics: motion, light, sound, heat and electricity", "भौतिकी: गति, प्रकाश, ध्वनि, ऊष्मा एवं विद्युत", 10),
        ("chem", "Chemistry: matter, changes, acids, metals and carbon", "रसायन: पदार्थ, परिवर्तन, अम्ल, धातु एवं कार्बन", 8),
        ("bio", "Biology: cell, plants, animals and human body", "जीव विज्ञान: कोशिका, पौधे, जंतु एवं मानव शरीर", 8),
        ("comp", "Computer", "कंप्यूटर", 1),
        ("ped", "Teaching of science", "विज्ञान शिक्षण", 3),
    ],
    "sst": [
        ("hist", "History", "इतिहास", 10),
        ("civics", "Civics", "नागरिक शास्त्र", 8),
        ("geo", "Geography", "भूगोल", 9),
        ("up", "Uttar Pradesh", "उत्तर प्रदेश", 2),
        ("env", "Environmental studies", "पर्यावरणीय अध्ययन", 6),
        ("home", "Home science", "गृह विज्ञान", 5),
        ("pe", "Physical education and sports", "शारीरिक शिक्षा एवं खेल", 7),
        ("music", "Music", "संगीत", 4),
        ("agri", "Agriculture, horticulture and fruit preservation", "कृषि, उद्यान विज्ञान एवं फल संरक्षण", 6),
        ("safety", "Road safety, civil defence and disability", "सड़क सुरक्षा, नागरिक सुरक्षा एवं दिव्यांगता", 2),
        ("ped", "Teaching of social studies", "सामाजिक अध्ययन का शिक्षण", 1),
    ],
}

has = lambda p, s: re.search(p, s, re.I) is not None
PED = r"pedagog|teaching|assessment|error|curriculum|nature of|remedial|NCF|evaluation|शिक्षण|शिक्षाशास्त्र|आकलन|अर्जन|पढ़ना सीखना|कौशल|पाठ्यचर्या|जागरूकता|कथन$|language acquisition|skills|literacy|learners|classroom|materials|functions of language|van Hiele|community math|communication and reasoning|inclusion"


def cdp(ex, pool, t, q):
    if pool.endswith("psychology"):
        k = cdp(ex, "", t, q)
        return k if k in ("thorndike", "behav", "cogn", "learn", "assess", "motiv") and (k not in ("assess", "motiv") or q["d"] != "hard") and not has(r"abnormal|therap|disorder|neuro|brain|statistic|research|social psych|attitude|sensation|freud", f"{t} {q['stem']['en']}") else None
    s = f"{t} {q['stem']['en']} {' '.join(o['en'] for o in q['options'])}"
    if has(r"RTE|\bNEP\b|polic(y|ies)|commission|act,? 2009|supervision|philosoph|thinkers|aims of education|profession|\bNPE\b|Samagra|NIPUN", q["stem"]["en"]) or has(r"^(RTE|NEP|NCF|Education policy)|philosoph|research|^Curriculum", t): return None
    if has(r"median|\bmode\b|standard deviation|correlation|percentile|\bmean of\b|variance", s): return None
    for p, k in ((r"thorndike|laws of learning|law of (effect|exercise|readiness)", "thorndike"), (r"pavlov|skinner|kohler|köhler|gestalt|reinforce|conditioning|insight", "behav"),
                 (r"guidance|counsel|anecdotal|cumulative record", "guid"), (r"inclusi|special need|disab|dyslex|dysgraph|dyscalc|autis|adhd|impair|gifted|disadvantag|braille", "incl"),
                 (r"piaget|vygotsk|bruner|kohlberg|erikson|scaffold|proximal|moral development", "cogn"), (r"intelligen|assess|evaluat|CCE", "assess"),
                 (r"motivat|emotion|metacog|creativ|think|problem solving|error", "motiv"), (r"method|maxim|micro|teach|bloom|classroom|objectives|lesson|instruction|child-centred|progressive", "teach"),
                 (r"heredity|sociali[sz]ation|gender|develop|growth|adolescen|socialis|individual diff|personality|language and thought", "dev"), (r"learn|transfer|memory", "learn")):
        if has(p, t if k in ("teach", "dev", "learn") else s if k in ("thorndike", "guid") else f"{t} {q['stem']['en']}"): return k
    return None


def hindi(ex, pool, t, q):
    s = f"{t} {q['stem']['hi']}"
    if q["g"] and "apathit" in pool: return None if q["text"]["hi"].count("\n") > 5 else "passage"  # prose only, as in the real papers
    if q["g"] or q.get("passage") or has(PED, t) or has(r"अपठित|unseen|functional|राजभाषा|पत्रकारिता", t): return None
    if has(r"bihar|बिहार|godhuli|varnika", t): return None
    if has(r"आधुनिक|भक्ति|छायावाद|कथा|रीति|आदि ?काल|नाटक|प्रयोग|kaal|literature|adikal|writers|works|novel|drama|chhaya|pragati|poets|साहित्य|बोलियाँ|लिपि|journal|kavita|era|autobio", t) and "poetics" not in t.lower():
        return "writers" if has(r"रचना|लेखक|कवि|रचयिता|काव्य|उपन्यास|कृति|किसक|author", s) else None
    for p, k in ((r"मात्रा[ओ, ]|संयुक्ताक्षर|संयुक्त व्यंजन|रेफ|पदेन|matras", "matra"), (r"संधि|sandhi", "sandhi"), (r"समास|समस्त ?पद|samas", "samas"), (r"उपसर्ग|प्रत्यय|prefix", "affix"),
                 (r"तत्सम|तद्भव|देशज|विदेशी शब्द|विदेशज|आगत", "origin"), (r"मुहावर|लोकोक्ति|कहावत|idiom", "idiom"), (r"अलंकार|रस |रस$|छंद|चौपाई|दोहा|स्थायी भाव|poetics", "poetics"),
                 (r"पर्याय|विलोम|विपरीत|समानार्थ|एक शब्द|अनेकार्थ|श्रुतिसम|युग्म|तुकांत|antonym|synonym|vocabulary", "vocab"), (r"विराम|वाच्य|(सरल|मिश्र|संयुक्त|शुद्ध|अशुद्ध)[^ ]* वाक्य|वाक्य (का|के|कौन|भेद|है)|punctuation|sentence|correct usage|वाक्य शुद्धि|वाक्य भेद", "sentence"),
                 (r"उच्चारण|वर्ण|स्वर|व्यंजन|वर्तनी|अनुस्वार|अनुनासिक|sounds", "varna"),
                 (r"संज्ञा|सर्वनाम|विशेषण|क्रिया|वचन|लिंग|कारक|काल|अव्यय|निपात|parts|verb|gender|विभक्ति", "parts"), (r"कवि|लेखक|रचना|writer|works", "writers")):
        if has(p, s): return k
    return None


def english(ex, pool, t, q):
    fine = "" if t.startswith("Grammar (") or t.startswith("Vocabulary (") or t.startswith("English grammar") else t
    s = f"{fine} {q['stem']['en']}"
    if q["g"]: return "passage" if has(r"rc-english|comp-english|p1-english|bank:English|bank:Language II", pool) and not has(r"poem", t) else None
    if has(PED.replace("|error", "") + r"|poem|passage|british|american|literary terms|quoted|comprehension", t): return None
    if q["options"][0]["en"] and re.search(r"[ऀ-ॿ]", q["stem"]["en"] + q["options"][0]["en"]): return None
    for p, k in ((r"punctuat|comma|apostrophe|semicolon|subject and predicate|predicate|question tag|kinds? of sentence|sentences: kinds|transformation|interrogative|exclamatory", "sentence"),
                 (r"passive|active voice|voice|narration|indirect|reported|direct speech|tense|has been|had |will have|if i|conditional", "tense"),
                 (r"agreement|kinds of verb|transitive|auxiliary|modal|finite|gerund|infinitive|participle|agrees", "verb"), (r"article|noun|pronoun|plural|determiner", "noun"),
                 (r"preposition|conjunction|adverb|adjective|degree|comparison|superlative", "adj"),
                 (r"synonym|antonym|opposite|meaning|idiom|one[- ]word|spell|homophone|prefix|suffix|phrasal|word formation|closest|vocab|silent", "vocab"), (r"error|correct sentence|sentence correction", "sentence")):
        if has(p, s): return k
    if t.startswith("Vocabulary (") or t == "English vocabulary": return "vocab"
    x = q["explanation"]["en"]
    if has(r"\bmeans?\b|phrasal|expression", x): return "vocab"
    for p, k in ((r"tense|perfect|passive|past form|continuous|conditional", "tense"), (r"preposition|conjunction|adverb|adjective|compar", "adj"), (r"article|noun|pronoun", "noun"), (r"subject|verb|modal", "verb")):
        if has(p, x): return k
    return None


def sanskrit(ex, pool, t, q):
    if "skt" not in pool: return None
    if "apathit" in pool: return "passage"
    for p, k in ((r"numbers, gender", "number"), (r"sounds and prat", "varna"), (r"synonyms, opp", "vocab"), (r"pronouns, adj", "number"), (r"sandhi", "sandhi"), (r"karaka", "karak"), (r"dhatu", "dhatu"),
                 (r"vachya", "vachya"), (r"samas", "samas"), (r"shabda", "shabd"), (r"pratyay|upasarg", "pratyay"), (r"poets, works|figures|poets and works", "lit")):
        if has(p, t): return k
    return None


def urdu(ex, pool, t, q):
    if "urdu" not in pool: return None
    if "apathit" in pool: return "passage"
    for p, k in ((r"idiom|vocab|correct", "vocab"), (r"rhetoric|prosody", "sanat"), (r"grammar", "grammar"), (r"poets|genre|history", "lit")):
        if has(p, t): return k
    return None


def p1maths(ex, pool, t, q):
    s = f"{t} {q['stem']['en']}"
    if has(PED, t) or has(r"trigonom|reasoning|algebra|AP|quadratic|pattern|teacher|child ", t) or has(r"teacher|child(ren)?'s|classroom|NCERT", q["stem"]["en"]) and "p1-maths" != pool: return None
    st = q["stem"]["en"]
    for p, k in ((r"\bLCM\b|\bHCF\b", "lcm"), (r"km/h|m/s|\btrain\b|workers|days can|pipes?\b|ratio|average", "ratio"), (r"interest|per ?cent|%|discount|profit|loss", "commerce"), (r"volume|perimeter|area of|\barea\b", "geometry")):
        if has(p, st) and not has(r"calendar|time and time|tables|geometry|mensur|LCM", t): return k
    for p, k in ((r"LCM|HCF|factors and", "lcm"), (r"calendar|time and timetables|measurement|money|clock|o'clock", "time"), (r"tables and data|data hand", "data"), (r"^fractions", "fraction"),
                 (r"mensur|geometry|perimeter|area|volume|triangle|angle|shape|symmetry|circle|cube", "geometry"),
                 (r"per ?cent|%|profit|loss|interest|discount", "commerce"), (r"average|ratio|proportion|mixture|age|time-work|work|speed|unitary", "ratio"), (r"fraction|decimal", "fraction"),
                 (r"number|operation|place value|simplif|arithmetic", "number")):
        if has(p, t): return k if k != "ratio" or has(r"average|ratio|proportion|work|speed|cost", s) else "number"
    return None


def p2maths(ex, pool, t, q):
    if has(PED, t) or has(r"trigonom|heights|AP\b", t) or has(r"\bAP\b|arithmetic progression|sin |cos |tan |teacher|students? (think|say)", q["stem"]["en"]): return None
    for p, k in ((r"coordinate", "coord"), (r"statistic|probab|data", "stats"), (r"mensur", "mens"), (r"geometry|triangle", "geometry"), (r"commercial|percent|ratio", "commerce"), (r"algebra|polynom|equation", "algebra"), (r"number", "number")):
        if has(p, t): return k
    return None


def sci(ex, pool, t, q):
    s = q["stem"]["en"]
    if has(r"environment and eco|environment and natural|biodiv", t): return None
    if has(r"computer|software|keyboard|internet|CPU|RAM\b|browser|input device|output device", s): return "comp"
    if has(r"pedagog|approach|inquiry|structure of science|evaluation", t): return "ped"
    if has(r"science and tech|space", t): return None
    if has(r"physics|motion|force|light|sound|electric|gravit|natural phenomena|moving|how things|magnet|heat", t): return "phys"
    if has(r"chem|acid|metal|carbon|matter|material|reaction", t): return "chem"
    if has(r"bio|cell|life|living|health|disease|heredity|reproduc|microorg|food|control", t): return "bio"
    return None


ENV = r"environment and eco|environment and natural|environment, wildlife|biodiv|climate change|pollution|ecosystem|waste|conservation of nature|environmentalist|population, climate|^environment|forest, wildlife"


def evs(ex, pool, t, q):
    if pool == "env" or has(ENV, t): return "env"
    if pool == "up-gk": return "up"
    if pool == "p1-evs" and has(r"^(family, food|shelter, cl|fairs|water, tr|plants and animals around|india:|constitution and gov|national symb|teaching of env)", t):
        for p, k in ((r"family, food", "body"), (r"shelter, cl|fairs", "life"), (r"water, tr", "travel"), (r"plants", "nature"), (r"india", "india"), (r"constit|symb", "civics"), (r"teaching", "ped")):
            if has(p, t): return k
    if "Environmental Studies" in pool or pool == "p1-evs":
        if has(r"chhattis", t): return None
        for p, k in ((PED + r"|integrat|approach|scope|activities|principles|inclusion|without burden", "ped"), (r"plant|animal", "nature"), (r"food|health|body|disease", "body"), (r"water|travel|direction|maps", "travel"),
                     (r"shelter|family|things we", "life"), (r"environment|energy", "env")):
            if has(p, t): return k
        return None
    if pool == "gs-geo" and has(r"indian geo", t): return "india"
    if pool == "gs-sci" and has(r"bio", t): return "body" if has(r"vitamin|disease|blood|human|body|heart|hormone|gland|bone|protein|deficien|organ", q["stem"]["en"]) else "nature"
    if pool in ("gs-polity-eco", "bank:Indian Polity"): return "civics"
    return None


def sst(ex, pool, t, q):
    if pool == "up-gk": return "up"
    if pool.startswith("p2-"):
        for a, k in (("p2-home", "home"), ("p2-music", "music"), ("p2-pe", "pe"), ("p2-civic", "safety"), ("p2-agri", "agri")):
            if pool == a: return k
    if pool == "env" or has(ENV, t): return "env"
    if pool == "p2-sst" and ex == "ctet":
        for p, k in ((r"classroom|evaluation|concept and nature", "ped"), (r"india:|ancient|medieval", "hist"), (r"diversity|government", "civics"), (r"earth", "geo"), (r"environment", "env"), (r"agricul", "geo")):
            if has(p, t): return k
    if pool in ("c68-ss-hist", "sst-history", "gs-hist", "bank:Indian History"): return "hist" if not has(r"bihar", t) else None
    if pool in ("c68-ss-pol", "sst-civics-ped", "bank:Indian Polity"): return "civics" if not has(r"thinkers", t) else None
    if pool == "c68-ss-geo": return None if has(r"bihar", t) else "geo"
    if pool == "sst-geo-eco": return "agri" if has(r"^agriculture|animal husb", t) else None if has(r"bihar|money|sectors|consumer|development", t) else "geo"
    if pool == "c68-ss-eco": return "agri" if has(r"^agriculture", t) else "geo" if has(r"mineral|resources", t) else None
    if pool == "gs-geo": return "geo"
    if pool in ("bank:Social Studies", "bank:Social Science"):
        for p, k in ((r"pedagog", "ped"), (r"^hist", "hist"), (r"^pol|social and pol", "civics"), (r"^geo", "geo")):
            if has(p, t) and not has(r"bihar", t): return k
    return None


SORT = {
    "cdp": (cdp, r"cdp|psychology$|bank:Child|bank:Teaching Apt|aot-pedagogy"),
    "hindi": (hindi, r"^(c68-hi|p1-hi|hi-gram|bank:Hindi|bank:Language I: Hindi|p1-hindi|p\d-l1-comp-hindi)"),
    "english": (english, r"^(c68-eng-(lang|rc)|p1-eng|eng-gram|p1-english|bank:English|bank:Language II|p\d-l\d-comp-english)"),
    "sanskrit": (sanskrit, r"skt"),
    "urdu": (urdu, r"urdu"),
    "p1maths": (p1maths, r"^(p1-maths|gs-maths|aot-reason|bank:Math|bank:Mental)"),
    "p2maths": (p2maths, r"^(c68-maths|p2-maths|maths-)"),
    "sci": (sci, r"^(c68-science|p2-sci|gs-sci|bank:Science|bank:General Science|p2-comp)"),
    "evs": (evs, r"^(p1-evs|bank:Environmental|gs-geo|gs-sci|gs-polity|bank:Indian Polity|env|up-gk)"),
    "sst": (sst, r"^(p2-(sst|home|music|pe|civic|agri)|c68-ss|sst-|gs-(hist|geo|sci)|bank:(Indian|Social)|env|up-gk)"),
}
ABOVE = r"discriminant|quadratic|zeros? of the poly|polynomial|remainder when \d+[⁰¹²³⁴⁵⁶⁷⁸⁹]+"  # class 9-10 algebra
URDU_BIHAR = r"پٹنہ|بہار کے اردو|بہار میں اردو|بہار ودیاپیٹھ"
OTHER_STATE = r"bihar|patna|bpsc|chhattisgarh|mppsc|बिहार|पटना|छत्तीसगढ़"
TIED = r"both|all of|none of|neither|above|दोनों|सभी|इनमें से कोई|उपर्युक्त|उपरोक्त"


def flagged() -> set[str]:
    """file:line of items held back or marked doubtful by the writers and checkers, plus our own drop list."""
    out = set()
    for f in BUILD.glob("*/notes/*.md"):
        if re.match(r"held|teacher-check", f.name):
            body = re.split(r"(?m)^## (?:2|3)", f.read_text())[0] if f.name.startswith("teacher") else f.read_text()
            out.update(re.findall(r"([\w-]+\.txt:\d+)", body))
            out.update(re.findall(r"`([a-z-]+-\d{4})`", body))
    if DROP.exists():
        out.update(ln.split()[0] for ln in DROP.read_text().splitlines() if ln.strip() and not ln.startswith("#"))
    return out


def raw() -> list[dict]:
    out = []
    lv = {"e": "easy", "m": "medium", "h": "hard"}
    for ex in ("uptet", "ctet", "cg-tet", "bihar-stet", "bpsc-tre"):
        for f in sorted(glob.glob(str(BUILD / ex / "src/*.txt"))):
            name = Path(f).name
            if name.startswith("_"): continue
            for q in check.parse(f)[0]:
                out.append(dict(id=f"{name}:{q['line']}", ex=ex, pool=q["pool"], t=q["ten"], d=lv[q["d"]], type=q["type"], tags=q["tags"], g=f"{name}|{q['g']}" if q["g"] else None, stem=q["stem"],
                                text=q["text"], options=q["options"], answer="ABCD".index(q["key"]), explanation=q["explanation"]))
    for ex in ("ctet", "cg-tet", "bihar-stet", "bpsc-tre"):
        for f in sorted(glob.glob(str(ROOT / f"content/bank/{ex}/*.json"))):
            for q in json.loads(Path(f).read_text()):
                if q.get("status") in ("held", "rejected") or len(q["options"]) != 4 or q.get("group") or q.get("passage"): continue
                out.append(dict(id=q["id"], ex=ex, pool="bank:" + q["subject"]["en"], t=q["topic"]["en"], d=q["difficulty"], type=q.get("type") or "single", tags=["time"] if q.get("time_sensitive") else [], g=None,
                                stem=q["text"], text=q["text"], options=q["options"], answer=q["answer"], explanation=q["explanation"]))
    return out


def norm(s: str) -> str:
    return re.sub(r"[^\w]+", " ", check.urnorm(s.lower())).strip()


def load(verbose: bool = False, other: bool = False) -> dict[str, dict[str, list[dict]]]:
    """`other`: also statement, match, assertion and sequence items (topic practice only).
    subject -> topic -> questions; a question sits in one subject only (evs and sst share a few pools: split by hash)."""
    bad, seen, sigs = flagged(), set(), collections.defaultdict(list)
    out = {s: {k[0]: [] for k in v} for s, v in TOPICS.items()}
    why = collections.Counter()
    for q in raw():
        s_en = q["stem"]["en"]
        everything = " ".join([s_en, q["stem"]["hi"], *[o["en"] + o["hi"] for o in q["options"]]])
        reason = ("type" if q["type"] not in ("single", "numeric") and not other else "flagged" if q["id"] in bad else "time" if "time" in q["tags"] else "state" if "state" in q["tags"] and q["ex"] != "uptet" or has(OTHER_STATE, everything) or has(URDU_BIHAR, q["text"]["en"])
                  else "cce" if "cce" in q["tags"] or has(r"more than one of|एक से अधिक|not attempted", everything) else "above level" if "maths" in q["pool"].lower() and has(ABOVE, s_en) else "long" if not q["g"] and len(s_en.split()) > 48 and "p1-maths" != q["pool"] else None)
        if reason: why[reason] += 1; continue
        hits = []
        for s, (fn, pools) in SORT.items():
            if re.search(pools, q["pool"]):
                k = fn(q["ex"], q["pool"], q["t"], q)
                if k: hits.append((s, k))
        if len(hits) > 1 and has(r"article \d+|supreme court|amendment", s_en):  # too detailed for Paper I
            hits = [h for h in hits if h[0] != "evs"]
        if not hits: why["no topic"] += 1; continue
        n = sum(map(ord, q["id"]))
        share = {"up": 60, "env": 55}.get(hits[0][1], 50)  # per cent that goes to Paper II social studies
        s, k = hits[0] if len(hits) == 1 else next(h for h in hits if h[0] == ("sst" if n * 37 % 100 < share else "evs")) if {h[0] for h in hits} == {"sst", "evs"} else next((h for h in hits if h[0] == "sci"), hits[0]) if n % 5 < 3 else hits[-1]
        key = norm(s_en if not q["g"] else q["text"]["en"]) + "|" + "|".join(sorted(norm(o["en"]) for o in q["options"]))
        if key in seen: why["same"] += 1; continue
        seen.add(key)
        if not q["g"]:
            sg = check.sig(q["stem"], q["options"])
            if q["ex"] != "uptet" and any(check.token_set_ratio(sg, o) >= 0.72 for o in sigs[(s, norm(q["options"][q["answer"]]["en"]))]): why["near same"] += 1; continue
            sigs[(s, norm(q["options"][q["answer"]]["en"]))].append(sg)
        out[s][k].append({**q, "sub": s, "top": k})
    if verbose: print("left out:", dict(why))
    return out


if __name__ == "__main__":
    P = load(True)
    for s, ks in P.items():
        print("##", s, sum(map(len, ks.values())))
        for k, en, _, w in TOPICS[s]:
            c = collections.Counter(q["d"][0] for q in ks[k]); print(f"   {k:9} need {w*20:4}  have {len(ks[k]):4}  {dict(c)}" + (f"  passages {len({q['g'] for q in ks[k]})}" if k == "passage" else ""))
