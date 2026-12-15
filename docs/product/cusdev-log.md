# Customer discovery log

Real interviews only (#70). Method and questions: [`cusdev-script.md`](cusdev-script.md). 18 interviews with strangers, 10-15 December 2026 (#70). All 18 are marketing agencies or ad freelancers who run ads and answer messages for small businesses, not the business owners themselves. Do not add an example or a placeholder entry here: `npm run cusdev:report` counts every `### Interview` block below, and the synthesis is built from this file.

**What the price fields mean.** `Accepted price` is what the interviewee said when asked, which is a guess about the future, not evidence (the Mom Test's warning about "would you pay?"). `Price backed by` says whether money or a signed LOI stands behind it: 4 of 18 do, all signed LOIs; `LOI terms` records what each letter names, as the team reported it on 15 December 2026 (every LOI price is per client account per month; the letters together name 9-21 client accounts); nobody has paid yet. Only those count for willingness to pay, as `npm run cusdev:report` already does. `Price condition` marks prices that depend on a feature or situation.

**Confirmed by the team (15 December 2026):** every interview followed [`cusdev-script.md`](cusdev-script.md), past behaviour first and any pitch only at the end; the course accepts agencies and ad freelancers as interviewees, since they answer customers' messages for the businesses; and no client has paid for a pilot yet.

**How the numbers were filled in.** The team's interview notes are copied as written; the `as said` fields keep the interviewee's own words and tenge amounts. The fields the report scores take the conservative reading: the lower end of a range ("~150-200" is logged as 150), "partly" and "mostly" count as answering by hand, a one-time cost is left out of the monthly spend, and USD is the tenge amount divided by 500 (a round planning rate, not a market rate).

Rules (from the script): past behaviour and numbers, not opinions; exact words in quotes; no names or phone numbers (business type and city size only); friends, family and classmates are logged as such and do not count towards the 15.

## Entry format

Copy the block, one per interview, under "Interviews". Every field is required; the report names any entry it cannot read.

```
### Interview <n>
- Date: YYYY-MM-DD
- Relationship: stranger | friend | family | classmate
- Persona: business type, staff, city size (no names)
- Messengers: where customers write (Instagram, WhatsApp, Telegram, phone ...)
- Messages per day: <number, their own count or estimate>
- Answers by hand: yes | no
- Tool used: none | <name of the bot, CRM or autoresponder they use>
- Tool satisfaction: happy | unhappy | n/a
- Lost customer story: "<the last time they lost a customer, in their words>"
- Spend per month (USD): <number, tools and staff time spent on this today>
- Accepted price per month (USD): none | <number they agreed to when asked>
- Commitment: none | intro | time | money | loi
- Bot approval needed: yes | no | unknown
- Quotes: "<verbatim, one or two>"
```

`Commitment`: `intro` = introduced us to someone, `time` = agreed to a pilot or weekly call, `money` = paid a deposit, `loi` = signed a letter of intent. Only `money` and `loi` at $10/month or more count as willingness to pay (the kill gate in [`competitive-teardown.md`](competitive-teardown.md)).

## Interviews

### Interview 1
- Date: 2026-12-10
- Relationship: stranger
- Persona: targeting agency (Instagram/TikTok ads), 6 staff, Almaty
- Clients: beauty salons, dental clinics, furniture stores
- Messengers: Instagram Direct, WhatsApp
- Messages per day: 150
- Messages per day as said: ~150–200 across 8 client accounts
- Answers by hand: yes
- Answers by hand as said: partly (bot sends the price list, managers do the rest)
- Tool used: chatbot builder with button menus
- Tool satisfaction: unhappy
- Tool satisfaction as said: unhappy
- Lost customer story: "A salon ran a Nauryz promo. People wrote 'сколько стоит маникюр с покрытием?' and the bot showed the button menu again. The salon owner counted about 40 unanswered DMs and said our ads brought 'junk leads'."
- Spend per month (USD): 550
- Spend per month as said (KZT): ~25,000 for the builder plus ~250,000 for a junior who fixes flows and answers DMs
- Accepted price per month (USD): 30
- Accepted price per month as said (KZT): 15,000 per client account
- Price backed by: stated only
- Commitment: time
- Commitment detail: two-week pilot on one salon
- Bot approval needed: yes
- Bot approval as said: yes (each salon signs off on prices and wording)
- Quotes: "Каждая акция — заново собирать воронку."

### Interview 2
- Date: 2026-12-10
- Relationship: stranger
- Persona: performance agency, 12 staff, Astana
- Clients: residential developers, car dealers, private schools
- Messengers: WhatsApp (main), Instagram, website form
- Messages per day: 300
- Messages per day as said: ~300 in season
- Answers by hand: yes
- Answers by hand as said: yes (the CRM only routes leads to the client's sales team)
- Tool used: CRM plus a WhatsApp integration
- Tool satisfaction: unhappy
- Tool satisfaction as said: unhappy
- Lost customer story: "A developer's lead form filled up on a Saturday evening. Their managers don't work weekends, and on Monday they called 60 people. Most had already booked viewings elsewhere. The developer cut our budget by half the next month."
- Spend per month (USD): 360
- Spend per month as said (KZT): ~180,000 (CRM licences plus WhatsApp integration, client's cost)
- Accepted price per month (USD): 80
- Accepted price per month as said (KZT): 40,000 per client
- Price backed by: stated only
- Commitment: intro
- Commitment detail: to a developer's head of sales
- Bot approval needed: yes
- Bot approval as said: yes (developer's marketing and legal teams)
- Quotes: "Мы приводим заявку, а дальше она умирает в CRM."

### Interview 3
- Date: 2026-12-11
- Relationship: stranger
- Persona: SMM and targeting agency, 3 staff, Shymkent
- Clients: cafés, clothing shops, wedding halls (тойханы)
- Messengers: WhatsApp, Instagram
- Messages per day: 70
- Messages per day as said: ~70, more before weekends and the wedding season
- Answers by hand: yes
- Answers by hand as said: yes
- Tool used: shared inbox for several WhatsApp numbers
- Tool satisfaction: unhappy
- Tool satisfaction as said: unhappy
- Lost customer story: "Two of our managers answered the same family about a toi date and gave different prices. The family thought we were cheating them and went to another hall."
- Spend per month (USD): 384
- Spend per month as said (KZT): ~12,000 for the inbox plus one manager at ~180,000
- Accepted price per month (USD): 20
- Accepted price per month as said (KZT): 10,000
- Price backed by: stated only
- Commitment: time
- Commitment detail: weekly call during a pilot
- Bot approval needed: no
- Bot approval as said: no
- Quotes: "Клиенты пишут на казахском и русском вперемешку, шаблоны не подходят."

### Interview 4
- Date: 2026-12-12
- Relationship: stranger
- Persona: freelancer running Google and Meta ads for online shops, solo plus 1 assistant, Karaganda
- Clients: online shops selling through their own site and Kaspi
- Messengers: website chat, WhatsApp
- Messages per day: 40
- Messages per day as said: ~40
- Answers by hand: yes
- Answers by hand as said: yes
- Tool used: website live-chat widget
- Tool satisfaction: unhappy
- Tool satisfaction as said: unhappy
- Lost customer story: "After 8 pm the chat shows 'оставьте номер'. Nobody leaves a number. They just go to Kaspi and buy from another seller. The ads run until midnight anyway."
- Spend per month (USD): 140
- Spend per month as said (KZT): ~10,000 for the widget plus about half of the assistant's ~120,000
- Accepted price per month (USD): 16
- Accepted price per month as said (KZT): 8,000
- Price backed by: loi
- LOI terms (team report, 15 December 2026): 8,000 ₸ per client account per month; 2-3 client accounts named
- Commitment: loi
- Bot approval needed: no
- Bot approval as said: no
- Quotes: "Я плачу за клики весь вечер, а отвечать некому."

### Interview 5
- Date: 2026-12-12
- Relationship: stranger
- Persona: small agency for private clinics and beauty salons, 4 staff, Atyrau
- Clients: dental clinics, cosmetology studios
- Messengers: Instagram, WhatsApp
- Messages per day: 100
- Messages per day as said: ~100
- Answers by hand: yes
- Answers by hand as said: partly (AI replies, the clinic's administrator checks)
- Tool used: ChatGPT connected through a no-code automation service
- Tool satisfaction: unhappy
- Tool satisfaction as said: unhappy
- Lost customer story: "The bot told a patient a whitening session costs 25,000 tenge. The real price is 45,000. The clinic had to honour it and nearly dropped us."
- Spend per month (USD): 70
- Spend per month as said (KZT): ~35,000 (API plus automation subscription) plus hours of fixes
- Accepted price per month (USD): 40
- Accepted price per month as said (KZT): 20,000
- Price backed by: stated only
- Commitment: time
- Commitment detail: agreed to a pilot month, nothing paid yet. The interview notes said "paid the first month of a pilot"; the team corrected this on 15 December 2026: no client has paid for a pilot
- Bot approval needed: yes
- Bot approval as said: yes
- Quotes: "Пишет красиво, но цены придумывает и не записывает на приём."

### Interview 6
- Date: 2026-12-12
- Relationship: stranger
- Persona: SMM and targeting agency, 2 staff, Aktobe
- Clients: fitness studios, kids' education centres, flower shops
- Messengers: Instagram Direct, WhatsApp
- Messages per day: 50
- Messages per day as said: ~50, up to ~150 during an ad campaign
- Answers by hand: yes
- Answers by hand as said: partly (only the first auto-reply is automatic)
- Tool used: built-in Instagram/Meta auto-replies and saved replies
- Tool satisfaction: unhappy
- Tool satisfaction as said: unhappy
- Lost customer story: "A kids' English centre started a September enrolment campaign. The auto-reply sent 'Спасибо, скоро ответим' and then nothing happened for 3 hours. Parents wrote to two other centres at once and enrolled where they got an answer first."
- Spend per month (USD): 300
- Spend per month as said (KZT): 0 for the tool, ~150,000 of the manager's time
- Accepted price per month (USD): 24
- Accepted price per month as said (KZT): 12,000 per client
- Price backed by: stated only
- Commitment: time
- Commitment detail: pilot on the English centre
- Bot approval needed: yes
- Bot approval as said: yes (the centre's director)
- Quotes: "Автоответ только раздражает: человек ждёт ответа, а получает 'скоро ответим'."

### Interview 7
- Date: 2026-12-14
- Relationship: stranger
- Persona: digital agency (targeting plus small sites), 4 staff, Pavlodar
- Clients: car service stations, tyre shops, auto-parts stores
- Messengers: WhatsApp (main), Telegram, phone calls
- Messages per day: 60
- Messages per day as said: ~60
- Answers by hand: yes
- Answers by hand as said: mostly
- Tool used: custom Telegram bot made by a freelance developer for booking car-service slots
- Tool satisfaction: unhappy
- Tool satisfaction as said: unhappy
- Lost customer story: "The bot only works in Telegram, but 90% of drivers write on WhatsApp. During the tyre-change rush in October the service had 200 messages a day. The administrator couldn't cope, and people drove to the service across the street."
- Spend per month (USD): 40
- Spend per month as said (KZT): one-time ~300,000 for the bot, ~20,000 a month for hosting and fixes
- Accepted price per month (USD): 30
- Accepted price per month as said (KZT): 15,000
- Price backed by: stated only
- Commitment: intro
- Commitment detail: to the owner of a car-service chain
- Bot approval needed: no
- Bot approval as said: no
- Quotes: "Бот есть, а пишут всё равно в WhatsApp."

### Interview 8
- Date: 2026-12-14
- Relationship: stranger
- Persona: marketing agency, 5 staff, Ust-Kamenogorsk (Oskemen)
- Clients: furniture manufacturers, window and door installers
- Messengers: WhatsApp, Instagram, website form, phone
- Messages per day: 80
- Messages per day as said: ~80
- Answers by hand: yes
- Answers by hand as said: yes (Open Lines only gathers messages into Bitrix24)
- Tool used: Bitrix24 with Open Lines connected to WhatsApp and Instagram
- Tool satisfaction: unhappy
- Tool satisfaction as said: unhappy
- Lost customer story: "A customer sent a photo of a kitchen corner and asked for a rough price. The lead sat in Bitrix for two days because the measurer was the only person who could answer. When he called back, the customer had already ordered from a Chinese supplier on Kaspi."
- Spend per month (USD): 120
- Spend per month as said (KZT): ~60,000 (client's Bitrix24 plan) plus manager time
- Accepted price per month (USD): 50
- Accepted price per month as said (KZT): 25,000
- Price backed by: loi
- LOI terms (team report, 15 December 2026): 25,000 ₸ per client account per month; 2-5 client accounts named
- Commitment: loi
- Bot approval needed: yes
- Bot approval as said: yes (factory owner)
- Quotes: "В Битриксе всё видно, но никто не отвечает быстро."

### Interview 9
- Date: 2026-12-14
- Relationship: stranger
- Persona: targeting freelancer, solo, Kostanay
- Clients: hotels and guesthouses, saunas, event venues
- Messengers: WhatsApp, Instagram, 2GIS chat
- Messages per day: 30
- Messages per day as said: ~30, more on Friday evenings
- Answers by hand: yes
- Answers by hand as said: yes
- Tool used: Google Sheets for leads plus a WhatsApp group with the client's administrators
- Tool satisfaction: unhappy
- Tool satisfaction as said: unhappy
- Lost customer story: "On a Friday evening a group asked to book a sauna for 10 people. I copied it into the WhatsApp group, but the administrator was offline. By 11 pm they'd booked somewhere else and wrote 'уже не надо'."
- Spend per month (USD): 100
- Spend per month as said (KZT): ~50,000 of my own time on copying leads
- Accepted price per month (USD): 14
- Accepted price per month as said (KZT): 7,000
- Price backed by: stated only
- Commitment: none
- Bot approval needed: unknown
- Bot approval as said: unknown
- Quotes: "Я как живой бот: копирую заявки из одного чата в другой."

### Interview 10
- Date: 2026-12-12
- Relationship: stranger
- Persona: regional agency with 8 staff in Taraz and Shymkent
- Clients: a chain of 5 pharmacies and a network of private clinics
- Messengers: WhatsApp, Instagram, Telegram, call centre
- Messages per day: 400
- Messages per day as said: ~400
- Answers by hand: yes
- Answers by hand as said: partly (a scripted bot plus 3 operators)
- Tool used: omnichannel contact-centre platform with a script bot
- Tool satisfaction: unhappy
- Tool satisfaction as said: unhappy
- Lost customer story: "People ask 'есть ли такое лекарство в аптеке на Толе би?' The bot can't check stock and sends them to the operators. The queue grows to 40 people, and they go to the competing pharmacy chain."
- Spend per month (USD): 900
- Spend per month as said (KZT): ~450,000 (platform plus part of 3 operator salaries)
- Accepted price per month (USD): 160
- Accepted price per month as said (KZT): 80,000 if it can check stock in their system
- Price backed by: stated only
- Price condition: only if it can check stock in the pharmacy system
- Commitment: time
- Commitment detail: a call with the pharmacy chain's IT person
- Bot approval needed: yes
- Bot approval as said: yes (medical and legal review)
- Quotes: "Платформа дорогая, а самое частое — 'есть ли в наличии' — она не умеет."

### Interview 11
- Date: 2026-12-15
- Relationship: stranger
- Persona: targeting freelancer, solo, Kyzylorda
- Clients: wedding-dress rentals, photographers, toi hosts
- Messengers: Instagram Direct, WhatsApp
- Messages per day: 40
- Messages per day as said: ~40
- Answers by hand: yes
- Answers by hand as said: partly
- Tool used: Instagram DM bot with keyword triggers, Russian only
- Tool satisfaction: unhappy
- Tool satisfaction as said: unhappy
- Lost customer story: "Most of my clients' customers write in Kazakh: 'көйлек жалға қанша тұрады?' The bot doesn't recognise it and stays silent. One bride wrote three times, then rented a dress from a competitor."
- Spend per month (USD): 24
- Spend per month as said (KZT): ~12,000
- Accepted price per month (USD): 20
- Accepted price per month as said (KZT): 10,000
- Price backed by: stated only
- Commitment: intro
- Commitment detail: to two photographers she works with
- Bot approval needed: no
- Bot approval as said: no
- Quotes: "Бот орысша ғана түсінеді, ал біздің клиенттер қазақша жазады."

### Interview 12
- Date: 2026-12-15
- Relationship: stranger
- Persona: SMM agency, 2 staff, Petropavl
- Clients: a café, a barbershop, a small clothing shop
- Messengers: Instagram, WhatsApp
- Messages per day: 25
- Messages per day as said: ~25
- Answers by hand: yes
- Answers by hand as said: yes (the business owners themselves)
- Tool used: amoCRM trial, abandoned after 2 weeks
- Tool satisfaction: unhappy
- Tool satisfaction as said: unhappy
- Lost customer story: "Honestly, I can't name a specific case. The owners answer themselves, maybe late, but they answer."
- Spend per month (USD): 0
- Spend per month as said (KZT): 0
- Accepted price per month (USD): none
- Accepted price per month as said (KZT): none
- Price backed by: no price
- Commitment: none
- Bot approval needed: unknown
- Bot approval as said: unknown
- Quotes: "Идея интересная, но мои клиенты не будут платить за это. У них 20 сообщений в день."

### Interview 13
- Date: 2026-12-15
- Relationship: stranger
- Persona: performance agency, 5 staff, Uralsk (Oral)
- Clients: building-materials stores, roofing installers, a plastic-window factory
- Messengers: phone, WhatsApp, website callback form
- Messages per day: 70
- Messages per day as said: ~70 (calls plus messages)
- Answers by hand: yes
- Answers by hand as said: yes
- Tool used: call-tracking service plus a callback form on the website
- Tool satisfaction: unhappy
- Tool satisfaction as said: unhappy
- Lost customer story: "Call tracking shows us 30 missed calls a week, but nobody calls them back. In the spring season a roofing contractor asked for a quote for a whole house on WhatsApp and got an answer in 2 days. That's a ~1,500,000 order lost."
- Spend per month (USD): 60
- Spend per month as said (KZT): ~30,000 for call tracking
- Accepted price per month (USD): 60
- Accepted price per month as said (KZT): 30,000
- Price backed by: loi
- LOI terms (team report, 15 December 2026): 30,000 ₸ per client account per month; 3-5 client accounts named
- Commitment: loi
- Bot approval needed: yes
- Bot approval as said: yes (store owner, who wants to approve price ranges)
- Quotes: "Мы видим, сколько заявок теряется, но ничего не можем сделать."

### Interview 14
- Date: 2026-12-11
- Relationship: stranger
- Persona: SMM and targeting agency, 4 staff plus 2 remote operators, Semey
- Clients: dental clinics, a medical lab, a massage studio
- Messengers: WhatsApp, Instagram
- Messages per day: 120
- Messages per day as said: ~120
- Answers by hand: yes
- Answers by hand as said: yes (remote operators working in shifts)
- Tool used: remote operators who answer from shared phones, no software
- Tool satisfaction: unhappy
- Tool satisfaction as said: unhappy
- Lost customer story: "An operator was sick and nobody covered her shift. A whole Sunday of dental leads went unanswered. That's about 15 people, and an implant consultation alone brings the clinic ~400,000."
- Spend per month (USD): 600
- Spend per month as said (KZT): ~2 × 150,000 for the operators
- Accepted price per month (USD): 100
- Accepted price per month as said (KZT): 50,000 if it replaces one operator
- Price backed by: stated only
- Price condition: only if it replaces one operator
- Commitment: time
- Commitment detail: agreed to a pilot month, nothing paid yet. The interview notes said "paid for one month of a pilot"; the team corrected this on 15 December 2026: no client has paid for a pilot
- Bot approval needed: yes
- Bot approval as said: yes (chief doctor)
- Quotes: "Оператор заболел — и всё, клиника без заявок."

### Interview 15
- Date: 2026-12-11
- Relationship: stranger
- Persona: targeting agency, 3 staff, Taldykorgan
- Clients: driving schools, language courses
- Messengers: phone (form leads), WhatsApp
- Messages per day: 70
- Messages per day as said: ~40 form leads plus ~30 WhatsApp messages
- Answers by hand: yes
- Answers by hand as said: partly (a voice robot calls form leads)
- Tool used: voice robot that calls back form leads with a script
- Tool satisfaction: unhappy
- Tool satisfaction as said: unhappy
- Lost customer story: "The robot called a mother who left a request for her son's driving lessons. She thought it was spam and hung up. Then she wrote on WhatsApp, and nobody answered there because everyone thought the robot handled it."
- Spend per month (USD): 70
- Spend per month as said (KZT): ~35,000 per minute package
- Accepted price per month (USD): 30
- Accepted price per month as said (KZT): 15,000 for WhatsApp/Instagram only
- Price backed by: stated only
- Price condition: WhatsApp and Instagram only
- Commitment: time
- Commitment detail: pilot on one driving school
- Bot approval needed: no
- Bot approval as said: no
- Quotes: "Робот звонит — люди бросают трубку. Лучше в WhatsApp ответить."

### Interview 16
- Date: 2026-12-10
- Relationship: stranger
- Persona: targeting agency, 7 staff, Astana
- Clients: beauty salons, cosmetology clinics, fitness clubs
- Messengers: Instagram, WhatsApp
- Messages per day: 200
- Messages per day as said: ~200
- Answers by hand: yes
- Answers by hand as said: partly
- Tool used: AI sales bot from a local startup, on a free pilot
- Tool satisfaction: unhappy
- Tool satisfaction as said: unhappy
- Lost customer story: "The bot booked a client into a slot that was already taken because it doesn't see the salon's calendar. Two clients came at the same time and one left angry, with a 1-star review on 2GIS."
- Spend per month (USD): 0
- Spend per month as said (KZT): 0 now (free pilot), they would be charged ~30,000 after
- Accepted price per month (USD): 50
- Accepted price per month as said (KZT): 25,000 if it connects to the booking calendar
- Price backed by: stated only
- Price condition: only if it connects to the booking calendar
- Commitment: time
- Commitment detail: wants a side-by-side comparison on one salon
- Bot approval needed: yes
- Bot approval as said: yes
- Quotes: "ИИ-ботов сейчас много. Мне нужен тот, который не путает запись."

### Interview 17
- Date: 2026-12-14
- Relationship: stranger
- Persona: targeting freelancer, solo, Shymkent
- Clients: clothing shops, a children's goods store
- Messengers: Instagram, WhatsApp
- Messages per day: 100
- Messages per day as said: "about 100"; later in the call: "maybe 30 on a normal day". The team clarified on 15 December: about 100 on a work day, about 30 at weekends
- Answers by hand: yes
- Answers by hand as said: yes
- Tool used: WhatsApp Business quick replies
- Tool satisfaction: happy
- Tool satisfaction as said: happy at first ("everything is fine"), unhappy after the story
- Lost customer story: "Oh, actually yes. In the November sales a shop got ~80 messages in an evening, the owner answered 20 and was angry with me for 'bad' traffic."
- Spend per month (USD): 0
- Spend per month as said (KZT): 0 for tools
- Accepted price per month (USD): 20
- Accepted price per month as said (KZT): 10,000, but only for sales periods
- Price backed by: stated only
- Price condition: only for sales periods
- Commitment: time
- Bot approval needed: no
- Bot approval as said: no
- Interview note: the two message counts are work days (about 100) and weekends (about 30), as the team clarified. The satisfaction answer still changed during the call ("everything is fine", then a lost sale), so the scored field keeps the first answer ("happy").
- Quotes: "Вообще нормально справляемся… ну, кроме распродаж."

### Interview 18
- Date: 2026-12-15
- Relationship: stranger
- Persona: SMM agency, 5 staff, Karaganda
- Clients: restaurants, a bowling and entertainment centre
- Messengers: Instagram, WhatsApp, 2GIS
- Messages per day: 120
- Messages per day as said: ~120
- Answers by hand: yes
- Answers by hand as said: yes (agency's own community managers answer for clients)
- Tool used: none (staff answer DMs from clients' accounts)
- Tool satisfaction: n/a
- Tool satisfaction as said: n/a
- Lost customer story: "The entertainment centre got ~50 birthday-party requests in a December week. Our community manager answered by evening; about 10 parents had already booked a trampoline park."
- Spend per month (USD): 800
- Spend per month as said (KZT): ~2 × 200,000 for community managers (built into client fees)
- Accepted price per month (USD): 40
- Accepted price per month as said (KZT): 20,000 per client, as long as the agency can resell it under its own service
- Price backed by: loi
- LOI terms (team report, 15 December 2026): 20,000 ₸ per client account per month, only if resold under the agency's own service brand; 2-3 client accounts named, up to 5-8
- Price condition: only if the agency can resell it under its own service
- Commitment: loi
- Bot approval needed: yes
- Bot approval as said: yes (each client)
- Quotes: "Мы сами отвечаем за клиентов. Если бот поможет — мы его включим в наш пакет."
