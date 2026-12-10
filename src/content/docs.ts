import type { L10n } from "@/i18n/config";

/** Long-form content in all three languages. A missing language is a type error (build fails). */
export interface Block {
  id?: string;
  h: string;
  p?: string[];
  list?: string[];
  code?: string;
}
export type Doc = L10n<{ title: string; intro: string; blocks: Block[] }>;

export const DOCS: Doc = {
  en: {
    title: "Documentation",
    intro: "How SlotFlow works, what the bot can and cannot do, and how to connect it to your tools.",
    blocks: [
      { id: "how", h: "How the bot answers", p: ["Each customer message goes into a queue. A few seconds later the worker builds the context — platform safety rules, your instruction, business facts, working hours, price list, FAQ and the most relevant knowledge-base fragments — and asks the AI model for a reply.", "The model can call tools: save a lead, hand the chat to a human, look up the knowledge base, show free slots, book, or schedule a reminder. Every reply in the test chat and the dialogs has a “Why this answer?” trace."] },
      { id: "facts", h: "The bot never invents facts", p: ["Prices, addresses and conditions come only from your data. If something is missing the bot says it will check, records the question in “What is the bot missing?” and, if you enabled it, hands the chat to you."] },
      { id: "language", h: "Languages", p: ["The bot answers in the customer's language: Kazakh, Russian or English. You can set a default reply language in Bot settings."] },
      { id: "handoff", h: "Handoff to a human", p: ["When a customer asks for a person, complains, or writes one of your keywords, the conversation switches to human mode. The bot stays silent until you press “Return to bot”. You get a Telegram alert."] },
      { id: "followups", h: "Follow-ups", p: ["If a customer goes quiet without booking, the bot writes a short contextual reminder after the delays you set (for example 1 hour and 1 day). It never writes first to new people, respects quiet hours and stops when the customer replies, books or asks not to be contacted."] },
      { id: "limits", h: "Free usage and limits", p: ["SlotFlow is free. Each bot has a fair daily limit of AI replies (shown in the dashboard). With your own OpenAI API key the limit is removed; the key is encrypted and never shown again. Bots with no activity for 90 days are deleted after a warning."] },
      { id: "security", h: "Your admin link", p: ["There are no accounts. The admin link contains a long random secret; we store only its hash. Keep it private. If it leaks, generate a new link in the dashboard — the old one stops working immediately."] },
      { id: "mcp", h: "ChatGPT / Claude connector (MCP)", p: ["Add the MCP server URL from Integrations to ChatGPT or Claude and use your admin token as the bearer token. Available tools: get_stats, list_conversations, get_conversation, list_leads, update_prompt, update_prices, send_message.", "The assistant cannot delete anything. Sending a message to a customer requires a confirmation code that we send to your notification chat."], code: 'POST /api/mcp\nAuthorization: Bearer <admin token>\n{"jsonrpc":"2.0","id":1,"method":"tools/list"}' },
      { id: "api", h: "REST API", p: ["All endpoints need the header Authorization: Bearer <admin token>."], list: ["GET /api/v1/project — bot settings and today's usage", "GET /api/v1/conversations — recent conversations", "GET /api/v1/conversations/{id} — messages of one conversation", "GET /api/v1/leads — leads", "PATCH /api/v1/leads/{id} — change lead status", "GET /api/v1/bookings — bookings", "GET /api/v1/analytics?days=30 — totals and daily stats"], code: "curl -H \"Authorization: Bearer $TOKEN\" https://your-host/api/v1/leads" },
      { id: "webhooks", h: "Webhooks and custom tools", p: ["Event webhooks receive signed JSON for lead.created, booking.created and handoff.requested. The signature is in X-SlotFlow-Signature: sha256=<HMAC of the body with your secret>.", "Custom tools let the bot call your HTTPS endpoint, for example to check an order status. Private network addresses are blocked."] },
      { id: "ical", h: "Calendar feed", p: ["Bookings are available as an iCal feed. In Google Calendar choose Other calendars → From URL and paste the link from the Schedule tab."] },
    ],
  },
  ru: {
    title: "Документация",
    intro: "Как работает SlotFlow, что бот умеет и не умеет и как подключить его к вашим инструментам.",
    blocks: [
      { id: "how", h: "Как бот отвечает", p: ["Каждое сообщение клиента попадает в очередь. Через несколько секунд обработчик собирает контекст — правила безопасности платформы, вашу инструкцию, факты о бизнесе, график, прайс, FAQ и самые подходящие фрагменты базы знаний — и просит модель ИИ ответить.", "Модель может вызывать инструменты: сохранить заявку, передать чат человеку, поискать в базе знаний, показать свободное время, записать или запланировать напоминание. У каждого ответа в тестовом чате и диалогах есть разбор «Почему такой ответ?»."] },
      { id: "facts", h: "Бот не выдумывает факты", p: ["Цены, адреса и условия берутся только из ваших данных. Если чего-то нет, бот говорит, что уточнит, записывает вопрос в «Чего не хватает боту?» и, если вы включили, передаёт чат вам."] },
      { id: "language", h: "Языки", p: ["Бот отвечает на языке клиента: казахском, русском или английском. Язык ответа по умолчанию задаётся в настройках бота."] },
      { id: "handoff", h: "Передача человеку", p: ["Когда клиент просит человека, жалуется или пишет одно из ваших ключевых слов, диалог переходит в ручной режим. Бот молчит, пока вы не нажмёте «Вернуть боту». Вы получаете уведомление в Telegram."] },
      { id: "followups", h: "Дожимы", p: ["Если клиент замолчал и не записался, бот пишет короткое напоминание по контексту через заданные интервалы (например, через 1 час и 1 день). Он никогда не пишет первым новым людям, соблюдает тихие часы и останавливается, когда клиент ответил, записался или попросил не писать."] },
      { id: "limits", h: "Бесплатное использование и лимиты", p: ["SlotFlow бесплатен. У каждого бота честный дневной лимит ответов ИИ (виден в кабинете). Со своим ключом OpenAI лимит снимается; ключ шифруется и больше не показывается. Боты без активности 90 дней удаляются после предупреждения."] },
      { id: "security", h: "Ваша ссылка администратора", p: ["Аккаунтов нет. Ссылка содержит длинный случайный секрет; мы храним только его хеш. Не передавайте её. Если ссылка утекла, создайте новую в кабинете — старая сразу перестанет работать."] },
      { id: "mcp", h: "Коннектор для ChatGPT / Claude (MCP)", p: ["Добавьте адрес MCP-сервера из раздела «Интеграции» в ChatGPT или Claude и укажите токен администратора как bearer-токен. Инструменты: get_stats, list_conversations, get_conversation, list_leads, update_prompt, update_prices, send_message.", "Ассистент ничего не может удалить. Для отправки сообщения клиенту нужен код подтверждения, который мы присылаем в ваш чат уведомлений."], code: 'POST /api/mcp\nAuthorization: Bearer <admin token>\n{"jsonrpc":"2.0","id":1,"method":"tools/list"}' },
      { id: "api", h: "REST API", p: ["Все запросы требуют заголовок Authorization: Bearer <admin token>."], list: ["GET /api/v1/project — настройки бота и расход за сегодня", "GET /api/v1/conversations — последние диалоги", "GET /api/v1/conversations/{id} — сообщения диалога", "GET /api/v1/leads — заявки", "PATCH /api/v1/leads/{id} — сменить статус заявки", "GET /api/v1/bookings — записи", "GET /api/v1/analytics?days=30 — итоги и статистика по дням"], code: "curl -H \"Authorization: Bearer $TOKEN\" https://your-host/api/v1/leads" },
      { id: "webhooks", h: "Вебхуки и свои инструменты", p: ["Вебхуки событий получают подписанный JSON для lead.created, booking.created и handoff.requested. Подпись — в X-SlotFlow-Signature: sha256=<HMAC тела вашим секретом>.", "Свои инструменты позволяют боту вызывать ваш HTTPS-адрес, например, чтобы узнать статус заказа. Адреса внутренних сетей запрещены."] },
      { id: "ical", h: "Календарь", p: ["Записи доступны как iCal-лента. В Google Календаре выберите «Другие календари → Добавить по URL» и вставьте ссылку из раздела «График»."] },
    ],
  },
  kk: {
    title: "Құжаттама",
    intro: "SlotFlow қалай жұмыс істейді, бот не істей алады және не істей алмайды, оны құралдарыңызға қалай қосуға болады.",
    blocks: [
      { id: "how", h: "Бот қалай жауап береді", p: ["Клиенттің әр хабарламасы кезекке түседі. Бірнеше секундтан кейін өңдеуші контекст жинайды — платформа қауіпсіздік ережелері, сіздің нұсқаулығыңыз, бизнес туралы деректер, жұмыс кестесі, баға тізімі, FAQ және білім базасының ең қолайлы үзінділері — содан кейін ЖИ моделінен жауап сұрайды.", "Модель құралдарды шақыра алады: өтінімді сақтау, чатты адамға беру, білім базасынан іздеу, бос уақытты көрсету, жазу немесе еске салуды жоспарлау. Сынақ чаты мен диалогтардағы әр жауаптың «Неге осындай жауап?» талдауы бар."] },
      { id: "facts", h: "Бот деректерді ойдан шығармайды", p: ["Бағалар, мекенжайлар мен шарттар тек сіздің деректеріңізден алынады. Бірдеңе жоқ болса, бот нақтылайтынын айтады, сұрақты «Ботқа не жетпейді?» бөліміне жазады және, егер қосқан болсаңыз, чатты сізге береді."] },
      { id: "language", h: "Тілдер", p: ["Бот клиенттің тілінде жауап береді: қазақ, орыс немесе ағылшын. Әдепкі жауап тілін бот баптауларында көрсетуге болады."] },
      { id: "handoff", h: "Адамға беру", p: ["Клиент адамды сұраса, шағымданса немесе сіздің кілт сөздеріңіздің бірін жазса, диалог қолмен режимге ауысады. «Ботқа қайтару» батырмасын баспайынша бот үндемейді. Сізге Telegram-да хабарлама келеді."] },
      { id: "followups", h: "Еске салулар", p: ["Клиент үндемей қалып, жазылмаса, бот белгіленген аралықтардан кейін (мысалы, 1 сағат және 1 күн) контекст бойынша қысқа еске салу жазады. Ол жаңа адамдарға ешқашан бірінші жазбайды, тыныш сағаттарды сақтайды және клиент жауап бергенде, жазылғанда немесе жазбауды сұрағанда тоқтайды."] },
      { id: "limits", h: "Тегін пайдалану және лимиттер", p: ["SlotFlow тегін. Әр боттың ЖИ жауаптарына әділ күндік лимиті бар (кабинетте көрінеді). Өз OpenAI кілтіңізбен лимит алынады; кілт шифрланады және қайта көрсетілмейді. 90 күн белсенділігі жоқ боттар ескертуден кейін жойылады."] },
      { id: "security", h: "Әкімші сілтемеңіз", p: ["Аккаунттар жоқ. Сілтемеде ұзын кездейсоқ құпия бар; біз тек оның хешін сақтаймыз. Оны ешкімге бермеңіз. Сілтеме тарап кетсе, кабинетте жаңасын жасаңыз — ескісі бірден жұмысын тоқтатады."] },
      { id: "mcp", h: "ChatGPT / Claude коннекторы (MCP)", p: ["«Интеграциялар» бөліміндегі MCP-сервер мекенжайын ChatGPT немесе Claude-қа қосып, әкімші токенін bearer-токен ретінде көрсетіңіз. Құралдар: get_stats, list_conversations, get_conversation, list_leads, update_prompt, update_prices, send_message.", "Ассистент ештеңені жоя алмайды. Клиентке хабарлама жіберу үшін хабарландыру чатыңызға жіберілетін растау коды қажет."], code: 'POST /api/mcp\nAuthorization: Bearer <admin token>\n{"jsonrpc":"2.0","id":1,"method":"tools/list"}' },
      { id: "api", h: "REST API", p: ["Барлық сұраулар Authorization: Bearer <admin token> тақырыбын талап етеді."], list: ["GET /api/v1/project — бот баптаулары және бүгінгі шығын", "GET /api/v1/conversations — соңғы диалогтар", "GET /api/v1/conversations/{id} — диалог хабарламалары", "GET /api/v1/leads — өтінімдер", "PATCH /api/v1/leads/{id} — өтінім мәртебесін өзгерту", "GET /api/v1/bookings — жазылулар", "GET /api/v1/analytics?days=30 — қорытындылар және күндер бойынша статистика"], code: "curl -H \"Authorization: Bearer $TOKEN\" https://your-host/api/v1/leads" },
      { id: "webhooks", h: "Вебхуктар және өз құралдарыңыз", p: ["Оқиға вебхуктары lead.created, booking.created және handoff.requested үшін қол қойылған JSON алады. Қолтаңба X-SlotFlow-Signature тақырыбында: sha256=<денені құпияңызбен HMAC>.", "Өз құралдарыңыз ботқа HTTPS мекенжайыңызды шақыруға мүмкіндік береді, мысалы, тапсырыс мәртебесін білу үшін. Ішкі желі мекенжайларына тыйым салынған."] },
      { id: "ical", h: "Күнтізбе", p: ["Жазылулар iCal арнасы ретінде қолжетімді. Google Күнтізбесінде «Басқа күнтізбелер → URL арқылы қосу» таңдап, «Кесте» бөліміндегі сілтемені қойыңыз."] },
    ],
  },
};

