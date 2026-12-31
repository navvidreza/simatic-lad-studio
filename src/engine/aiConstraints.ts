// Relevant-only AI constraint form logic (Navid rule): only ask about
// component categories implied by the user's request. No timer in request
// => no timer question. Counts are min/max ranges, never exact.
export type AiCategory = 'inputs' | 'outputs' | 'coils' | 'timer' | 'counter' | 'memory' | 'flipflop' | 'comparator' | 'math' | 'edge';
export interface AiRange { min?: number; max?: number }
export interface AiConstraints {
  forbidden: AiCategory[];
  ranges: Partial<Record<AiCategory, AiRange>>;
  networkMode: 'minimum' | 'any';
  style?: 'auto' | 'classic' | 'sfc';
  networkMax?: number;
  process?: Record<string,string>;
}
const KEYWORDS: Partial<Record<AiCategory, RegExp>> = {
  timer: /تایمر|زمان|تأخیر|تاخیر|ثانیه|دقیقه|ستاره|مثلث|چراغ راهنما|چراغ|لامپ|چشمک|سطح|ترتیب|نوبتی|پلکانی|timer|delay|second|minute|star.?delta|traffic|sequenc|blink|flash/i,
  counter: /کانتر|شمارنده|شمارش|بشمار|تعداد قطعه|تعداد محصول|کانتر|count(er|ing)?|pieces|products/i,
  memory: /حافظه|مارکر|حالت|وضعیت|به یاد|memory|marker|state|remember/i,
  flipflop: /ست.?ریست|فلیپ|حافظه.?ای|لچ|sr\b|rs\b|flip.?flop|latch|set.?reset/i,
  comparator: /مقایسه|بزرگتر|کوچکتر|دما|سطح|فشار|آنالوگ|آستانه|compar|greater|less than|temperature|level|pressure|analog|threshold/i,
  math: /جمع|تفریق|ضرب|تقسیم|محاسبه|میانگین|add|subtract|multiply|divide|calculat|average/i,
  edge: /لبه|پالس لحظه|یک.?بار در هر|edge|rising|falling|one.?shot/i,
};
export function relevantAiCategories(prompt: string): AiCategory[] {
  return (Object.keys(KEYWORDS) as AiCategory[]).filter((c) => KEYWORDS[c]?.test(prompt));
}
export const AI_CATEGORY_LABELS: Record<AiCategory, { fa: string; en: string }> = {
  inputs: { fa: 'ورودی‌ها', en: 'Inputs' },
  outputs: { fa: 'خروجی‌ها', en: 'Outputs' },
  coils: { fa: 'بوبین‌ها', en: 'Coils' },
  timer: { fa: 'تایمر', en: 'Timers' },
  counter: { fa: 'کانتر (شمارنده)', en: 'Counters' },
  memory: { fa: 'حافظه (مارکر)', en: 'Memory (M markers)' },
  flipflop: { fa: 'ست/ریست', en: 'Set/Reset (SR/RS)' },
  comparator: { fa: 'مقایسه‌گر', en: 'Comparators' },
  math: { fa: 'محاسبات', en: 'Math blocks' },
  edge: { fa: 'لبه بالا/پایین‌رونده', en: 'Edge detection (P/N)' },
};

// Vara AI only builds PLC circuits. Non-circuit chat must not reach the
// constraints form or consume quota.
export type AiRequestKind = 'circuit' | 'irrelevant' | 'ambiguous';
const AI_CIRCUIT_TERMS = /مدار|لدر|سیماتیک|موتور|موتر|استخر|لستخر|کنتاکتور|بوبین|شستی|استارت|استاپ|خودنگهدار|ستاره|مثلث|چراغ راهنما|چراغ|لامپ|چشمک|سطح|نوار نقاله|کانوایر|پمپ|شیر برقی|سنسور|تایمر|کانتر|شمارنده|اینترلاک|اضافه.?بار|بی.?متال|حفاظت|ورودی|خروجی|مارکر|حافظه|ست.?ریست|فلیپ|مقایسه|آنالوگ|لبه|پلکانی|ترتیب|نوبتی|رفت و برگشت|چپ.?گرد|راست.?گرد|\bplc\b|ladder|simatic|s7|motor|contactor|coil|push.?button|start|stop|seal.?in|star.?delta|traffic light|lamp|flash|blink|level|conveyor|pump|solenoid|sensor|timer|counter|interlock|overload|input|output|marker|memory|flip.?flop|analog|comparator|\b[IQM]\d+\.\d+\b/i;
const AI_IRRELEVANT_TERMS = /آب.?و.?هوا|هوا چطور|جوک|لطیفه|شعر|داستان|ترجمه|اخبار|فوتبال|قیمت|خرید|فروش|غذا|آشپزی|فیلم|موسیقی|آهنگ|حالت چطور|چطوری|خوبی|^سلام[!.؟ ]*$|^درود[!.؟ ]*$|weather|joke|poem|story|translate|news|football|price|buy|sell|food|recipe|movie|music|song|how are you/i;
const AI_BUILD_TERMS = /بساز|ساخت|طراحی|درست کن|می.?خوام|می.?خواهم|لازم دارم|build|make|create|design|need|want/i;
export function classifyAiRequest(prompt: string): AiRequestKind {
  const p = prompt.trim();
  if (!p) return 'ambiguous';
  const circuit = AI_CIRCUIT_TERMS.test(p);
  const irrelevant = AI_IRRELEVANT_TERMS.test(p);
  if (irrelevant && !/مدار|plc|ladder/i.test(p)) return 'irrelevant';
  if (circuit) return 'circuit';
  const words = p.split(/\s+/).filter(Boolean).length;
  if (words <= 4 || AI_BUILD_TERMS.test(p)) return 'ambiguous';
  return 'irrelevant';
}

