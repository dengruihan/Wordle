require("dotenv").config();
const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const path = require("path");
const crypto = require("crypto");
const db = require("./db");
const { sendResetEmail } = require("./mailer");

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || "wordle-secret-key-change-in-production";

db.initDB();

const TOEFL_WORDS = [
  {en:'abandon',zh:'放弃'},{en:'abundant',zh:'丰富的'},{en:'accumulate',zh:'积累'},{en:'accurate',zh:'精确的'},{en:'acquire',zh:'获得'},
  {en:'adequate',zh:'足够的'},{en:'advocate',zh:'倡导'},{en:'ambiguous',zh:'模糊的'},{en:'analyze',zh:'分析'},{en:'annual',zh:'每年的'},
  {en:'apparent',zh:'明显的'},{en:'assess',zh:'评估'},{en:'assume',zh:'假设'},{en:'available',zh:'可用的'},{en:'benefit',zh:'好处'},
  {en:'capacity',zh:'能力'},{en:'challenge',zh:'挑战'},{en:'circumstance',zh:'环境'},{en:'clarify',zh:'澄清'},{en:'collapse',zh:'崩溃'},
  {en:'compensate',zh:'补偿'},{en:'complex',zh:'复杂的'},{en:'component',zh:'组成部分'},{en:'concentrate',zh:'集中'},{en:'concept',zh:'概念'},
  {en:'conclude',zh:'得出结论'},{en:'concrete',zh:'具体的'},{en:'conduct',zh:'进行'},{en:'confirm',zh:'确认'},{en:'conflict',zh:'冲突'},
  {en:'consequence',zh:'后果'},{en:'considerable',zh:'相当大的'},{en:'constant',zh:'不变的'},{en:'consume',zh:'消耗'},{en:'contemporary',zh:'当代的'},
  {en:'contradict',zh:'矛盾'},{en:'contribute',zh:'贡献'},{en:'conventional',zh:'传统的'},{en:'convince',zh:'使确信'},{en:'coordinate',zh:'协调'},
  {en:'crucial',zh:'关键的'},{en:'decade',zh:'十年'},{en:'decline',zh:'下降'},{en:'demonstrate',zh:'展示'},{en:'derive',zh:'源于'},
  {en:'diminish',zh:'减少'},{en:'distinct',zh:'不同的'},{en:'distinguish',zh:'区分'},{en:'diverse',zh:'多样的'},{en:'domestic',zh:'国内的'},
  {en:'dominant',zh:'主导的'},{en:'dynamic',zh:'动态的'},{en:'efficient',zh:'高效的'},{en:'eliminate',zh:'消除'},{en:'emerge',zh:'出现'},
  {en:'emphasis',zh:'强调'},{en:'enable',zh:'使能够'},{en:'enormous',zh:'巨大的'},{en:'establish',zh:'建立'},{en:'evaluate',zh:'评估'},
  {en:'evident',zh:'明显的'},{en:'evolve',zh:'进化'},{en:'expand',zh:'扩展'},{en:'explicit',zh:'明确的'},{en:'feasible',zh:'可行的'},
  {en:'flexible',zh:'灵活的'},{en:'fluctuate',zh:'波动'},{en:'focus',zh:'集中'},{en:'function',zh:'功能'},{en:'fundamental',zh:'基本的'},
  {en:'generate',zh:'产生'},{en:'genuine',zh:'真正的'},{en:'global',zh:'全球的'},{en:'guarantee',zh:'保证'},{en:'harmony',zh:'和谐'},
  {en:'highlight',zh:'强调'},{en:'hypothesis',zh:'假设'},{en:'identify',zh:'识别'},{en:'illustrate',zh:'说明'},{en:'impact',zh:'影响'},
  {en:'implement',zh:'实施'},{en:'imply',zh:'暗示'},{en:'inevitable',zh:'不可避免的'},{en:'influence',zh:'影响'},{en:'initial',zh:'最初的'},
  {en:'integrate',zh:'整合'},{en:'interpret',zh:'解释'},{en:'investigate',zh:'调查'},{en:'involve',zh:'涉及'},{en:'isolate',zh:'隔离'},
  {en:'justify',zh:'证明'},{en:'launch',zh:'发射'},{en:'logical',zh:'逻辑的'},{en:'maintain',zh:'维持'},{en:'massive',zh:'大量的'},
  {en:'mature',zh:'成熟的'},{en:'method',zh:'方法'},{en:'migrate',zh:'迁徙'},{en:'modify',zh:'修改'},{en:'negotiate',zh:'谈判'},
  {en:'nevertheless',zh:'然而'},{en:'objective',zh:'目标'},{en:'obtain',zh:'获得'},{en:'obvious',zh:'明显的'},{en:'occupy',zh:'占据'},
  {en:'option',zh:'选项'},{en:'outcome',zh:'结果'},{en:'participate',zh:'参与'},{en:'perceive',zh:'感知'},{en:'persist',zh:'坚持'},
  {en:'perspective',zh:'观点'},{en:'phenomenon',zh:'现象'},{en:'potential',zh:'潜力'},{en:'precise',zh:'精确的'},{en:'predict',zh:'预测'},
  {en:'preserve',zh:'保存'},{en:'previous',zh:'之前的'},{en:'principle',zh:'原则'},{en:'priority',zh:'优先'},{en:'procedure',zh:'程序'},
  {en:'promote',zh:'促进'},{en:'qualified',zh:'合格的'},{en:'random',zh:'随机的'},{en:'range',zh:'范围'},{en:'rational',zh:'理性的'},
  {en:'recover',zh:'恢复'},{en:'reduce',zh:'减少'},{en:'reflect',zh:'反映'},{en:'regulate',zh:'监管'},{en:'reject',zh:'拒绝'},
  {en:'relevant',zh:'相关的'},{en:'reluctant',zh:'不情愿的'},{en:'rely',zh:'依赖'},{en:'represent',zh:'代表'},{en:'resolve',zh:'解决'},
  {en:'resource',zh:'资源'},{en:'restore',zh:'恢复'},{en:'restrict',zh:'限制'},{en:'reveal',zh:'揭示'},{en:'revenue',zh:'收入'},
  {en:'revise',zh:'修订'},{en:'schedule',zh:'日程'},{en:'secure',zh:'安全的'},{en:'significant',zh:'重要的'},{en:'similar',zh:'相似的'},
  {en:'sophisticated',zh:'复杂的'},{en:'source',zh:'来源'},{en:'specific',zh:'具体的'},{en:'stable',zh:'稳定的'},{en:'strategy',zh:'策略'},
  {en:'structure',zh:'结构'},{en:'subsequent',zh:'随后的'},{en:'substantial',zh:'大量的'},{en:'sufficient',zh:'足够的'},{en:'summarize',zh:'总结'},
  {en:'temporary',zh:'暂时的'},{en:'tend',zh:'倾向'},{en:'therefore',zh:'因此'},{en:'thorough',zh:'彻底的'},{en:'transfer',zh:'转移'},
  {en:'transform',zh:'转变'},{en:'transition',zh:'过渡'},{en:'trigger',zh:'触发'},{en:'ultimate',zh:'最终的'},{en:'undergo',zh:'经历'},
  {en:'unique',zh:'独特的'},{en:'universal',zh:'普遍的'},{en:'valid',zh:'有效的'},{en:'vary',zh:'变化'},{en:'vast',zh:'广阔的'},
  {en:'virtual',zh:'虚拟的'},{en:'visible',zh:'可见的'},{en:'vital',zh:'至关重要的'},{en:'vulnerable',zh:'脆弱的'},{en:'widespread',zh:'广泛的'},
  {en:'withstand',zh:'承受'},{en:'yield',zh:'产出'}
];

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '..')));

