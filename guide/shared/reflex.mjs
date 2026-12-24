// What needs no thinking. "Darker", "mets le son plus bas", "timer for twenty
// minutes": words so plain that the computer acts while the person is still
// speaking, with no model and no network.
//
// The rule that keeps this safe is strict and simple: a clause is acted on
// only when EVERY word in it is known in one language and together they have
// exactly one reading. One word too many ("the text on this page"), a question
// or a "not", and it is for a model. Passing on costs a second; doing the
// wrong thing costs trust. The sentences it is held to: test/spoken.json.

import { normalise, STOP } from "./match.mjs";
import { matchMoods, STOP_ALL } from "./moods.mjs";
import { getWish, haltWish, makeWish, openWish, playWish } from "./play.mjs";

// Words by meaning, one table per language, accents already taken off. A
// phrase (more than one word) is read before single words.
const LEX = {
  en: {
    fill: "the a an my me please make set turn put change switch get give bring to be is are at of go i want need would like just now again back here for from some look looks feel feels work works let have",
    ref: "it this that",
    text: "text|font|fonts|letters|writing|text size|font size|size of the text",
    all: "everything",
    screen: "screen|display|monitor",
    bright: "brightness|backlight|screen brightness",
    sound: "sound|volume|audio|speakers",
    music: "music",
    light: "light|lights|colours|colors",
    night: "night light|night colour|night color|blue light filter",
    mode: "mode|theme",
    notif: "notifications|popups|pop ups",
    quietly: "do not disturb|dont disturb|dont disturb me|do not disturb me",
    bt: "bluetooth",
    world: "world|wallpaper|background|picture on the desktop|desktop picture",
    window: "window",
    windows: "windows",
    desktop: "desktop",
    up: "up|higher|raise|increase",
    down: "down|lower|reduce|decrease",
    more: "more",
    less: "less",
    too: "too",
    on: "on|enable|start",
    off: "off|disable|out",
    stop: "stop|silence",
    bigger: "bigger|larger|enlarge",
    smaller: "smaller|shrink",
    big: "big|large",
    small: "small|tiny",
    brighter: "brighter|lighter|brighten",
    darker: "darker|dimmer|dim",
    brightly: "bright",
    dark: "dark",
    louder: "louder",
    quieter: "quieter|softer",
    loud: "loud",
    quiet: "quiet|low",
    warmer: "warmer|cosier|cozier|more orange|less blue",
    cooler: "cooler|colder|bluer",
    warm: "warm|orange|yellow",
    cold: "cold|blue",
    bit: "a little bit|a bit|a little|slightly|a touch|a tad|bit|little",
    lot: "a lot|much|way|far|a good deal|really",
    half: "half|half way|halfway",
    full: "full|maximum|max|all the way up|all the way|as bright as possible|as loud as possible|highest",
    least: "minimum|lowest|all the way down",
    percent: "percent|per cent|%",
    points: "points|pt",
    mute: "mute",
    unmute: "unmute",
    sun: "when the sun goes down|with the sun|follow the sun|at sunset|by the sun",
    close: "close|shut",
    left: "left|left side|left half|to the left|on the left",
    right: "right|right side|right half|to the right|on the right",
    maximise: "maximise|maximize",
    fullscreen: "full screen|fullscreen",
    minimise: "minimise|minimize",
    hide: "hide",
    show: "show|see",
    every: "all|all the|all my",
    other: "other|next|second",
    different: "different|another|new|next",
    move: "move",
    mac: "mac|macos|macbook",
    like: "like",
    saver: "save battery|save the battery|save power|battery saver|power saver",
    fast: "full power|full performance|performance mode|maximum performance",
    lock: "lock",
    computer: "computer|laptop",
    sleep: "sleep|to sleep",
    timer: "timer|countdown",
    alarm: "alarm|wake me|wake me up",
    shot: "screenshot|take a screenshot|screen shot|take a screen shot|capture the screen",
    hour: "hour|hours",
    minute: "minute|minutes|min|mins",
    second: "second|seconds|sec|secs",
    andhalf: "and a half",
    halfhour: "half an hour",
    am: "am|in the morning|oclock in the morning",
    pm: "pm|in the evening|in the afternoon",
    clock: "oclock",
  },
  de: {
    fill: "der die das den dem des ein eine einen einem einer mein meine meinen mir mich ich bitte mach mache machen stell stelle setz setze dreh drehe schalte schalt wechsle nimm gib tu will mochte brauche es soll jetzt wieder mal auf zu um fur ist sind nach hier und noch in im",
    ref: "dieses diesen diese das",
    text: "text|schrift|schriftgrosse|textgrosse|buchstaben",
    all: "alles",
    screen: "bildschirm|display|monitor",
    bright: "helligkeit|bildschirmhelligkeit",
    sound: "ton|lautstarke|klang",
    music: "musik",
    light: "licht|farben",
    night: "nachtlicht|blaulichtfilter",
    mode: "modus|design|farbschema",
    notif: "benachrichtigungen|meldungen",
    quietly: "nicht storen|bitte nicht storen",
    bt: "bluetooth",
    world: "welt|hintergrund|hintergrundbild|wallpaper",
    window: "fenster",
    windows: "alle fenster",
    desktop: "schreibtisch|desktop",
    up: "hoch|rauf|hoher|erhohe|erhohen",
    down: "runter|herunter|tiefer|niedriger|senke|reduziere",
    more: "mehr",
    less: "weniger",
    too: "zu",
    on: "an|ein|einschalten|aktiviere",
    off: "aus|ab|ausschalten|deaktiviere",
    stop: "stopp|stoppe|stop|beende|anhalten",
    bigger: "grosser|grossere|grosseren|vergrossere",
    smaller: "kleiner|kleinere|kleineren|verkleinere",
    big: "gross|grosse",
    small: "klein|kleine|winzig",
    brighter: "heller|helleres",
    darker: "dunkler|dunkleres|dimme",
    brightly: "hell",
    dark: "dunkel|dunkles",
    louder: "lauter",
    quieter: "leiser",
    loud: "laut",
    quiet: "leise",
    warmer: "warmer|warmeres|gemutlicher",
    cooler: "kuhler|kalter|kuhleres",
    warm: "warm|gelb",
    cold: "kalt|blau",
    bit: "ein bisschen|ein wenig|etwas|bisschen",
    lot: "viel|deutlich|ganz",
    half: "halfte|die halfte|halb",
    full: "voll|volle|maximum|ganz hoch|maximal",
    least: "minimum|minimal",
    percent: "prozent|%",
    mute: "stumm|stummschalten",
    unmute: "nicht mehr stumm",
    close: "schliess|schliesse|schliessen",
    left: "links|nach links|linke halfte",
    right: "rechts|nach rechts|rechte halfte",
    maximise: "maximiere|maximieren",
    fullscreen: "vollbild",
    minimise: "minimiere|minimieren",
    hide: "versteck|verstecke|verberge",
    show: "zeig|zeige",
    every: "alle",
    other: "anderen|andere|nachsten|zweiten",
    different: "anderes|andere|anderen|neues|neue|nachstes",
    move: "verschiebe|schieb|beweg|bewege",
    mac: "mac",
    like: "wie",
    saver: "strom sparen|akku sparen|energie sparen|stromsparen",
    fast: "volle leistung",
    lock: "sperren|sperr|sperre",
    computer: "computer|rechner|laptop",
    sleep: "schlafen|geh schlafen|ruhezustand",
    timer: "timer|kurzzeitwecker|countdown",
    alarm: "wecker|weck mich|wecke mich",
    shot: "screenshot|mach einen screenshot|bildschirmfoto",
    hour: "stunde|stunden",
    minute: "minute|minuten",
    second: "sekunde|sekunden",
    andhalf: "einhalb",
    halfhour: "halbe stunde|eine halbe stunde",
    am: "morgens|am morgen",
    pm: "abends|am abend|nachmittags",
    clock: "uhr",
  },
  fr: {
    fill: "le la les l un une des du de d mon ma mes me moi je veux voudrais mets met mettre passe rends fais change regle s il te vous plait stp svp a au est sont maintenant encore sur pour et",
    ref: "ca ce cette cet",
    text: "texte|police|lettres|taille du texte|ecriture",
    all: "tout",
    screen: "ecran",
    bright: "luminosite",
    sound: "son|volume",
    music: "musique",
    light: "lumiere|couleurs",
    night: "eclairage nocturne|lumiere de nuit|filtre bleu",
    mode: "mode|theme",
    notif: "notifications",
    quietly: "ne pas deranger|ne me derange pas",
    bt: "bluetooth",
    world: "monde|fond d ecran|fond",
    window: "fenetre",
    windows: "fenetres",
    desktop: "bureau",
    up: "monte|augmente|hausse",
    down: "baisse|diminue|reduis",
    more: "plus",
    less: "moins",
    too: "trop",
    on: "allume|active",
    off: "eteins|desactive",
    stop: "arrete|stoppe|stop",
    bigger: "agrandis",
    smaller: "retrecis|rapetisse",
    big: "grand|grande|gros|grosse",
    small: "petit|petite",
    brighter: "eclaircis",
    darker: "assombris",
    brightly: "clair|claire|lumineux|lumineuse",
    dark: "sombre|fonce",
    louder: "plus fort",
    quieter: "moins fort|plus bas|plus doucement",
    loud: "fort",
    quiet: "bas|faible",
    warmer: "rechauffe",
    cooler: "refroidis",
    warm: "chaud|chaude",
    cold: "froid|froide|bleu|bleue",
    bit: "un peu|un petit peu|legerement",
    lot: "beaucoup|bien|nettement",
    half: "moitie|la moitie",
    full: "maximum|max|a fond|au maximum",
    least: "minimum|au minimum",
    percent: "pour cent|pourcent|%",
    mute: "coupe le son|sans son|muet|sourdine|silence",
    unmute: "remets le son|remet le son",
    close: "ferme|fermer",
    left: "a gauche|gauche",
    right: "a droite|droite",
    maximise: "maximise",
    fullscreen: "plein ecran",
    minimise: "minimise|reduis la fenetre",
    hide: "cache|masque",
    show: "montre|affiche",
    every: "toutes les|toutes",
    other: "autre",
    different: "autre|nouveau|different",
    move: "deplace|bouge",
    mac: "mac",
    like: "comme",
    saver: "economise la batterie|economie d energie",
    fast: "pleine puissance",
    lock: "verrouille|verrouiller",
    computer: "ordinateur|ordi",
    sleep: "veille|dors|en veille",
    timer: "minuteur|minuterie|compte a rebours",
    alarm: "reveil|reveille moi|alarme",
    shot: "capture d ecran|fais une capture d ecran",
    hour: "heure|heures|h",
    minute: "minute|minutes|min",
    second: "seconde|secondes",
    andhalf: "et demie|et demi",
    halfhour: "demi heure|une demi heure",
    am: "du matin",
    pm: "du soir|de l apres midi",
    clock: "pile",
  },
  es: {
    fill: "el la los las un una unos unas mi mis me quiero quisiera pon ponme haz hazme cambia deja por favor a al de del en es esta estan ahora otra vez para que con y",
    ref: "eso esto lo este",
    text: "texto|letra|letras|tamano del texto|fuente",
    all: "todo",
    screen: "pantalla",
    bright: "brillo",
    sound: "volumen|sonido",
    music: "musica",
    light: "luz|colores",
    night: "luz nocturna|filtro de luz azul",
    mode: "modo|tema",
    notif: "notificaciones",
    quietly: "no molestar|no me molestes",
    bt: "bluetooth",
    world: "mundo|fondo|fondo de pantalla",
    window: "ventana",
    windows: "ventanas",
    desktop: "escritorio",
    up: "sube|aumenta|subir",
    down: "baja|reduce|disminuye|bajar",
    more: "mas",
    less: "menos",
    too: "demasiado|muy",
    on: "enciende|activa|encender",
    off: "apaga|desactiva|apagar",
    stop: "para la|deten|parar",
    bigger: "agranda",
    smaller: "achica|encoge",
    big: "grande|grandes",
    small: "pequeno|pequena|pequenas",
    brighter: "aclara",
    darker: "oscurece|atenua",
    brightly: "claro|clara|brillante",
    dark: "oscuro|oscura",
    louder: "mas alto|mas fuerte",
    quieter: "mas bajo|mas suave",
    loud: "alto|fuerte",
    quiet: "bajo",
    warmer: "calienta",
    cooler: "enfria",
    warm: "calida|calido|caliente",
    cold: "fria|frio|azul",
    bit: "un poco|un poquito|ligeramente",
    lot: "mucho|bastante",
    half: "mitad|la mitad|medio",
    full: "maximo|al maximo",
    least: "minimo|al minimo",
    percent: "por ciento|%",
    mute: "silencio|sin sonido|quita el sonido|silencia",
    unmute: "vuelve a poner el sonido|con sonido",
    close: "cierra|cerrar",
    left: "a la izquierda|izquierda",
    right: "a la derecha|derecha",
    maximise: "maximiza",
    fullscreen: "pantalla completa",
    minimise: "minimiza",
    hide: "esconde|oculta",
    show: "muestra|ensena|muestrame",
    every: "todas las|todas",
    other: "otra|segunda",
    different: "otro|otra|diferente|nuevo",
    move: "mueve",
    mac: "mac",
    like: "como",
    saver: "ahorra bateria|ahorro de energia",
    fast: "maximo rendimiento",
    lock: "bloquea|bloquear",
    computer: "ordenador|computadora|portatil",
    sleep: "duerme|suspender|suspende",
    timer: "temporizador|cuenta atras",
    alarm: "alarma|despiertame|despertador",
    shot: "captura de pantalla|haz una captura de pantalla",
    hour: "hora|horas",
    minute: "minuto|minutos",
    second: "segundo|segundos",
    andhalf: "y media",
    halfhour: "media hora",
    am: "de la manana",
    pm: "de la tarde|de la noche",
    clock: "en punto",
  },
  pt: {
    fill: "o a os as um uma uns umas meu minha me eu quero queria poe poem coloca faz deixa muda por favor para pra de do da em no na ao e esta agora ta com pode voce",
    ref: "isso isto esse esta este",
    text: "texto|letra|letras|tamanho do texto|fonte",
    all: "tudo",
    screen: "tela|ecra",
    bright: "brilho",
    sound: "volume|som",
    music: "musica",
    light: "luz|cores",
    night: "luz noturna|filtro de luz azul",
    mode: "modo|tema",
    notif: "notificacoes",
    quietly: "nao incomodar|nao me incomode|nao perturbe",
    bt: "bluetooth",
    world: "mundo|fundo|papel de parede",
    window: "janela",
    windows: "janelas",
    desktop: "area de trabalho|ambiente de trabalho",
    up: "aumenta|sobe|aumente",
    down: "diminui|baixa|abaixa|reduz|diminua",
    more: "mais",
    less: "menos",
    too: "demais|muito",
    on: "liga|ativa|ligar",
    off: "desliga|desativa|desligar",
    stop: "para a|pare a|parar",
    bigger: "maior|maiores",
    smaller: "menor|menores",
    big: "grande|grandes",
    small: "pequeno|pequena|pequenas",
    brighter: "clareia",
    darker: "escurece",
    brightly: "claro|clara",
    dark: "escuro|escura",
    louder: "mais alto",
    quieter: "mais baixo",
    loud: "alto",
    quiet: "baixo",
    warmer: "esquenta",
    cooler: "esfria",
    warm: "quente",
    cold: "fria|frio|azul",
    bit: "um pouco|um pouquinho|ligeiramente",
    lot: "bem|bastante",
    half: "metade|a metade|meio",
    full: "maximo|no maximo",
    least: "minimo|no minimo",
    percent: "por cento|%",
    mute: "sem som|mudo|silencio|tira o som",
    unmute: "com som|volta o som",
    close: "fecha|fechar|feche",
    left: "a esquerda|esquerda|para a esquerda",
    right: "a direita|direita|para a direita",
    maximise: "maximiza",
    fullscreen: "tela cheia|ecra inteiro",
    minimise: "minimiza",
    hide: "esconde|oculta",
    show: "mostra|mostre",
    every: "todas as|todas",
    other: "outra|segunda",
    different: "outro|outra|diferente|novo",
    move: "move|mova",
    mac: "mac",
    like: "como|igual",
    saver: "economiza bateria|economia de energia|poupar bateria",
    fast: "desempenho maximo",
    lock: "bloqueia|bloquear|bloqueie",
    computer: "computador|notebook",
    sleep: "dorme|dormir|suspender",
    timer: "temporizador|cronometro",
    alarm: "alarme|me acorda|me acorde|acorda me|despertador",
    shot: "captura de tela|tira um print|captura de ecra",
    hour: "hora|horas",
    minute: "minuto|minutos",
    second: "segundo|segundos",
    andhalf: "e meia",
    halfhour: "meia hora",
    am: "da manha",
    pm: "da tarde|da noite",
    clock: "em ponto",
  },
};

