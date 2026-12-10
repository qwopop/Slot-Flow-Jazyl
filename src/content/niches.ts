import type { L10n } from "@/i18n/config";

export interface Niche {
  slug: string;
  name: L10n;
  keywords: string[];
  featured?: boolean;
  /** Typical services (no prices: the owner fills them in, the bot never invents prices). */
  services?: L10n<string[]>;
  tagline?: L10n;
  pains?: L10n<string[]>;
  sampleQuestion?: L10n;
}

export const NICHES: Niche[] = [
  {
    slug: "exam-prep",
    name: { en: "Exam preparation schools", kk: "Емтиханға дайындық мектептері", ru: "Школы подготовки к экзаменам" },
    keywords: [],
    services: {
      en: ["Trial lesson", "UNT preparation: Mathematics", "UNT: Mathematical literacy", "UNT: Reading literacy", "UNT: History of Kazakhstan", "UNT: Physics", "UNT: Chemistry", "UNT: Biology", "UNT: Geography", "Mock UNT test", "Individual lessons with a tutor", "Group course (per month)"],
      kk: ["Сынақ сабақ", "ҰБТ-ға дайындық: Математика", "ҰБТ: Математикалық сауаттылық", "ҰБТ: Оқу сауаттылығы", "ҰБТ: Қазақстан тарихы", "ҰБТ: Физика", "ҰБТ: Химия", "ҰБТ: Биология", "ҰБТ: География", "Сынақ ҰБТ тестілеу", "Тьютормен жеке сабақтар", "Топтық курс (айына)"],
      ru: ["Пробный урок", "Подготовка к ЕНТ: Математика", "ЕНТ: Математическая грамотность", "ЕНТ: Грамотность чтения", "ЕНТ: История Казахстана", "ЕНТ: Физика", "ЕНТ: Химия", "ЕНТ: Биология", "ЕНТ: География", "Пробное ЕНТ (тестирование)", "Индивидуальные занятия с куратором", "Групповой курс (в месяц)"],
    },
  },
  {
    slug: "dentistry",
    featured: true,
    name: { en: "Dentistry", kk: "Стоматология", ru: "Стоматология" },
    keywords: ["dental", "dentist", "dent", "tooth", "teeth", "стомат", "зуб", "тіс "],
    tagline: {
      en: "Patients ask about prices and free slots in the evening. The bot answers in seconds and books them for a consultation.",
      kk: "Пациенттер бағалар мен бос уақытты кешке сұрайды. Бот бірнеше секундта жауап беріп, кеңеске жазып қояды.",
      ru: "Пациенты спрашивают о ценах и свободном времени вечером. Бот отвечает за секунды и записывает на консультацию.",
    },
    pains: {
      en: ["Administrators are busy with patients at the desk", "Evening and weekend messages wait until morning", "Patients compare clinics and pick whoever answered first"],
      kk: ["Әкімшілер ресепшндегі пациенттермен бос емес", "Кешкі және демалыс күнгі хабарламалар таңға дейін күтеді", "Пациенттер клиникаларды салыстырып, бірінші жауап бергенін таңдайды"],
      ru: ["Администраторы заняты пациентами на ресепшене", "Вечерние сообщения и сообщения в выходные ждут до утра", "Пациенты сравнивают клиники и выбирают ту, что ответила первой"],
    },
    services: {
      en: ["Consultation", "Professional teeth cleaning", "Caries treatment", "Dental implant", "Teeth whitening"],
      kk: ["Кеңес", "Тістерді кәсіби тазалау", "Тісжегіні емдеу", "Тіс импланты", "Тістерді ағарту"],
      ru: ["Консультация", "Профессиональная чистка зубов", "Лечение кариеса", "Имплантация зуба", "Отбеливание зубов"],
    },
    sampleQuestion: { en: "How much is teeth cleaning?", kk: "Тіс тазалау қанша тұрады?", ru: "Сколько стоит чистка зубов?" },
  },
  {
    slug: "beauty-salons",
    featured: true,
    name: { en: "Beauty salons and barbershops", kk: "Сұлулық салондары мен барбершоптар", ru: "Салоны красоты и барбершопы" },
    keywords: ["salon", "barber", "hair", "nail", "manicure", "салон", "барбер", "маникюр", "стриж", "шаштараз", "сұлулық"],
    tagline: {
      en: "Clients book while masters are working. The bot shows free times, books and reminds clients so they don't forget.",
      kk: "Шеберлер жұмыс істеп жатқанда клиенттер жазылады. Бот бос уақытты көрсетіп, жазып, клиенттерге еске салады.",
      ru: "Клиенты записываются, пока мастера работают. Бот показывает свободное время, записывает и напоминает клиентам о визите.",
    },
    pains: {
      en: ["Masters can't answer with their hands busy", "Clients don't wait and book elsewhere", "No-shows because nobody reminded"],
      kk: ["Шеберлердің қолы бос емес, жауап бере алмайды", "Клиенттер күтпей, басқа жерге жазылады", "Ешкім еске салмағандықтан клиенттер келмей қалады"],
      ru: ["Мастера не могут ответить — руки заняты", "Клиенты не ждут и записываются в другое место", "Неявки, потому что никто не напомнил"],
    },
    services: {
      en: ["Women's haircut", "Men's haircut", "Manicure with gel polish", "Hair coloring", "Beard trim"],
      kk: ["Әйелдер шаш қиюы", "Ерлер шаш қиюы", "Гель-лак маникюр", "Шаш бояу", "Сақал түзету"],
      ru: ["Женская стрижка", "Мужская стрижка", "Маникюр с покрытием гель-лак", "Окрашивание волос", "Оформление бороды"],
    },
    sampleQuestion: { en: "Can I book a haircut tomorrow evening?", kk: "Ертең кешке шаш қиюға жазыла аламын ба?", ru: "Можно записаться на стрижку завтра вечером?" },
  },
  {
    slug: "car-service",
    featured: true,
    name: { en: "Car service", kk: "Автосервис", ru: "Автосервис" },
    keywords: ["car", "auto", "garage", "tire", "авто", "шиномонтаж", "сто ", "көлік"],
    tagline: {
      en: "Drivers send photos of the problem and ask the price. The bot clarifies the car model and books a diagnostic.",
      kk: "Жүргізушілер ақаудың суретін жіберіп, бағасын сұрайды. Бот көлік үлгісін нақтылап, диагностикаға жазады.",
      ru: "Водители присылают фото проблемы и спрашивают цену. Бот уточняет модель авто и записывает на диагностику.",
    },
    pains: {
      en: ["Mechanics are under the car, not on the phone", "Price questions need the car model and year", "Lost calls during peak season"],
      kk: ["Шеберлер телефонда емес, көліктің астында", "Баға сұрақтары көлік үлгісі мен жылын талап етеді", "Маусым кезінде қоңыраулар жоғалады"],
      ru: ["Мастера под машиной, а не у телефона", "Для ответа о цене нужна модель и год авто", "Потерянные обращения в сезон"],
    },
    services: {
      en: ["Computer diagnostics", "Oil change", "Tire fitting", "Brake pads replacement", "Suspension repair"],
      kk: ["Компьютерлік диагностика", "Май ауыстыру", "Шиномонтаж", "Тежегіш қалыптарын ауыстыру", "Аспа жөндеу"],
      ru: ["Компьютерная диагностика", "Замена масла", "Шиномонтаж", "Замена тормозных колодок", "Ремонт подвески"],
    },
    sampleQuestion: { en: "How much is an oil change for a Toyota Camry?", kk: "Toyota Camry майын ауыстыру қанша тұрады?", ru: "Сколько стоит замена масла на Toyota Camry?" },
  },
  {
    slug: "education",
    featured: true,
    name: { en: "Education centers", kk: "Білім беру орталықтары", ru: "Образовательные центры" },
    keywords: ["school", "course", "education", "tutor", "english", "курс", "школ", "обуч", "репетитор", "оқу", "курстар"],
    tagline: {
      en: "Parents ask about schedules, prices and trial lessons. The bot answers and signs them up for a free trial.",
      kk: "Ата-аналар кесте, баға және сынақ сабақ туралы сұрайды. Бот жауап беріп, тегін сынақ сабаққа жазады.",
      ru: "Родители спрашивают о расписании, ценах и пробных уроках. Бот отвечает и записывает на бесплатный пробный урок.",
    },
    pains: {
      en: ["Peaks of requests in August and January", "The same questions about schedule and age groups", "Leads go cold while the manager is in class"],
      kk: ["Тамыз бен қаңтарда өтініштер көбейеді", "Кесте мен жас топтары туралы бірдей сұрақтар", "Менеджер сабақта болғанда клиенттер суып кетеді"],
      ru: ["Пики обращений в августе и январе", "Одни и те же вопросы о расписании и возрастных группах", "Заявки остывают, пока менеджер на занятии"],
    },
    services: {
      en: ["Trial lesson", "English for kids (monthly)", "IELTS preparation", "Math tutoring", "Programming for teens"],
      kk: ["Сынақ сабақ", "Балаларға арналған ағылшын тілі (айлық)", "IELTS-ке дайындық", "Математикадан репетитор", "Жасөспірімдерге бағдарламалау"],
      ru: ["Пробный урок", "Английский для детей (в месяц)", "Подготовка к IELTS", "Репетитор по математике", "Программирование для подростков"],
    },
    sampleQuestion: { en: "Do you have English classes for a 9-year-old?", kk: "9 жасар балаға ағылшын тілі сабағы бар ма?", ru: "Есть ли занятия по английскому для ребёнка 9 лет?" },
  },
  {
    slug: "lawyers",
    featured: true,
    name: { en: "Lawyers and notaries", kk: "Заңгерлер мен нотариустар", ru: "Юристы и нотариусы" },
    keywords: ["law", "legal", "notary", "attorney", "юрист", "адвокат", "нотариус", "заңгер"],
    tagline: {
      en: "People write with urgent questions. The bot collects the details of the case and books a consultation.",
      kk: "Адамдар шұғыл сұрақтармен жазады. Бот іс мәліметтерін жинап, кеңеске жазады.",
      ru: "Люди пишут со срочными вопросами. Бот собирает детали дела и записывает на консультацию.",
    },
    pains: {
      en: ["Lawyers are in court during the day", "Clients want to know the cost before calling", "Sensitive questions need a careful first answer"],
      kk: ["Заңгерлер күндіз сотта болады", "Клиенттер қоңырау шалмас бұрын бағасын білгісі келеді", "Нәзік сұрақтарға абайлап алғашқы жауап қажет"],
      ru: ["Юристы днём в суде", "Клиенты хотят знать стоимость до звонка", "Деликатные вопросы требуют аккуратного первого ответа"],
    },
    services: {
      en: ["Initial consultation", "Contract review", "Court representation", "Notarized power of attorney", "Company registration"],
      kk: ["Алғашқы кеңес", "Шартты тексеру", "Сотта өкілдік ету", "Нотариалды сенімхат", "Компанияны тіркеу"],
      ru: ["Первичная консультация", "Проверка договора", "Представительство в суде", "Нотариальная доверенность", "Регистрация компании"],
    },
    sampleQuestion: { en: "How much does a contract review cost?", kk: "Шартты тексеру қанша тұрады?", ru: "Сколько стоит проверка договора?" },
  },
  {
    slug: "real-estate",
    featured: true,
    name: { en: "Real estate", kk: "Жылжымайтын мүлік", ru: "Недвижимость" },
    keywords: ["real estate", "realtor", "apartment", "property", "недвиж", "риелтор", "квартир", "пәтер", "үй"],
    tagline: {
      en: "Buyers ask about listings at any hour. The bot qualifies the request — budget, district, rooms — and books a viewing.",
      kk: "Сатып алушылар нысандар туралы кез келген уақытта сұрайды. Бот бюджетті, ауданды, бөлме санын анықтап, көруге жазады.",
      ru: "Покупатели спрашивают об объектах в любое время. Бот уточняет бюджет, район и количество комнат и записывает на просмотр.",
    },
    pains: {
      en: ["Hundreds of messages from listing sites", "Agents spend time on unqualified leads", "Fast answer decides who gets the client"],
      kk: ["Хабарландыру сайттарынан жүздеген хабарлама", "Агенттер мақсатсыз өтініштерге уақыт жұмсайды", "Клиентті кім жылдам жауап берсе, сол алады"],
      ru: ["Сотни сообщений с площадок объявлений", "Агенты тратят время на нецелевые заявки", "Клиента получает тот, кто ответил быстрее"],
    },
    services: {
      en: ["Property viewing", "Apartment sale support", "Rental search", "Mortgage consultation", "Property valuation"],
      kk: ["Нысанды көру", "Пәтер сатуды сүйемелдеу", "Жалға алу іздеу", "Ипотека бойынша кеңес", "Мүлікті бағалау"],
      ru: ["Просмотр объекта", "Сопровождение продажи квартиры", "Подбор аренды", "Консультация по ипотеке", "Оценка недвижимости"],
    },
    sampleQuestion: { en: "Do you have 2-room apartments in the city center?", kk: "Қала орталығында екі бөлмелі пәтерлер бар ма?", ru: "Есть ли двухкомнатные квартиры в центре?" },
  },
  {
    slug: "restaurants",
    featured: true,
    name: { en: "Restaurants and delivery", kk: "Мейрамханалар және жеткізу", ru: "Рестораны и доставка" },
    keywords: ["restaurant", "cafe", "coffee", "кофейн", "кофе", "delivery", "food", "ресторан", "кафе", "доставк", "мейрамхана", "тамақ"],
    tagline: {
      en: "Guests book tables and ask about the menu. The bot answers, takes the booking and passes large orders to a manager.",
      kk: "Қонақтар үстел брондап, мәзір туралы сұрайды. Бот жауап беріп, брондауды қабылдап, үлкен тапсырыстарды менеджерге береді.",
      ru: "Гости бронируют столы и спрашивают о меню. Бот отвечает, принимает бронь и передаёт крупные заказы менеджеру.",
    },
    pains: {
      en: ["Evening rush: nobody answers messages", "Banquet requests get lost", "Repeated questions about menu and delivery zone"],
      kk: ["Кешкі қарбалас: хабарламаларға ешкім жауап бермейді", "Банкет өтініштері жоғалады", "Мәзір мен жеткізу аймағы туралы қайталанатын сұрақтар"],
      ru: ["Вечерний наплыв: на сообщения никто не отвечает", "Заявки на банкеты теряются", "Повторяющиеся вопросы о меню и зоне доставки"],
    },
    services: {
      en: ["Table booking", "Banquet up to 30 guests", "Business lunch", "Delivery", "Birthday set menu"],
      kk: ["Үстел брондау", "30 қонаққа дейінгі банкет", "Бизнес-ланч", "Жеткізу", "Туған күнге арналған мәзір"],
      ru: ["Бронирование стола", "Банкет до 30 гостей", "Бизнес-ланч", "Доставка", "Сет-меню на день рождения"],
    },
    sampleQuestion: { en: "Can I book a table for 6 on Saturday?", kk: "Сенбіге 6 адамға үстел брондауға бола ма?", ru: "Можно забронировать стол на 6 человек в субботу?" },
  },
  {
    slug: "fitness",
    featured: true,
    name: { en: "Fitness and sports", kk: "Фитнес және спорт", ru: "Фитнес и спорт" },
    keywords: ["fitness", "gym", "yoga", "sport", "фитнес", "спортзал", "йога", "спорт"],
    tagline: {
      en: "People ask about memberships and a free first visit. The bot explains options and books a trial workout.",
      kk: "Адамдар абонементтер мен тегін алғашқы бару туралы сұрайды. Бот нұсқаларды түсіндіріп, сынақ жаттығуға жазады.",
      ru: "Люди спрашивают об абонементах и бесплатном первом визите. Бот объясняет варианты и записывает на пробную тренировку.",
    },
    pains: {
      en: ["Interest peaks in January and September", "Admins at the desk can't keep up with messages", "Leads forget to come after the first question"],
      kk: ["Қызығушылық қаңтар мен қыркүйекте артады", "Ресепшндегі әкімшілер хабарламаларға үлгермейді", "Клиенттер алғашқы сұрақтан кейін келуді ұмытады"],
      ru: ["Пик интереса в январе и сентябре", "Администраторы на ресепшене не успевают отвечать", "Клиенты забывают прийти после первого вопроса"],
    },
    services: {
      en: ["Trial workout", "Monthly membership", "Personal training", "Group yoga class", "Annual membership"],
      kk: ["Сынақ жаттығу", "Айлық абонемент", "Жеке жаттығу", "Топтық йога сабағы", "Жылдық абонемент"],
      ru: ["Пробная тренировка", "Абонемент на месяц", "Персональная тренировка", "Групповое занятие йогой", "Годовой абонемент"],
    },
    sampleQuestion: { en: "Is the first visit free?", kk: "Алғашқы бару тегін бе?", ru: "Первое посещение бесплатное?" },
  },
  { slug: "medical-clinics", name: { en: "Medical clinics", kk: "Медициналық клиникалар", ru: "Медицинские клиники" }, keywords: ["medical", "doctor", "polyclinic", "медицин", "врач", "поликлиник", "дәрігер", "емхана"] },
  { slug: "cosmetology", name: { en: "Cosmetology", kk: "Косметология", ru: "Косметология" }, keywords: ["cosmet", "skin", "косметолог", "косметология"] },
  { slug: "massage-spa", name: { en: "Massage and spa", kk: "Массаж және спа", ru: "Массаж и спа" }, keywords: ["massage", "spa", "массаж", "спа"] },
  { slug: "veterinary", name: { en: "Veterinary clinics", kk: "Ветеринарлық клиникалар", ru: "Ветеринарные клиники" }, keywords: ["vet", "pet", "ветерин", "животн", "мал дәрігері"] },
  { slug: "psychologists", name: { en: "Psychologists", kk: "Психологтар", ru: "Психологи" }, keywords: ["psycholog", "therapy", "психолог", "терапи"] },
  { slug: "kindergartens", name: { en: "Private kindergartens", kk: "Жеке балабақшалар", ru: "Частные детские сады" }, keywords: ["kindergarten", "daycare", "детский сад", "балабақша"] },
  { slug: "language-schools", name: { en: "Language schools", kk: "Тіл мектептері", ru: "Языковые школы" }, keywords: ["language school", "языков", "тіл мектебі"] },
  { slug: "driving-schools", name: { en: "Driving schools", kk: "Автомектептер", ru: "Автошколы" }, keywords: ["driving school", "автошкол", "автомектеп"] },
  { slug: "hotels", name: { en: "Hotels and hostels", kk: "Қонақүйлер мен хостелдер", ru: "Гостиницы и хостелы" }, keywords: ["hotel", "hostel", "гостиниц", "отель", "хостел", "қонақүй"] },
  { slug: "travel-agencies", name: { en: "Travel agencies", kk: "Туристік агенттіктер", ru: "Турагентства" }, keywords: ["travel", "tour", "турагент", "тур", "саяхат"] },
  { slug: "furniture", name: { en: "Furniture to order", kk: "Тапсырыспен жиһаз", ru: "Мебель на заказ" }, keywords: ["furniture", "kitchen", "мебел", "кухн", "жиһаз"] },
  { slug: "construction", name: { en: "Construction and renovation", kk: "Құрылыс және жөндеу", ru: "Строительство и ремонт" }, keywords: ["construction", "renovation", "ремонт", "строит", "құрылыс", "жөндеу"] },
  { slug: "cleaning", name: { en: "Cleaning services", kk: "Клининг қызметтері", ru: "Клининговые услуги" }, keywords: ["cleaning", "клининг", "уборк", "тазалау"] },
  { slug: "flowers", name: { en: "Flower shops", kk: "Гүл дүкендері", ru: "Цветочные магазины" }, keywords: ["flower", "bouquet", "цвет", "букет", "гүл"] },
  { slug: "online-stores", name: { en: "Online stores", kk: "Интернет-дүкендер", ru: "Интернет-магазины" }, keywords: ["online store", "online shop", "e-shop", "магазин", "интернет-магазин", "дүкен"] },
  { slug: "clothing", name: { en: "Clothing stores", kk: "Киім дүкендері", ru: "Магазины одежды" }, keywords: ["clothing", "fashion", "одежд", "киім"] },
  { slug: "electronics-repair", name: { en: "Phone and electronics repair", kk: "Телефон және электроника жөндеу", ru: "Ремонт телефонов и техники" }, keywords: ["phone repair", "electronics", "ремонт телефон", "техник"] },
  { slug: "photo-studios", name: { en: "Photo studios", kk: "Фотостудиялар", ru: "Фотостудии" }, keywords: ["photo", "фото", "фотостуди"] },
  { slug: "event-agencies", name: { en: "Event agencies", kk: "Іс-шара агенттіктері", ru: "Ивент-агентства" }, keywords: ["event", "wedding", "ивент", "свадьб", "той", "мереке"] },
  { slug: "car-rental", name: { en: "Car rental", kk: "Көлік жалға беру", ru: "Аренда авто" }, keywords: ["car rental", "аренда авто", "прокат", "жалға"] },
  { slug: "car-wash", name: { en: "Car wash and detailing", kk: "Көлік жуу және детейлинг", ru: "Автомойка и детейлинг" }, keywords: ["car wash", "detailing", "мойк", "детейлинг", "жуу"] },
  { slug: "accounting", name: { en: "Accounting services", kk: "Бухгалтерлік қызметтер", ru: "Бухгалтерские услуги" }, keywords: ["accounting", "tax", "бухгалт", "налог", "салық"] },
  { slug: "insurance", name: { en: "Insurance", kk: "Сақтандыру", ru: "Страхование" }, keywords: ["insurance", "страхов", "сақтандыру"] },
  { slug: "pharmacies", name: { en: "Pharmacies", kk: "Дәріханалар", ru: "Аптеки" }, keywords: ["pharmacy", "аптек", "дәріхана"] },
  { slug: "optics", name: { en: "Optics", kk: "Оптика", ru: "Оптика" }, keywords: ["optic", "glasses", "оптик", "очк", "көзілдірік"] },
  { slug: "coworking", name: { en: "Coworking spaces", kk: "Коворкингтер", ru: "Коворкинги" }, keywords: ["coworking", "коворкинг"] },
  { slug: "logistics", name: { en: "Cargo and logistics", kk: "Жүк тасымалы және логистика", ru: "Грузоперевозки и логистика" }, keywords: ["cargo", "logistics", "delivery service", "грузоперевоз", "логист", "жүк"] },
];

export const FEATURED_NICHES = NICHES.filter((n) => n.featured);

export function nicheBySlug(slug: string) {
  return NICHES.find((n) => n.slug === slug);
}

/** Guess the niche from a free-text business description: the keyword that appears first wins (the head noun usually comes first), longer keyword on ties. */
/** Whole-word match for national exams (ЕНТ/ҰБТ/UNT/ЕГЭ): a plain substring would also hit "клиент", "центр", etc. */
const EXAM_RE = /(^|[^\p{L}])(ент|унт|убт|ұбт|unt|егэ|ент-?\d*)($|[^\p{L}])/iu;

export function detectNiche(description: string): Niche | undefined {
  const d = description.toLowerCase();
  if (EXAM_RE.test(description)) return NICHES.find((n) => n.slug === "exam-prep");
  let best: Niche | undefined;
  let bestPos = Infinity;
  let bestLen = 0;
  for (const n of NICHES) {
    for (const k of n.keywords) {
      const pos = d.indexOf(k);
      if (pos < 0) continue;
      if (pos < bestPos || (pos === bestPos && k.length > bestLen)) {
        best = n;
        bestPos = pos;
        bestLen = k.length;
      }
    }
  }
  return best;
}