// ─── Word List (server-side only) ─────────────────────────────────────────────

const ANSWERS = [
  "about", "abuse", "adapt", "admit", "adopt", "adult", "agent", "agree",
  "alert", "align", "alive", "allow", "alone", "alter", "amend", "ample",
  "angel", "anger", "apart", "apple", "apply", "arena", "argue", "arise",
  "aside", "asset", "avoid", "award", "aware", "badly", "basic", "beach",
  "begin", "being", "below", "bench", "birth", "blade", "blame", "blank",
  "blast", "blend", "bless", "blind", "block", "bloom", "board", "boost",
  "bound", "brain", "brand", "brave", "bread", "break", "breed", "brick",
  "brief", "broad", "brush", "buddy", "build", "burst", "cable", "carry",
  "catch", "cause", "cease", "chain", "chair", "chalk", "charm", "chart",
  "chase", "cheap", "check", "cheek", "cheer", "chess", "chest", "chief",
  "child", "chill", "chunk", "civil", "claim", "clash", "class", "clean",
  "clear", "clerk", "cliff", "climb", "cling", "clock", "clone", "close",
  "cloth", "cloud", "coach", "coast", "count", "court", "cover", "crack",
  "craft", "crane", "crash", "cream", "crime", "crisp", "cross", "crowd",
  "crown", "crush", "curve", "cycle", "daily", "dance", "death", "decay",
  "delay", "dense", "depth", "devil", "diary", "dirty", "doubt", "dough",
  "draft", "drain", "drama", "drawn", "dream", "dress", "drift", "drill",
  "drink", "drive", "drove", "dying", "eager", "eagle", "early", "earth",
  "eight", "elder", "elect", "elite", "empty", "enemy", "enjoy", "enter",
  "entry", "equal", "error", "event", "every", "exact", "exist", "extra",
  "faint", "faith", "false", "fancy", "fatal", "fault", "feast", "fence",
  "fetch", "fever", "fiber", "field", "fight", "final", "first", "flame",
  "flash", "fleet", "flesh", "float", "flock", "flood", "floor", "flour",
  "fluid", "flush", "focus", "force", "forge", "forth", "forum", "found",
  "frame", "frank", "fraud", "fresh", "front", "frost", "fruit", "fully",
  "ghost", "giant", "given", "glass", "globe", "gloom", "glory", "glove",
  "grace", "grade", "grain", "grand", "grant", "graph", "grasp", "grass",
  "grave", "great", "greed", "green", "greet", "grief", "grill", "grind",
  "gross", "group", "grove", "grown", "guard", "guess", "guest", "guide",
  "guilt", "happy", "harsh", "hatch", "haunt", "heart", "heavy", "hedge",
  "hinge", "hobby", "honey", "honor", "horse", "hotel", "hound", "house",
  "hovel", "human", "humor", "hurry", "ideal", "image", "imply", "index",
  "inner", "input", "irony", "issue", "ivory", "jewel", "joint", "judge",
  "juice", "karma", "knack", "kneel", "knife", "knock", "known", "label",
  "labor", "lance", "large", "laser", "later", "laugh", "layer", "learn",
  "lease", "leave", "legal", "lemon", "level", "lever", "light", "limit",
  "linen", "liver", "local", "lodge", "logic", "loose", "lover", "lower",
  "loyal", "lucky", "lunar", "lunch", "lungs", "magic", "major", "manor",
  "march", "marry", "marsh", "mason", "match", "maybe", "mayor", "media",
  "mercy", "merge", "merit", "metal", "meter", "might", "miner", "minor",
  "minus", "model", "moist", "money", "month", "moral", "motor", "mount",
  "mouse", "mouth", "movie", "muddy", "mural", "music", "nerve", "never",
  "newly", "niche", "night", "noble", "noise", "north", "noted", "novel",
  "nurse", "occur", "ocean", "offer", "often", "olive", "onset", "opera",
  "orbit", "order", "other", "outer", "overt", "oxide", "ozone", "panel",
  "panic", "paper", "party", "paste", "patch", "pause", "peace", "pearl",
  "phase", "phone", "photo", "piano", "piece", "pilot", "pinch", "pitch",
  "pixel", "pizza", "place", "plain", "plane", "plant", "plate", "plaza",
  "plead", "pluck", "plumb", "point", "polar", "porch", "pouch", "pound",
  "power", "press", "price", "pride", "prime", "print", "prior", "prism",
  "prize", "probe", "prone", "proof", "prose", "proud", "prove", "proxy",
  "psalm", "pulse", "punch", "pupil", "purse", "quest", "queue", "quick",
  "quiet", "quilt", "quote", "radar", "raise", "rally", "ranch", "range",
  "rapid", "ratio", "reach", "react", "realm", "rebel", "reign", "relax",
  "relay", "reply", "rider", "ridge", "rifle", "right", "rigid", "rival",
  "river", "roast", "robot", "rocky", "rogue", "roman", "rough", "round",
  "route", "royal", "rural", "saint", "salad", "sauce", "scale", "scare",
  "scene", "scent", "scope", "score", "scout", "screw", "seize", "sense",
  "serve", "setup", "seven", "shade", "shaft", "shake", "shall", "shame",
  "shape", "share", "shark", "sharp", "sheer", "sheet", "shelf", "shell",
  "shift", "shine", "shirt", "shock", "shoot", "shore", "short", "shout",
  "sight", "since", "sixth", "sixty", "skill", "skull", "slash", "slate",
  "slave", "sleep", "slice", "slide", "slope", "small", "smart", "smell",
  "smile", "smoke", "snack", "snake", "solid", "solve", "sorry", "sound",
  "south", "space", "spare", "spark", "speak", "speed", "spell", "spend",
  "spice", "spill", "spine", "split", "spoke", "spoon", "sport", "spray",
  "squad", "stack", "staff", "stage", "stain", "stair", "stake", "stale",
  "stalk", "stall", "stamp", "stand", "stare", "start", "state", "steak",
  "steal", "steam", "steel", "steep", "steer", "stern", "stick", "stiff",
  "still", "stock", "stone", "stood", "store", "storm", "story", "stout",
  "stove", "strap", "straw", "strip", "stuck", "study", "stuff", "stump",
  "style", "sugar", "suite", "super", "surge", "swamp", "swear", "sweat",
  "sweep", "sweet", "swept", "swift", "swing", "sword", "swore", "sworn",
  "syrup", "table", "taste", "teach", "teeth", "tempo", "tenth", "their",
  "theme", "there", "these", "thick", "thief", "thing", "think", "third",
  "those", "three", "threw", "throw", "thumb", "tidal", "tiger", "tight",
  "timer", "tired", "title", "toast", "today", "token", "tonic", "tooth",
  "topic", "total", "touch", "tough", "towel", "tower", "toxic", "trace",
  "track", "trade", "trail", "train", "trait", "trash", "treat", "trend",
  "trial", "tribe", "trick", "tried", "troop", "truck", "truly", "trunk",
  "trust", "truth", "tumor", "twist", "ultra", "uncle", "under", "union",
  "unite", "unity", "until", "upper", "upset", "urban", "usage", "usual",
  "utter", "valid", "value", "valve", "vapor", "vault", "venue", "verse",
  "video", "vigor", "vinyl", "viral", "virus", "visit", "vista", "vital",
  "vivid", "vocal", "voice", "voter", "wagon", "waist", "waste", "watch",
  "water", "weave", "weigh", "weird", "whale", "wheat", "wheel", "where",
  "which", "while", "white", "whole", "whose", "width", "witch", "woman",
  "world", "worry", "worse", "worst", "worth", "would", "wound", "wreck",
  "wrist", "write", "wrote", "yacht", "yield", "young", "youth"
];