// Whole clauses that stand for themselves.
const SAID = {
  undo: {
    en: "undo|undo it|undo that|undo this|take it back|take that back|put it back|put that back|go back|not like that|no not like that|no undo that|as it was|as it was before",
    de: "ruckgangig|mach das ruckgangig|nimm das zuruck|zuruck|nicht so|nein nicht so|wie vorher",
    fr: "annule|annuler|annule ca|reviens en arriere|pas comme ca|non pas comme ca|comme avant",
    es: "deshacer|deshaz eso|deshazlo|vuelve atras|asi no|no asi no|como antes",
    pt: "desfazer|desfaz|desfaca isso|volta atras|assim nao|nao assim nao|como antes",
  },
  yes: {
    en: "yes|yes please|yes do it|do it|go ahead|yes go ahead|ok|okay|perfect|thats perfect|thats good|good|great|keep it|keep that|like that|exactly",
    de: "ja|ja bitte|ja mach das|mach das|ja mach es|mach es|ok|okay|perfekt|gut|gut so|so ist es gut|behalten|genau",
    fr: "oui|oui s il te plait|oui vas y|vas y|d accord|ok|parfait|c est bien|c est parfait|garde ca",
    es: "si|si por favor|si hazlo|hazlo|adelante|vale|ok|perfecto|asi esta bien|dejalo asi",
    pt: "sim|sim por favor|sim pode fazer|pode fazer|faz isso|ok|perfeito|esta bom|assim esta bom|deixa assim",
  },
  no: {
    en: "no|no thanks|not now|leave it|never mind|forget it|cancel",
    de: "nein|nein danke|nicht jetzt|lass es|vergiss es|abbrechen",
    fr: "non|non merci|pas maintenant|laisse|laisse tomber|oublie",
    es: "no|no gracias|ahora no|dejalo|olvidalo|cancela",
    pt: "nao|nao obrigado|nao obrigada|agora nao|deixa|esquece|cancela",
  },
  more: {
    en: "more|a bit more|a little more|even more|again|still more",
    de: "mehr|noch mehr|etwas mehr|ein bisschen mehr|noch etwas|nochmal",
    fr: "plus|encore|encore plus|un peu plus|encore un peu",
    es: "mas|un poco mas|aun mas|otra vez",
    pt: "mais|um pouco mais|ainda mais|de novo",
  },
  less: {
    en: "less|a bit less|a little less|too much|thats too much|not so much",
    de: "weniger|etwas weniger|ein bisschen weniger|zu viel|nicht so viel",
    fr: "moins|un peu moins|trop|c est trop|pas autant",
    es: "menos|un poco menos|demasiado|no tanto",
    pt: "menos|um pouco menos|demais|nem tanto",
  },
};

