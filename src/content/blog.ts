import type { L10n } from "@/i18n/config";
import type { Block } from "./docs";

export interface Article {
  slug: string;
  date: string;
  content: L10n<{ title: string; summary: string; blocks: Block[] }>;
}

export const ARTICLES: Article[] = [
  {
    slug: "night-messages",
    date: "2026-11-20",
    content: {
      en: { title: "Why night messages matter", summary: "A large share of customer messages arrive after working hours. Here is how to stop losing them.", blocks: [
        { h: "Customers write when they have time", p: ["For many service businesses evening is when people finally have a moment to compare offers. Whoever answers first usually gets the booking."] },
        { h: "What to automate", list: ["Answers about prices and services from your price list", "Free slots and booking", "Collecting a phone number so the administrator can call in the morning"] },
        { h: "What to keep for people", p: ["Complaints, refunds and complex medical or legal questions. Turn on handoff so the bot passes these to you instead of guessing."] },
      ] },
      ru: { title: "Почему ночные сообщения важны", summary: "Заметная часть сообщений приходит после окончания рабочего дня. Как перестать их терять.", blocks: [
        { h: "Клиенты пишут, когда у них есть время", p: ["Для многих услуг вечер — время, когда люди наконец сравнивают предложения. Запись обычно получает тот, кто ответил первым."] },
        { h: "Что автоматизировать", list: ["Ответы о ценах и услугах по вашему прайсу", "Свободное время и запись", "Сбор телефона, чтобы администратор перезвонил утром"] },
        { h: "Что оставить людям", p: ["Жалобы, возвраты и сложные медицинские или юридические вопросы. Включите передачу человеку, чтобы бот не угадывал, а передавал такие чаты вам."] },
      ] },
      kk: { title: "Түнгі хабарламалар неге маңызды", summary: "Хабарламалардың едәуір бөлігі жұмыс күні аяқталғаннан кейін келеді. Оларды қалай жоғалтпауға болады.", blocks: [
        { h: "Клиенттер уақыты болғанда жазады", p: ["Көптеген қызметтер үшін кеш — адамдар ұсыныстарды салыстыратын уақыт. Әдетте бірінші жауап берген жазылуды алады."] },
        { h: "Нені автоматтандыру керек", list: ["Баға тізіміңіз бойынша бағалар мен қызметтер туралы жауаптар", "Бос уақыт және жазылу", "Әкімші таңертең қоңырау шалуы үшін телефон жинау"] },
        { h: "Нені адамдарға қалдыру керек", p: ["Шағымдар, қайтарулар және күрделі медициналық немесе заңдық сұрақтар. Бот болжамай, мұндай чаттарды сізге беруі үшін адамға беруді қосыңыз."] },
      ] },
    },
  },
  {
    slug: "price-list-for-bot",
    date: "2026-11-05",
    content: {
      en: { title: "How to write a price list the bot can use", summary: "Short, concrete items work best. Five rules for a price list that answers questions by itself.", blocks: [
        { h: "Five rules", list: ["One service per line, named the way customers ask", "A concrete price or a range — “from 5 000 ₸”", "Leave the price empty if it truly depends: the bot will offer a consultation", "Add duration if you take bookings", "Put conditions (prepayment, discounts) in the FAQ"] },
      ] },
      ru: { title: "Как составить прайс, которым пользуется бот", summary: "Лучше всего работают короткие конкретные позиции. Пять правил прайса, который сам отвечает на вопросы.", blocks: [
        { h: "Пять правил", list: ["Одна услуга — одна строка, названная так, как спрашивают клиенты", "Конкретная цена или диапазон — «от 5 000 ₸»", "Оставьте цену пустой, если она правда зависит от случая: бот предложит консультацию", "Укажите длительность, если вы записываете клиентов", "Условия (предоплата, скидки) вынесите в FAQ"] },
      ] },
      kk: { title: "Бот қолдана алатын баға тізімін қалай жасау керек", summary: "Қысқа, нақты позициялар жақсы жұмыс істейді. Сұрақтарға өзі жауап беретін баға тізімінің бес ережесі.", blocks: [
        { h: "Бес ереже", list: ["Бір қызмет — бір жол, клиенттер қалай сұраса, солай аталған", "Нақты баға немесе аралық — «5 000 ₸-ден»", "Баға шынымен жағдайға байланысты болса, бос қалдырыңыз: бот кеңес ұсынады", "Клиенттерді жазсаңыз, ұзақтығын көрсетіңіз", "Шарттарды (алдын ала төлем, жеңілдіктер) FAQ-қа шығарыңыз"] },
      ] },
    },
  },
  {
    slug: "followups-without-spam",
    date: "2026-10-22",
    content: {
      en: { title: "Follow-ups without spam", summary: "A reminder should continue the conversation, not start a new one.", blocks: [
        { h: "Principles", list: ["Write only to people who already wrote to you", "Refer to what they asked about", "No more than two or three reminders", "Respect quiet hours and stop on “no” or “stop”"] },
        { h: "In SlotFlow", p: ["Follow-ups are generated from the conversation context, cancelled as soon as the customer replies or books, and never sent at night."] },
      ] },
      ru: { title: "Дожимы без спама", summary: "Напоминание должно продолжать разговор, а не начинать новый.", blocks: [
        { h: "Принципы", list: ["Пишите только тем, кто уже писал вам", "Опирайтесь на то, о чём спрашивал клиент", "Не больше двух-трёх напоминаний", "Соблюдайте тихие часы и останавливайтесь на «нет» или «стоп»"] },
        { h: "В SlotFlow", p: ["Дожимы составляются по контексту диалога, отменяются, как только клиент ответил или записался, и никогда не отправляются ночью."] },
      ] },
      kk: { title: "Спамсыз еске салулар", summary: "Еске салу жаңа әңгіме бастамай, әңгімені жалғастыруы керек.", blocks: [
        { h: "Қағидалар", list: ["Тек сізге бұрын жазғандарға жазыңыз", "Клиент не сұрағанына сүйеніңіз", "Екі-үш еске салудан артық емес", "Тыныш сағаттарды сақтап, «жоқ» немесе «стоп» дегенде тоқтаңыз"] },
        { h: "SlotFlow-да", p: ["Еске салулар диалог контексті бойынша жасалады, клиент жауап бергенде немесе жазылғанда бірден тоқтатылады және түнде ешқашан жіберілмейді."] },
      ] },
    },
  },
];

export function articleBySlug(slug: string) {
  return ARTICLES.find((a) => a.slug === slug);
}
