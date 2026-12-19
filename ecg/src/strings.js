// Text for the Tapatomy ECG trainer. Interface and finding names in all 7 Tapatomy languages;
// teaching points in English and Bangla (other languages show the English text until they are reviewed).
export const LANGS = { en: "English", bn: "বাংলা", es: "Español", pt: "Português", fr: "Français", ru: "Русский", tr: "Türkçe" };

export const UI = {
  section: { en: "ECG trainer", bn: "ইসিজি ট্রেনার", es: "Entrenador de ECG", pt: "Treino de ECG", fr: "Entraînement ECG", ru: "Тренажёр ЭКГ", tr: "EKG eğitimi" },
  title: { en: "Read real 12-lead ECGs", bn: "আসল ১২-লিড ইসিজি পড়া শেখো", es: "Lee ECG reales de 12 derivaciones", pt: "Leia ECGs reais de 12 derivações", fr: "Lisez de vrais ECG 12 dérivations", ru: "Читайте настоящие ЭКГ в 12 отведениях", tr: "Gerçek 12 derivasyonlu EKG'leri okuyun" },
  lead: { en: "200 real ECGs from patients and volunteers, each with the cardiologists' report and their marks for every P wave, QRS and T wave. Browse by diagnosis, measure with calipers, and test yourself.", bn: "রোগী ও স্বেচ্ছাসেবকদের ২০০টি আসল ইসিজি; প্রতিটির সাথে কার্ডিওলজিস্টদের রিপোর্ট আর প্রতিটি P, QRS ও T ওয়েভে তাঁদের দেওয়া চিহ্ন। রোগ ধরে দেখো, ক্যালিপার দিয়ে মাপো, নিজেকে যাচাই করো।", es: "200 ECG reales de pacientes y voluntarios, cada uno con el informe de los cardiólogos y sus marcas en cada onda P, QRS y T. Explora por diagnóstico, mide con el compás y ponte a prueba.", pt: "200 ECGs reais de pacientes e voluntários, cada um com o laudo dos cardiologistas e suas marcações de cada onda P, QRS e T. Navegue por diagnóstico, meça com o compasso e teste-se.", fr: "200 ECG réels de patients et de volontaires, chacun avec le compte rendu des cardiologues et leurs repères sur chaque onde P, QRS et T. Parcourez par diagnostic, mesurez au compas et testez-vous.", ru: "200 настоящих ЭКГ пациентов и добровольцев, к каждой — заключение кардиологов и их разметка каждого зубца P, комплекса QRS и зубца T. Смотрите по диагнозам, измеряйте циркулем, проверяйте себя.", tr: "Hasta ve gönüllülerden 200 gerçek EKG; her birinde kardiyologların raporu ve her P, QRS ve T dalgası için işaretleri var. Tanıya göre göz atın, pergelle ölçün, kendinizi sınayın." },
  library: { en: "Library", bn: "লাইব্রেরি", es: "Biblioteca", pt: "Biblioteca", fr: "Bibliothèque", ru: "Библиотека", tr: "Kütüphane" },
  quiz: { en: "Quiz", bn: "কুইজ", es: "Test", pt: "Quiz", fr: "Quiz", ru: "Тест", tr: "Test" },
  guide: { en: "How to read", bn: "কীভাবে পড়বে", es: "Cómo leer", pt: "Como ler", fr: "Comment lire", ru: "Как читать", tr: "Nasıl okunur" },
  all: { en: "All", bn: "সব", es: "Todos", pt: "Todos", fr: "Tous", ru: "Все", tr: "Tümü" },
  cases: { en: "{n} ECGs", bn: "{n}টি ইসিজি", es: "{n} ECG", pt: "{n} ECGs", fr: "{n} ECG", ru: "ЭКГ: {n}", tr: "{n} EKG" },
  ecgN: { en: "ECG #{n}", bn: "ইসিজি #{n}", es: "ECG n.º {n}", pt: "ECG nº {n}", fr: "ECG nº {n}", ru: "ЭКГ № {n}", tr: "EKG #{n}" },
  male: { en: "man", bn: "পুরুষ", es: "hombre", pt: "homem", fr: "homme", ru: "мужчина", tr: "erkek" },
  female: { en: "woman", bn: "নারী", es: "mujer", pt: "mulher", fr: "femme", ru: "женщина", tr: "kadın" },
  years: { en: "{n} y", bn: "{n} বছর", es: "{n} años", pt: "{n} anos", fr: "{n} ans", ru: "{n} лет", tr: "{n} yaş" },
  report: { en: "Cardiologists' report", bn: "কার্ডিওলজিস্টদের রিপোর্ট", es: "Informe de los cardiólogos", pt: "Laudo dos cardiologistas", fr: "Compte rendu des cardiologues", ru: "Заключение кардиологов", tr: "Kardiyologların raporu" },
  original: { en: "Original wording (LUDB)", bn: "মূল লেখা (LUDB)", es: "Texto original (LUDB)", pt: "Texto original (LUDB)", fr: "Texte original (LUDB)", ru: "Исходный текст (LUDB)", tr: "Özgün ifade (LUDB)" },
  measured: { en: "Measured from the cardiologists' marks in lead II", bn: "লিড II-তে কার্ডিওলজিস্টদের চিহ্ন থেকে মাপা", es: "Medido a partir de las marcas de los cardiólogos en II", pt: "Medido a partir das marcações dos cardiologistas em DII", fr: "Mesuré à partir des repères des cardiologues en DII", ru: "Измерено по разметке кардиологов во II отведении", tr: "D2'deki kardiyolog işaretlerinden ölçüldü" },
  rate: { en: "Rate", bn: "রেট", es: "Frecuencia", pt: "Frequência", fr: "Fréquence", ru: "ЧСС", tr: "Hız" },
  irregular: { en: "irregular", bn: "অনিয়মিত", es: "irregular", pt: "irregular", fr: "irrégulier", ru: "нерегулярный", tr: "düzensiz" },
  layout: { en: "Layout", bn: "লেআউট", es: "Formato", pt: "Formato", fr: "Disposition", ru: "Формат", tr: "Düzen" },
  layout4: { en: "3 × 4 + rhythm", bn: "৩ × ৪ + রিদম", es: "3 × 4 + ritmo", pt: "3 × 4 + ritmo", fr: "3 × 4 + rythme", ru: "3 × 4 + ритм", tr: "3 × 4 + ritim" },
  layout12: { en: "12 × 10 s", bn: "১২ × ১০ সে", es: "12 × 10 s", pt: "12 × 10 s", fr: "12 × 10 s", ru: "12 × 10 с", tr: "12 × 10 sn" },
  marks: { en: "Show P / QRS / T", bn: "P / QRS / T দেখাও", es: "Mostrar P / QRS / T", pt: "Mostrar P / QRS / T", fr: "Afficher P / QRS / T", ru: "Показать P / QRS / T", tr: "P / QRS / T göster" },
  calipers: { en: "Calipers: drag on the ECG", bn: "ক্যালিপার: ইসিজির ওপর টানো", es: "Compás: arrastra sobre el ECG", pt: "Compasso: arraste sobre o ECG", fr: "Compas : faites glisser sur l'ECG", ru: "Циркуль: протяните по ЭКГ", tr: "Pergel: EKG üzerinde sürükleyin" },
  gain: { en: "Gain", bn: "গেইন", es: "Ganancia", pt: "Ganho", fr: "Gain", ru: "Усиление", tr: "Kazanç" },
  speed: { en: "Speed", bn: "গতি", es: "Velocidad", pt: "Velocidade", fr: "Vitesse", ru: "Скорость", tr: "Hız" },
  prev: { en: "Previous", bn: "আগের", es: "Anterior", pt: "Anterior", fr: "Précédent", ru: "Назад", tr: "Önceki" },
  next: { en: "Next", bn: "পরের", es: "Siguiente", pt: "Próximo", fr: "Suivant", ru: "Далее", tr: "Sonraki" },
  qRhythm: { en: "What is the rhythm?", bn: "রিদম কী?", es: "¿Cuál es el ritmo?", pt: "Qual é o ritmo?", fr: "Quel est le rythme ?", ru: "Какой ритм?", tr: "Ritim nedir?" },
  qFinding: { en: "Which finding does this ECG show?", bn: "এই ইসিজিতে কোনটা আছে?", es: "¿Qué hallazgo muestra este ECG?", pt: "Qual achado este ECG mostra?", fr: "Quelle anomalie montre cet ECG ?", ru: "Какая находка на этой ЭКГ?", tr: "Bu EKG hangi bulguyu gösteriyor?" },
  correct: { en: "Correct!", bn: "ঠিক!", es: "¡Correcto!", pt: "Correto!", fr: "Correct !", ru: "Верно!", tr: "Doğru!" },
  wrong: { en: "Not quite. The answer is {a}.", bn: "হয়নি। সঠিক উত্তর: {a}।", es: "No exactamente. La respuesta es {a}.", pt: "Não exatamente. A resposta é {a}.", fr: "Pas tout à fait. La réponse est {a}.", ru: "Не совсем. Правильный ответ: {a}.", tr: "Tam değil. Doğru cevap: {a}." },
  score: { en: "Score {s} / {n}", bn: "স্কোর {s} / {n}", es: "Puntos {s} / {n}", pt: "Pontos {s} / {n}", fr: "Score {s} / {n}", ru: "Счёт {s} / {n}", tr: "Puan {s} / {n}" },
  nextQ: { en: "Next ECG", bn: "পরের ইসিজি", es: "Siguiente ECG", pt: "Próximo ECG", fr: "ECG suivant", ru: "Следующая ЭКГ", tr: "Sonraki EKG" },
  why: { en: "What to look for", bn: "কী দেখতে হবে", es: "Qué buscar", pt: "O que procurar", fr: "Ce qu'il faut regarder", ru: "На что смотреть", tr: "Neye bakmalı" },
  openCase: { en: "Open this ECG in the library", bn: "লাইব্রেরিতে এই ইসিজি খোলো", es: "Abrir este ECG en la biblioteca", pt: "Abrir este ECG na biblioteca", fr: "Ouvrir cet ECG dans la bibliothèque", ru: "Открыть эту ЭКГ в библиотеке", tr: "Bu EKG'yi kütüphanede aç" },
  notDx: { en: "For learning only. These are teaching ECGs with the original cardiologists' labels, not a diagnostic tool.", bn: "শুধু শেখার জন্য। এগুলো মূল কার্ডিওলজিস্টদের লেবেলসহ শেখার ইসিজি, রোগ নির্ণয়ের যন্ত্র নয়।", es: "Solo para aprender. Son ECG docentes con las etiquetas originales de los cardiólogos, no una herramienta diagnóstica.", pt: "Apenas para estudo. São ECGs didáticos com os rótulos originais dos cardiologistas, não uma ferramenta diagnóstica.", fr: "Pour apprendre uniquement. Ce sont des ECG pédagogiques avec les libellés d'origine des cardiologues, pas un outil de diagnostic.", ru: "Только для обучения. Это учебные ЭКГ с исходными заключениями кардиологов, а не диагностический инструмент.", tr: "Yalnızca öğrenme içindir. Bunlar özgün kardiyolog etiketli eğitim EKG'leridir, tanı aracı değildir." },
  enOnly: { en: "", bn: "", es: "Los consejos de lectura están en inglés hasta que se revisen.", pt: "As dicas de leitura estão em inglês até serem revisadas.", fr: "Les conseils de lecture sont en anglais en attendant leur relecture.", ru: "Подсказки пока на английском до проверки перевода.", tr: "Okuma ipuçları gözden geçirilene kadar İngilizcedir." },
  machine: { en: "", bn: "", es: "Traducción hecha con ayuda de IA; puede tener errores.", pt: "Tradução feita com ajuda de IA; pode conter erros.", fr: "Traduction réalisée avec l'aide de l'IA ; elle peut contenir des erreurs.", ru: "Перевод выполнен с помощью ИИ и может содержать ошибки.", tr: "Çeviri yapay zekâ yardımıyla yapıldı; hata içerebilir." },
  credits: { en: "ECGs: Lobachevsky University Electrocardiography Database (LUDB), Kalyakulina et al., IEEE Access 2020, via PhysioNet, ODC Attribution License.", bn: "ইসিজি: Lobachevsky University Electrocardiography Database (LUDB), Kalyakulina et al., IEEE Access 2020, PhysioNet-এর মাধ্যমে, ODC Attribution License।" },
  topics: { en: "Topics", bn: "টপিক", es: "Temas", pt: "Temas", fr: "Thèmes", ru: "Темы", tr: "Konular" },
  calcs: { en: "Calculators", bn: "ক্যালকুলেটর", es: "Calculadoras", pt: "Calculadoras", fr: "Calculateurs", ru: "Калькуляторы", tr: "Hesaplayıcılar" },
  repos: { en: "Open repos", bn: "ওপেন রিপো", es: "Repositorios", pt: "Repositórios", fr: "Dépôts", ru: "Репозитории", tr: "Depolar" },
  scan: { en: "Scan viewer", bn: "স্ক্যান ভিউয়ার", es: "Visor de estudios", pt: "Visualizador de exames", fr: "Visionneuse d'examens", ru: "Просмотр снимков", tr: "Görüntü görüntüleyici" },
  language: { en: "Language", bn: "ভাষা", es: "Idioma", pt: "Idioma", fr: "Langue", ru: "Язык", tr: "Dil" },
  theme: { en: "Theme", bn: "থিম", es: "Tema visual", pt: "Tema visual", fr: "Thème visuel", ru: "Оформление", tr: "Tema" },
};