const VALID_WORDS = new Set(ANSWERS.concat([
  "aback","abase","abate","abbey","abbot","abhor","abide","abled","abode",
  "abort","acorn","acrid","actor","acute","adder","adept","adieu","adman",
  "admin","adore","adorn","affix","afire","afoot","afore","afoul","after",
  "agape","agate","agile","aging","aglow","agony","agora","ahead","aided",
  "aimed","aisle","alarm","album","algae","alias","alibi","alien","alike",
  "allah","alley","allot","alloy","aloft","aloof","alpha","altar","amber",
  "amiss","among","amply","amuse","anime","ankle","annex","annoy","annul",
  "anode","antic","anvil","aorta","apace","aphid","aping","apnea","april",
  "apron","aptly","arbor","ardor","areal","argon","armor","aroma","arose",
  "array","arrow","arson","ascot","ashen","askew","aspic","assay","aster",
  "astir","atlas","atoll","atone","attic","audio","audit","augur","aunty",
  "aural","auric","avail","avast","avert","avian","await","awake","awful",
  "awoke","axial","axiom","azure","babel","bacon","badge","bagel","baggy",
  "baker","balmy","banal","banjo","barge","baron","basal","baste","bathe",
  "baton","batty","bawdy","bayou","beady","beard","beast","beech","beefy",
  "beget","belle","belly","berry","berth","beset","biddy","biked","biker",
  "bilge","binge","bingo","birch","bison","bitty","blare","blaze","bleak",
  "bleat","blimp","blitz","bloat","bloke","blond","blown","bluer","bluff",
  "blurt","boast","bobby","bogey","boggy","boney","bonus","booby","boozy",
  "borax","bosom","bossy","botch","bough","boule","bowed","boxer","brace",
  "bract","braid","brake","brash","brass","bravo","brawl","brawn","braze",
  "briar","bride","brine","bring","brink","brisk","broil","brood","brook",
  "broom","bruin","brunt","budge","bulls","bully","bunny","buoys","burly",
  "burnt","bushy","butch","butte","buxom","buyer","bylaw","cabal","cabin",
  "cacao","cache","cacti","caddy","cadet","cadre","caged","cairn","camel",
  "cameo","canal","canny","canoe","canon","caput","carat","cargo","carol",
  "carve","caste","cater","catty","caulk","cavil","cedar","cello","chafe",
  "chaff","chant","chape","chard","chary","chasm","chide","chime","chimp",
  "china","chirp","choir","choke","chord","chore","chump","churn","chute",
  "cider","cigar","cinch","circa","cited","clack","clamp","clang","clank",
  "clasp","cleat","cleft","clink","cloak","clout","clove","clown","cluck",
  "clued","clump","clung","cobra","cocoa","coded","colic","colon","comet",
  "comfy","comic","conch","condo","conic","coped","copse","coral","corer",
  "corky","corny","couch","cough","covey","cower","coyly","crabs","cramp",
  "crank","crape","crave","crawl","craze","creak","credo","creel","creep",
  "creme","crepe","crept","cress","crest","crick","cried","crier","crimp",
  "croak","crock","crone","crony","crook","cruel","crumb","crump","cruse",
  "cubby","cubic","cumin","cupid","curio","curly","curry","curse","cynic",
  "daddy","daisy","dally","datum","daunt","dealt","debar","debit","debug",
  "debut","decal","decoy","decry","defer","deign","deism","deity","delta",
  "delve","demon","demur","denim","depot","deter","detox","deuce","dhoti",
  "digit","dilly","dimer","dingo","dinky","dirge","disco","ditch","ditto",
  "ditty","diver","dizzy","dodge","doggy","dogma","doing","dolly","donor",
  "donut","dopey","douse","dowdy","dowel","downy","dowry","doyen","drake",
  "drape","dread","dried","drier","droid","droll","drone","drool","droop",
  "dross","drove","drown","drunk","dryer","dryly","duchy","dully","dummy",
  "dumpy","dunce","dusky","dusty","dutch","duvet","dwarf","dwell","dwelt",
  "ebony","edict","edify","eerie","egret","eject","eking","elate","elbow",
  "elfin","elide","elope","elude","email","embed","ember","emcee","emote",
  "enact","endow","enema","ennui","enrol","ensue","envoy","epoch","epoxy",
  "erase","erect","erode","erupt","essay","ester","ether","ethic","ethos",
  "etude","evade","evict","evoke","exalt","excel","exert","exile","expat",
  "expel","extol","exult","eying","fable","facet","facto","faker","fanny",
  "farce","fatty","fauna","favor","feign","fella","felon","femme","femur",
  "feral","ferry","fetal","fetid","fetus","ficus","fiend","fiery","fifth",
  "fifty","filch","filet","filly","filmy","filth","finch","fiord","firth",
  "fishy","fizzy","flack","flail","flair","flake","flaky","flank","flare",
  "fleck","flick","flier","fling","flint","flirt","flora","floss","flout",
  "fluke","flume","flung","flunk","fluor","flute","flyer","foamy","focal",
  "fogey","foggy","foist","foray","forte","forty","fossa","foyer","frack",
  "frail","frill","fresh","friar","frisk","frizz","frock","frond","froth",
  "froze","fugue","furry","fussy","fusty","futon","fuzzy","gable","gaffe",
  "gaily","gamer","gamma","gamut","gassy","gaudy","gauge","gaunt","gauze",
  "gavel","gawky","gayer","gayly","gazer","gecko","geeky","genie","genoa",
  "genre","getup","ghoul","giddy","gipsy","girly","girth","giver","glade",
  "gland","glare","gleam","glean","glide","glint","gloat","gloss","glyph",
  "gnash","gnome","godly","going","golem","golly","goner","gonna","gonzo",
  "goody","goofy","gooey","goose","gorge","gouge","gourd","gouty","gover",
  "grape","grate","gravy","graze","grebe","green","greet","grill","grime",
  "grimy","grind","gripe","grist","groin","groom","grope","gross","group",
  "grout","grove","growl","gruel","gruff","grunt","guava","guess","guest",
  "guide","guild","guile","guilt","gully","gumbo","gummy","guppy","gusto",
  "gusty","gypsy","habit","haiku","hairy","halve","handy","hardy","harem",
  "harpy","harry","haste","hasty","hatch","haven","havoc","haydn","hazel",
  "heady","heard","hefty","heist","helix","hello","helot","hence","heron",
  "hertz","hilly","hippo","hippy","hitch","hoard","hobby","hogan","hoist",
  "hokey","holly","homer","honey","horde","horny","horsy","hotly","hound",
  "hover","howdy","humid","humor","humph","humus","hunch","husky","hussy",
  "hutch","hydro","hyena","hying","hyper","icily","icing","idiom","idler",
  "igloo","imbue","impel","inane","inapt","index","inept","inert","infer",
  "infix","ingot","inked","inlet","inner","inter","intro","ionic","irate",
  "islet","issue","itchy","jaded","jaunt","jawed","jazzy","jelly","jerky",
  "jetty","jiffy","jihad","joker","jolly","joule","joust","jowly","judgy",
  "juicy","jumbo","jumpy","junta","juror","kayak","kazoo","kebab","kempt",
  "khaki","kinky","kiosk","kitty","knave","knell","knoll","known","koala",
  "kooky","krill","kudzu","labia","laden","ladle","lager","laird","lanky",
  "lapel","lapse","larva","lasso","latch","lathe","latte","laure","laved",
  "lawny","leach","leafy","leaky","leant","leapt","ledge","leech","leery",
  "lefty","lemma","leper","libel","liege","liken","lilac","limbo","lipid",
  "lithe","liven","llama","loamy","loath","lobby","locus","loess","lofty",
  "login","loony","loopy","lorry","loser","louse","lousy","lover","lowly",
  "lucid","lumen","lumpy","lunge","lupus","lurch","lurid","lusty","lying",
  "lymph","lynch","lyric","macaw","macho","madam","madly","magma","maize",
  "major","mambo","mamma","mange","mango","mangy","mania","manic","manly",
  "manna","maple","marge","marsh","mason","masse","mauve","maxim","maybe",
  "mealy","meaty","medal","melon","merry","meson","messy","metal","metic",
  "midge","midst","miffy","might","milky","mimic","mince","miner","minor",
  "minty","mirth","miser","missy","moans","mocha","modal","modem","mogul",
  "moist","molar","moldy","mommy","monad","money","month","moody","moose",
  "moron","mossy","motel","motif","motor","motto","mound","mourn","mover",
  "mower","mucus","muggy","mulch","mummy","mumps","munch","murky","mushy",
  "musky","musty","myrrh","nadir","nanny","nasal","nasty","natal","naval",
  "navel","needy","neigh","nerdy","nerve","nevus","newly","nicer","niche",
  "niece","nifty","ninja","ninny","ninth","noble","nobly","noise","noisy",
  "nooks","north","nosey","noted","novel","nudge","nurse","nutty","nymph",
  "oaken","oakum","oasis","obeah","obese","ocean","ocker","octal","octet",
  "odder","oddly","offal","offer","often","olden","oldie","olive","ombre",
  "omega","onion","onset","oomph","opium","optic","orach","orbit","order",
  "organ","oscar","other","otter","ought","ounce","outdo","outer","outgo",
  "ovary","ovate","overt","ovine","ovoid","owing","owner","oxide","ozone",
  "paddy","pagan","paint","paler","palsy","paned","panel","pansy","papal",
  "parer","parka","parry","parse","party","pasta","paste","patio","patsy",
  "patty","pause","payee","payer","peace","peach","pecan","pedal","penal",
  "penny","perch","peril","perky","pesto","petal","petty","phone","phony",
  "photo","piano","picky","piece","piety","piggy","piked","piker","pilaf",
  "pilot","pinch","piney","pinky","pinto","pious","pithy","pixel","pixie",
  "pizza","plaid","plain","plait","plank","plant","plate","plaza","plead",
  "pleat","plier","plume","plump","plunk","plush","poesy","point","poise",
  "poker","pokey","polar","polka","pooch","poppy","porch","poser","posit",
  "posse","pouch","poult","pound","prank","prawn","press","prick","pride",
  "primo","print","prior","privy","probe","prone","proof","prose","prove",
  "prowl","prude","prune","psalm","pubic","pudgy","puffy","pulpy","pulse",
  "punch","punky","pupal","pupil","puree","purer","purge","purse","pushy",
  "putty","pygmy","quack","quail","quake","qualm","quark","quart","quash",
  "quasi","queen","queer","quell","query","quest","queue","quick","quiet",
  "quilt","quirk","quirt","quota","quote","quoth","rabbi","rabid","racer",
  "radar","radii","radio","rainy","rajah","rally","ramen","ranch","randy",
  "range","rarer","raspy","ratio","ratty","raven","rayon","razor","reach",
  "react","ready","reams","rearm","rebar","recap","recut","reddy","refer",
  "refit","regal","reich","reign","relax","relay","relic","remit","renal",
  "renew","repay","repel","reply","rerun","reset","resin","retro","retry",
  "reuse","revel","revue","rhino","rhyme","rider","ridge","rifle","right",
  "rigid","rigor","rinse","ripen","riper","risen","riser","risky","rival",
  "river","rivet","roach","robin","robot","rodeo","roger","rogue","roomy",
  "roost","rotor","rouge","round","rouse","route","rover","rowan","rowdy",
  "rower","royal","rubby","ruddy","ruder","rugby","ruler","rumba","rumor",
  "rupee","rural","rusty","sadly","safer","salad","sally","salon","salsa",
  "salty","salve","samba","sandy","saner","sappy","sassy","satin","sauce",
  "saucy","sauna","saute","savor","savvy","scald","scale","scalp","scamp",
  "scant","scare","scarf","scary","scene","scent","scion","scoff","scold",
  "scone","scoop","scope","score","scorn","scout","scowl","scrap","scree",
  "screw","scrub","scrum","scuff","seamy","sedan","seedy","segue","seize",
  "semen","sense","sepia","serum","serve","setup","seven","sever","sewer",
  "shack","shade","shady","shaft","shake","shaky","shale","shall","shame",
  "shank","shape","share","shark","sharp","shave","shawl","shear","sheen",
  "sheep","sheer","sheet","sheik","shelf","shell","shied","shift","shine",
  "shiny","shire","shirk","shirt","shoal","shock","shone","shook","shoot",
  "shore","shorn","short","shout","shove","shown","showy","shred","shrew",
  "shrub","shrug","shuck","shunt","shush","shyer","sicko","siege","sieve",
  "sight","sigma","silky","silly","sinew","singe","siree","siren","sissy",
  "sitar","skate","skeet","skein","skier","skiff","skimp","skirt","skulk",
  "skull","skunk","slang","slant","slate","slave","sleek","sleep","sleet",
  "slept","slice","slick","slide","slime","sling","slink","sloop","sloth",
  "slump","slung","slunk","slurp","slyly","smack","small","smart","smash",
  "smear","smelt","smile","smirk","smite","smith","smock","smoke","smoky",
  "smote","snack","snail","snake","snaky","snare","snark","snarl","sneak",
  "sneer","snide","sniff","snipe","snook","snoop","snore","snort","snout",
  "snowy","snuck","snuff","soapy","sober","soggy","solar","solid","solve",
  "sonar","sonic","sooth","sooty","sorry","sound","south","sower","space",
  "spade","spank","spare","spasm","spawn","speak","spear","speck","speed",
  "spell","spelt","spend","spent","sperm","spice","spicy","spied","spiel",
  "spike","spill","spilt","spine","spiny","spire","spite","splat","split",
  "spoil","spoke","spoof","spook","spool","spoon","spore","sport","spout",
  "spray","spree","sprig","spume","spunk","spurn","spurt","squab","squad",
  "squat","squaw","squib","stack","staff","stage","staid","stain","stair",
  "stake","stale","stalk","stall","stamp","stand","stank","stare","start",
  "state","stave","stead","steak","steal","steam","steed","steel","steep",
  "steer","stein","stern","stick","stiff","still","stilt","sting","stink",
  "stint","stock","stoic","stoke","stole","stomp","stone","stony","stood",
  "stool","stoop","store","stork","storm","stout","stove","strap","straw",
  "stray","strip","strop","strum","strut","stuck","study","stuff","stump",
  "stung","stunk","stunt","style","suave","sugar","suing","suite","sulky",
  "sully","sumac","sunny","super","surge","surly","sushi","swain","swami",
  "swamp","swarm","swash","swath","swear","sweat","sweep","sweet","swell",
  "swept","swift","swill","swine","swing","swirl","swish","swoon","swoop",
  "sword","swore","sworn","swung","sylph","synod","syrup","tabby","table",
  "taboo","tacit","tacky","taffy","taint","taken","talky","tally","talon",
  "tamer","tango","tangy","tansy","tapir","tardy","tarot","taste","tasty",
  "tatty","taunt","tawny","teach","teary","tease","teddy","teeth","tempo",
  "tenet","tenor","tense","tenth","tepee","tepid","terra","terse","testy",
  "thank","theft","their","theme","there","these","theta","thick","thief",
  "thigh","thine","thing","think","third","thong","thorn","those","three",
  "threw","throb","throw","thrum","thumb","thump","thyme","tiara","tidal",
  "tiger","tight","tilde","timer","timid","tipsy","tired","titan","tithe",
  "title","toast","today","toddy","token","tonal","tonga","tonic","tooth",
  "topaz","topic","torch","torso","torus","total","totem","touch","tough",
  "towel","tower","toxic","toxin","trace","track","tract","trade","trail",
  "train","trait","tramp","trawl","tread","treat","trend","trial","tribe",
  "trice","trick","tried","trike","trill","tripe","trite","troll","tromp",
  "troop","trope","trout","trove","truce","truck","truer","truly","trump",
  "trunk","truss","trust","truth","tryst","tubal","tuber","tulip","tulle",
  "tumid","tummy","tumor","tuner","tunga","tunic","tunny","turbo","tutor",
  "twain","tweak","tweed","tweet","twice","twill","twine","twirl","twist",
  "twixt","tying","udder","ulcer","ultra","umber","umbra","uncle","uncut",
  "under","undid","unfed","unfit","unify","union","unite","unity","unlit",
  "unman","unpin","unsay","untie","until","unwed","upend","upper","upset",
  "urban","urine","usage","usher","usual","usurp","utile","utter","vague",
  "valet","valid","valor","value","valve","vapid","vapor","vault","vaunt",
  "vegan","venom","venue","verge","verse","verso","verve","vicar","video",
  "vigil","vigor","villa","vinyl","viola","viper","viral","vireo","virus",
  "visit","visor","vista","vital","vivid","vocal","vodka","vogue","voice",
  "voila","vomit","voter","vouch","vowel","vying","wacky","waded","wafer",
  "wager","wages","wagon","waist","waive","wally","waltz","wanna","washy",
  "waste","watch","water","watty","waugh","waved","waver","waxen","weald",
  "weary","weave","wedge","weedy","weeny","weepy","weigh","weird","welsh",
  "wench","whack","whale","wharf","wheat","wheel","whelp","where","which",
  "whiff","while","whine","whiny","whirl","whisk","whist","white","whizz",
  "whole","whoop","whore","whorl","whose","widen","wider","widow","width",
  "wield","wight","wince","winch","windy","winos","wiped","wiper","wired",
  "wiser","wishy","wispy","witch","witty","wives","woken","woman","women",
  "wonky","woods","woody","wooer","wooly","woozy","wordy","world","worry",
  "worse","worst","worth","would","wound","woven","wrack","wrath","wreak",
  "wrest","wring","wrist","write","wrote","wrung","wryly","yacht","yearn",
  "yodel","young","youth","zebra","zesty","zippy","zonal","zoned"
]));

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getToday() {
  return new Date().toISOString().slice(0, 10);
}

