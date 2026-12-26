// Everything the shared screen says ("Across the table", src/components/across), in every language it knows.
//
// FOR SOMEBODY WHO SPEAKS ONE OF THESE LANGUAGES: `npx tsx scripts/phrases.ts ja` prints the English beside yours, with who says it. Change a
// line here and nothing else. Two strangers stand at a table in a loud hall: short, polite, the way a friendly person says it aloud. Keep
// {time} where it is. No line may name an amount of money. Nobody whose first language it is has checked them yet (see README).
//
//   es: neutral, for the United States and Mexico, "usted"     ja: polite form (desu, masu)     ko: polite form
//   zh-Hans: simplified, zh-Hant: traditional as in Taiwan     fr: "vous", and no word that tells whether the speaker is a man or a woman
export const LANGS = ["en", "es", "ja", "zh-Hans", "zh-Hant", "ko", "fr"] as const;
export type Lang = (typeof LANGS)[number];
/** What each is called by the people who read it. */
export const LANG_NAME: Record<Lang, string> = { en: "English", es: "Español", ja: "日本語", "zh-Hans": "简体中文", "zh-Hant": "繁體中文", ko: "한국어", fr: "Français" };

type Said = Record<Lang, string>;
/** In the order of LANGS. */
const say = (en: string, es: string, ja: string, hans: string, hant: string, ko: string, fr: string): Said => ({ en, es, ja, "zh-Hans": hans, "zh-Hant": hant, ko, fr });