const HELLO = {
  en: /^(?:(?:hey|hi|ok|okay) )?virgil |^(?:please |can you |could you |would you |will you |i want you to |i would like you to |id like you to |lets |then |and |so |well |um |uh )+/,
  de: /^(?:(?:hey|hallo|ok) )?virgil |^(?:bitte |kannst du |konntest du |wurdest du |ich mochte dass du |dann |und |also |ahm )+/,
  fr: /^(?:(?:salut|ok) )?virgil |^(?:s il te plait |peux tu |pourrais tu |tu peux |tu pourrais |est ce que tu peux |je voudrais que tu |alors |puis |et |euh )+/,
  es: /^(?:(?:hola|oye) )?virgil |^(?:por favor |puedes |podrias |quiero que |entonces |luego |y |eh )+/,
  pt: /^(?:(?:oi|ola) )?virgil |^(?:por favor |voce pode |pode |podes |poderia |quero que voce |entao |depois |e |eh )+/,
};
const BYE = {
  en: / (?:please|now|thanks|thank you|for me)$/,
  de: / (?:bitte|jetzt|danke)$/,
  fr: / (?:s il te plait|s il vous plait|stp|maintenant|merci)$/,
  es: / (?:por favor|ahora|gracias)$/,
  pt: / (?:por favor|agora|obrigado|obrigada)$/,
};
// A question, or a "not": for a model, whatever else is in it.
const ASKING = {
  en: /^(?:why|what|whats|which|who|whose|when|where|how|is|are|was|were|does|did|do i|do you|am|should|has|have you)\b/,
  de: /^(?:warum|wieso|weshalb|was|welche[rsnm]?|wer|wann|wo|wie (?!windows|ein mac|der mac|mac)|ist|sind|hast|hat|soll|sollte)\b/,
  fr: /^(?:pourquoi|que|quoi|quel|quelle|quels|quelles|qui|quand|ou|comment|est ce que|as tu|faut il|c est)\b/,
  es: /^(?:por que|que|cual|cuales|quien|cuando|donde|como (?!windows|un mac|mac)|es|esta|has|deberia)\b/,
  pt: /^(?:por que|porque|que|qual|quais|quem|quando|onde|como (?!o windows|um mac|mac)|e|esta|voce|devo)\b/,
};
const NOT = {
  en: /\b(?:not|dont|never|doesnt|didnt|without|unless|except|only if|if|every|until)\b/,
  de: /\b(?:nicht|kein\w*|nie|ohne|ausser|wenn|falls|jede[nrsm]?|bis)\b/,
  fr: /\b(?:ne|pas|jamais|sans|sauf|si|chaque|jusqu)\b/,
  es: /\b(?:no|nunca|sin|salvo|si|cada|hasta)\b/,
  pt: /\b(?:nao|nunca|sem|exceto|se|cada|ate)\b/,
};