// Detailed breakdown replacing the meaningless total-elements count.
// Inputs/outputs/coils exist in every circuit; memory/timers/counters
// only when the request implies them.
export function breakdownAiCategories(prompt: string): AiCategory[] {
  const rel = relevantAiCategories(prompt);
  const out: AiCategory[] = ['inputs', 'outputs', 'coils'];
  for (const c of ['memory', 'timer', 'counter'] as AiCategory[]) if (rel.includes(c)) out.push(c);
  return out;
}
export const AI_BREAKDOWN_HINTS: Partial<Record<AiCategory, { fa: string; en: string }>> = {
  inputs: { fa: 'تعداد ورودی‌های فیزیکی متمایز (I) مثل شستی و سنسور', en: 'Distinct physical inputs (I), e.g. pushbuttons and sensors' },
  outputs: { fa: 'تعداد خروجی‌های فیزیکی متمایز (Q) مثل کنتاکتور و لامپ', en: 'Distinct physical outputs (Q), e.g. contactors and lamps' },
  coils: { fa: 'تعداد بوبین‌های مدار (خروجی و ست/ریست)', en: 'Coil elements in the circuit (output and set/reset)' },
  memory: { fa: 'تعداد بیت‌های حافظه متمایز (M)', en: 'Distinct memory bits (M)' },
  timer: { fa: 'تعداد تایمرهای مدار', en: 'Timer elements in the circuit' },
  counter: { fa: 'تعداد شمارنده‌های مدار', en: 'Counter elements in the circuit' },
};