export const PHRASES = {
  // ---- What a visitor asks at a table ----
  sale: say("Is this card for sale?", "¿Está a la venta esta carta?", "このカードは販売していますか？", "这张卡卖吗？", "這張卡有在賣嗎？", "이 카드 판매하시나요?", "Cette carte est-elle à vendre ?"),
  see: say("May I see it out of the case?", "¿Puedo verla fuera de la vitrina?", "ケースから出して見せていただけますか？", "可以拿出来让我看看吗？", "可以拿出來讓我看看嗎？", "꺼내서 보여 주실 수 있나요?", "Puis-je la voir hors de la vitrine ?"),
  price: say("How much is it?", "¿Cuánto cuesta?", "おいくらですか？", "请问多少钱？", "請問多少錢？", "얼마인가요?", "C’est combien ?"),
  write: say("Could you write it down, please?", "¿Me lo puede escribir, por favor?", "紙に書いていただけますか？", "可以写下来吗？", "可以寫下來嗎？", "적어 주실 수 있나요?", "Pouvez-vous l’écrire, s’il vous plaît ?"),
  trade: say("Is it for trade?", "¿La cambia por otras cartas?", "トレードはできますか？", "可以用卡交换吗？", "可以用卡片交換嗎？", "교환도 가능한가요?", "Est-ce que vous l’échangez ?"),
  binder: say("Would you like to look through my binder?", "¿Quiere ver mi carpeta de cartas?", "私のバインダーをご覧になりますか？", "要看看我的卡册吗？", "要看看我的卡冊嗎？", "제 바인더를 보시겠어요?", "Voulez-vous regarder mon classeur ?"),
  // 初版 is something else to a Japanese collector: the first print run, without the mark. So the mark is named as it is printed.
  first: say("Is it a first edition?", "¿Es primera edición (1st Edition)?", "1st Edition（1ED）のカードですか？", "是第一版（1st Edition）吗？", "是第一版（1st Edition）嗎？", "1st Edition 카드인가요?", "C’est une « Édition 1 » (1st Edition) ?"),
  tongue: say("Which language is the card in?", "¿En qué idioma está la carta?", "何語版のカードですか？", "这张卡是什么语言的？", "這張卡是什麼語言的？", "어떤 언어로 된 카드인가요?", "En quelle langue est la carte ?"),
  damage: say("Does it have any damage?", "¿Tiene algún daño?", "傷や折れはありますか？", "有瑕疵吗？", "有瑕疵嗎？", "흠집이나 손상이 있나요?", "A-t-elle des défauts ?"),
  have: say("Do you have this card?", "¿Tiene esta carta?", "このカードはありますか？", "有这张卡吗？", "有這張卡嗎？", "이 카드 있나요?", "Avez-vous cette carte ?"),
  more: say("Do you have more like this one?", "¿Tiene más como esta?", "似たカードはほかにもありますか？", "还有类似的卡吗？", "還有類似的卡嗎？", "비슷한 카드가 더 있나요?", "En avez-vous d’autres comme celle-ci ?"),
  browse: say("May I look through your binders?", "¿Puedo ver sus carpetas?", "バインダーを見てもいいですか？", "可以看看您的卡册吗？", "可以看看您的卡冊嗎？", "바인더를 봐도 될까요?", "Puis-je regarder vos classeurs ?"),
  buyCards: say("Do you buy cards?", "¿Compra cartas?", "カードの買取はしていますか？", "您收卡吗？", "您收卡嗎？", "카드도 매입하시나요?", "Achetez-vous des cartes ?"),
  swap: say("Do you trade cards?", "¿Hace intercambios de cartas?", "カードのトレードはしていますか？", "可以换卡吗？", "可以換卡嗎？", "카드 교환도 하시나요?", "Faites-vous des échanges ?"),
  /** Under it stands the number that the visitor wrote. */
  less: say("Would you take this for it?", "¿La vendería por esto?", "この金額で売っていただけますか？", "这个价可以卖吗？", "這個價錢可以賣嗎？", "이 가격에 파실 수 있나요?", "La vendriez-vous à ce prix ?"),
  lessMine: say("Would you take less?", "¿La vendería por menos?", "もう少し安くなりますか？", "可以便宜一点吗？", "可以便宜一點嗎？", "조금 깎아 주실 수 있나요?", "Accepteriez-vous moins ?"),
  another: say("Another number", "Otra cantidad", "別の金額を書く", "换个价", "換個價錢", "다른 금액", "Un autre montant"),
  hold: say("Could you keep it for me for a little while?", "¿Me la puede guardar un rato?", "少しの間、取り置きしていただけますか？", "可以帮我留一会儿吗？", "可以幫我留一下嗎？", "잠시 따로 보관해 주실 수 있나요?", "Pouvez-vous me la garder un petit moment ?"),
  // They come up by themselves, for a card that is on hold for whoever holds the phone. The name they have here stands under the first.
  holding: say("You are holding this for me.", "Me está guardando esta carta.", "このカードを取り置きしていただいています。", "您帮我留了这张卡。", "您幫我留了這張卡。", "이 카드를 제 앞으로 보관해 주고 계세요.", "Vous me gardez cette carte."),
  askedHold: say("I asked you to hold this.", "Le pedí que me guardara esta carta.", "このカードの取り置きをお願いしました。", "我请您帮我留这张卡。", "我請您幫我留這張卡。", "이 카드를 보관해 달라고 부탁드렸어요.", "Je vous ai demandé de me garder cette carte."),
  myName: say("Name", "Nombre", "名前", "名字", "名字", "이름", "Nom"),
  take: say("I would like to take it, please.", "Me la llevo, por favor.", "これをください。", "我要这张，谢谢。", "我要這張，謝謝。", "이 카드로 할게요.", "Je la prends, s’il vous plaît."),
  cash: say("Do you only take cash?", "¿Solo acepta efectivo?", "お支払いは現金だけですか？", "只收现金吗？", "只收現金嗎？", "현금만 받으시나요?", "Acceptez-vous seulement les espèces ?"),
  photo: say("May I take a photo?", "¿Puedo tomar una foto?", "写真を撮ってもいいですか？", "可以拍照吗？", "可以拍照嗎？", "사진을 찍어도 될까요?", "Puis-je prendre une photo ?"),
  think: say("Thank you. I will think about it.", "Gracias. Lo voy a pensar.", "ありがとうございます。少し考えます。", "谢谢，我再考虑一下。", "謝謝，我再考慮一下。", "감사합니다. 조금 더 생각해 볼게요.", "Merci. Je vais y réfléchir."),
  thanks: say("Thank you very much!", "¡Muchas gracias!", "ありがとうございました！", "非常感谢！", "非常感謝！", "정말 감사합니다!", "Merci beaucoup !"),
  // ---- What either of them may have to say first ----
  // The English says it so that nobody speaks louder. The others keep "I do not hear well" until somebody who speaks them has read the new words.
  deaf: say("I cannot hear you. Could you answer on this phone, please?", "No oigo bien. ¿Puede responder en este teléfono, por favor?", "耳が聞こえにくいです。この画面で答えていただけますか？", "我听力不好，可以在这个手机上回答吗？", "我聽力不好，可以在這支手機上回答嗎？", "제가 귀가 잘 안 들려요. 이 휴대폰으로 답해 주시겠어요?", "J’entends mal. Pouvez-vous répondre sur ce téléphone, s’il vous plaît ?"),
  // The same one in the list of whoever asks. Once tapped it is on for the day.
  deafMine: say("I cannot hear you", "No oigo bien", "耳が聞こえにくいです", "我听力不好", "我聽力不好", "귀가 잘 안 들려요", "J’entends mal"),
  deafOn: say("“I cannot hear you” is on for today, only on this phone.", "«No oigo bien» está activado por hoy, solo en este teléfono.", "「耳が聞こえにくいです」は今日だけ、この端末だけでオンです。", "“我听力不好”今天有效，仅限这个手机。", "「我聽力不好」今天有效，僅限這支手機。", "‘귀가 잘 안 들려요’가 오늘 하루 이 휴대폰에서만 켜져 있어요.", "« J’entends mal » est activé pour aujourd’hui, sur ce téléphone seulement."),
  deafOff: say("Switch it off", "Desactivar", "オフにする", "关掉", "關掉", "끄기", "Désactiver"),
  // Read by somebody who reads this very language, so it names it.
  speak: say("I do not speak English. Could you answer on this phone, please?", "No hablo español. ¿Puede responder en este teléfono, por favor?", "日本語が話せません。この画面で答えていただけますか？", "我不会说中文，可以在这个手机上回答吗？", "我不會說中文，可以在這支手機上回答嗎？", "제가 한국어를 못해요. 이 휴대폰으로 답해 주시겠어요?", "Je ne parle pas français. Pouvez-vous répondre sur ce téléphone, s’il vous plaît ?"),
  // The same one in the list of whoever asks.
  speakMine: say("I do not speak their language", "No hablo su idioma", "相手の言葉が話せません", "我不会说对方的语言", "我不會說對方的語言", "상대방의 언어를 못해요", "Je ne parle pas sa langue"),
  // ---- What a vendor asks a customer ----
  looking: say("Are you looking for something?", "¿Busca algo en especial?", "何かお探しですか？", "您在找什么卡吗？", "您在找什麼卡嗎？", "찾으시는 카드가 있으세요?", "Vous cherchez quelque chose ?"),
  which: say("Which card are you looking for?", "¿Qué carta busca?", "どのカードをお探しですか？", "您在找哪张卡？", "您在找哪張卡？", "어떤 카드를 찾으세요?", "Quelle carte cherchez-vous ?"),
  whichSet: say("Which set?", "¿De qué colección?", "どのシリーズのカードですか？", "哪个系列的？", "哪個系列的？", "어떤 시리즈인가요?", "Quelle série ?"),
  bring: say("Do you have cards to trade?", "¿Trae cartas para cambiar?", "トレードできるカードをお持ちですか？", "您有可以交换的卡吗？", "您有可以交換的卡嗎？", "교환할 카드가 있으세요?", "Avez-vous des cartes à échanger ?"),
  leaf: say("May I look through your cards?", "¿Puedo ver sus cartas?", "カードを見せていただけますか？", "可以看看您的卡吗？", "可以看看您的卡嗎？", "가지고 계신 카드를 봐도 될까요?", "Puis-je regarder vos cartes ?"),
  back: say("Could you come back at {time}?", "¿Puede volver más tarde? Hora: {time}", "{time}にもう一度来ていただけますか？", "您可以{time}再来吗？", "您可以{time}再來嗎？", "{time}에 다시 와 주실 수 있나요?", "Pouvez-vous revenir à {time} ?"),
  touch: say("Please do not touch the cards.", "Por favor, no toque las cartas.", "カードにはお手を触れないでください。", "请不要触摸卡片。", "請不要觸摸卡片。", "카드는 만지지 말아 주세요.", "Merci de ne pas toucher les cartes."),
  out: say("Would you like to see a card up close?", "¿Quiere ver una carta de cerca?", "カードを近くでご覧になりますか？", "要拿出来看看吗？", "要拿出來看看嗎？", "카드를 꺼내서 보여 드릴까요?", "Voulez-vous voir une carte de près ?"),
  tell: say("Shall I tell you the price?", "¿Le digo el precio?", "お値段をお伝えしましょうか？", "要告诉您价格吗？", "要告訴您價格嗎？", "가격을 알려 드릴까요?", "Voulez-vous connaître le prix ?"),
  buyOrSwap: say("Would you like to buy or trade?", "¿Quiere comprar o cambiar?", "ご購入ですか、トレードですか？", "您想买还是交换？", "您想買還是交換？", "구매하시겠어요, 교환하시겠어요?", "Voulez-vous acheter ou échanger ?"),
  wait: say("I will be right with you.", "Enseguida le atiendo.", "少々お待ちください。", "请稍等。", "請稍等。", "잠시만 기다려 주세요.", "Je suis à vous tout de suite."),
  else: say("Anything else?", "¿Algo más?", "ほかにもお探しですか？", "还需要别的吗？", "還需要別的嗎？", "더 찾으시는 카드가 있으세요?", "Autre chose ?"),
  bye: say("Thank you! Enjoy the show.", "¡Gracias! Que disfrute el evento.", "ありがとうございました。どうぞお楽しみください。", "谢谢！祝您玩得开心。", "謝謝！祝您玩得開心。", "감사합니다! 즐거운 시간 보내세요.", "Merci ! Bonne visite."),

  // ---- Answers ----
  yes: say("Yes", "Sí", "はい", "是的", "是的", "네", "Oui"),
  no: say("No", "No", "いいえ", "不是", "不是", "아니요", "Non"),
  dontKnow: say("I do not know", "No lo sé", "わかりません", "不确定", "不確定", "잘 모르겠습니다", "Je ne sais pas"),
  notClear: say("I do not understand", "No entiendo", "すみません、読めません", "不好意思，我看不懂", "不好意思，我看不懂", "죄송하지만 이해가 안 돼요", "Je ne comprends pas"),
  ofCourse: say("Yes, of course", "Sí, claro", "はい、もちろんです", "当然可以", "當然可以", "네, 그럼요", "Oui, bien sûr"),
  moment: say("One moment, please", "Un momento, por favor", "少々お待ちください", "请稍等", "請稍等", "잠시만 기다려 주세요", "Un instant, s’il vous plaît"),
  cannot: say("Sorry, I cannot", "Lo siento, no puedo", "申し訳ありません、できません", "不好意思，不行", "不好意思，不行", "죄송하지만 어렵습니다", "Non, je ne peux pas"),
  later: say("Later, please", "Más tarde, por favor", "後でお願いします", "晚一点吧", "晚一點吧", "나중에 부탁드려요", "Plus tard, s’il vous plaît"),
  noThanks: say("No, thank you", "No, gracias", "いいえ、結構です", "不用了，谢谢", "不用了，謝謝", "아니요, 괜찮습니다", "Non merci"),
  yesPlease: say("Yes, please", "Sí, por favor", "はい、お願いします", "好的，谢谢", "好的，謝謝", "네, 부탁드려요", "Oui, s’il vous plaît"),
  thankYou: say("Thank you!", "¡Gracias!", "ありがとうございます！", "谢谢！", "謝謝！", "감사합니다!", "Merci !"),
  // The vendor's
  yesSale: say("Yes, it is for sale", "Sí, está a la venta", "はい、販売しています", "是的，这张卖", "是的，這張有賣", "네, 판매합니다", "Oui, elle est à vendre"),
  onlyTrade: say("Only for trade", "Solo para cambio", "トレードのみです", "只换不卖", "只換不賣", "교환만 합니다", "Seulement pour un échange"),
  notSale: say("Sorry, it is not for sale", "Lo siento, no está a la venta", "申し訳ありません、これは販売していません", "不好意思，这张不卖", "不好意思，這張不賣", "죄송하지만 판매하지 않습니다", "Non, elle n’est pas à vendre"),
  glass: say("Sorry, only through the glass", "Lo siento, solo a través del vidrio", "申し訳ありません、ケース越しにご覧ください", "不好意思，只能隔着玻璃看", "不好意思，只能隔著玻璃看", "죄송하지만 유리 너머로만 봐 주세요", "Non, seulement à travers la vitre"),
  agree: say("Yes", "Sí", "はい、いいですよ", "可以", "可以", "네, 좋아요", "Oui"),
  refuse: say("No", "No, lo siento", "すみません、できません", "不行", "不行", "아니요, 어려워요", "Non"),
  writeNumber: say("Write a number", "Escribir una cantidad", "金額を書く", "写个价", "寫個價錢", "금액 적기", "Écrire un montant"),
  tellYou: say("Let me tell you", "Ahora se lo digo", "今お伝えします", "我告诉您", "我告訴您", "말씀드릴게요", "Je vous le dis tout de suite"),
  // Opens a field on their side: the figure goes from one side of the screen to the other, and nowhere else.
  writeHere: say("Write it down", "Escribirlo", "書いて見せる", "写给对方看", "寫給對方看", "적어서 보여 주기", "L’écrire"),
  offer: say("What would you pay?", "¿Cuánto pagaría usted?", "ご希望の金額を教えてください", "您出个价吧", "您出個價吧", "원하시는 가격을 말씀해 주세요", "Combien en donneriez-vous ?"),
  yesTrade: say("Yes, I would trade it", "Sí, la cambio", "はい、トレードできます", "可以，我愿意换", "可以，我願意換", "네, 교환 가능합니다", "Oui, je l’échange"),
  maybe: say("Maybe. What do you have?", "Tal vez. ¿Qué tiene?", "カードによります。何をお持ちですか？", "看情况，您有什么卡？", "看情況，您有什麼卡？", "카드에 따라서요. 어떤 카드가 있으세요?", "Peut-être. Qu’avez-vous ?"),
  noTrade: say("No trades, sorry", "Lo siento, no hago cambios", "申し訳ありません、トレードはしていません", "不好意思，不换", "不好意思，不換", "죄송하지만 교환은 하지 않습니다", "Non, je ne fais pas d’échanges"),
  showMe: say("Yes, show me", "Sí, muéstreme", "はい、見せてください", "好，让我看看", "好，讓我看看", "네, 보여 주세요", "Oui, montrez-moi"),
  inEnglish: say("English", "Inglés", "英語版です", "英文版", "英文版", "영어판입니다", "Anglais"),
  inJapanese: say("Japanese", "Japonés", "日本語版です", "日文版", "日文版", "일본어판입니다", "Japonais"),
  inOther: say("Another language", "Otro idioma", "ほかの言語です", "其他语言", "其他語言", "다른 언어입니다", "Une autre langue"),
  noDamage: say("None that I know of", "Que yo sepa, no", "ないと思います", "我没发现", "我沒發現", "없는 것 같습니다", "Pas à ma connaissance"),
  someDamage: say("Yes, I will show you", "Sí, se lo muestro", "はい、お見せします", "有，我指给您看", "有，我指給您看", "네, 보여 드릴게요", "Oui, je vous montre"),
  lookYourself: say("Please have a look", "Revísela, por favor", "どうぞご確認ください", "请您看一下", "請您看一下", "직접 확인해 보세요", "Regardez-la, je vous en prie"),
  hereItIs: say("Yes, here it is", "Sí, aquí está", "はい、こちらです", "是的，在这里", "是的，在這裡", "네, 여기 있습니다", "Oui, la voici"),
  notHeld: say("Sorry, I am not holding it", "Lo siento, no la tengo guardada", "申し訳ありません、取り置きしていません", "不好意思，没有留", "不好意思，沒有留", "죄송하지만 보관하고 있지 않아요", "Non, je ne la garde pas"),
  haveIt: say("Yes, I will show you", "Sí, se la muestro", "はい、お見せします", "有，我拿给您看", "有，我拿給您看", "네, 보여 드릴게요", "Oui, je vous montre"),
  notToday: say("Not today, sorry", "Hoy no, lo siento", "すみません、今日はありません", "不好意思，今天没有", "不好意思，今天沒有", "죄송하지만 오늘은 없습니다", "Pas aujourd’hui"),
  noHave: say("Sorry, I have none", "Lo siento, no tengo", "申し訳ありません、ありません", "不好意思，没有", "不好意思，沒有", "죄송하지만 없습니다", "Non, je n’en ai pas"),
  noBuy: say("No, I only sell", "No, solo vendo", "いいえ、販売のみです", "不好意思，只卖不收", "不好意思，只賣不收", "아니요, 판매만 합니다", "Non, je vends seulement"),
  onlyCash: say("Yes, only cash", "Sí, solo efectivo", "はい、現金のみです", "是的，只收现金", "是的，只收現金", "네, 현금만 받습니다", "Oui, seulement les espèces"),
  otherPay: say("No, other ways too", "No, también de otras formas", "いいえ、ほかの方法でも払えます", "其他付款方式也可以", "其他付款方式也可以", "아니요, 다른 방법도 됩니다", "Non, d’autres moyens aussi"),
  // The customer's
  certain: say("Yes, a certain card", "Sí, una carta en especial", "はい、探しているカードがあります", "对，我在找一张卡", "對，我在找一張卡", "네, 찾는 카드가 있어요", "Oui, une carte précise"),
  aSet: say("Yes, cards from one set", "Sí, cartas de una colección", "はい、あるシリーズのカードです", "对，我在找一个系列的卡", "對，我在找一個系列的卡", "네, 찾는 시리즈가 있어요", "Oui, des cartes d’une série"),
  justLooking: say("Just looking, thank you", "Solo estoy mirando, gracias", "見ているだけです", "我随便看看，谢谢", "我隨便看看，謝謝", "그냥 구경하고 있어요", "Je regarde seulement, merci"),
  sellTrade: say("I have cards to sell or trade", "Tengo cartas para vender o cambiar", "カードを売りたい、交換したいです", "我有卡想卖或交换", "我有卡想賣或交換", "팔거나 교환할 카드가 있어요", "J’ai des cartes à vendre ou à échanger"),
  onPhone: say("I will show you on my phone", "Se la muestro en mi teléfono", "私のスマホでお見せします", "我用手机给您看", "我用手機給您看", "제 휴대폰으로 보여 드릴게요", "Je vous montre sur mon téléphone"),
  writeIt: say("I will write it down", "Se lo escribo", "紙に書きます", "我写下来", "我寫下來", "적어 드릴게요", "Je vais l’écrire"),
  thatOne: say("That one there", "Esa de ahí", "あのカードです", "是那张", "是那張", "저 카드요", "Celle-là"),
  oldOnes: say("Old cards", "Cartas antiguas", "昔のカードです", "老卡", "老卡", "예전 카드요", "Des cartes anciennes"),
  newOnes: say("New cards", "Cartas nuevas", "新しいカードです", "新卡", "新卡", "최신 카드요", "Des cartes récentes"),
  bringYes: say("Yes, I have them with me", "Sí, las traigo conmigo", "はい、持ってきています", "有，带来了", "有，帶來了", "네, 가지고 왔어요", "Oui, je les ai avec moi"),
  bringNo: say("Not today", "Hoy no", "今日は持ってきていません", "今天没带", "今天沒帶", "오늘은 안 가져왔어요", "Pas aujourd’hui"),
  willCome: say("Yes, I will come back", "Sí, vuelvo a esa hora", "はい、また来ます", "好，我会再来", "好，我會再來", "네, 다시 올게요", "Oui, je reviendrai"),
  bitLater: say("Later would be better", "Mejor más tarde", "もう少し後がいいです", "再晚一点比较好", "再晚一點比較好", "조금 더 늦은 시간이 좋아요", "Plutôt plus tard"),
  sorry: say("Oh, sorry!", "¡Perdón!", "すみません！", "不好意思！", "不好意思！", "죄송합니다!", "Pardon !"),
  seeOne: say("May I see one, please?", "¿Puedo ver una, por favor?", "1枚見せていただけますか？", "可以看一张吗？", "可以看一張嗎？", "한 장 봐도 될까요?", "Puis-je en voir une, s’il vous plaît ?"),
  onPaper: say("Yes, on paper, please", "Sí, por escrito, por favor", "はい、紙に書いてください", "好，请写下来", "好，請寫下來", "네, 적어 주세요", "Oui, par écrit, s’il vous plaît"),
  buy: say("I would like to buy", "Quiero comprar", "購入したいです", "我想买", "我想買", "사고 싶어요", "Je voudrais acheter"),
  swapIt: say("I would like to trade", "Quiero cambiar", "トレードしたいです", "我想交换", "我想交換", "교환하고 싶어요", "Je voudrais échanger"),
  noHurry: say("Take your time", "No hay prisa", "ゆっくりで大丈夫です", "不着急，您慢慢来", "不急，您慢慢來", "천천히 하세요", "Prenez votre temps"),
  comeLater: say("I will come back later", "Vuelvo más tarde", "後でまた来ます", "我晚点再来", "我晚點再來", "나중에 다시 올게요", "Je reviens plus tard"),
  yesElse: say("Yes, one more thing", "Sí, una cosa más", "はい、もう一つあります", "对，还有一件事", "對，還有一件事", "네, 하나 더 있어요", "Oui, encore une chose"),
  nothingElse: say("No, that is all", "No, eso es todo", "いいえ、以上です", "没有了，谢谢", "沒有了，謝謝", "아니요, 없어요", "Non, c’est tout"),

  // ---- What is known about the card ----
  forSale: say("For sale", "A la venta", "販売中", "出售", "出售", "판매 중", "À vendre"),
  forTrade: say("For trade", "Para cambio", "トレード用", "可交换", "可交換", "교환용", "À échanger"),
  forBoth: say("For sale or trade", "Venta o cambio", "販売・トレード可", "可售可换", "可售可換", "판매·교환 가능", "À vendre ou à échanger"),
  forNone: say("Not for sale", "No está a la venta", "販売していません", "非卖品", "非賣品", "비매품", "Pas à vendre"),
  edition: say("1st Edition", "Primera edición", "1st Edition", "第一版", "第一版", "1st Edition", "Édition 1"),
  cardJa: say("Japanese card", "Carta en japonés", "日本語版", "日文版", "日文版", "일본어판", "Carte japonaise"),
  cardKo: say("Korean card", "Carta en coreano", "韓国語版", "韩文版", "韓文版", "한국어판", "Carte coréenne"),
  cardZh: say("Chinese card", "Carta en chino", "中国語版", "中文版", "中文版", "중국어판", "Carte chinoise"),
  condition: say("Condition", "Estado", "状態", "品相", "品相", "상태", "État"),

  // ---- The half of the person opposite ----
  hello: say("Hello! May I ask you something here?", "¡Hola! ¿Le puedo preguntar algo aquí?", "こんにちは！この画面で質問してもいいですか？", "您好！可以用这个屏幕问您一下吗？", "您好！可以用這個螢幕問您一下嗎？", "안녕하세요! 이 화면으로 여쭤봐도 될까요?", "Bonjour ! Puis-je vous poser une question ici ?"),
  tapAnswer: say("Please tap your answer", "Toque su respuesta, por favor", "答えをタップしてください", "请点选您的回答", "請點選您的回答", "답을 눌러 주세요", "Touchez votre réponse, s’il vous plaît"),
  gotIt: say("Thank you! Your answer is on the other side.", "¡Gracias! Su respuesta está del otro lado.", "ありがとうございます。相手側に表示されました。", "谢谢！对方已经看到您的回答。", "謝謝！對方已經看到您的回答。", "감사합니다! 상대방 화면에 표시되었어요.", "Merci ! Votre réponse s’affiche en face."),
  language: say("Language", "Idioma", "言語", "语言", "語言", "언어", "Langue"),

  // ---- The half of whoever asks ----
  iRead: say("I read", "Yo leo", "自分の言語", "我的语言", "我的語言", "내 언어", "Je lis"),
  theyRead: say("They read", "La otra persona lee", "相手の言語", "对方的语言", "對方的語言", "상대방 언어", "L’autre lit"),
  pick: say("Tap a question", "Toque una pregunta", "質問をタップしてください", "点选一个问题", "點選一個問題", "질문을 누르세요", "Touchez une question"),
  others: say("More questions", "Más preguntas", "ほかの質問", "更多问题", "更多問題", "다른 질문", "Autres questions"),
  goBack: say("Back", "Atrás", "戻る", "返回", "返回", "뒤로", "Retour"),
  ownWords: say("Write", "Escribir", "文字を書く", "写文字", "寫文字", "직접 쓰기", "Écrire"),
  yourWords: say("Your words", "Sus palabras", "見せたい文", "想说的话", "想說的話", "하고 싶은 말", "Votre texte"),
  asIs: say("Shown large, just as you type it. It is not translated.", "Se muestra en grande, tal como lo escribe. No se traduce.", "入力したまま大きく表示します。翻訳はされません。", "按您输入的内容放大显示，不会翻译。", "按您輸入的內容放大顯示，不會翻譯。", "입력한 그대로 크게 보여 줍니다. 번역되지 않아요.", "Affiché en grand, tel que vous l’écrivez. Ce n’est pas traduit."),
  showWords: say("Show it", "Mostrar", "見せる", "显示", "顯示", "보여 주기", "Montrer"),
  yourNumber: say("Your number", "Su cantidad", "ご希望の金額", "您的出价", "您的出價", "원하는 금액", "Votre montant"),
  full: say("There is no more room. Please check the end.", "No queda más espacio. Revise el final, por favor.", "これ以上は入力できません。最後の部分をご確認ください。", "写满了，请检查结尾。", "寫滿了，請檢查結尾。", "더 이상 쓸 수 없어요. 끝부분을 확인해 주세요.", "Il n’y a plus de place. Vérifiez la fin, s’il vous plaît."),
  whatTime: say("Come back at what time?", "¿A qué hora?", "何時がいいですか？", "几点再来？", "幾點再來？", "몇 시가 좋을까요?", "À quelle heure ?"),
  youAsk: say("You ask", "Usted pregunta", "あなたの質問", "您问", "您問", "내 질문", "Vous demandez"),
  waiting: say("They tap their answer on their side.", "La otra persona toca su respuesta en su lado.", "相手が向こう側で答えをタップします。", "请等对方点选回答。", "請等對方點選回答。", "상대방이 답을 누를 거예요.", "L’autre personne touche sa réponse de son côté."),
  theySay: say("They say", "La respuesta", "相手の答え", "对方回答", "對方回答", "상대방의 답", "Réponse"),
  sideBySide: say("Turn their half round", "Girar la otra mitad", "相手側の向きを変える", "翻转对方那一半", "翻轉對方那一半", "상대방 화면 돌리기", "Tourner l’autre moitié"),
  close: say("Close", "Cerrar", "閉じる", "关闭", "關閉", "닫기", "Fermer"),
  privacy: say("What you tap or write here is not sent or kept.", "Lo que toca o escribe aquí no se envía ni se guarda.", "ここでの操作や入力は、送信も保存もされません。", "您在这里点选或输入的内容不会发送，也不会保存。", "您在這裡點選或輸入的內容不會傳送，也不會儲存。", "여기서 누르거나 쓴 내용은 전송되거나 저장되지 않아요.", "Ce que vous touchez ou écrivez ici n’est ni envoyé ni conservé."),
} satisfies Record<string, Said>;

export type Phrase = keyof typeof PHRASES;
/** Times as they are said there: 2:30 PM in the United States, 14:30 elsewhere. */
export const TIME_LOCALE: Record<Lang, string> = { en: "en-US", es: "es-MX", ja: "ja-JP", "zh-Hans": "zh-CN", "zh-Hant": "zh-TW", ko: "ko-KR", fr: "fr-FR" };