export const GUIDE: Doc = {
  en: {
    title: "Setup guide",
    intro: "Launch a working bot in 10–15 minutes. No registration.",
    blocks: [
      { h: "1. Describe your business", p: ["Press “Create bot” and write one line: what you do and where. We draft the instruction, typical services and FAQ."] },
      { h: "2. Save the admin link", p: ["This link is the only key to your bot. Copy it, download it as a file and keep it private. It is also remembered in this browser under “My bots”."] },
      { h: "3. Add prices", p: ["Fill in prices for your services. Leave a price empty if it depends — the bot will offer to check instead of inventing one. Add documents or links to the knowledge base for anything else."] },
      { h: "4. Test", p: ["Write as a customer in the test chat: ask about a price at night, leave a phone number, ask for a manager. Open “Why this answer?” to see which data the bot used."] },
      { h: "5. Connect Telegram", p: ["In Telegram open @BotFather, send /newbot, choose a name and username and paste the token into SlotFlow."] },
      { h: "6. Turn on alerts", p: ["Open our notification bot from the dashboard and press Start. New leads, bookings and handoff requests will arrive there."] },
      { id: "chatgpt", h: "7. Optional: manage from ChatGPT or Claude", p: ["In Integrations copy the MCP URL and add it as a connector in ChatGPT or Claude with your admin token. Ask “How many leads came in this week?” or “Raise the haircut price to 6 000 ₸”."] },
    ],
  },
  ru: {
    title: "Пошаговая настройка",
    intro: "Запустите рабочего бота за 10–15 минут. Без регистрации.",
    blocks: [
      { h: "1. Опишите бизнес", p: ["Нажмите «Создать бота» и напишите одну строку: чем занимаетесь и где. Мы подготовим инструкцию, типовые услуги и FAQ."] },
      { h: "2. Сохраните ссылку администратора", p: ["Эта ссылка — единственный ключ к боту. Скопируйте её, скачайте файлом и никому не передавайте. Она также запоминается в этом браузере в разделе «Мои боты»."] },
      { h: "3. Добавьте цены", p: ["Укажите цены на услуги. Если цена зависит от случая, оставьте поле пустым — бот предложит уточнить и не будет выдумывать. Остальное добавьте в базу знаний документами или ссылками."] },
      { h: "4. Протестируйте", p: ["Напишите в тестовый чат как клиент: спросите цену ночью, оставьте телефон, попросите менеджера. Откройте «Почему такой ответ?», чтобы увидеть, какие данные использовал бот."] },
      { h: "5. Подключите Telegram", p: ["В Telegram откройте @BotFather, отправьте /newbot, выберите имя и username и вставьте токен в SlotFlow."] },
      { h: "6. Включите уведомления", p: ["Откройте наш бот уведомлений из кабинета и нажмите Start. Туда будут приходить новые заявки, записи и запросы на передачу человеку."] },
      { id: "chatgpt", h: "7. По желанию: управление из ChatGPT или Claude", p: ["В разделе «Интеграции» скопируйте адрес MCP и добавьте его как коннектор в ChatGPT или Claude с токеном администратора. Спросите «Сколько заявок пришло за неделю?» или «Подними цену стрижки до 6 000 ₸»."] },
    ],
  },
  kk: {
    title: "Қадамдық баптау",
    intro: "Жұмыс істейтін ботты 10–15 минутта іске қосыңыз. Тіркелусіз.",
    blocks: [
      { h: "1. Бизнесіңізді сипаттаңыз", p: ["«Бот жасау» батырмасын басып, бір жол жазыңыз: немен айналысасыз және қай жерде. Біз нұсқаулық, типтік қызметтер мен FAQ дайындаймыз."] },
      { h: "2. Әкімші сілтемесін сақтаңыз", p: ["Бұл сілтеме — ботқа жалғыз кілт. Оны көшіріп, файл ретінде жүктеп алып, ешкімге бермеңіз. Ол осы браузерде «Менің боттарым» бөлімінде де сақталады."] },
      { h: "3. Бағаларды қосыңыз", p: ["Қызметтердің бағаларын көрсетіңіз. Баға жағдайға байланысты болса, өрісті бос қалдырыңыз — бот ойдан шығармай, нақтылауды ұсынады. Қалғанын білім базасына құжаттар немесе сілтемелер ретінде қосыңыз."] },
      { h: "4. Сынап көріңіз", p: ["Сынақ чатына клиент ретінде жазыңыз: түнде бағаны сұраңыз, телефон қалдырыңыз, менеджерді сұраңыз. Бот қандай деректерді қолданғанын көру үшін «Неге осындай жауап?» ашыңыз."] },
      { h: "5. Telegram-ды қосыңыз", p: ["Telegram-да @BotFather ашып, /newbot жіберіңіз, атау мен username таңдап, токенді SlotFlow-қа қойыңыз."] },
      { h: "6. Хабарландыруларды қосыңыз", p: ["Кабинеттен хабарландыру ботымызды ашып, Start басыңыз. Жаңа өтінімдер, жазылулар және адамға беру сұраулары сонда келеді."] },
      { id: "chatgpt", h: "7. Қаласаңыз: ChatGPT немесе Claude арқылы басқару", p: ["«Интеграциялар» бөлімінде MCP мекенжайын көшіріп, әкімші токенімен ChatGPT немесе Claude-қа коннектор ретінде қосыңыз. «Осы аптада қанша өтінім келді?» немесе «Шаш қию бағасын 6 000 ₸-ге көтер» деп сұраңыз."] },
    ],
  },
};
