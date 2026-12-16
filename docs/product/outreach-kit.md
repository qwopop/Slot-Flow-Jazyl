# Outreach experiment kit (#73)

Goal: 100 targeted messages to people outside the team's circle, and honest numbers for open / reply rate, landing click-through and conversion to a bot or a demo. **Nothing has been sent yet and the tables below are empty.** Messages are sent by people; do not automate mass sending (it also breaks the Instagram and WhatsApp rules the product itself respects).

## Ideal customer profile

Owner or administrator of a small business in Kazakhstan or the CIS that sells by appointment or enquiry and gets customers writing in Instagram, WhatsApp or Telegram: barbershops and salons, dental and private clinics, repair shops, language and driving schools, small online shops. 1-15 staff. Replies to customers by hand. Not a friend, relative or classmate. Find them through Instagram business profiles and 2GIS listings that show "write in WhatsApp" and no bot.

## Tracked links (the funnel report counts these)

The landing page stores UTM parameters and carries them through bot creation (#39). Give every channel and batch its own link, so `npm run funnel:report` splits the numbers per source:

```
https://slotflow.kz/ru?utm_source=instagram_dm&utm_medium=outreach&utm_campaign=batch1
https://slotflow.kz/kk?utm_source=whatsapp&utm_medium=outreach&utm_campaign=batch1
https://slotflow.kz/en?utm_source=email&utm_medium=outreach&utm_campaign=batch1
```

The domain is live: `slotflow.kz` redirects to `app.slotflow.kz` and keeps the UTM parameters (checked 16 Dec 2026), so these links can be sent as they are. Change `batch1` for each new batch.

## Message drafts (to be checked by a native speaker before sending)

**ru**
> Здравствуйте! Видел(а), что клиенты пишут вам в Instagram. Скажите, кто у вас отвечает на сообщения вечером и в выходные? Мы делаем бота, который отвечает клиентам по вашему прайсу и записывает на приём: <ссылка>. Можно создать бесплатно за 10 минут. Если интересно, покажу на вашем примере.

**kk**
> Сәлеметсіз бе! Клиенттер сізге Instagram-да жазатынын көрдім. Кешкілік және демалыс күндері хабарламаларға кім жауап береді? Біз бағаңыз бойынша жауап беріп, жазып қоятын бот жасаймыз: <сілтеме>. Тегін, 10 минутта құруға болады. Қызық болса, сіздің мысалыңызда көрсетемін.

**en**
> Hi! I noticed customers message you on Instagram. Who answers them in the evening and on days off? We build a bot that answers from your price list and books appointments: <link>. It is free to set up in about 10 minutes. Happy to show it on your own business if useful.

Keep the first message short, one question, one link. A reply starts an interview (use [`cusdev-script.md`](cusdev-script.md)), not a pitch.

## Tracking table (fill from real sends)

| Batch | Channel | Sent | Opened (where visible) | Replied | Landing visits (UTM) | Bots created (UTM) | Demos booked | Notes |
|---|---|---|---|---|---|---|---|---|

Rates to report: replied / sent; landing visits / sent; bots created / landing visits. Take visits and bots from `npm run funnel:report -- --days 30`, not from memory.