function hashCode(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash + char) | 0;
  }
  return hash < 0 ? -hash : hash;
}

function getDailyWord() {
  const date = getToday();
  return ANSWERS[hashCode(date) % ANSWERS.length];
}

function selectDailyWord(userId) {
  const today = getToday();

  const cached = db.getDailyWordForUser(userId, today);
  if (cached) return cached;

  const seedBase = hashCode(userId + ":" + today);
  const reviewCandidates = db.getReviewCandidates(userId, ANSWERS, 5);
  const newCandidates = db.getNewWordCandidates(userId, ANSWERS);
  const canPickNew = seedBase % 2 === 0;

  let word;
  if (!reviewCandidates) {
    if (newCandidates.length === 0) word = getDailyWord();
    else word = newCandidates[hashCode(userId + today + "n") % newCandidates.length];
  } else if (canPickNew && newCandidates.length > 0) {
    word = newCandidates[hashCode(userId + today + "n") % newCandidates.length];
  } else {
    word = reviewCandidates[hashCode(userId + today + "r") % reviewCandidates.length];
  }

  db.setDailyWordForUser(userId, today, word);
  return word;
}

function evaluateGuess(guess, solution) {
  const result = Array(5).fill("absent");
  const solArr = solution.split("");
  const guessArr = guess.split("");
  const used = Array(5).fill(false);

  for (let i = 0; i < 5; i++) {
    if (guessArr[i] === solArr[i]) {
      result[i] = "correct";
      used[i] = true;
    }
  }
  for (let i = 0; i < 5; i++) {
    if (result[i] === "correct") continue;
    for (let j = 0; j < 5; j++) {
      if (!used[j] && guessArr[i] === solArr[j]) {
        result[i] = "present";
        used[j] = true;
        break;
      }
    }
  }
  return result;
}