// Finding names (keys come from ecg.js labelKeys). Short clinical terms, all 7 languages.
export const FIND = {
  sr: { en: "Sinus rhythm", bn: "সাইনাস রিদম", es: "Ritmo sinusal", pt: "Ritmo sinusal", fr: "Rythme sinusal", ru: "Синусовый ритм", tr: "Sinüs ritmi" },
  sb: { en: "Sinus bradycardia", bn: "সাইনাস ব্র্যাডিকার্ডিয়া", es: "Bradicardia sinusal", pt: "Bradicardia sinusal", fr: "Bradycardie sinusale", ru: "Синусовая брадикардия", tr: "Sinüs bradikardisi" },
  st: { en: "Sinus tachycardia", bn: "সাইনাস ট্যাকিকার্ডিয়া", es: "Taquicardia sinusal", pt: "Taquicardia sinusal", fr: "Tachycardie sinusale", ru: "Синусовая тахикардия", tr: "Sinüs taşikardisi" },
  sa: { en: "Sinus arrhythmia", bn: "সাইনাস অ্যারিদমিয়া", es: "Arritmia sinusal", pt: "Arritmia sinusal", fr: "Arythmie sinusale", ru: "Синусовая аритмия", tr: "Sinüs aritmisi" },
  isr: { en: "Irregular sinus rhythm", bn: "অনিয়মিত সাইনাস রিদম", es: "Ritmo sinusal irregular", pt: "Ritmo sinusal irregular", fr: "Rythme sinusal irrégulier", ru: "Нерегулярный синусовый ритм", tr: "Düzensiz sinüs ritmi" },
  af: { en: "Atrial fibrillation", bn: "অ্যাট্রিয়াল ফিব্রিলেশন", es: "Fibrilación auricular", pt: "Fibrilação atrial", fr: "Fibrillation atriale", ru: "Фибрилляция предсердий", tr: "Atriyal fibrilasyon" },
  afl: { en: "Atrial flutter (typical)", bn: "অ্যাট্রিয়াল ফ্লাটার (টিপিক্যাল)", es: "Flúter auricular (típico)", pt: "Flutter atrial (típico)", fr: "Flutter atrial (typique)", ru: "Типичное трепетание предсердий", tr: "Atriyal flutter (tipik)" },
  wap: { en: "Wandering atrial pacemaker", bn: "ওয়ান্ডারিং অ্যাট্রিয়াল পেসমেকার", es: "Marcapasos auricular migratorio", pt: "Marca-passo atrial migratório", fr: "Pacemaker atrial migrant", ru: "Миграция водителя ритма", tr: "Gezici atriyal pacemaker" },
  avb1: { en: "First-degree AV block", bn: "ফার্স্ট-ডিগ্রি এভি ব্লক", es: "Bloqueo AV de primer grado", pt: "Bloqueio AV de primeiro grau", fr: "BAV du premier degré", ru: "АВ-блокада I степени", tr: "Birinci derece AV blok" },
  avb3: { en: "Third-degree (complete) AV block", bn: "থার্ড-ডিগ্রি (কমপ্লিট) এভি ব্লক", es: "Bloqueo AV de tercer grado (completo)", pt: "Bloqueio AV de terceiro grau (total)", fr: "BAV du troisième degré (complet)", ru: "Полная АВ-блокада (III степени)", tr: "Üçüncü derece (tam) AV blok" },
  rbbb: { en: "Right bundle branch block", bn: "রাইট বান্ডল ব্রাঞ্চ ব্লক", es: "Bloqueo de rama derecha", pt: "Bloqueio de ramo direito", fr: "Bloc de branche droit", ru: "Блокада правой ножки пучка Гиса", tr: "Sağ dal bloğu" },
  irbbb: { en: "Incomplete right bundle branch block", bn: "ইনকমপ্লিট রাইট বান্ডল ব্রাঞ্চ ব্লক", es: "Bloqueo incompleto de rama derecha", pt: "Bloqueio incompleto de ramo direito", fr: "Bloc de branche droit incomplet", ru: "Неполная блокада правой ножки", tr: "İnkomplet sağ dal bloğu" },
  lbbb: { en: "Left bundle branch block", bn: "লেফট বান্ডল ব্রাঞ্চ ব্লক", es: "Bloqueo de rama izquierda", pt: "Bloqueio de ramo esquerdo", fr: "Bloc de branche gauche", ru: "Блокада левой ножки пучка Гиса", tr: "Sol dal bloğu" },
  ilbbb: { en: "Incomplete left bundle branch block", bn: "ইনকমপ্লিট লেফট বান্ডল ব্রাঞ্চ ব্লক", es: "Bloqueo incompleto de rama izquierda", pt: "Bloqueio incompleto de ramo esquerdo", fr: "Bloc de branche gauche incomplet", ru: "Неполная блокада левой ножки", tr: "İnkomplet sol dal bloğu" },
  lafb: { en: "Left anterior fascicular block", bn: "লেফট অ্যান্টেরিয়র ফ্যাসিকুলার ব্লক", es: "Bloqueo fascicular anterior izquierdo", pt: "Bloqueio divisional anterossuperior esquerdo", fr: "Hémibloc antérieur gauche", ru: "Блокада передней ветви левой ножки", tr: "Sol anterior fasiküler blok" },
  ivcd: { en: "Non-specific intraventricular conduction delay", bn: "নন-স্পেসিফিক ইন্ট্রাভেন্ট্রিকুলার কন্ডাকশন ডিলে", es: "Trastorno inespecífico de la conducción intraventricular", pt: "Distúrbio inespecífico da condução intraventricular", fr: "Trouble de conduction intraventriculaire non spécifique", ru: "Неспецифическое нарушение внутрижелудочкового проведения", tr: "Nonspesifik intraventriküler ileti gecikmesi" },
  sab: { en: "Sinoatrial block", bn: "সাইনোঅ্যাট্রিয়াল ব্লক", es: "Bloqueo sinoauricular", pt: "Bloqueio sinoatrial", fr: "Bloc sino-atrial", ru: "Синоатриальная блокада", tr: "Sinoatriyal blok" },
  pvc: { en: "Ventricular ectopic beats (PVCs)", bn: "ভেন্ট্রিকুলার এক্টোপিক বিট (PVC)", es: "Extrasístoles ventriculares", pt: "Extrassístoles ventriculares", fr: "Extrasystoles ventriculaires", ru: "Желудочковые экстрасистолы", tr: "Ventriküler erken vurular (VES)" },
  pac: { en: "Atrial ectopic beats (PACs)", bn: "অ্যাট্রিয়াল এক্টোপিক বিট (PAC)", es: "Extrasístoles auriculares", pt: "Extrassístoles atriais", fr: "Extrasystoles atriales", ru: "Предсердные экстрасистолы", tr: "Atriyal erken vurular" },
  paced: { en: "Paced rhythm (pacemaker)", bn: "পেসড রিদম (পেসমেকার)", es: "Ritmo de marcapasos", pt: "Ritmo de marca-passo", fr: "Rythme électro-entraîné (pacemaker)", ru: "Ритм кардиостимулятора", tr: "Pacemaker ritmi" },
  stemi: { en: "ST-elevation myocardial infarction (STEMI)", bn: "এসটি-এলিভেশন মায়োকার্ডিয়াল ইনফার্কশন (STEMI)", es: "Infarto con elevación del ST (IAMCEST)", pt: "Infarto com supra de ST (IAMCSST)", fr: "Infarctus avec sus-décalage du ST (STEMI)", ru: "Инфаркт миокарда с подъёмом ST", tr: "ST yükselmeli miyokard enfarktüsü (STEMI)" },
  isch: { en: "Ischaemia", bn: "ইস্কেমিয়া", es: "Isquemia", pt: "Isquemia", fr: "Ischémie", ru: "Ишемия", tr: "İskemi" },
  scar: { en: "Scar (old infarction)", bn: "পুরনো ইনফার্কশনের দাগ", es: "Cicatriz (infarto antiguo)", pt: "Cicatriz (infarto antigo)", fr: "Séquelle (infarctus ancien)", ru: "Рубцовые изменения", tr: "Skar (eski enfarktüs)" },
  ischUndef: { en: "Ischaemia, scar or possible NSTEMI", bn: "ইস্কেমিয়া, দাগ বা সম্ভাব্য NSTEMI", es: "Isquemia, cicatriz o posible IAMSEST", pt: "Isquemia, cicatriz ou possível IAMSSST", fr: "Ischémie, séquelle ou NSTEMI possible", ru: "Ишемия, рубец или возможный ИМбпST", tr: "İskemi, skar ya da olası NSTEMI" },
  lvh: { en: "Left ventricular hypertrophy", bn: "লেফট ভেন্ট্রিকুলার হাইপারট্রফি", es: "Hipertrofia ventricular izquierda", pt: "Hipertrofia ventricular esquerda", fr: "Hypertrophie ventriculaire gauche", ru: "Гипертрофия левого желудочка", tr: "Sol ventrikül hipertrofisi" },
  rvh: { en: "Right ventricular hypertrophy", bn: "রাইট ভেন্ট্রিকুলার হাইপারট্রফি", es: "Hipertrofia ventricular derecha", pt: "Hipertrofia ventricular direita", fr: "Hypertrophie ventriculaire droite", ru: "Гипертрофия правого желудочка", tr: "Sağ ventrikül hipertrofisi" },
  lae: { en: "Left atrial enlargement", bn: "লেফট অ্যাট্রিয়াল এনলার্জমেন্ট", es: "Crecimiento auricular izquierdo", pt: "Sobrecarga atrial esquerda", fr: "Hypertrophie atriale gauche", ru: "Гипертрофия левого предсердия", tr: "Sol atriyal genişleme" },
  rae: { en: "Right atrial enlargement", bn: "রাইট অ্যাট্রিয়াল এনলার্জমেন্ট", es: "Crecimiento auricular derecho", pt: "Sobrecarga atrial direita", fr: "Hypertrophie atriale droite", ru: "Гипертрофия правого предсердия", tr: "Sağ atriyal genişleme" },
  lvo: { en: "Left ventricular strain (overload)", bn: "লেফট ভেন্ট্রিকুলার স্ট্রেইন (ওভারলোড)", es: "Sobrecarga ventricular izquierda", pt: "Sobrecarga ventricular esquerda", fr: "Surcharge ventriculaire gauche", ru: "Перегрузка левого желудочка", tr: "Sol ventrikül yüklenmesi" },
  lao: { en: "Left atrial overload", bn: "লেফট অ্যাট্রিয়াল ওভারলোড", es: "Sobrecarga auricular izquierda", pt: "Sobrecarga atrial esquerda", fr: "Surcharge atriale gauche", ru: "Перегрузка левого предсердия", tr: "Sol atriyal yüklenme" },
  nsst: { en: "Non-specific repolarisation (ST-T) changes", bn: "নন-স্পেসিফিক রিপোলারাইজেশন (ST-T) পরিবর্তন", es: "Alteraciones inespecíficas de la repolarización", pt: "Alterações inespecíficas da repolarização", fr: "Troubles non spécifiques de la repolarisation", ru: "Неспецифические изменения реполяризации", tr: "Nonspesifik repolarizasyon değişiklikleri" },
  erp: { en: "Early repolarisation", bn: "আর্লি রিপোলারাইজেশন", es: "Repolarización precoz", pt: "Repolarização precoce", fr: "Repolarisation précoce", ru: "Синдром ранней реполяризации", tr: "Erken repolarizasyon" },
};

