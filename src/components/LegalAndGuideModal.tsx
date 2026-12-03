import React, { useEffect, useState } from 'react';
import {
  FileText,
  Keyboard,
  Lock,
  PenTool,
  ShieldCheck,
  Tablet,
  X,
} from 'lucide-react';
import { SparkIcon } from './KetavBrand';
import { useLanguage } from '../i18n/LanguageContext';

export type LegalGuideTab = 'guide' | 'privacy' | 'terms';

interface LegalAndGuideModalProps {
  isOpen: boolean;
  initialTab?: LegalGuideTab;
  onClose: () => void;
}

export function LegalAndGuideModal({
  isOpen,
  initialTab = 'guide',
  onClose,
}: LegalAndGuideModalProps) {
  const { dir, t } = useLanguage();
  const [activeTab, setActiveTab] = useState<LegalGuideTab>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  return (
    <div
      dir={dir}
      role="dialog"
      aria-modal="true"
      aria-label={t('מדריך עבודה, פרטיות ותנאי שימוש', 'User Guide, Privacy & Terms')}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] bg-[#FAF8F3] rounded-3xl border border-[#DFD8CA] shadow-2xl overflow-hidden flex flex-col text-start"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Forest Header */}
        <div className="bg-[#093626] text-white px-6 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-white/12 flex items-center justify-center">
              <SparkIcon className="w-4 h-4" color="#A3E635" />
            </span>
            <div>
              <h2 className="text-base font-bold leading-tight">
                {t('מדריך עבודה, פרטיות ותנאי שימוש', 'User Guide, Privacy & Terms')}
              </h2>
              <p className="text-[11px] text-white/75">
                {t(
                  'כתב-לי — אייפד (Apple Pencil), סמסונג גלקסי (S Pen) ומחשב',
                  'Ketav-Li — iPad (Apple Pencil), Samsung Galaxy (S Pen) & Desktop',
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('סגור חלון', 'Close dialog')}
            className="p-2 rounded-lg text-white/75 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 pt-4 shrink-0">
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#EFECE3] border border-[#DFD8CA]">
            <button
              type="button"
              onClick={() => setActiveTab('guide')}
              className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer min-h-[38px] ${
                activeTab === 'guide'
                  ? 'bg-[#093626] text-white shadow-xs'
                  : 'text-[#4B5E55] hover:text-[#093626]'
              }`}
            >
              <Tablet className="w-3.5 h-3.5 shrink-0" />
              <span>{t('מדריך עט ומחשב', 'Stylus & Desktop Guide')}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('privacy')}
              className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer min-h-[38px] ${
                activeTab === 'privacy'
                  ? 'bg-[#093626] text-white shadow-xs'
                  : 'text-[#4B5E55] hover:text-[#093626]'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>{t('פרטיות ו-E2EE', 'Privacy & E2EE')}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('terms')}
              className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer min-h-[38px] ${
                activeTab === 'terms'
                  ? 'bg-[#093626] text-white shadow-xs'
                  : 'text-[#4B5E55] hover:text-[#093626]'
              }`}
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span>{t('תנאי שימוש וגיבוי', 'Terms & Backup')}</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content Body */}
        <div className="p-6 overflow-y-auto space-y-4 text-sm text-[#243B30] leading-relaxed">
          {activeTab === 'guide' && (
            <>
              <div className="p-4 rounded-2xl bg-white border border-[#DFD8CA] space-y-2">
                <div className="flex items-center gap-2 font-bold text-[#093626]">
                  <PenTool className="w-4 h-4 text-[#65A30D]" />
                  <h3>{t('iPad + Apple Pencil (אייפד)', 'iPad + Apple Pencil')}</h3>
                </div>
                <ul className="text-xs text-[#3D5247] space-y-1.5 ps-4 list-disc">
                  <li>
                    {t(
                      'ברגע שתגעו במסך עם Apple Pencil, המערכת תעבור אוטומטית למצב ',
                      'As soon as your Apple Pencil touches the screen, Ketav-Li switches automatically to ',
                    )}
                    <span className="font-semibold text-[#093626]">
                      {t('עט חכם פעיל (אצבע גוללת)', 'Active Stylus (Finger Scrolls)')}
                    </span>
                    {t(
                      ' — כף היד והאצבעות גוללות את הדף בחופשיות והעט בלבד כותב.',
                      ' — fingers and palm pan smoothly while only the stylus draws ink.',
                    )}
                  </li>
                  <li>
                    {t(
                      'רוצים לכתוב גם עם האצבע? לחצו בסרגל הכלים על כפתור ',
                      'Want to write with your finger as well? Toggle ',
                    )}
                    <span className="font-semibold text-[#093626]">
                      {t('מגע + עט', 'Touch + Pen')}
                    </span>
                    {t(' כדי לעבור חזרה לכתיבה חופשית.', ' on the page toolbar.')}
                  </li>
                  <li>
                    {t('תמיכה מלאה בזום של ', 'Full pinch-to-zoom support from ')}
                    <span className="font-mono-num">75%–200%</span>
                    {t(
                      ' בצביטת שתי אצבעות (Pinch-to-Zoom) ורגישות ללחץ הכתיבה בקווי דיו חלקים.',
                      ' with pressure-sensitive smooth ink curves.',
                    )}
                  </li>
                  <li>
                    {t(
                      'מומלץ להוסיף למסך הבית ב-Safari (״הוסף למסך הבית״) לחוויית מסך מלא ללא סרגלי דפדפן.',
                      'Tip: Use Safari "Add to Home Screen" for distraction-free fullscreen PWA mode.',
                    )}
                  </li>
                </ul>
              </div>

              <div className="p-4 rounded-2xl bg-white border border-[#DFD8CA] space-y-2">
                <div className="flex items-center gap-2 font-bold text-[#093626]">
                  <Tablet className="w-4 h-4 text-[#65A30D]" />
                  <h3>{t('Samsung Galaxy Tab + S Pen (גלקסי)', 'Samsung Galaxy Tab + S Pen')}</h3>
                </div>
                <ul className="text-xs text-[#3D5247] space-y-1.5 ps-4 list-disc">
                  <li>
                    {t(
                      'דחיית כף יד מופעלת אוטומטית בזיהוי ה-S Pen — ניתן להשעין את היד על הדף בנוחות ולגלול באצבע.',
                      'Palm rejection activates automatically on S Pen hover/contact so you can rest your hand comfortably.',
                    )}
                  </li>
                  <li>
                    {t(
                      'לחיצה והחזקה על כפתור הצד של ה-S Pen (או שימוש בקצה המחק) מוחקת קווי דיו ישירות מבלי להחליף כלי ידנית בסרגל.',
                      'Holding the S Pen side button (or using the eraser tip) erases ink strokes directly.',
                    )}
                  </li>
                  <li>
                    {t('דגימה בתדר גבוה (', 'High-frequency sampling (')}
                    <span className="font-mono-num">Coalesced Events</span>
                    {t(
                      ') שומרת על דיוק באותיות קטנות ובנוסחאות מתמטיות.',
                      ') keeps crisp detail on small characters and equations.',
                    )}
                  </li>
                </ul>
              </div>

              <div className="p-4 rounded-2xl bg-white border border-[#DFD8CA] space-y-2">
                <div className="flex items-center gap-2 font-bold text-[#093626]">
                  <Keyboard className="w-4 h-4 text-[#65A30D]" />
                  <h3>{t('מחשב (Desktop) וקיצורי מקלדת במחברת', 'Desktop & Notebook Shortcuts')}</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#3D5247]">
                  <div className="flex items-center justify-between bg-[#F7F4EC] px-3 py-2 rounded-xl border border-[#E5DEC9]">
                    <span>{t('ביטול פעולה אחרונה', 'Undo last stroke')}</span>
                    <kbd dir="ltr" className="font-mono-num font-semibold text-[#093626]">
                      Ctrl / Cmd + Z
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between bg-[#F7F4EC] px-3 py-2 rounded-xl border border-[#E5DEC9]">
                    <span>{t('בצע שוב (Redo)', 'Redo')}</span>
                    <kbd dir="ltr" className="font-mono-num font-semibold text-[#093626]">
                      Ctrl + Y / Cmd+Shift+Z
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between bg-[#F7F4EC] px-3 py-2 rounded-xl border border-[#E5DEC9]">
                    <span>{t('זום בדף המחברת', 'Zoom notebook canvas')}</span>
                    <kbd dir="ltr" className="font-mono-num font-semibold text-[#093626]">
                      Ctrl / Cmd + Wheel
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between bg-[#F7F4EC] px-3 py-2 rounded-xl border border-[#E5DEC9]">
                    <span>{t('עט / מחק / מרקר', 'Pen / Eraser / Highlighter')}</span>
                    <kbd dir="ltr" className="font-mono-num font-semibold text-[#093626]">
                      P / E / H
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between bg-[#F7F4EC] px-3 py-2 rounded-xl border border-[#E5DEC9] sm:col-span-2">
                    <span>{t('בחירת צבע דיו מהירה', 'Quick ink color select')}</span>
                    <kbd dir="ltr" className="font-mono-num font-semibold text-[#093626]">
                      1 · 2 · 3 · 4
                    </kbd>
                  </div>
                </div>
              </div>
            </>
          )}

          {activeTab === 'privacy' && (
            <>
              <div className="p-4 rounded-2xl bg-[#EEF5E9] border border-[#C6DDA8] space-y-2">
                <div className="flex items-center gap-2 font-bold text-[#093626]">
                  <Lock className="w-4 h-4 text-[#65A30D]" />
                  <h3>{t('כספת Zero-Knowledge (AES-256-GCM)', 'Zero-Knowledge Vault (AES-256-GCM)')}</h3>
                </div>
                <p className="text-xs text-[#2E4639] leading-relaxed">
                  {t(
                    'סיסמת הכספת האישית שלך אינה נשלחת ואינה נשמרת בשרתים שלנו. ההצפנה מתבצעת בדפדפן בלבד באמצעות ',
                    'Your personal vault passphrase never leaves your browser. Encryption happens strictly client-side via ',
                  )}
                  <span className="font-mono-num">PBKDF2-SHA256</span>
                  {t(' ומפתח ', ' and ')}
                  <span className="font-mono-num">AES-256-GCM</span>
                  {t(
                    '. גם סנכרון הענן שומר מעטפה מוצפנת שאין לאף גורם חיצוני יכולת לקרוא ללא הסיסמה שלך.',
                    '. Cloud sync only stores an encrypted envelope that cannot be read without your passphrase.',
                  )}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-white border border-[#DFD8CA] space-y-2">
                <h3 className="font-bold text-[#093626]">
                  {t('מנוע AI מקומי פרטי ומאובטח', 'Private & Secure Local AI Routing')}
                </h3>
                <ul className="text-xs text-[#3D5247] space-y-1.5 ps-4 list-disc">
                  <li>
                    {t(
                      'בבחירת מצב מקומי (Chrome Built-in AI / Ollama), נתוני הלמידה והתשובות מעובדים על המכשיר שלך בלבד ללא שליחה לענן.',
                      'In Local-Only mode (Chrome Built-in AI / Ollama), learning state and answers stay strictly on your device.',
                    )}
                  </li>
                  <li>
                    {t(
                      'בקשות ענן לעיבוד מסמכים, זיהוי כתב ותרגול מוגנות באימות חשבון אישי ובבידוד נתונים מלא לכל משתמש ב-Firestore.',
                      'Cloud document processing, handwriting analysis, and study data are isolated per user in Firestore.',
                    )}
                  </li>
                  <li>
                    {t(
                      'מפתחות גישה פרטיים נשמרים בצד השרת ואינם חשופים למשתמשים אחרים.',
                      'Server credentials remain isolated on the backend and are never exposed to client bundles.',
                    )}
                  </li>
                </ul>
              </div>
            </>
          )}

          {activeTab === 'terms' && (
            <>
              <div className="p-4 rounded-2xl bg-white border border-[#DFD8CA] space-y-2">
                <h3 className="font-bold text-[#093626]">
                  {t('גיבוי, שחזור ואחריות על סיסמת כספת', 'Backup, Recovery & Passphrase Responsibility')}
                </h3>
                <ul className="text-xs text-[#3D5247] space-y-1.5 ps-4 list-disc">
                  <li>
                    {t(
                      'בגלל ארכיטקטורת Zero-Knowledge, אובדן סיסמת הכספת מונע פתיחה של מעטפת הסוכן הפרטי — אין לנו עותק שלה ולא נוכל לשחזר אותה עבורך.',
                      'Because encryption is zero-knowledge, losing your vault passphrase prevents unlocking your encrypted agent vault — we do not store copies and cannot recover it.',
                    )}
                  </li>
                  <li>
                    {t(
                      'מומלץ לייצא מעת לעת גיבוי DNA JSON מ״גיבוי וייבוא כתב יד (DNA)״ בהגדרות.',
                      'We recommend periodically exporting a Handwriting DNA JSON backup from Settings.',
                    )}
                  </li>
                  <li>
                    {t(
                      'תכני הדגמה (אופטיקה, מבוא ללמידת מכונה, הסתברות) הם חומרי עזר לדוגמה וניתנים למחיקה או עריכה בכל עת.',
                      'Sample courses (Optics, Machine Learning, Probability, etc.) are demo materials that you can edit or delete anytime.',
                    )}
                  </li>
                </ul>
              </div>

              <div className="p-4 rounded-2xl bg-white border border-[#DFD8CA] space-y-2">
                <h3 className="font-bold text-[#093626]">
                  {t('מגבלות שימוש הוגן והעלאת קבצים', 'Fair Use & File Upload Limits')}
                </h3>
                <ul className="text-xs text-[#3D5247] space-y-1.5 ps-4 list-disc">
                  <li>
                    {t('גודל מקסימלי: קבצי PDF כבדים עד ', 'Maximum file sizes: large PDFs up to ')}
                    <span className="font-mono-num font-semibold">100MB</span>
                    {t(' (בעיבוד מקומי ופיצול עמודים בדפדפן) ותמונות/סריקות עד ', ' (client-side splitting) and images/scans up to ')}
                    <span className="font-mono-num font-semibold">12MB</span>
                    {t(' לקובץ.', ' per file.')}
                  </li>
                  <li>
                    {t(
                      'המערכת משמשת ככלי עזר לימודי ואינה מחליפה ייעוץ אקדמי, בחינה רשמית או אימות מקצועי של חישובים.',
                      'Ketav-Li is an academic study aid and does not replace official grading or formal verification.',
                    )}
                  </li>
                  <li>
                    {t(
                      'שירותי ה-AI בענן כפופים למכסות שימוש הוגן אוטומטיות לשמירה על יציבות וזמינות לכלל הלומדים.',
                      'Cloud AI endpoints apply automatic rate limits to maintain reliability for all learners.',
                    )}
                  </li>
                </ul>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-[#F4F1EA] border-t border-[#DFD8CA] flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-[#093626] hover:bg-[#0D4A35] text-white text-xs font-semibold cursor-pointer min-h-[38px]"
          >
            {t('הבנתי, סגור', 'Got it, Close')}
          </button>
        </div>
      </div>
    </div>
  );
}
