import React, { useState } from 'react';
import { CircleHelp, X } from 'lucide-react';
import { BACK_PRIORITY, useBackLayer } from '../utils/backStack';

export interface HelpStep {
  fa: string;
  en: string;
}

export interface HelpContent {
  titleFa: string;
  titleEn: string;
  steps: HelpStep[];
}

/**
 * Small "?" help button that opens a step-by-step guide sheet.
 * Used in the ESP32 and Exports sections.
 */
export const HelpButton: React.FC<{
  lang: 'fa' | 'en';
  content: HelpContent;
  compact?: boolean;
}> = ({ lang, content, compact = false }) => {
  const [open, setOpen] = useState(false);
  useBackLayer(open, () => setOpen(false), BACK_PRIORITY.helpSheet);
  const isFa = lang === 'fa';
  const title = isFa ? content.titleFa : content.titleEn;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={title}
        title={title}
        className={
          compact
            ? 'min-h-[36px] min-w-[36px] rounded-lg bg-[#1E2733] hover:bg-[#2B3644] border border-[#2B3644] text-[#E8EAED] flex items-center justify-center cursor-pointer transition-colors shrink-0'
            : 'min-h-[40px] px-2.5 rounded-lg bg-[#1E2733] hover:bg-[#2B3644] border border-[#2B3644] text-[#E8EAED] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors shrink-0'
        }
      >
        <CircleHelp className="w-4 h-4 shrink-0" />
        {!compact && <span>{isFa ? 'راهنما' : 'Help'}</span>}
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          dir={isFa ? 'rtl' : 'ltr'}
          className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-lg max-h-[86dvh] overflow-y-auto tia-scroll rounded-t-2xl sm:rounded-2xl bg-[#19212C] border border-[#2B3644] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 bg-[#19212C] border-b border-[#2B3644] px-4 py-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CircleHelp className="w-5 h-5 text-[#E8EAED] shrink-0" />
                <h3 className="text-sm font-bold text-white truncate">{title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={isFa ? 'بستن راهنما' : 'Close help'}
                className="min-h-[36px] min-w-[36px] rounded-lg bg-[#1E2733] hover:bg-[#2B3644] border border-[#2B3644] text-[#E8EAED] flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="px-4 py-3 space-y-2.5">
              {content.steps.map((step, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[#2B3644] border border-[#3D4C5E] text-[11px] font-bold text-white flex items-center justify-center shrink-0 tabular-nums">
                    {i + 1}
                  </span>
                  <p className="text-xs leading-relaxed text-[#E8EAED] pt-0.5">
                    {isFa ? step.fa : step.en}
                  </p>
                </li>
              ))}
            </ol>
            <div className="px-4 pb-4">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-full min-h-[44px] rounded-lg bg-[#2B3644] hover:bg-[#364455] border border-[#3D4C5E] text-xs font-bold text-white cursor-pointer transition-colors"
              >
                {isFa ? 'فهمیدم' : 'Got it'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const ESP32_HELP: HelpContent = {
  titleFa: 'راهنمای گام‌به‌گام ESP32',
  titleEn: 'ESP32 step-by-step guide',
  steps: [
    {
      fa: 'بدون برد هم می‌توانی تست کنی: «برد مجازی» را فعال کن. شستی‌های مجازی I0.0 تا I0.7 و چراغ خروجی‌های Q را می‌بینی.',
      en: 'No board needed to test: enable the virtual board. You get virtual switches I0.0–I0.7 and output lamps Q.',
    },
    {
      fa: 'برنامه لدر را RUN کن، بعد شستی مجازی I0.0 را بزن؛ اگر مدار سیل‌این داری Q0.0 روشن می‌ماند. I0.1 را بزن تا خاموش شود.',
      en: 'RUN the ladder program, then press virtual I0.0; with a seal-in circuit Q0.0 stays on. Press I0.1 to stop it.',
    },
    {
      fa: 'برای برد واقعی: فریم‌ورک آماده را یک بار با کابل USB روی ESP32 بریز. سیم‌کشی: ورودی‌ها I0.0 تا I0.7، خروجی‌ها Q0.0 تا Q0.7 به ماژول رله، آنالوگ AI0/AI1 و PWM0/PWM1 طبق جدول نگاشت پایه‌ها.',
      en: 'For a real board: flash the ready firmware once via USB. Wiring: inputs I0.0–I0.7, outputs Q0.0–Q0.7 to the relay module, analog AI0/AI1 and PWM0/PWM1 per the pin map.',
    },
    {
      fa: 'گوشی و برد را به یک وای‌فای وصل کن، در همین بخش IP یا نام برد و کد جفت‌سازی را وارد کن و «اتصال» را بزن؛ وضعیت باید «آنلاین» شود.',
      en: 'Put phone and board on the same Wi-Fi, enter the board IP/hostname and pairing code here, tap Connect; status should turn online.',
    },
    {
      fa: 'RUN را بزن: ورودی واقعی شستی و سنسور مستقیم Iها را راه می‌اندازد و خروجی Q لدر رله‌ها را روشن و خاموش می‌کند. اسلایدرهای AI و PWM هم از همین صفحه تنظیم می‌شوند.',
      en: 'Press RUN: real switches/sensors drive the I inputs and ladder Q outputs switch the relays. AI/PWM sliders are set on this screen too.',
    },
    {
      fa: 'ایمنی: STOP یا قطع ارتباط، خروجی‌ها را خودکار خاموش می‌کند. ESP32 را هرگز مستقیم به ۲۴ یا ۲۲۰ ولت وصل نکن؛ ورودی صنعتی با اپتوکوپلر و خروجی فقط با رله ایزوله، و توقف اضطراری سخت‌افزاری و سری با تغذیه خروجی‌ها باشد.',
      en: 'Safety: STOP or a lost connection turns outputs off automatically. Never wire the ESP32 directly to 24 V or 220 V; use optocouplers for industrial inputs, isolated relays for outputs, and a hardwired emergency stop in series with output power.',
    },
  ],
};

export const EXPORTS_HELP: HelpContent = {
  titleFa: 'راهنمای خروجی‌ها: JSON، OB1 و TIA Portal',
  titleEn: 'Exports guide: JSON, OB1 and TIA Portal',
  steps: [
    {
      fa: 'خروجی JSON: «خروجی JSON» را بزن تا کل پروژه (لدر و سمبل‌ها) در یک فایل .json ذخیره شود؛ برای پشتیبان و فرستادن برای دیگران.',
      en: 'JSON export: tap “Export JSON” to save the whole project (ladder and symbols) as one .json file for backup or sharing.',
    },
    {
      fa: 'ورودی JSON: «ورودی JSON» را بزن و فایل .json را انتخاب کن. پروژه فعلی با فایل جایگزین می‌شود؛ قبلش اگر لازم است از پروژه فعلی خروجی بگیر.',
      en: 'JSON import: tap “Import JSON” and pick a .json file. It replaces the current project, so export the current one first if needed.',
    },
    {
      fa: 'خروجی OB1 برای SIMATIC Manager: دکمه خروجی .awl را بزن تا فایل AWL ساخته شود.',
      en: 'OB1 export for SIMATIC Manager: tap the .awl export button to generate the AWL file.',
    },
    {
      fa: 'در SIMATIC Manager یک پروژه S7 بساز، در پوشه Sources گزینه Insert New Object ← External Source را بزن و فایل .awl را انتخاب کن.',
      en: 'In SIMATIC Manager create an S7 project, in the Sources folder choose Insert New Object → External Source and select the .awl file.',
    },
    {
      fa: 'روی سورس راست‌کلیک و Compile را بزن تا OB1 ساخته شود؛ بعد سخت‌افزار (HW Config) را با آدرس‌های I/Q برنامه یکی کن و دانلود کن. خروجی‌های PDF و PNG و STL هم برای گزارش و چاپ در همین بخش‌اند.',
      en: 'Right-click the source and Compile to build OB1; then match HW Config I/Q addresses to the program and download. PDF, PNG and STL exports for reports are in this section too.',
    },
    {
      fa: 'خروجی TIA Portal: دکمه «خروجی برای TIA Portal» را بزن؛ اپ می‌پرسد کدام فرمت را می‌خواهی: لدر، SCL یا STL.',
      en: 'TIA Portal export: tap “Export for TIA Portal”; the app asks which format you want: Ladder, SCL or STL.',
    },
    {
      fa: 'لدر (.xml): برنامه در TIA به شکل لدر باز می‌شود، ولی وارد کردن این فایل ابزار Openness می‌خواهد و کشیدن آن داخل پنجره TIA ممکن است کار نکند. قبل از وارد کردن، از پروژه TIA پشتیبان بگیر چون Main/OB1 بازنویسی می‌شود؛ دیتابلوک‌های نمونه تایمر/کانتر (IEC_Timer_…_DB) و تگ‌های آدرس‌های مطلق ممکن است لازم باشد اول داخل TIA ساخته شوند — اسم‌هایشان داخل فایل و پیام هشدار آمده است.',
      en: 'Ladder (.xml): the program opens as ladder in TIA, but importing this file needs an Openness import tool and dragging it into the TIA window may not work. Back up the TIA project first because Main/OB1 is overwritten; timer/counter instance DBs (IEC_Timer_…_DB) and absolute-address tags may need to be created in TIA first — their names are in the file and the warning message.',
    },
    {
      fa: 'SCL (.scl) برای S7-1200/1500: در TIA زیر PLC روی External source files دوبار کلیک کن (Add new external file)، فایل .scl را انتخاب کن، بعد روی سورس راست‌کلیک و Generate blocks from source را بزن تا LAD_Program و Main ساخته شوند. Main قبلی بازنویسی می‌شود، پس قبلش پشتیبان بگیر. بعد Compile کن و آدرس‌های I/Q سخت‌افزار را با برنامه یکی کن.',
      en: 'SCL (.scl) for S7-1200/1500: in TIA double-click External source files under the PLC (Add new external file), select the .scl file, then right-click the source and choose Generate blocks from source to build LAD_Program and Main. The existing Main is overwritten, so back up first. Then compile and match hardware I/Q addresses to the program.',
    },
    {
      fa: 'STL (.awl) فقط برای S7-300/400/1500 است؛ S7-1200 زبان STL ندارد. مسیر وارد کردن مثل SCL است: External source files ← Add new external file ← Generate blocks from source و OB1 قبلی بازنویسی می‌شود.',
      en: 'STL (.awl) works only for S7-300/400/1500; S7-1200 has no STL. Import path is the same as SCL: External source files → Add new external file → Generate blocks from source, and the existing OB1 is overwritten.',
    },
  ],
};
