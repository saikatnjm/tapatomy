// Interface text for the Tapatomy lab report explainer, all 7 languages inline (small).
// Test explanations live in tests.js in English + Bangla; es/pt/fr/ru/tr come from labs/i18n/<lang>.json, keyed by the
// English text with numbers replaced by {0}, {1}… (keyOf), loaded on demand. tools/strings.mjs extracts the keys.
export const LANGS = { en: "English", bn: "বাংলা", es: "Español", pt: "Português", fr: "Français", ru: "Русский", tr: "Türkçe" };
const t = (en, bn, es, pt, fr, ru, tr) => ({ en, bn, es, pt, fr, ru, tr });

const NUM = /\d+(?:[.,]\d+)*/g;
/** English text → dictionary key: each number becomes a numbered placeholder. */
export const keyOf = (s) => { let i = 0; return String(s).replace(NUM, () => `{${i++}}`); };
/** Text in one language: inline value, else the loaded dictionary (content), else English. */
export function tr(o, lang, dict = {}, vars = {}) {
  if (o == null) return "";
  let s;
  if (typeof o === "string") s = o;
  else if (o[lang]) s = o[lang];
  else if (o.en && dict[keyOf(o.en)]) {
    const nums = String(o.en).match(NUM) || [];
    s = dict[keyOf(o.en)].replace(/\{(\d+)\}/g, (_, k) => nums[k] ?? "");
  } else s = o.en || "";
  return s.replace(/\{([a-z]\w*)\}/g, (_, k) => (vars[k] ?? `{${k}}`));
}

