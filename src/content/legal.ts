import type { Doc } from "./docs";

export const TERMS: Doc = {
  en: { title: "Terms of use", intro: "Plain-language rules for using SlotFlow.", blocks: [
    { h: "The service", p: ["SlotFlow provides an AI assistant that answers your customers in messengers. The service is free and provided “as is”, with a fair daily usage limit."] },
    { h: "Your responsibilities", p: ["You are responsible for the information you give the bot (prices, conditions, documents) and for using messengers according to their rules. Do not use the bot for spam, unsolicited mass messages or illegal goods and services."] },
    { h: "Admin link", p: ["Access to a bot is granted by its admin link. Anyone holding the link can manage the bot. Keep it private and regenerate it if it leaks."] },
    { h: "Limits and removal", p: ["We may limit, pause or remove bots that abuse the service. Bots with no activity for 90 days are deleted after a warning."] },
    { h: "AI answers", p: ["AI can make mistakes. The bot is instructed to use only your data and to hand over complex questions, but you should review conversations regularly."] },
  ] },
  ru: { title: "Условия использования", intro: "Простые правила использования SlotFlow.", blocks: [
    { h: "Сервис", p: ["SlotFlow предоставляет ИИ-ассистента, который отвечает вашим клиентам в мессенджерах. Сервис бесплатный и предоставляется «как есть», с честным дневным лимитом."] },
    { h: "Ваша ответственность", p: ["Вы отвечаете за информацию, которую даёте боту (цены, условия, документы), и за использование мессенджеров по их правилам. Не используйте бота для спама, массовых рассылок без согласия и незаконных товаров и услуг."] },
    { h: "Ссылка администратора", p: ["Доступ к боту даёт ссылка администратора. Любой, у кого она есть, может управлять ботом. Храните её в тайне и создайте новую, если она утекла."] },
    { h: "Лимиты и удаление", p: ["Мы можем ограничить, приостановить или удалить ботов, которые злоупотребляют сервисом. Боты без активности 90 дней удаляются после предупреждения."] },
    { h: "Ответы ИИ", p: ["ИИ может ошибаться. Бот настроен использовать только ваши данные и передавать сложные вопросы, но регулярно просматривайте диалоги."] },
  ] },
  kk: { title: "Пайдалану шарттары", intro: "SlotFlow пайдаланудың қарапайым ережелері.", blocks: [
    { h: "Қызмет", p: ["SlotFlow мессенджерлерде клиенттеріңізге жауап беретін ЖИ-ассистентті ұсынады. Қызмет тегін және әділ күндік лимитпен «сол күйінде» беріледі."] },
    { h: "Сіздің жауапкершілігіңіз", p: ["Ботқа беретін ақпарат (бағалар, шарттар, құжаттар) және мессенджерлерді олардың ережелеріне сай пайдалану үшін сіз жауаптысыз. Ботты спам, келісімсіз жаппай хабарламалар және заңсыз тауарлар мен қызметтер үшін пайдаланбаңыз."] },
    { h: "Әкімші сілтемесі", p: ["Ботқа қолжетімділікті әкімші сілтемесі береді. Сілтемесі бар кез келген адам ботты басқара алады. Оны құпия сақтаңыз, тарап кетсе, жаңасын жасаңыз."] },
    { h: "Лимиттер және жою", p: ["Қызметті теріс пайдаланатын боттарды шектеуіміз, тоқтатуымыз немесе жоюымыз мүмкін. 90 күн белсенділігі жоқ боттар ескертуден кейін жойылады."] },
    { h: "ЖИ жауаптары", p: ["ЖИ қателесуі мүмкін. Бот тек сіздің деректеріңізді қолдануға және күрделі сұрақтарды беруге бапталған, бірақ диалогтарды үнемі қарап отырыңыз."] },
  ] },
};