// ─── Auth Middleware ──────────────────────────────────────────────────────────

function authMiddleware(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ error: "No token provided" });
  }
  try {
    const token = header.split(" ")[1];
    const decoded = jwt.verify(token, JWT_SECRET);
    req.userId = decoded.id;
    req.username = decoded.username;
    next();
  } catch {
    return res.status(401).json({ error: "Invalid token" });
  }
}

function optionalAuth(req, res, next) {
  const header = req.headers.authorization;
  if (header && header.startsWith("Bearer ")) {
    try {
      const token = header.split(" ")[1];
      const decoded = jwt.verify(token, JWT_SECRET);
      req.userId = decoded.id;
      req.username = decoded.username;
    } catch { /* ignore */ }
  }
  next();
}

// ─── API Routes ───────────────────────────────────────────────────────────────

// Get today's info (with personalized word for authenticated users)
app.get("/api/today", optionalAuth, (req, res) => {
  const today = getToday();
  const word = req.userId ? selectDailyWord(req.userId) : getDailyWord();
  res.json({ date: today, word });
});

// Submit a guess
app.post("/api/guess", optionalAuth, (req, res) => {
  const { guess } = req.body;
  if (!guess || typeof guess !== "string" || guess.length !== 5) {
    return res.status(400).json({ error: "Invalid guess format" });
  }

  const lower = guess.toLowerCase();
  if (!VALID_WORDS.has(lower)) {
    return res.json({ valid: false, evaluation: null });
  }

  const solution = req.userId ? selectDailyWord(req.userId) : getDailyWord();
  const evaluation = evaluateGuess(lower, solution);
  const won = lower === solution;

  return res.json({
    valid: true,
    evaluation,
    won,
    solution: won ? solution : undefined
  });
});