export const UI = {
  section: t("Lab reports", "ল্যাব রিপোর্ট", "Análisis", "Exames", "Analyses", "Анализы", "Tahliller"),
  title: t("Understand your lab report", "আপনার ল্যাব রিপোর্ট বুঝুন", "Entiende tus análisis", "Entenda seus exames", "Comprendre vos analyses", "Разберитесь в своих анализах", "Tahlil sonucunuzu anlayın"),
  lead: t("Type the numbers from your report. See in plain words whether each is low, in range or high, and what that usually means.",
    "রিপোর্টের সংখ্যাগুলো লিখুন। সহজ ভাষায় দেখুন কোনটা কম, স্বাভাবিক না বেশি, আর তার সাধারণ মানে কী।",
    "Escribe los números de tu informe. Mira en palabras sencillas si cada uno está bajo, en rango o alto, y qué suele significar.",
    "Digite os números do laudo. Veja em palavras simples se cada um está baixo, na faixa ou alto, e o que isso costuma significar.",
    "Saisissez les chiffres de votre compte rendu. Voyez en mots simples s'ils sont bas, dans les normes ou élevés, et ce que cela signifie en général.",
    "Введите числа из бланка. Простыми словами: понижен показатель, в норме или повышен, и что это обычно значит.",
    "Rapordaki sayıları yazın. Her birinin düşük, aralıkta ya da yüksek olduğunu ve genelde ne anlama geldiğini sade bir dille görün."),
  privacy: t("On this phone only: nothing is uploaded.", "শুধু এই ফোনে: কিছুই আপলোড হয় না।", "Solo en este teléfono: no se sube nada.", "Só neste celular: nada é enviado.", "Uniquement sur ce téléphone : rien n'est envoyé.", "Только на этом телефоне: ничего не загружается.", "Yalnızca bu telefonda: hiçbir şey yüklenmez."),
  male: t("Man", "পুরুষ", "Hombre", "Homem", "Homme", "Мужчина", "Erkek"),
  female: t("Woman", "নারী", "Mujer", "Mulher", "Femme", "Женщина", "Kadın"),
  pregnant: t("Pregnant", "গর্ভবতী", "Embarazada", "Grávida", "Enceinte", "Беременность", "Hamile"),
  age: t("Age", "বয়স", "Edad", "Idade", "Âge", "Возраст", "Yaş"),
  search: t("Search a test: CBC, creatinine, SGPT…", "টেস্ট খুঁজুন: সিবিসি, ক্রিয়েটিনিন, এসজিপিটি…", "Busca un análisis: hemograma, creatinina, ALT…", "Busque um exame: hemograma, creatinina, TGP…", "Chercher une analyse : NFS, créatinine, ALAT…", "Найти анализ: ОАК, креатинин, АЛТ…", "Tahlil ara: hemogram, kreatinin, ALT…"),
  panels: t("Add a whole report", "পুরো রিপোর্ট যোগ করুন", "Añadir un informe completo", "Adicionar um exame completo", "Ajouter un bilan complet", "Добавить весь анализ", "Tüm raporu ekle"),
  value: t("Result", "ফল", "Resultado", "Resultado", "Résultat", "Результат", "Sonuç"),
  unit: t("Unit", "একক", "Unidad", "Unidade", "Unité", "Единицы", "Birim"),
  range: t("Range on report", "রিপোর্টের সীমা", "Rango del informe", "Faixa do laudo", "Normes du compte rendu", "Норма в бланке", "Rapordaki aralık"),
  rangePh: t("e.g. 13-17", "যেমন ১৩-১৭", "p. ej. 13-17", "ex. 13-17", "ex. 13-17", "напр. 13-17", "örn. 13-17"),
  typical: t("Typical", "সাধারণ সীমা", "Típico", "Típico", "Habituel", "Обычно", "Olağan"),
  noTypical: t("Type the range printed on the report: children's and pregnancy ranges differ.", "রিপোর্টে লেখা সীমাটা লিখুন: শিশু ও গর্ভাবস্থার সীমা আলাদা।", "Escribe el rango impreso en el informe: en niños y embarazo es distinto.", "Digite a faixa impressa no laudo: em crianças e na gravidez é diferente.", "Saisissez les normes du compte rendu : elles diffèrent chez l'enfant et pendant la grossesse.", "Введите норму из бланка: у детей и при беременности она другая.", "Rapordaki aralığı yazın: çocuklarda ve gebelikte farklıdır."),
  status: {
    low: t("Low", "কম", "Bajo", "Baixo", "Bas", "Понижен", "Düşük"),
    normal: t("In range", "স্বাভাবিক", "En rango", "Na faixa", "Normal", "В норме", "Aralıkta"),
    high: t("High", "বেশি", "Alto", "Alto", "Élevé", "Повышен", "Yüksek"),
    border: t("Borderline", "সীমারেখায়", "Límite", "Limítrofe", "Limite", "Пограничный", "Sınırda"),
  },
  usedReport: t("Compared with the range on your report.", "আপনার রিপোর্টের সীমার সঙ্গে মিলিয়ে।", "Comparado con el rango de tu informe.", "Comparado com a faixa do seu laudo.", "Comparé aux normes de votre compte rendu.", "Сравнено с нормой из вашего бланка.", "Raporunuzdaki aralıkla karşılaştırıldı."),
  usedTypical: t("Compared with a typical adult range ({r}). Labs differ: type your report's range for a better answer.", "প্রাপ্তবয়স্কের সাধারণ সীমার ({r}) সঙ্গে মিলিয়ে। ল্যাবভেদে সীমা আলাদা: ভালো উত্তরের জন্য রিপোর্টের সীমাটা লিখুন।", "Comparado con un rango típico de adulto ({r}). Los laboratorios varían: escribe el rango de tu informe.", "Comparado com uma faixa típica de adulto ({r}). Os laboratórios variam: digite a faixa do seu laudo.", "Comparé à des normes adultes habituelles ({r}). Les laboratoires diffèrent : saisissez les normes de votre compte rendu.", "Сравнено с обычной нормой для взрослых ({r}). Нормы в лабораториях разные: введите норму из бланка.", "Olağan yetişkin aralığıyla ({r}) karşılaştırıldı. Laboratuvarlar farklıdır: raporunuzdaki aralığı yazın."),
  usedNone: t("No typical range for this age: type the range printed on your report.", "এই বয়সের জন্য সাধারণ সীমা দেওয়া নেই: রিপোর্টে লেখা সীমাটা লিখুন।", "No hay rango típico para esta edad: escribe el rango del informe.", "Não há faixa típica para esta idade: digite a faixa do laudo.", "Pas de normes habituelles pour cet âge : saisissez celles du compte rendu.", "Нет обычной нормы для этого возраста: введите норму из бланка.", "Bu yaş için olağan aralık yok: rapordaki aralığı yazın."),
  urgent: t("See a doctor today", "আজই ডাক্তার দেখান", "Ver a un médico hoy", "Procure um médico hoje", "Voir un médecin aujourd'hui", "К врачу сегодня", "Bugün doktora görünün"),
  soon: t("See a doctor soon", "শিগগির ডাক্তার দেখান", "Ver a un médico pronto", "Procure um médico em breve", "Voir un médecin bientôt", "К врачу в ближайшие дни", "Yakında doktora görünün"),
  more: t("What it means", "এর মানে কী", "Qué significa", "O que significa", "Ce que cela veut dire", "Что это значит", "Ne anlama gelir"),
  what: t("What it measures", "কী মাপে", "Qué mide", "O que mede", "Ce que cela mesure", "Что измеряет", "Neyi ölçer"),
  whyLow: t("If it is low", "কম হলে", "Si está bajo", "Se estiver baixo", "Si c'est bas", "Если понижен", "Düşükse"),
  whyHigh: t("If it is high", "বেশি হলে", "Si está alto", "Se estiver alto", "Si c'est élevé", "Если повышен", "Yüksekse"),
  doctor: t("When to see a doctor", "কখন ডাক্তার দেখাবেন", "Cuándo ver a un médico", "Quando procurar um médico", "Quand consulter", "Когда идти к врачу", "Ne zaman doktora gidilmeli"),
  sources: t("Sources", "সূত্র", "Fuentes", "Fontes", "Sources", "Источники", "Kaynaklar"),
  readMore: t("Full page", "পুরো পাতা", "Página completa", "Página completa", "Page complète", "Полная страница", "Tam sayfa"),
  remove: t("Remove", "সরান", "Quitar", "Remover", "Retirer", "Убрать", "Kaldır"),
  results: t("Your results", "আপনার ফলাফল", "Tus resultados", "Seus resultados", "Vos résultats", "Ваши результаты", "Sonuçlarınız"),
  start: t("Tap a report above, or search for a test, then type the values.", "ওপরে একটি রিপোর্ট বাছুন বা টেস্ট খুঁজুন, তারপর মানগুলো লিখুন।", "Toca un informe arriba o busca un análisis, y escribe los valores.", "Toque num exame acima ou busque um, e digite os valores.", "Touchez un bilan ci-dessus ou cherchez une analyse, puis saisissez les valeurs.", "Выберите анализ выше или найдите его, затем введите значения.", "Yukarıdan bir rapor seçin ya da tahlil arayın, sonra değerleri yazın."),
  typeValues: t("Type a value to see what it means.", "মানে দেখতে একটি মান লিখুন।", "Escribe un valor para ver qué significa.", "Digite um valor para ver o que significa.", "Saisissez une valeur pour voir ce qu'elle signifie.", "Введите значение, чтобы увидеть, что оно значит.", "Ne anlama geldiğini görmek için bir değer yazın."),
  attention: t("{n} need attention", "{n}টিতে মনোযোগ দরকার", "{n} requieren atención", "{n} precisam de atenção", "{n} à surveiller", "Требуют внимания: {n}", "{n} tanesi dikkat gerektiriyor"),
  allNormal: t("All in range", "সব স্বাভাবিক", "Todo en rango", "Tudo na faixa", "Tout est normal", "Всё в норме", "Hepsi aralıkta"),
  see: t("See results", "ফলাফল দেখুন", "Ver resultados", "Ver resultados", "Voir les résultats", "Смотреть результаты", "Sonuçları gör"),
  save: t("Keep on this phone", "এই ফোনে রাখুন", "Guardar en este teléfono", "Guardar neste celular", "Garder sur ce téléphone", "Хранить на телефоне", "Bu telefonda sakla"),
  saveHint: t("Off: values vanish when you close the tab.", "বন্ধ থাকলে: ট্যাব বন্ধ করলে মানগুলো মুছে যায়।", "Desactivado: los valores se borran al cerrar la pestaña.", "Desligado: os valores somem ao fechar a aba.", "Désactivé : les valeurs disparaissent à la fermeture de l'onglet.", "Выключено: значения исчезнут при закрытии вкладки.", "Kapalı: sekmeyi kapatınca değerler silinir."),
  del: t("Delete", "মুছে ফেলুন", "Borrar", "Apagar", "Effacer", "Удалить", "Sil"),
  delAsk: t("Delete all values from this phone?", "এই ফোন থেকে সব মান মুছে ফেলবেন?", "¿Borrar todos los valores de este teléfono?", "Apagar todos os valores deste celular?", "Effacer toutes les valeurs de ce téléphone ?", "Удалить все значения с этого телефона?", "Tüm değerler bu telefondan silinsin mi?"),
  egfr: t("eGFR from your creatinine (CKD-EPI 2021)", "আপনার ক্রিয়েটিনিন থেকে eGFR (CKD-EPI ২০২১)", "TFGe con tu creatinina (CKD-EPI 2021)", "TFGe pela sua creatinina (CKD-EPI 2021)", "DFGe à partir de votre créatinine (CKD-EPI 2021)", "рСКФ по вашему креатинину (CKD-EPI 2021)", "Kreatininden eGFR (CKD-EPI 2021)"),
  egfrNeedAge: t("Add your age to see the eGFR.", "eGFR দেখতে বয়স লিখুন।", "Añade tu edad para ver la TFGe.", "Informe sua idade para ver a TFGe.", "Indiquez votre âge pour voir le DFGe.", "Укажите возраст, чтобы увидеть рСКФ.", "eGFR'yi görmek için yaşınızı girin."),
  anc: t("Absolute neutrophils (WBC × neutrophil %)", "নিউট্রোফিলের আসল সংখ্যা (WBC × নিউট্রোফিল %)", "Neutrófilos absolutos (leucocitos × % neutrófilos)", "Neutrófilos absolutos (leucócitos × % neutrófilos)", "Neutrophiles absolus (GB × % neutrophiles)", "Абсолютные нейтрофилы (лейкоциты × % нейтрофилов)", "Mutlak nötrofil (lökosit × nötrofil %)"),
  ancLow: t("Very low neutrophils: with fever this is an emergency, go to hospital now.", "নিউট্রোফিল খুব কম: সঙ্গে জ্বর থাকলে এটি জরুরি, এখনই হাসপাতালে যান।", "Neutrófilos muy bajos: con fiebre es una urgencia, ve al hospital ya.", "Neutrófilos muito baixos: com febre é uma emergência, vá ao hospital agora.", "Neutrophiles très bas : avec de la fièvre c'est une urgence, allez à l'hôpital maintenant.", "Очень мало нейтрофилов: при температуре это неотложно, сразу в больницу.", "Nötrofil çok düşük: ateş varsa acil durumdur, hemen hastaneye gidin."),
  ancSoon: t("Low neutrophils: see a doctor soon, today if you have a fever.", "নিউট্রোফিল কম: শিগগির ডাক্তার দেখান, জ্বর থাকলে আজই।", "Neutrófilos bajos: ve al médico pronto, hoy si tienes fiebre.", "Neutrófilos baixos: procure um médico em breve, hoje se tiver febre.", "Neutrophiles bas : consultez bientôt, aujourd'hui en cas de fièvre.", "Мало нейтрофилов: к врачу в ближайшие дни, сегодня при температуре.", "Nötrofil düşük: yakında doktora görünün, ateş varsa bugün."),
  ancMild: t("Slightly low; common for a few days in viral fevers.", "সামান্য কম; ভাইরাস জ্বরে কয়েক দিন এমন হওয়া সাধারণ।", "Algo bajo; frecuente unos días en fiebres virales.", "Um pouco baixo; comum por alguns dias em febres virais.", "Un peu bas ; fréquent quelques jours lors des fièvres virales.", "Немного снижено; обычно несколько дней при вирусной лихорадке.", "Biraz düşük; viral ateşte birkaç gün sık görülür."),
  dengueResult: t("What your dengue tests suggest", "আপনার ডেঙ্গু টেস্ট কী বলছে", "Qué indican tus pruebas de dengue", "O que seus exames de dengue indicam", "Ce que suggèrent vos tests de dengue", "Что показывают тесты на денге", "Dang testleriniz ne gösteriyor"),
  dengueSeason: t("Dengue season", "ডেঙ্গুর মৌসুম", "Temporada de dengue", "Época de dengue", "Saison de la dengue", "Сезон денге", "Dang mevsimi"),
  notDx: t("Information only, not a diagnosis. Show your report to a doctor, who knows your full story.", "শুধু তথ্যের জন্য, রোগ নির্ণয় নয়। রিপোর্ট ডাক্তারকে দেখান, তিনি আপনার পুরো অবস্থা জানেন।", "Solo información, no un diagnóstico. Enseña tus análisis a un médico, que conoce tu historia completa.", "Apenas informação, não um diagnóstico. Mostre o laudo a um médico, que conhece toda a sua história.", "Information seulement, pas un diagnostic. Montrez vos analyses à un médecin, qui connaît toute votre histoire.", "Только информация, не диагноз. Покажите анализы врачу: он знает всю вашу историю.", "Yalnızca bilgi içindir, tanı değildir. Tahlilinizi tüm geçmişinizi bilen bir doktora gösterin."),
  offline: t("Works offline after the first visit.", "একবার খোলার পর ইন্টারনেট ছাড়াও চলে।", "Funciona sin conexión tras la primera visita.", "Funciona off-line após a primeira visita.", "Fonctionne hors ligne après la première visite.", "Работает офлайн после первого открытия.", "İlk ziyaretten sonra çevrimdışı çalışır."),
  machine: t("", "", "Explicaciones traducidas con ayuda de IA y revisadas para términos médicos; el texto en inglés es la referencia.", "Explicações traduzidas com ajuda de IA e revisadas quanto aos termos médicos; o texto em inglês é a referência.", "Explications traduites avec l'aide de l'IA et relues pour les termes médicaux ; le texte anglais fait foi.", "Пояснения переведены с помощью ИИ и проверены на медицинские термины; эталон — английский текст.", "Açıklamalar yapay zekâ yardımıyla çevrildi ve tıbbi terimler için gözden geçirildi; başvuru metni İngilizcedir."),
  language: t("Language", "ভাষা", "Idioma", "Idioma", "Langue", "Язык", "Dil"),
  theme: t("Theme", "থিম", "Tema", "Tema", "Thème", "Тема", "Tema"),
  about: t("About", "পরিচিতি", "Acerca de", "Sobre", "À propos", "О проекте", "Hakkında"),
  calcs: t("Calculators", "ক্যালকুলেটর", "Calculadoras", "Calculadoras", "Calculateurs", "Калькуляторы", "Hesaplayıcılar"),
  allTests: t("All lab tests", "সব ল্যাব টেস্ট", "Todos los análisis", "Todos os exames", "Toutes les analyses", "Все анализы", "Tüm tahliller"),
  tryIt: t("Check your own value", "নিজের মান মিলিয়ে দেখুন", "Comprueba tu valor", "Confira seu valor", "Vérifiez votre valeur", "Проверьте своё значение", "Kendi değerinizi kontrol edin"),
  // static (SEO) pages
  pgTest: t("{name}: normal range and what it means", "{name}: স্বাভাবিক মাত্রা কত, কম-বেশি হলে মানে কী", "{name}: rango normal y qué significa", "{name}: valores normais e o que significam", "{name} : valeurs normales et signification", "{name}: норма и что значит отклонение", "{name}: normal aralık ve anlamı"),
  pgPanel: t("{name} report explained", "{name} রিপোর্ট বোঝার উপায়", "Cómo leer el informe de {name}", "Como entender o exame de {name}", "Comprendre le bilan {name}", "Как читать анализ: {name}", "{name} raporu nasıl okunur"),
  pgIndex: t("Lab report explained: CBC, sugar, creatinine, SGPT, thyroid, dengue", "ল্যাব রিপোর্ট বাংলায় বুঝুন: সিবিসি, সুগার, ক্রিয়েটিনিন, এসজিপিটি, থাইরয়েড, ডেঙ্গু", "Entiende tus análisis: hemograma, glucosa, creatinina, ALT, tiroides, dengue", "Entenda seus exames: hemograma, glicose, creatinina, TGP, tireoide, dengue", "Comprendre vos analyses : NFS, glycémie, créatinine, ALAT, thyroïde, dengue", "Расшифровка анализов: ОАК, сахар, креатинин, АЛТ, щитовидка, денге", "Tahlil sonucu: hemogram, şeker, kreatinin, ALT, tiroid, dang"),
  pgDesc: t("Free and private: type your values and see in plain words whether they are low, in range or high, using the range on your own report. Sources cited.", "বিনামূল্যে ও গোপন: নিজের রিপোর্টের সীমা দিয়ে মান লিখুন, সহজ ভাষায় দেখুন কম, স্বাভাবিক না বেশি। সূত্রসহ।", "Gratis y privado: escribe tus valores y ve en palabras sencillas si están bajos, en rango o altos según tu propio informe. Con fuentes.", "Grátis e privado: digite seus valores e veja em palavras simples se estão baixos, na faixa ou altos pelo seu próprio laudo. Com fontes.", "Gratuit et privé : saisissez vos valeurs et voyez en mots simples si elles sont basses, normales ou élevées selon votre compte rendu. Sources citées.", "Бесплатно и приватно: введите значения и простыми словами узнайте, понижены они, в норме или повышены, по норме из вашего бланка. С источниками.", "Ücretsiz ve gizli: değerlerinizi yazın, kendi raporunuzdaki aralığa göre düşük, aralıkta ya da yüksek olduğunu sade bir dille görün. Kaynaklı."),
  typicalTable: t("Typical adult ranges (your lab's range comes first)", "প্রাপ্তবয়স্কের সাধারণ সীমা (আপনার ল্যাবের সীমাই আগে)", "Rangos típicos en adultos (manda el de tu laboratorio)", "Faixas típicas em adultos (vale a do seu laboratório)", "Normes adultes habituelles (celles de votre laboratoire priment)", "Обычные нормы для взрослых (главная — норма вашей лаборатории)", "Olağan yetişkin aralıkları (önce kendi laboratuvarınızınki)"),
  forMen: t("Men", "পুরুষ", "Hombres", "Homens", "Hommes", "Мужчины", "Erkek"),
  forWomen: t("Women", "নারী", "Mujeres", "Mulheres", "Femmes", "Женщины", "Kadın"),
  redFlags: t("Values that need a doctor", "যে মানে ডাক্তার দেখানো দরকার", "Valores que requieren médico", "Valores que exigem médico", "Valeurs qui demandent un médecin", "Значения, при которых нужен врач", "Doktor gerektiren değerler"),
  testsIn: t("Tests in this report", "এই রিপোর্টের টেস্টগুলো", "Análisis de este informe", "Exames deste painel", "Analyses de ce bilan", "Показатели этого анализа", "Bu rapordaki tahliller"),
  results1: t("Possible results", "সম্ভাব্য ফল", "Resultados posibles", "Resultados possíveis", "Résultats possibles", "Возможные результаты", "Olası sonuçlar"),
};

// SEO-friendly short names for panels in titles ("CBC report bangla", "lipid profile")
export const PANEL_SEO = {
  cbc: t("CBC (complete blood count)", "সিবিসি (CBC)", "hemograma (CBC)", "hemograma (CBC)", "NFS (numération formule sanguine)", "общий анализ крови (ОАК)", "hemogram (CBC)"),
};