// Axis words as LUDB reports them (Russian convention: "vertical" and "horizontal" are normal variants).
export const AXIS = {
  normal: { en: "Normal axis", bn: "স্বাভাবিক অক্ষ", es: "Eje normal", pt: "Eixo normal", fr: "Axe normal", ru: "Нормальное положение ЭОС", tr: "Normal aks" },
  "left axis deviation": { en: "Left axis deviation", bn: "লেফট অ্যাক্সিস ডেভিয়েশন", es: "Desviación del eje a la izquierda", pt: "Desvio do eixo para a esquerda", fr: "Déviation axiale gauche", ru: "Отклонение ЭОС влево", tr: "Sol aks sapması" },
  "right axis deviation": { en: "Right axis deviation", bn: "রাইট অ্যাক্সিস ডেভিয়েশন", es: "Desviación del eje a la derecha", pt: "Desvio do eixo para a direita", fr: "Déviation axiale droite", ru: "Отклонение ЭОС вправо", tr: "Sağ aks sapması" },
  vertical: { en: "Vertical axis (normal variant)", bn: "ভার্টিক্যাল অক্ষ (স্বাভাবিকের রূপ)", es: "Eje vertical (variante normal)", pt: "Eixo vertical (variante normal)", fr: "Axe vertical (variante normale)", ru: "Вертикальное положение ЭОС", tr: "Dikey aks (normal varyant)" },
  horizontal: { en: "Horizontal axis (normal variant)", bn: "হরাইজন্টাল অক্ষ (স্বাভাবিকের রূপ)", es: "Eje horizontal (variante normal)", pt: "Eixo horizontal (variante normal)", fr: "Axe horizontal (variante normale)", ru: "Горизонтальное положение ЭОС", tr: "Yatay aks (normal varyant)" },
};