// Process-solving questions (Navid): answers must help design the circuit,
// not count components. Only questions relevant to the request are asked.
export interface AiProcessQuestion { id: string; fa: string; en: string; options: { value: string; fa: string; en: string }[] }
export function processAiQuestions(prompt: string): AiProcessQuestion[] {
  const p = prompt;
  const qs: AiProcessQuestion[] = [
    { id:'startStop', fa:'شروع و توقف چطور باشد؟', en:'How should start/stop work?', options:[
      {value:'seal',fa:'شستی استارت + استاپ جدا (خودنگهدار)',en:'Separate start + stop (seal-in)'},
      {value:'toggle',fa:'یک شستی برای شروع و توقف',en:'One pushbutton toggles'},
      {value:'auto',fa:'خودکار با سنسور/سطح، بدون استارت',en:'Automatic by sensor/level'},
      {value:'selector',fa:'سلکتور حالت (دستی/خودکار/شب)',en:'Mode selector'}]},
    { id:'powerReturn', fa:'بعد از قطع و برگشت برق چه شود؟', en:'After power returns?', options:[
      {value:'wait',fa:'منتظر استارت بماند (ایمن)',en:'Wait for start (safe)'},
      {value:'resume',fa:'خودش ادامه دهد',en:'Resume automatically'}]},
  ];
  if (/ترتیب|نوبتی|پلکانی|مرحله|چرخه|sequenc|stage|cycle|alternat|متناوب/i.test(p))
    qs.push({id:'sequence',fa:'ترتیب مراحل چطور جلو برود؟',en:'How do stages advance?',options:[
      {value:'timer',fa:'با تایمر هر مرحله',en:'Timer per stage'},
      {value:'sensor',fa:'با سنسور پایان هر مرحله',en:'End sensor per stage'},
      {value:'both',fa:'سنسور + تایمر پشتیبان',en:'Sensor + backup timer'}]});
  if (/سطح|مخزن|پمپ|level|tank|pump/i.test(p))
    qs.push({id:'levels',fa:'سنسورهای سطح کدام‌اند؟',en:'Which level sensors?',options:[
      {value:'lowHigh',fa:'سطح پایین + سطح بالا',en:'Low + high level'},
      {value:'lowOnly',fa:'فقط سطح پایین',en:'Low only'},
      {value:'highOnly',fa:'فقط سطح بالا',en:'High only'}]});
  if (/خطا|حرارتی|اضافه.?بار|بی.?متال|fault|thermal|overload/i.test(p))
    qs.push({id:'fault',fa:'هنگام خطا چه شود؟',en:'On fault?',options:[
      {value:'stopAlarm',fa:'توقف + چراغ آلارم، ریست دستی',en:'Stop + alarm, manual reset'},
      {value:'switchOver',fa:'جایگزینی خودکار با سالم + آلارم',en:'Auto switch to healthy + alarm'},
      {value:'alarmOnly',fa:'فقط آلارم، ادامه کار',en:'Alarm only, keep running'}]});
  if (/چپ.?گرد|راست.?گرد|ستاره|مثلث|forward|reverse|star|delta|متناوب|alternat/i.test(p))
    qs.push({id:'interlock',fa:'اینترلاک خروجی‌های مخالف؟',en:'Interlock conflicting outputs?',options:[
      {value:'nc',fa:'اینترلاک NC متقابل',en:'Mutual NC interlock'},
      {value:'ncDead',fa:'اینترلاک + مکث قبل از تعویض جهت',en:'Interlock + dead-time'}]});
  if (/ثانیه|دقیقه|تایمر|تأخیر|timer|delay|second/i.test(p))
    qs.push({id:'timing',fa:'زمان‌ها دقیقاً همان نوشته‌شده باشد؟',en:'Timings exactly as written?',options:[
      {value:'exact',fa:'دقیقاً همان زمان‌ها',en:'Exactly those times'},
      {value:'approx',fa:'حدودی هم قبول است',en:'Approximate is fine'}]});
  if (/صف|به\s*ترتیب[^.]{0,40}(زدن|فشردن|درخواست)|ترتیب[^.]{0,30}(زدن|فشردن|اول)|پشت\s*سر\s*هم[^.]{0,60}(دکمه|شستی|ترتیب|نوبت)|نوبت[^.]{0,40}(درخواست|شستی|دکمه)|دستم\s*روی|نگه\s*(داشتن|داشته|دارم)[^.]{0,50}(شستی|دکمه)|queue|fifo|order[^.]{0,40}(press|request)|held[^.]{0,40}button/i.test(p)) {
    qs.unshift(
      {id:'queueOrder',fa:'درخواست‌ها با چه ترتیبی اجرا شوند؟',en:'In what order are requests served?',options:[
        {value:'fifo',fa:'به ترتیب اول‌زدن (FIFO)',en:'First-pressed first (FIFO)'},
        {value:'latest',fa:'آخرین درخواست جلو بیفتد',en:'Latest request first'},
        {value:'priority',fa:'اولویت شماره کانال',en:'Channel-number priority'}]},
      {id:'holdLock',fa:'تا وقتی شستی موتور در حال کار نگه داشته شده چه شود؟',en:'While the running motor button is held?',options:[
        {value:'lock',fa:'همان موتور قفل بماند، نوبت بعدی شروع نشود',en:'Lock that motor, next must wait'},
        {value:'switch',fa:'تعویض طبق زمان انجام شود',en:'Switch on time anyway'}]},
      {id:'switchTiming',fa:'تأخیر تعویض از کجا حساب شود؟',en:'Switch delay counted from?',options:[
        {value:'afterRequest',fa:'از لحظه زدن شستی بعدی',en:'From the next press'},
        {value:'minRun',fa:'حداقل زمان کار هر موتور',en:'Minimum run time per motor'}]},
    );
  }
  qs.push({id:'reset',fa:'ریست/برگشت به اول چطور؟',en:'Reset to start how?',options:[
    {value:'stopReset',fa:'با استاپ به اول برگردد',en:'Stop returns to start'},
    {value:'separate',fa:'شستی ریست جدا',en:'Separate reset button'},
    {value:'cycle',fa:'خودکار چرخه تکرار شود',en:'Cycle repeats automatically'}]});
  return qs.slice(0,6);
}