export const PRIVACY: Doc = {
  en: { title: "Privacy policy", intro: "What data we process and why.", blocks: [
    { h: "Data we store", list: ["Bot settings, prices, FAQ and documents you upload", "Customer messages, names and phone numbers they send to your bot", "Leads, bookings and notifications", "A hash of your admin token and a hash of the IP address used to create the bot", "Your own API key, encrypted with AES-256-GCM"] },
    { h: "Why", p: ["Only to run your bot: to answer customers, show you conversations and send alerts. We do not sell data and do not use it for advertising."] },
    { h: "AI provider", p: ["Message text and relevant parts of your data are sent to the AI provider to generate replies."] },
    { h: "Retention and deletion", p: ["Data is kept while the bot is active. Bots with no activity for 90 days are deleted together with their conversations. Customers can write “stop” to stop reminders."] },
  ] },
  ru: { title: "Политика конфиденциальности", intro: "Какие данные мы обрабатываем и зачем.", blocks: [
    { h: "Какие данные мы храним", list: ["Настройки бота, цены, FAQ и загруженные документы", "Сообщения клиентов, их имена и телефоны, которые они отправляют боту", "Заявки, записи и уведомления", "Хеш токена администратора и хеш IP-адреса, с которого создан бот", "Ваш собственный ключ API, зашифрованный AES-256-GCM"] },
    { h: "Зачем", p: ["Только для работы вашего бота: отвечать клиентам, показывать вам диалоги и отправлять уведомления. Мы не продаём данные и не используем их для рекламы."] },
    { h: "Поставщик ИИ", p: ["Текст сообщений и нужные части ваших данных передаются поставщику ИИ для генерации ответов."] },
    { h: "Хранение и удаление", p: ["Данные хранятся, пока бот активен. Боты без активности 90 дней удаляются вместе с диалогами. Клиент может написать «стоп», чтобы отключить напоминания."] },
  ] },
  kk: { title: "Құпиялылық саясаты", intro: "Біз қандай деректерді өңдейміз және не үшін.", blocks: [
    { h: "Біз сақтайтын деректер", list: ["Бот баптаулары, бағалар, FAQ және жүктелген құжаттар", "Клиенттердің ботқа жіберетін хабарламалары, аттары мен телефондары", "Өтінімдер, жазылулар және хабарландырулар", "Әкімші токенінің хеші және бот жасалған IP мекенжайының хеші", "AES-256-GCM арқылы шифрланған өз API кілтіңіз"] },
    { h: "Не үшін", p: ["Тек ботыңыздың жұмысы үшін: клиенттерге жауап беру, сізге диалогтарды көрсету және хабарландырулар жіберу. Біз деректерді сатпаймыз және жарнамаға пайдаланбаймыз."] },
    { h: "ЖИ жеткізушісі", p: ["Жауаптарды жасау үшін хабарлама мәтіні және деректеріңіздің қажетті бөліктері ЖИ жеткізушісіне беріледі."] },
    { h: "Сақтау және жою", p: ["Деректер бот белсенді болғанша сақталады. 90 күн белсенділігі жоқ боттар диалогтарымен бірге жойылады. Клиент еске салуларды тоқтату үшін «стоп» деп жаза алады."] },
  ] },
};

export const SECURITY: Doc = {
  en: { title: "Security", intro: "How we protect your bot and your customers' data.", blocks: [
    { h: "Access", list: ["The admin link holds a 256-bit random secret; only its SHA-256 hash is stored", "The link can be regenerated at any time; the old one stops working immediately", "Admin pages are not indexed and send no referrer"] },
    { h: "Secrets", list: ["Telegram tokens and your own API keys are encrypted with AES-256-GCM", "Telegram webhooks are verified with a secret header", "Outgoing webhooks are signed with HMAC-SHA256"] },
    { h: "Abuse protection", list: ["CAPTCHA and a daily per-IP limit on bot creation", "Rate limits per IP and per bot", "A daily AI-reply limit per bot and a platform-wide kill switch", "Custom tools and URL imports cannot reach private networks"] },
    { h: "Report a problem", p: ["If you find a vulnerability, please contact us through the support contacts in the footer."] },
  ] },
  ru: { title: "Безопасность", intro: "Как мы защищаем вашего бота и данные клиентов.", blocks: [
    { h: "Доступ", list: ["Ссылка администратора содержит случайный 256-битный секрет; хранится только его хеш SHA-256", "Ссылку можно перевыпустить в любой момент; старая сразу перестаёт работать", "Страницы кабинета не индексируются и не передают referrer"] },
    { h: "Секреты", list: ["Токены Telegram и ваши ключи API шифруются AES-256-GCM", "Вебхуки Telegram проверяются по секретному заголовку", "Исходящие вебхуки подписываются HMAC-SHA256"] },
    { h: "Защита от злоупотреблений", list: ["CAPTCHA и дневной лимит создания ботов с одного IP", "Ограничения частоты запросов по IP и по боту", "Дневной лимит ответов ИИ на бота и общий выключатель платформы", "Свои инструменты и импорт ссылок не могут обращаться к внутренним сетям"] },
    { h: "Сообщить о проблеме", p: ["Если вы нашли уязвимость, напишите нам через контакты поддержки в подвале сайта."] },
  ] },
  kk: { title: "Қауіпсіздік", intro: "Ботыңыз бен клиенттер деректерін қалай қорғаймыз.", blocks: [
    { h: "Қолжетімділік", list: ["Әкімші сілтемесінде 256 биттік кездейсоқ құпия бар; тек оның SHA-256 хеші сақталады", "Сілтемені кез келген уақытта қайта шығаруға болады; ескісі бірден жұмысын тоқтатады", "Кабинет беттері индекстелмейді және referrer жібермейді"] },
    { h: "Құпиялар", list: ["Telegram токендері мен API кілттеріңіз AES-256-GCM арқылы шифрланады", "Telegram вебхуктары құпия тақырып арқылы тексеріледі", "Шығыс вебхуктарға HMAC-SHA256 қолтаңбасы қойылады"] },
    { h: "Теріс пайдаланудан қорғау", list: ["CAPTCHA және бір IP-ден бот жасаудың күндік лимиті", "IP және бот бойынша сұраулар жиілігін шектеу", "Әр ботқа ЖИ жауаптарының күндік лимиті және платформаның жалпы өшіргіші", "Өз құралдарыңыз бен сілтеме импорты ішкі желілерге қол жеткізе алмайды"] },
    { h: "Мәселе туралы хабарлау", p: ["Осалдық тапсаңыз, сайт төменгі бөліміндегі қолдау байланыстары арқылы жазыңыз."] },
  ] },
};