// Short teaching points: what to look for. English and Bangla. (Medical content: independently fact-checked before release.)
export const TEACH = {
  sr: { en: "A P wave before every QRS, upright in lead II, with a constant PR interval; rate 60–100/min.", bn: "প্রতিটি QRS-এর আগে একটা P ওয়েভ, লিড II-তে ওপরমুখী, PR ইন্টারভাল একই রকম; রেট ৬০–১০০/মিনিট।" },
  sb: { en: "Sinus rhythm (normal P before each QRS) with a rate below 60/min.", bn: "সাইনাস রিদম (প্রতিটি QRS-এর আগে স্বাভাবিক P), রেট ৬০/মিনিটের কম।" },
  st: { en: "Sinus rhythm with a rate above 100/min. Look for the cause (fever, pain, blood loss, anaemia, thyrotoxicosis…).", bn: "সাইনাস রিদম, রেট ১০০/মিনিটের বেশি। কারণ খোঁজো (জ্বর, ব্যথা, রক্তক্ষরণ, রক্তস্বল্পতা, থাইরোটক্সিকোসিস…)।" },
  sa: { en: "Sinus P waves, but the RR interval varies (usually with breathing). Common and normal in the young.", bn: "P ওয়েভ সাইনাসের মতোই, কিন্তু RR ইন্টারভাল বদলায় (সাধারণত শ্বাসের সাথে)। কমবয়সীদের মধ্যে সাধারণ ও স্বাভাবিক।" },
  af: { en: "No clear P waves (a wavy or flat baseline) and an irregularly irregular RR interval.", bn: "স্পষ্ট P ওয়েভ নেই (বেসলাইন ঢেউ খেলানো বা সমান), আর RR ইন্টারভাল কোনো নিয়ম ছাড়াই অনিয়মিত।" },
  afl: { en: "Sawtooth flutter waves at about 300/min, best seen in II, III and aVF; often 2:1 conduction (ventricular rate about 150).", bn: "করাতের দাঁতের মতো ফ্লাটার ওয়েভ, প্রায় ৩০০/মিনিট, II, III ও aVF-এ ভালো দেখা যায়; প্রায়ই ২:১ কন্ডাকশন (ভেন্ট্রিকুলার রেট প্রায় ১৫০)।" },
  avb1: { en: "PR interval longer than 200 ms (one big square), and every P wave is followed by a QRS.", bn: "PR ইন্টারভাল ২০০ ms-এর বেশি (একটা বড় ঘর), আর প্রতিটি P-এর পরে QRS আছে।" },
  avb3: { en: "P waves and QRS complexes march independently (AV dissociation); the atrial rate is faster than the ventricular escape rate.", bn: "P ওয়েভ আর QRS যার যার মতো চলে (এভি ডিসোসিয়েশন); অ্যাট্রিয়াল রেট ভেন্ট্রিকুলার এস্কেপ রেটের চেয়ে বেশি।" },
  rbbb: { en: "QRS 120 ms or more, rsR′ (\"M\" shape) in V1–V2, and a wide slurred S wave in I and V6.", bn: "QRS ১২০ ms বা বেশি, V1–V2-এ rsR′ (\"M\" আকার), আর I ও V6-এ চওড়া টানা S ওয়েভ।" },
  irbbb: { en: "An RBBB pattern (rsR′ in V1) with QRS 110–119 ms in adults.", bn: "RBBB-র মতো প্যাটার্ন (V1-এ rsR′), কিন্তু প্রাপ্তবয়স্কে QRS ১১০–১১৯ ms।" },
  lbbb: { en: "QRS 120 ms or more, broad notched or slurred R in I, aVL, V5–V6 without Q waves there, and a deep S in V1.", bn: "QRS ১২০ ms বা বেশি, I, aVL, V5–V6-এ চওড়া খাঁজকাটা R (সেখানে Q নেই), আর V1-এ গভীর S।" },
  lafb: { en: "Left axis deviation (−45° or more negative), qR in aVL, rS in II, III and aVF, QRS under 120 ms.", bn: "লেফট অ্যাক্সিস ডেভিয়েশন (−৪৫° বা তার চেয়ে বেশি ঋণাত্মক), aVL-এ qR, II, III ও aVF-এ rS, QRS ১২০ ms-এর কম।" },
  pvc: { en: "An early, wide, odd-looking QRS with no P wave before it, usually followed by a full compensatory pause.", bn: "আগেভাগে আসা চওড়া, অদ্ভুত আকারের QRS, আগে কোনো P নেই, সাধারণত পরে একটা পূর্ণ কম্পেনসেটরি বিরতি।" },
  pac: { en: "An early P wave with a different shape, usually followed by a normal narrow QRS.", bn: "আগেভাগে আসা ভিন্ন আকারের P ওয়েভ, সাধারণত তার পরে স্বাভাবিক সরু QRS।" },
  paced: { en: "Sharp pacing spikes; a ventricular-paced QRS is wide, with an LBBB-like shape when the lead sits in the right ventricle.", bn: "সরু তীক্ষ্ণ পেসিং স্পাইক; ভেন্ট্রিকুলার পেসড QRS চওড়া, লিড ডান ভেন্ট্রিকলে থাকলে LBBB-র মতো দেখায়।" },
  stemi: { en: "New ST elevation at the J point in two or more contiguous leads: at least 1 mm, or in V2–V3 at least 2 mm in men aged 40 or over, 2.5 mm in men under 40 and 1.5 mm in women.", bn: "পাশাপাশি দুই বা বেশি লিডে J পয়েন্টে নতুন ST এলিভেশন: অন্তত ১ mm; V2–V3-এ ৪০ বা বেশি বয়সী পুরুষে অন্তত ২ mm, ৪০-এর কম পুরুষে ২.৫ mm, নারীতে ১.৫ mm।" },
  lvh: { en: "Tall voltages, e.g. Sokolow–Lyon: S in V1 + R in V5 or V6 of 35 mm or more; often with a strain pattern (ST depression and T inversion in V5–V6).", bn: "উঁচু ভোল্টেজ, যেমন সোকোলো–লিয়ঁ: V1-এর S + V5 বা V6-এর R ৩৫ mm বা বেশি; প্রায়ই স্ট্রেইন প্যাটার্ন (V5–V6-এ ST ডিপ্রেশন ও T ইনভার্শন)।" },
};