// ── numbers ─────────────────────────────────────────────────────────────────
const NUM = {
  en: [["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"], { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100 }, ""],
  de: [["null", "eins", "zwei", "drei", "vier", "funf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwolf", "dreizehn", "vierzehn", "funfzehn", "sechzehn", "siebzehn", "achtzehn", "neunzehn"], { zwanzig: 20, dreissig: 30, vierzig: 40, funfzig: 50, sechzig: 60, siebzig: 70, achtzig: 80, neunzig: 90, hundert: 100 }, ""],
  fr: [["zero", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize"], { vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, cent: 100 }, "et"],
  es: [["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince", "dieciseis", "diecisiete", "dieciocho", "diecinueve", "veinte", "veintiuno", "veintidos", "veintitres", "veinticuatro", "veinticinco", "veintiseis", "veintisiete", "veintiocho", "veintinueve"], { treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100 }, "y"],
  pt: [["zero", "um", "dois", "tres", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "catorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"], { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100 }, "e"],
};
const VALUE = Object.fromEntries(
  Object.entries(NUM).map(([lang, [units, tens]]) => {
    const m = new Map([...units.map((w, i) => [w, i]), ...Object.entries(tens)]);
    // Said as one word in German: "funfundzwanzig".
    if (lang === "de")
      for (const [t, v] of Object.entries(tens)) if (v < 100) for (const [i, u] of units.entries()) if (i > 0 && i < 10) m.set(`${u === "eins" ? "ein" : u}und${t}`, v + i);
    if (lang === "fr") for (const [i, u] of [[17, "dix sept"], [18, "dix huit"], [19, "dix neuf"], [80, "quatre vingts"], [80, "quatre vingt"], [90, "quatre vingt dix"], [70, "soixante dix"], [75, "soixante quinze"]]) m.set(u, i);
    if (lang === "pt") m.set("duas", 2);
    return [lang, m];
  }),
);
// Too small to be read as a number wherever they stand: they are also "a".
const ARTICLE = new Set(["un", "une", "um", "uma", "una", "ein", "eine", "a", "an"]);

/** Words to meanings: [{ is, value? }], or null when a word is unknown. */
function readWords(text, lang) {
  const lex = TABLE[lang];
  const ws = text.split(" ").filter(Boolean);
  const out = [];
  for (let i = 0; i < ws.length; ) {
    let hit = null;
    for (let n = Math.min(6, ws.length - i); n > 0 && !hit; n--) {
      const phrase = ws.slice(i, i + n).join(" ");
      const is = lex.get(phrase);
      if (is) hit = [{ is, word: phrase }, n];
      else if (VALUE[lang].has(phrase) && !ARTICLE.has(phrase)) {
        // "twenty five", "treinta y cinco": a ten and what follows it.
        let v = VALUE[lang].get(phrase);
        let used = n;
        if (v >= 20 && v < 100 && v % 10 === 0) {
          const join = NUM[lang][2];
          const at = ws[i + n] === join && join ? i + n + 1 : i + n;
          const u = VALUE[lang].get(ws[at]);
          if (u > 0 && u < 10) {
            v += u;
            used = at - i + 1;
          }
        }
        hit = [{ is: "num", value: v }, used];
      } else if (n === 1) {
        const m = /^(\d{1,4}(?:[.,]\d+)?)(%|pt|h|min|s)?$/.exec(phrase);
        const t = /^(\d{1,2})(?:[:.h])(\d{2})$/.exec(phrase);
        if (t && Number(t[1]) < 25 && Number(t[2]) < 60) hit = [{ is: "time", h: Number(t[1]), m: Number(t[2]), value: Number(`${t[1]}.${t[2]}`) }, 1];
        else if (m) hit = [{ is: "num", value: Number(m[1].replace(",", ".")), unit: m[2] }, 1];
      }
    }
    if (!hit) return null;
    out.push(hit[0]);
    i += hit[1];
  }
  return out;
}
const TABLE = Object.fromEntries(
  Object.entries(LEX).map(([lang, t]) => {
    const m = new Map();
    for (const [is, list] of Object.entries(t)) for (const w of list.split(is === "fill" || is === "ref" ? " " : "|")) if (w && !m.has(w)) m.set(w, is);
    // A word that is both a filler and a meaning is the meaning ("to sleep").
    for (const [is, list] of Object.entries(t)) if (is !== "fill" && is !== "ref") for (const w of list.split("|")) m.set(w, is);
    return [lang, m];
  }),
);
const PHRASES = Object.fromEntries(Object.entries(SAID).map(([what, by]) => [what, Object.fromEntries(Object.entries(by).map(([lang, list]) => [lang, new Set(list.split("|"))]))]));
export const LANGUAGES = Object.keys(LEX);

// ── what the meanings add up to ─────────────────────────────────────────────
const SIGN = { bigger: ["size", 1], smaller: ["size", -1], brighter: ["light", 1], darker: ["light", -1], louder: ["sound", 1], quieter: ["sound", -1], warmer: ["warmth", 1], cooler: ["warmth", -1] };
const BASE = { big: ["size", 1], small: ["size", -1], brightly: ["light", 1], dark: ["light", -1], loud: ["sound", 1], quiet: ["sound", -1], warm: ["warmth", 1], cold: ["warmth", -1] };
const RANGE = { textSize: [7, 20], brightness: [1, 100], volume: [0, 100] };

function meaning(tokens) {
  const has = (...k) => k.some((x) => tokens.some((t) => t.is === x));
  const only = (...k) => tokens.every((t) => t.is === "fill" || t.is === "ref" || k.includes(t.is));
  const count = (k) => tokens.filter((t) => t.is === k).length;
  const much = has("bit") ? "bit" : has("lot") ? "lot" : undefined;
  const set = (id, by) => ({ act: "set", id, by, ...(much ? { much } : {}) });

  // Things that are one word or phrase in themselves.
  if (has("quietly") && only("quietly", "on", "off", "mode")) return { act: "set", id: "doNotDisturb", to: !has("off") };
  if (has("mute") && only("mute", "sound", "computer")) return { act: "mute", to: true };
  if (has("unmute") && only("unmute", "sound", "computer")) return { act: "mute", to: false };
  if (has("shot") && only("shot", "screen")) return { act: "screenshot" };
  if (has("saver") && only("saver", "mode", "on")) return { act: "set", id: "powerProfile", to: "power-saver" };
  if (has("fast") && only("fast", "mode", "on")) return { act: "set", id: "powerProfile", to: "performance" };
  if (has("lock") && has("screen", "computer") && only("lock", "screen", "computer")) return { act: "session", to: "lock" };
  if (has("sleep") && only("sleep", "computer")) return { act: "session", to: "sleep" };
  if (has("like") && has("mac", "windows") && !(has("mac") && has("windows")) && only("like", "mac", "windows", "desktop", "all")) return { act: "set", id: "deskStyle", to: has("mac") ? "mac" : "windows" };

  // Time.
  if (has("timer") || has("alarm")) return clock(tokens, has, only);

  // On and off.
  const on = has("on") && !has("off");
  const off = has("off") && !has("on");
  if (has("bt") && only("bt", "on", "off") && (on || off)) return { act: "set", id: "bluetooth", to: on };
  if (has("night") && only("night", "on", "off") && (on || off)) return { act: "set", id: "nightLight", to: on };
  if (has("notif") && only("notif", "on", "off", "stop", "mute", "every") && (on || off || has("stop"))) return { act: "set", id: "doNotDisturb", to: !on };
  if (has("sound") && only("sound", "on", "off") && (on || off)) return { act: "mute", to: off };
  if (has("music") && only("music", "off", "stop") && (off || has("stop"))) return { act: "music", to: "stop" };

  // Light or dark, as a whole.
  if (has("mode") && has("dark", "light", "brightly", "darker") && only("mode", "dark", "darker", "light", "brightly", "on")) return { act: "set", id: "theme", to: has("dark", "darker") ? "dark" : "light" };
  if (has("sun") && has("dark", "mode") && only("sun", "dark", "mode")) return { act: "set", id: "theme", to: "auto" };

  // Windows.
  const oneWindow = has("window") || (tokens.some((t) => t.is === "ref") && !has("windows"));
  if (has("close") && oneWindow && only("close", "window")) return { act: "window", to: "close" };
  if (has("fullscreen") && only("fullscreen", "window", "on")) return { act: "window", to: "fullscreen" };
  if (has("maximise", "big") && has("window", "maximise") && only("maximise", "big", "window")) return { act: "window", to: "maximise" };
  if (has("minimise") && only("minimise", "window")) return { act: "window", to: "minimise" };
  if (has("left", "right") && !(has("left") && has("right")) && oneWindow && only("left", "right", "window", "move", "half")) return { act: "window", to: has("left") ? "left" : "right" };
  if (has("screen") && has("other") && oneWindow && only("screen", "other", "window", "move")) return { act: "window", to: "screen" };
  if (has("desktop") && has("show") && only("desktop", "show")) return { act: "window", to: "desktop" };
  if (has("windows") && has("hide", "minimise") && only("windows", "hide", "minimise", "every")) return { act: "window", to: "desktop" };
  if (has("windows") && has("show") && only("windows", "show", "every")) return { act: "window", to: "overview" };

  // Another picture. The name of one is read by the caller, who has the list.
  // "Change the wallpaper": the verb is a filler elsewhere, here it is the wish.
  if (has("world") && only("world", "different", "other", "show") && (has("different", "other") || tokens.some((t) => /^(change|wechsle|cambia|muda)$/.test(t.word || "")))) return { act: "set", id: "world", to: "next" };

  // A number for something that has one.
  const n = tokens.find((t) => t.is === "num");
  const id = has("text") ? "textSize" : has("bright", "screen") ? "brightness" : has("sound") ? "volume" : null;
  const to = has("half") ? 50 : has("full") ? 100 : has("least") ? 5 : n && count("num") === 1 ? n.value : null;
  if (id && to !== null && only("text", "bright", "brightly", "screen", "sound", "num", "half", "full", "least", "percent", "points") && !has("time")) {
    const [lo, hi] = RANGE[id];
    if (id === "textSize" && (has("half", "full", "least", "percent") || !n)) return null;
    if (has("screen") && !has("bright", "brightly")) return null; // "screen 2" is a screen
    if (to < lo || to > hi) return null;
    return { act: "set", id, to };
  }

  // More or less of something.
  const adj = tokens.filter((t) => SIGN[t.is] || BASE[t.is]);
  const things = ["text", "all", "screen", "bright", "sound", "light", "night", "music", "window"].filter((k) => has(k));
  if (!only("bit", "lot", "more", "less", "too", "up", "down", ...Object.keys(SIGN), ...Object.keys(BASE), "text", "all", "screen", "bright", "sound", "light", "night", "music")) return null;
  let kind = null;
  let by = 0;
  if (adj.length === 1) {
    const a = adj[0].is;
    if (SIGN[a]) {
      if (has("too")) return null;
      [kind, by] = SIGN[a];
      if (has("less")) by = -by;
    } else {
      [kind, by] = BASE[a];
      if (has("too")) by = -by;
      else if (has("less")) by = -by;
      else if (!has("more")) return null; // "make it dark": how dark?
    }
    if (has("up", "down")) return null;
  } else if (!adj.length) {
    const up = has("up") || (has("more") && !has("up", "down"));
    const down = has("down") || (has("less") && !has("up", "down"));
    if (up === down || has("too")) return null;
    by = up ? 1 : -1;
    if (has("text")) kind = "size";
    else if (has("bright")) kind = "light";
    else if (has("sound", "music")) kind = "sound";
    else if (has("screen") && !has("more", "less")) kind = "light";
    else if (!things.length && has("up", "down") && tokens.some((t) => t.is === "ref")) kind = "sound"; // "turn it up"
    else return null;
  } else return null;

  if (kind === "size") {
    if (things.length !== 1 || !has("text", "all")) return null;
    return set(has("text") ? "textSize" : "scale", by);
  }
  if (kind === "light") return things.every((k) => ["screen", "bright", "light"].includes(k)) ? set("brightness", by) : null;
  if (kind === "sound") return things.every((k) => ["sound", "music"].includes(k)) ? set("volume", by) : null;
  if (kind === "warmth") return things.every((k) => ["light", "screen", "night"].includes(k)) ? set("warmth", by) : null;
  return null;
}

function clock(tokens, has, only) {
  const nums = tokens.filter((t) => t.is === "num");
  const time = tokens.find((t) => t.is === "time");
  if (has("timer")) {
    if (!only("timer", "num", "hour", "minute", "second", "andhalf", "halfhour", "on")) return null;
    if (has("halfhour") && !nums.length) return { act: "timer", seconds: 1800 };
    // "one hour twenty minutes": each number with the unit after it.
    let seconds = 0;
    let waiting = null;
    for (const t of tokens) {
      if (t.is === "num") {
        if (waiting !== null) return null;
        waiting = t.value;
        if (t.unit === "min") seconds += t.value * 60;
        if (t.unit === "h") seconds += t.value * 3600;
        if (t.unit === "min" || t.unit === "h") waiting = null;
      } else if (["hour", "minute", "second"].includes(t.is)) {
        const one = { hour: 3600, minute: 60, second: 1 }[t.is];
        seconds += (waiting ?? (seconds ? 0 : 1)) * one;
        waiting = null;
        if (has("andhalf")) seconds += one / 2;
      }
    }
    if (waiting !== null || seconds < 5 || seconds > 86400) return null;
    return { act: "timer", seconds: Math.round(seconds) };
  }
  if (!only("alarm", "num", "time", "hour", "am", "pm", "clock", "on")) return null;
  let h = time ? time.h : nums[0]?.value;
  const m = time ? time.m : (nums[1]?.value ?? 0);
  if (h === undefined || nums.length > (time ? 0 : 2) || !Number.isInteger(h) || h > 24 || m > 59) return null;
  if (has("pm") && h < 12) h += 12;
  if (has("am") && h === 12) h = 0;
  return { act: "alarm", at: `${String(h % 24).padStart(2, "0")}:${String(m).padStart(2, "0")}` };
}

// ── words that carry a name ─────────────────────────────────────────────────
const NAMED = {
  play: {
    de: /^(?:spiel|spiele|leg)(?: mir| uns)?(?: bitte)?(?: auf)? (.+?)(?: (?:fur mich|bitte))*$/,
    fr: /^(?:joue|joue moi|passe|passe moi|mets|mets moi) (?:du |de la |des |de l )?(.+?)(?: (?:pour moi|s il te plait|stp))*$/,
    es: /^(?:pon|ponme|toca|reproduce) (.+?)(?: (?:para mi|por favor))*$/,
    pt: /^(?:toca|toque|poe|coloca) (.+?)(?: (?:para mim|pra mim|por favor))*$/,
  },
  open: {
    de: /^(?:offne|offnen|starte) (.+)$/,
    fr: /^(?:ouvre|lance|demarre) (.+)$/,
    es: /^(?:abre|inicia) (.+)$/,
    pt: /^(?:abre|abra|inicia) (.+)$/,
  },
};
const ARTICLES = { de: /^(?:der|die|das|den|ein|eine|einen|etwas|mir|was) /, fr: /^(?:le|la|les|l|un|une|du|de la|de l|des|quelque chose de|un peu de) /, es: /^(?:el|la|los|las|un|una|algo de|algo|musica|un poco de) /, pt: /^(?:o|a|os|as|um|uma|algo|musica|um pouco de) / };
const JUST_MUSIC = /^(?:musik|musique|musica)$/;

function named(text, lang, what) {
  const m = NAMED[what][lang]?.exec(text);
  if (!m) return null;
  let name = m[1];
  for (let i = 0; i < 2; i++) name = name.replace(ARTICLES[lang], "");
  return name.trim() || null;
}

const inside = (text, w) => ` ${text} `.includes(` ${w} `);

/** The World a clause names, when the rest of it is only "show me" and "put on". */
function worldNamed(text, lang, worlds) {
  for (const { value, words } of worlds) {
    for (const w of words) {
      if (!inside(text, w)) continue;
      const rest = ` ${text} `.replace(` ${w} `, " ").trim();
      const left = rest ? readWords(rest, lang) : [];
      if (left && left.every((t) => ["fill", "ref", "show", "world", "on"].includes(t.is))) return value;
    }
  }
  return null;
}

/**
 * What a clause asks for, if that is plain: one action, or null for a model.
 *   settings  the catalogue's, for the names of the Worlds
 *   moods     as moods.mjs has them
 *   knows     (name) => boolean: is there an app or a service of that name
 *   first     the person's language, tried before the others
 */
export function read(clause, { settings = [], moods = [], knows = () => false, first = "en" } = {}) {
  const raw0 = normalise(String(clause).replace(/[-–—]/g, " ").replace(/['’`]/g, (m, i, s) => (/\b(?:l|d|s|c|j|n|qu|m|t)$/i.test(s.slice(0, i)) ? " " : "")).replace(/(\d)[:h](\d\d)\b/g, "$1.$2"));
  if (!raw0 || raw0.length > 120) return null;
  const worlds = worldWords(settings);
  const ws = raw0.split(" ");
  const raw = ws.filter((w, i) => !(/^(?:and|und|et|y|e)$/.test(w) && isUnit(ws[i - 1]) && isNumber(ws[i + 1]))).join(" ");
  for (const lang of [first, ...LANGUAGES.filter((l) => l !== first)]) {
    if (!LEX[lang]) continue;
    for (const [act, by] of Object.entries(PHRASES)) if (by[lang].has(raw)) return act === "more" ? { act: "again", by: 1 } : act === "less" ? { act: "again", by: -1 } : { act };
    let text = raw;
    for (let i = 0; i < 2; i++) text = text.replace(HELLO[lang], "").replace(BYE[lang], "");
    if (!text) continue;
    for (const [act, by] of Object.entries(PHRASES)) if (by[lang].has(text)) return act === "more" ? { act: "again", by: 1 } : act === "less" ? { act: "again", by: -1 } : { act };
    const calm = TABLE[lang];
    // "Do not disturb" has a "not" in it and is no refusal.
    const quiet = [...calm.entries()].some(([w, is]) => (is === "quietly" || is === "mute" || is === "unmute" || is === "sun") && inside(text, w));
    if (ASKING[lang].test(text) || (!quiet && NOT[lang].test(text))) continue;

    const world = worldNamed(text, lang, worlds);
    if (world) return { act: "set", id: "world", to: world };
    const tokens = readWords(text, lang);
    const plain = tokens && meaning(tokens);
    if (plain) return plain;

    // Music and programs, by name.
    if (lang === "en") {
      const halt = haltWish(text);
      if (halt) return { act: "music", to: halt };
      const piece = makeWish(text);
      if (piece && piece.split(" ").length <= 4 && !/\b(program|app|website|site|script|file|list|table|picture|folder|page)\b/.test(piece)) return { act: "make", what: piece };
      const what = playWish(text);
      if (what !== null && what.split(" ").length <= 5) return { act: "play", what: /^(?:some )?music$/.test(what) ? "" : what };
    } else {
      const what = named(text, lang, "play");
      if (what && what.split(" ").length <= 4) return { act: "play", what: JUST_MUSIC.test(what) ? "" : what };
    }
    const name = lang === "en" ? openWish(text) : named(text, lang, "open");
    if (name && knows(name)) return { act: "open", name };
    const get = lang === "en" ? getWish(text) : null;
    if (get && knows(get)) return { act: "get", name: get };

  }
  return moodOf(raw, moods, first);
}

/** A mood by its name. Only after every language had its turn: a mood knows words of all of them. */
function moodOf(raw, moods, first) {
  for (const lang of [first, ...LANGUAGES.filter((l) => l !== first)]) {
    let text = raw;
    for (let i = 0; i < 2; i++) text = text.replace(HELLO[lang], "").replace(BYE[lang], "");
    if (!text || ASKING[lang].test(text) || NOT[lang].test(text)) continue;
    // Without the small words: "I need to focus" is "focus".
    const bare = text.split(" ").filter((w) => !["fill", "ref"].includes(TABLE[lang].get(w))).join(" ");
    const known = moodWords(moods);
    const [hit] = bare && bare.split(" ").every((w) => known.has(w)) ? matchMoods(moods, bare, { limit: 1 }) : [];
    if (hit && hit.score >= 0.95) return { act: "mood", id: hit.mood.id };
  }
  return null;
}

const wordsOf = new WeakMap();
/** Every word a mood can be called by. Ranking all moods takes long, and most sentences name none. */
function moodWords(moods) {
  if (!wordsOf.has(moods)) wordsOf.set(moods, new Set([...STOP, ...STOP_ALL, ...moods.flatMap((m) => [m.id.replace(/-/g, " "), m.label, ...(m.synonyms || []), ...Object.values(m.i18n || {}).flat()])].flatMap((w) => normalise(w).split(" "))));
  return wordsOf.get(moods);
}

const seen = new WeakMap();
function worldWords(settings) {
  if (seen.has(settings)) return seen.get(settings);
  const list = [];
  for (const o of settings.find((s) => s.id === "world")?.options || []) {
    const label = normalise(o.label);
    const words = new Set([label, label.replace(/^the /, ""), normalise(String(o.value))]);
    if (o.value === "auto") for (const w of ["todays world", "the world of today", "welt von heute", "monde du jour", "mundo de hoy", "mundo de hoje"]) words.add(w);
    if (o.value === "drawn") for (const w of ["only the sky", "just the sky", "nur der himmel", "seulement le ciel", "solo el cielo", "so o ceu"]) words.add(w);
    list.push({ value: o.value, words: [...words].filter((w) => w.length > 3 && w !== "auto").sort((a, b) => b.length - a.length) });
  }
  seen.set(settings, list);
  return list;
}

// ── a sentence that is still being said ─────────────────────────────────────
const JOIN = /\s*(?:[,;!?]+|\.(?!\d))\s*(?:(?:and|und|et|y|e)\s+)?|\s+(?:and then|and also|and|then|und dann|und|dann|et puis|et|puis|y luego|luego|y|e depois|depois|e)\s+/gi;
const NUMBER_WORD = new Set(Object.values(VALUE).flatMap((m) => [...m.keys()]).filter((w) => !w.includes(" ")));
const isNumber = (w) => Boolean(w) && (/^\d/.test(w) || NUMBER_WORD.has(normalise(w)));

const UNIT = new Set(LANGUAGES.flatMap((l) => [...TABLE[l].entries()].filter(([w, is]) => ["hour", "minute", "second"].includes(is) && !w.includes(" ")).map(([w]) => w)));
const isUnit = (w) => Boolean(w) && (UNIT.has(normalise(w)) || /^\d+(?:h|min|s)$/i.test(w));

/** "two hours | and ten minutes": does the time go on? undefined: not said far enough to know. */
function timeGoesOn(before, after) {
  if (!isUnit(before.trim().split(/\s+/).at(-1))) return false;
  const next = after.trim().split(/\s+/).filter(Boolean);
  let i = 0;
  while (i < next.length && isNumber(next[i]) && !isUnit(next[i])) i++;
  if (i === next.length) return undefined;
  return (i > 0 || isUnit(next[0])) && isUnit(next[i]);
}

/** A sentence as its clauses, each with where it ends: [{ text, from, to, closed }]. */
export function clauses(sentence) {
  const s = String(sentence);
  const out = [];
  let from = 0;
  for (const m of s.matchAll(JOIN)) {
    const before = s.slice(from, m.index);
    const after = s.slice(m.index + m[0].length);
    if (!before.trim()) {
      from = m.index + m[0].length;
      continue;
    }
    // "vinte e cinco", "an hour and a half": one number, not two wishes.
    if (/^\s+\S+\s+$/.test(m[0]) && isNumber(before.trim().split(/\s+/).at(-1)) && isNumber(after.split(/\s+/)[0])) continue;
    if (/^(?:a half|half|eine halbe|demie?|media|meia)\b/i.test(after)) continue;
    const on = timeGoesOn(before, after);
    if (on) continue;
    out.push({ text: before.trim(), from, to: m.index, closed: on === false });
    from = m.index + m[0].length;
  }
  const last = s.slice(from).trim();
  if (last) out.push({ text: last, from, to: s.length, closed: false });
  return out;
}

const NO = /^(?:no|nein|nee|non|nao|não)\s+/i;

/** "No warmer", as ears write "no, warmer": only right after something was done. */
function noAnd(text, ctx) {
  if (!NO.test(text)) return null;
  const action = read(text.replace(NO, ""), ctx);
  return action?.act === "set" ? [{ act: "no" }, action] : null;
}

/** Every word is known and it still can mean several things: "dark". */
function open(text, { first = "en" }) {
  const raw = normalise(text);
  return LANGUAGES.includes(first) && !ASKING[first].test(raw) && !NOT[first].test(raw) && Boolean(readWords(raw, first)?.some((t) => t.is !== "fill" && t.is !== "ref"));
}

/**
 * What to do now with the words so far. Plain clauses at the start are done
 * one by one; from the first that is not plain, the rest belongs together and
 * goes to a model when the sentence is over ("tell Anna to come and open the
 * window" opens no window). One exception, when the sentence is over: a clause
 * of known words that is only not exact enough ("dark, and bigger text") stops
 * nobody; it alone is left over, to be asked about.
 *   ended  nothing more is coming: a pause, or the person is done
 *   skip   how many clauses at the start were acted on already
 *   ctx.last  something was done a moment ago, so "no" has something to take back
 * Returns { acts: [{ clause, action }], rest: string, done: number }.
 */
export function unfold(sentence, ctx, { ended = false, skip = 0 } = {}) {
  const all = clauses(sentence);
  const acts = [];
  const left = [];
  let i = skip;
  for (; i < all.length; i++) {
    const { text, closed } = all[i];
    if (!closed && !ended) break;
    const action = read(text, ctx);
    const does = action ? [action] : ctx.last || acts.length || skip ? noAnd(text, ctx) : null;
    if (does) for (const a of does) acts.push({ clause: text, action: a });
    else if (ended && open(text, ctx) && all.slice(i + 1).every((c) => read(c.text, ctx) || open(c.text, ctx))) left.push(text);
    else break;
  }
  const rest = i < all.length ? String(sentence).slice(all[i].from).trim() : "";
  return { acts, done: i, rest: [...left, rest].filter(Boolean).join(", ") };
}

/** The new value when something is to be more or less, as the senses count it. */
export function moved(s, now, by, much) {
  const amount = much === "bit" ? 0.5 : much === "lot" ? 2.5 : 1;
  const n = Number(now);
  const cur = Number.isFinite(n) ? n : (s.min + s.max) / 2;
  let next;
  // Light is felt in proportions: from 20 % the same step is smaller than from 80 %.
  if (s.id === "brightness" || s.id === "externalBrightness") {
    next = by > 0 ? Math.max(cur + 4 * amount, cur * 1.35 ** amount) : Math.max(5, Math.min(cur - 3 * amount, cur / 1.35 ** amount));
    if (cur < 5 && by < 0) next = cur;
  } else {
    const one = { volume: 10, nightLightWarmth: 500, textSize: 1, scale: 0.1 }[s.id] ?? Math.max(s.step, (s.max - s.min) / 10);
    next = cur + by * one * amount;
    if (Math.abs(next - cur) < s.step) next = cur + by * s.step;
  }
  const onStep = Math.round((next - s.min) / s.step) * s.step + s.min;
  return Number(Math.min(s.max, Math.max(s.min, onStep)).toFixed(6));
}

/** An action in a few letters, as the table of sentences writes it. */
export function short(a) {
  if (!a) return "ask";
  const amount = a.much === "bit" ? " a bit" : a.much === "lot" ? " a lot" : "";
  const val = (v) => (v === true ? "on" : v === false ? "off" : v);
  switch (a.act) {
    case "set":
      return a.by ? `${a.id}${a.by > 0 ? "+" : "-"}${amount}` : `${a.id}=${val(a.to)}`;
    case "mood":
      return `mood=${a.id}`;
    case "mute":
      return a.to ? "mute" : "unmute";
    case "play":
    case "make":
      return `${a.act}=${a.what}`;
    case "music":
    case "window":
    case "session":
      return `${a.act}=${a.to}`;
    case "open":
    case "get":
      return `${a.act}=${normalise(a.name)}`;
    case "timer":
      return `timer=${a.seconds}`;
    case "alarm":
      return `alarm=${a.at}`;
    case "again":
      return a.by > 0 ? "more" : "less";
    default:
      return a.act;
  }
}