// Get solution (only for completed games)
app.post("/api/solution", optionalAuth, (req, res) => {
  const { date } = req.body;
  if (date !== getToday()) {
    return res.status(400).json({ error: "Can only get solution for today" });
  }
  const solution = req.userId ? selectDailyWord(req.userId) : getDailyWord();
  res.json({ solution });
});

// Word feedback (SRS update)
app.post("/api/word/feedback", optionalAuth, (req, res) => {
  const { word, guessCount, won } = req.body;
  if (!word || !guessCount || won === undefined) {
    return res.status(400).json({ error: "word, guessCount, won required" });
  }
  if (req.userId) {
    db.updateWordFeedback(req.userId, word, guessCount, won);
    db.recordWordBank(req.userId, word, null, "wordle");
  }
  return res.json({ ok: true });
});

// Get next word (feedback + select next)
app.post("/api/word/next", optionalAuth, (req, res) => {
  if (!req.userId) {
    return res.json({ word: getDailyWord() });
  }

  const { word } = req.body;
  const seedBase = hashCode(req.userId + ":" + getToday() + ":" + Date.now());
  const reviewCandidates = (db.getReviewCandidates(req.userId, ANSWERS, 10) || []).filter(w => w !== word);
  const newCandidates = db.getNewWordCandidates(req.userId, ANSWERS).filter(w => w !== word);
  const canPickNew = seedBase % 2 === 0;

  if (newCandidates.length === 0 && reviewCandidates.length === 0) {
    return res.json({ done: true });
  }

  let next;
  if (reviewCandidates.length === 0) {
    next = newCandidates[hashCode(req.userId + "n2") % newCandidates.length];
  } else if (canPickNew && newCandidates.length > 0) {
    next = newCandidates[hashCode(req.userId + "n2") % newCandidates.length];
  } else {
    next = reviewCandidates[hashCode(req.userId + "r2") % reviewCandidates.length];
  }

  return res.json({ word: next });
});

// ─── Auth Routes ──────────────────────────────────────────────────────────────