export const GUIDE = [
  { h: { en: "1. Rate", bn: "১. রেট" }, p: { en: "300 ÷ number of big squares between two R waves; or, if irregular, count the QRS complexes in 10 s and multiply by 6.", bn: "দুটি R-এর মাঝে বড় ঘরের সংখ্যা দিয়ে ৩০০ ভাগ করো; রিদম অনিয়মিত হলে ১০ সেকেন্ডে QRS গুনে ৬ দিয়ে গুণ করো।" } },
  { h: { en: "2. Rhythm", bn: "২. রিদম" }, p: { en: "Are the RR intervals regular? Is there a P wave before every QRS and a QRS after every P?", bn: "RR ইন্টারভাল কি নিয়মিত? প্রতিটি QRS-এর আগে কি P আছে, আর প্রতিটি P-এর পরে QRS?" } },
  { h: { en: "3. Axis", bn: "৩. অক্ষ" }, p: { en: "Look at leads I and aVF: both positive = normal; I positive and aVF negative = check lead II (negative in II means left axis deviation); I negative and aVF positive = right axis deviation.", bn: "লিড I আর aVF দেখো: দুটোই ধনাত্মক = স্বাভাবিক; I ধনাত্মক ও aVF ঋণাত্মক = লিড II দেখো (II ঋণাত্মক হলে লেফট অ্যাক্সিস ডেভিয়েশন); I ঋণাত্মক ও aVF ধনাত্মক = রাইট অ্যাক্সিস ডেভিয়েশন।" } },
  { h: { en: "4. Intervals", bn: "৪. ইন্টারভাল" }, p: { en: "PR 120–200 ms (3–5 small squares); QRS under 120 ms (under 3 small squares); QTc usually under about 450 ms in men and 460 ms in women.", bn: "PR ১২০–২০০ ms (৩–৫টি ছোট ঘর); QRS ১২০ ms-এর কম (৩টি ছোট ঘরের কম); QTc সাধারণত পুরুষে প্রায় ৪৫০ ms আর নারীতে ৪৬০ ms-এর কম।" } },
  { h: { en: "5. P, QRS, ST and T shape", bn: "৫. P, QRS, ST ও T-এর আকার" }, p: { en: "Look for atrial enlargement, Q waves, bundle branch block, high voltages, ST elevation or depression and T-wave inversion, lead by lead.", bn: "লিড ধরে ধরে দেখো: অ্যাট্রিয়াল এনলার্জমেন্ট, Q ওয়েভ, বান্ডল ব্রাঞ্চ ব্লক, উঁচু ভোল্টেজ, ST এলিভেশন বা ডিপ্রেশন, T ইনভার্শন।" } },
  { h: { en: "Paper", bn: "কাগজ" }, p: { en: "At 25 mm/s one small square is 40 ms and one big square 200 ms; at 10 mm/mV one small square is 0.1 mV.", bn: "২৫ mm/s গতিতে একটা ছোট ঘর = ৪০ ms, একটা বড় ঘর = ২০০ ms; ১০ mm/mV গেইনে একটা ছোট ঘর = ০.১ mV।" } },
];

export function tr(o, lang, vars = {}) {
  if (o == null) return "";
  const s = typeof o === "string" ? o : o[lang] || o.en || "";
  return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));
}