app.post("/api/auth/register", (req, res) => {
  const { username, password, email } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: "Username and password required" });
  }
  if (username.length < 2 || username.length > 20) {
    return res.status(400).json({ error: "Username must be 2-20 characters" });
  }
  if (password.length < 4) {
    return res.status(400).json({ error: "Password must be at least 4 characters" });
  }
  if (email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ error: "Invalid email format" });
    }
    const existingEmail = db.getUserByEmail(email);
    if (existingEmail) {
      return res.status(409).json({ error: "Email already registered" });
    }
  }

  const existing = db.getUserByUsername(username);
  if (existing) {
    return res.status(409).json({ error: "Username already taken" });
  }

  const hash = bcrypt.hashSync(password, 10);
  const user = db.createUser(username, hash, email || null);
  const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: "30d" });

  res.json({ token, user: { id: user.id, username: user.username, email: user.email } });
});

app.post("/api/auth/login", (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: "Username and password required" });
  }

  const user = db.getUserByUsername(username);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: "Invalid username or password" });
  }

  const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: "30d" });
  const isPremium = db.getPremiumStatus(user.id);
  res.json({ token, user: { id: user.id, username: user.username, email: user.email, isPremium } });
});

app.get("/api/auth/me", authMiddleware, (req, res) => {
  const user = db.getUserById(req.userId);
  if (!user) return res.status(404).json({ error: "User not found" });
  const isPremium = db.getPremiumStatus(req.userId);
  res.json({ user: { ...user, isPremium } });
});

// Word memory (learned words)
app.get("/api/words/memory", authMiddleware, (req, res) => {
  const words = db.getAllWordMemory(req.userId);
  res.json({ words });
});

// ─── Stats Routes ─────────────────────────────────────────────────────────────

app.get("/api/stats", authMiddleware, (req, res) => {
  const stats = db.getStats(req.userId);
  res.json({ stats });
});

app.post("/api/stats/sync", authMiddleware, (req, res) => {
  const { stats: localStats } = req.body;
  if (!localStats) return res.status(400).json({ error: "Stats required" });
  const merged = db.mergeStats(req.userId, localStats);
  res.json({ stats: merged });
});

app.post("/api/stats/update", authMiddleware, (req, res) => {
  const { stats: newStats } = req.body;
  if (!newStats) return res.status(400).json({ error: "Stats required" });

  const current = db.getStats(req.userId);
  const dist = { ...current.distribution };

  const updated = {
    played: (current.played || 0) + (newStats.played || 0),
    wins: (current.wins || 0) + (newStats.wins || 0),
    currentStreak: Math.max(current.currentStreak || 0, newStats.currentStreak || 0),
    maxStreak: Math.max(current.maxStreak || 0, newStats.maxStreak || 0),
    distribution: dist
  };

  if (newStats.distribution) {
    for (let i = 1; i <= 6; i++) {
      updated.distribution[i] = (dist[i] || 0) + (newStats.distribution[i] || 0);
    }
  }

  const result = db.updateStats(
    req.userId,
    updated.played,
    updated.wins,
    updated.currentStreak,
    updated.maxStreak,
    updated.distribution
  );
  res.json({ stats: result });
});

app.get("/api/leaderboard", (req, res) => {
  const leaderboard = db.getLeaderboard(20);
  res.json({ leaderboard });
});

// ─── Password Reset ─────────────────────────────────────────────────────────

app.post("/api/auth/forgot-password", (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: "Email required" });

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return res.status(400).json({ error: "Invalid email format" });
  }

  const user = db.getUserByEmail(email);
  if (!user) return res.json({ ok: true, message: "If this email exists, a reset link has been sent." });

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  db.createResetToken(user.id, token, expiresAt);

  const resetLink = `${req.protocol}://${req.get("host")}/?reset=${token}`;
  sendResetEmail(email, resetLink).then(result => {
    if (result.success) {
      res.json({ ok: true, message: "Reset link sent to your email.", link: result.link || undefined });
    } else {
      res.status(500).json({ error: "Failed to send email. Please try again later." });
    }
  });
});

app.post("/api/auth/reset-password", (req, res) => {
  const { token, newPassword } = req.body;
  if (!token || !newPassword) return res.status(400).json({ error: "Token and new password required" });
  if (newPassword.length < 4) return res.status(400).json({ error: "Password must be at least 4 characters" });

  const reset = db.getResetByToken(token);
  if (!reset) return res.status(400).json({ error: "Invalid or expired reset link" });

  if (new Date(reset.expires_at) < new Date()) {
    return res.status(400).json({ error: "Reset link has expired" });
  }

  const hash = bcrypt.hashSync(newPassword, 10);
  db.updatePassword(reset.user_id, hash);
  db.markResetUsed(token);

  res.json({ ok: true, message: "Password reset successful" });
});

// ─── Payment ────────────────────────────────────────────────────────────────

app.get("/api/payment/status", authMiddleware, (req, res) => {
  const isPremium = db.getPremiumStatus(req.userId);
  res.json({ isPremium });
});

app.post("/api/payment/subscribe", authMiddleware, (req, res) => {
  db.setPremium(req.userId);
  res.json({ ok: true, isPremium: true });
});

// ─── Daily Play Limit ───────────────────────────────────────────────────────

const FREE_DAILY_LIMIT = 3;

app.get("/api/play/check", optionalAuth, (req, res) => {
  if (!req.userId) return res.json({ allowed: true, remaining: null });

  const isPremium = db.getPremiumStatus(req.userId);
  if (isPremium) return res.json({ allowed: true, remaining: null, isPremium: true });

  const today = getToday();
  const count = db.getDailyPlayCount(req.userId, today);
  const remaining = Math.max(0, FREE_DAILY_LIMIT - count);

  res.json({ allowed: remaining > 0, remaining, limit: FREE_DAILY_LIMIT });
});

app.post("/api/play/record", authMiddleware, (req, res) => {
  const today = getToday();
  db.incrementDailyPlayCount(req.userId, today);
  const count = db.getDailyPlayCount(req.userId, today);
  const isPremium = db.getPremiumStatus(req.userId);
  const remaining = isPremium ? null : Math.max(0, FREE_DAILY_LIMIT - count);
  res.json({ count, remaining });
});

// ─── User Dashboard ─────────────────────────────────────────────────────────

function calcStreak(dates) {
  if (!dates || !dates.length) return 0;
  const set = new Set(dates);
  let streak = 0;
  let d = new Date();
  const today = getToday();
  if (!set.has(today)) d.setDate(d.getDate() - 1);
  while (true) {
    const s = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    if (set.has(s)) { streak++; d.setDate(d.getDate() - 1); }
    else break;
  }
  return streak;
}

app.get("/api/user/dashboard", authMiddleware, (req, res) => {
  const checkIns = db.getCheckIns(req.userId);
  const checkInDates = checkIns.map(c => c.date);
  const streak = calcStreak(checkInDates);
  const wordleStats = db.getStats(req.userId);
  const detectiveStats = db.getDetectiveStats(req.userId);
  const vocabAssoc = db.getVocabProgress(req.userId, 'association');
  const vocabEmoji = db.getVocabProgress(req.userId, 'emoji');
  const vocabLearned = vocabAssoc.length + vocabEmoji.length;
  const vocabMastered = [...vocabAssoc, ...vocabEmoji].filter(v => v.total_reviews >= 3 && v.correct_reviews / (v.total_reviews || 1) >= 0.7).length;

  res.json({
    checkInDates,
    streak,
    totalSessions: checkIns.reduce((sum, c) => sum + c.sessions, 0),
    wordleStats,
    detectiveStats,
    vocabLearned,
    vocabMastered
  });
});

// ─── Vocab Books (Alice Mode) ───────────────────────────────────────────────

app.get("/api/vocab/books", authMiddleware, (req, res) => {
  db.initDefaultBook(req.userId, TOEFL_WORDS);
  const books = db.getBooks(req.userId);
  res.json({ books });
});

app.get("/api/vocab/books/:id/words", authMiddleware, (req, res) => {
  const bookId = parseInt(req.params.id, 10);
  if (!Number.isFinite(bookId)) {
    return res.status(400).json({ error: "Invalid book id" });
  }
  db.initDefaultBook(req.userId, TOEFL_WORDS);
  const book = db.getBookByIdAndUser(bookId, req.userId);
  if (!book) return res.status(404).json({ error: "Book not found" });
  const words = db.getBookWords(bookId);
  res.json({ words });
});

app.post("/api/vocab/books", authMiddleware, (req, res) => {
  const { name } = req.body;
  if (!name || name.trim().length === 0) {
    return res.status(400).json({ error: "Book name required" });
  }
  try {
    const book = db.createBook(req.userId, name.trim());
    res.json({ book });
  } catch (e) {
    res.status(409).json({ error: "Book name already exists" });
  }
});

app.delete("/api/vocab/books/:id", authMiddleware, (req, res) => {
  const bookId = parseInt(req.params.id);
  const deleted = db.deleteBook(bookId, req.userId);
  if (!deleted) return res.status(400).json({ error: "Cannot delete default book or book not found" });
  res.json({ ok: true });
});

app.post("/api/vocab/books/:id/words", authMiddleware, (req, res) => {
  const bookId = parseInt(req.params.id);
  const { en, zh } = req.body;
  if (!en || !zh) return res.status(400).json({ error: "Both en and zh required" });
  db.addWordToBook(bookId, en.trim(), zh.trim());
  res.json({ ok: true });
});

app.delete("/api/vocab/books/:id/words/:word", authMiddleware, (req, res) => {
  const bookId = parseInt(req.params.id);
  const word = req.params.word;
  const removed = db.removeWordFromBook(bookId, word);
  if (!removed) return res.status(400).json({ error: "Cannot remove from default book" });
  res.json({ ok: true });
});

// ─── Vocab Progress (Alice Mode) ────────────────────────────────────────────

app.get("/api/vocab/progress/:mode", authMiddleware, (req, res) => {
  const mode = req.params.mode;
  if (!['association', 'emoji'].includes(mode)) {
    return res.status(400).json({ error: "Invalid mode" });
  }
  const progress = db.getVocabProgress(req.userId, mode);
  res.json({ progress });
});

app.post("/api/vocab/progress", authMiddleware, (req, res) => {
  const { wordEn, wordZh, mode, associations, emoji } = req.body;
  if (!wordEn || !wordZh || !mode) {
    return res.status(400).json({ error: "wordEn, wordZh, mode required" });
  }
  db.upsertVocabProgress(req.userId, wordEn, wordZh, mode, associations || null, emoji || null);
  db.recordWordBank(req.userId, wordEn, wordZh, mode);
  res.json({ ok: true });
});

app.post("/api/vocab/review", authMiddleware, (req, res) => {
  const { wordEn, mode, correct } = req.body;
  if (!wordEn || !mode || correct === undefined) {
    return res.status(400).json({ error: "wordEn, mode, correct required" });
  }
  db.updateVocabReview(req.userId, wordEn, mode, !!correct);
  db.recordWordBank(req.userId, wordEn, null, mode);
  res.json({ ok: true });
});

// ─── Check-ins (Alice Mode) ─────────────────────────────────────────────────

app.post("/api/vocab/checkin", authMiddleware, (req, res) => {
  const { date } = req.body;
  if (!date) return res.status(400).json({ error: "Date required" });
  db.checkIn(req.userId, date);
  res.json({ ok: true });
});

app.get("/api/vocab/checkins", authMiddleware, (req, res) => {
  const checkIns = db.getCheckIns(req.userId);
  res.json({ checkIns });
});

// ─── Word Bank ───────────────────────────────────────────────────────────────

app.get("/api/vocab/wordbank", authMiddleware, (req, res) => {
  const words = db.getWordBank(req.userId);
  res.json({ words, total: words.length });
});

app.post("/api/vocab/wordbank", authMiddleware, (req, res) => {
  const { wordEn, wordZh, mode } = req.body;
  if (!wordEn || !mode) {
    return res.status(400).json({ error: "wordEn and mode required" });
  }
  const validModes = ["association", "emoji", "detective", "wordle"];
  if (!validModes.includes(mode)) {
    return res.status(400).json({ error: "Invalid mode" });
  }
  db.recordWordBank(req.userId, wordEn, wordZh || null, mode);
  res.json({ ok: true });
});

// ─── Detective Mode (Sean Mode) ─────────────────────────────────────────────

app.get("/api/detective/stats", authMiddleware, (req, res) => {
  const stats = db.getDetectiveStats(req.userId);
  res.json({ stats });
});

app.post("/api/detective/session", authMiddleware, (req, res) => {
  const { mode, score, correct, total, stars, combo } = req.body;
  if (!mode || score === undefined || correct === undefined || total === undefined) {
    return res.status(400).json({ error: "mode, score, correct, total required" });
  }
  const session = { mode, score, correct, total, stars: stars || 0, combo: combo || 0 };
  db.addDetectiveSession(req.userId, session);
  db.updateDetectiveStats(req.userId, session);
  const stats = db.getDetectiveStats(req.userId);
  res.json({ stats });
});

app.get("/api/detective/history", authMiddleware, (req, res) => {
  const limit = parseInt(req.query.limit) || 10;
  const history = db.getDetectiveHistory(req.userId, limit);
  res.json({ history });
});

// ─── Start Server ─────────────────────────────────────────────────────────────

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Wordle server running at http://localhost:${PORT}`);
  console.log(`Default word: ${getDailyWord()}`);
});
