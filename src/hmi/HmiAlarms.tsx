import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, BellRing, Check, Plus, Trash2 } from 'lucide-react';
import {
  newHmiId,
  normalizeTag,
  parseTag,
  type HmiAlarmCondition,
  type HmiAlarmDef,
  type HmiLang,
  type HmiProject,
} from './hmiTypes';
import {
  L,
  formatTime,
  hmiBtnStyle,
  hmiCardStyle,
  hmiColors,
  hmiInputStyle,
  hmiLabelStyle,
  tagBool,
  tagNum,
} from './hmiUtils';

export interface HmiAlarmsProps {
  lang: HmiLang;
  hmi: HmiProject;
  onChange: (h: HmiProject) => void;
  tagValues: Record<string, number | boolean>;
}

interface ActiveAlarm {
  defId: string;
  raisedAt: number;
  acked: boolean;
}

interface HistoryEntry {
  key: string;
  defId: string;
  tag: string;
  textFa: string;
  textEn: string;
  raisedAt: number;
  clearedAt: number | null;
  acked: boolean;
}

const HISTORY_MAX = 50;

export function isAlarmActive(
  def: HmiAlarmDef,
  tagValues: Record<string, number | boolean>,
): boolean {
  if (!def.tag || !parseTag(def.tag)) return false;
  switch (def.condition) {
    case 'true':
      return tagBool(tagValues, def.tag);
    case 'false':
      return !tagBool(tagValues, def.tag);
    case 'above':
      return tagNum(tagValues, def.tag) > (def.threshold ?? 0);
    case 'below':
      return tagNum(tagValues, def.tag) < (def.threshold ?? 0);
    default:
      return false;
  }
}

const CONDITIONS: { value: HmiAlarmCondition; fa: string; en: string }[] = [
  { value: 'true', fa: 'وقتی ۱ شد', en: 'When TRUE (1)' },
  { value: 'false', fa: 'وقتی ۰ شد', en: 'When FALSE (0)' },
  { value: 'above', fa: 'بزرگ‌تر از حد', en: 'Above limit' },
  { value: 'below', fa: 'کوچک‌تر از حد', en: 'Below limit' },
];

export const HmiAlarms: React.FC<HmiAlarmsProps> = ({ lang, hmi, onChange, tagValues }) => {
  const [active, setActive] = useState<Record<string, ActiveAlarm>>({});
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const prevActiveRef = useRef<Set<string>>(new Set());
  const hmiRef = useRef(hmi);
  hmiRef.current = hmi;

  const activeIds = useMemo(
    () => hmi.alarms.filter((d) => isAlarmActive(d, tagValues)).map((d) => d.id),
    [hmi.alarms, tagValues],
  );
  const activeKey = activeIds.slice().sort().join('|');

  // Track raise / clear transitions for timestamps, ack state and history.
  useEffect(() => {
    const now = Date.now();
    const current = new Set(activeKey ? activeKey.split('|') : []);
    const prev = prevActiveRef.current;
    const raised = [...current].filter((id) => !prev.has(id));
    const cleared = [...prev].filter((id) => !current.has(id));
    prevActiveRef.current = current;
    if (raised.length === 0 && cleared.length === 0) return;

    setActive((old) => {
      const next = { ...old };
      for (const id of raised) next[id] = { defId: id, raisedAt: now, acked: false };
      for (const id of cleared) delete next[id];
      return next;
    });

    setHistory((old) => {
      let next = old.map((h) =>
        h.clearedAt === null && cleared.includes(h.defId) ? { ...h, clearedAt: now } : h,
      );
      for (const id of raised) {
        const def = hmiRef.current.alarms.find((d) => d.id === id);
        if (!def) continue;
        next = [
          {
            key: `${id}_${now}`,
            defId: id,
            tag: normalizeTag(def.tag),
            textFa: def.textFa,
            textEn: def.textEn,
            raisedAt: now,
            clearedAt: null,
            acked: false,
          },
          ...next,
        ];
      }
      return next.slice(0, HISTORY_MAX);
    });
  }, [activeKey]);

  const acknowledge = (defId: string) => {
    setActive((old) =>
      old[defId] ? { ...old, [defId]: { ...old[defId], acked: true } } : old,
    );
    setHistory((old) =>
      old.map((h) => (h.defId === defId && h.clearedAt === null ? { ...h, acked: true } : h)),
    );
  };

  const updateDef = (id: string, patch: Partial<HmiAlarmDef>) => {
    onChange({
      ...hmi,
      alarms: hmi.alarms.map((d) => (d.id === id ? { ...d, ...patch } : d)),
    });
  };

  const addDef = () => {
    const def: HmiAlarmDef = {
      id: newHmiId('alm'),
      tag: 'Q0.0',
      condition: 'true',
      textFa: 'آلارم جدید',
      textEn: 'New alarm',
    };
    onChange({ ...hmi, alarms: [...hmi.alarms, def] });
  };

  const removeDef = (id: string) => {
    onChange({ ...hmi, alarms: hmi.alarms.filter((d) => d.id !== id) });
  };

  const activeList = hmi.alarms
    .filter((d) => active[d.id])
    .map((d) => ({ def: d, state: active[d.id] }))
    .sort((a, b) => b.state.raisedAt - a.state.raisedAt);
  const unackedCount = activeList.filter((a) => !a.state.acked).length;

  return (
    <div
      dir={lang === 'fa' ? 'rtl' : 'ltr'}
      style={{ display: 'flex', flexDirection: 'column', gap: 12, color: hmiColors.text, padding: 4 }}
    >
      {/* Active alarms */}
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          {unackedCount > 0 ? (
            <BellRing size={18} color={hmiColors.del} />
          ) : (
            <Bell size={18} color={hmiColors.muted} />
          )}
          <strong style={{ fontSize: 15 }}>{L(lang, 'آلارم‌های فعال', 'Active alarms')}</strong>
          {activeList.length > 0 && (
            <span
              style={{
                background: unackedCount > 0 ? hmiColors.del : hmiColors.button,
                color: '#fff',
                borderRadius: 999,
                fontSize: 11,
                fontWeight: 800,
                padding: '1px 8px',
              }}
            >
              {activeList.length}
            </span>
          )}
        </div>

        {activeList.length === 0 ? (
          <div
            style={{
              ...hmiCardStyle,
              textAlign: 'center',
              color: hmiColors.muted,
              fontSize: 13,
              padding: 16,
            }}
          >
            {L(lang, 'آلارم فعالی وجود ندارد.', 'No active alarms.')}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {activeList.map(({ def, state }) => (
              <div
                key={def.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  background: state.acked ? hmiColors.card : 'rgba(239,68,68,0.14)',
                  border: `1px solid ${state.acked ? hmiColors.border : hmiColors.del}`,
                  borderRadius: 10,
                  padding: '9px 12px',
                }}
              >
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    flexShrink: 0,
                    background: state.acked ? hmiColors.steel : hmiColors.del,
                    boxShadow: state.acked ? 'none' : `0 0 8px ${hmiColors.del}`,
                  }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 700 }} dir="auto">
                    {L(lang, def.textFa, def.textEn) || def.textEn || def.textFa}
                  </div>
                  <div style={{ fontSize: 11, color: hmiColors.muted }}>
                    <span dir="ltr" style={{ fontFamily: 'var(--font-mono, monospace)' }}>
                      {normalizeTag(def.tag)}
                    </span>
                    {' · '}
                    {L(lang, 'شروع: ', 'Raised: ')}
                    <span dir="ltr">{formatTime(state.raisedAt, lang)}</span>
                    {state.acked ? ` · ${L(lang, 'تأیید شده', 'Acknowledged')}` : ''}
                  </div>
                </div>
                {!state.acked && (
                  <button
                    type="button"
                    onClick={() => acknowledge(def.id)}
                    style={{ ...hmiBtnStyle, background: hmiColors.accent, borderColor: hmiColors.accent, color: '#fff' }}
                  >
                    <Check size={15} /> {L(lang, 'تأیید', 'Ack')}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Definitions editor */}
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <strong style={{ fontSize: 15 }}>{L(lang, 'تعریف آلارم‌ها', 'Alarm definitions')}</strong>
          <div style={{ flex: 1 }} />
          <button type="button" style={hmiBtnStyle} onClick={addDef}>
            <Plus size={15} /> {L(lang, 'آلارم جدید', 'New alarm')}
          </button>
        </div>

        {hmi.alarms.length === 0 ? (
          <div style={{ fontSize: 13, color: hmiColors.muted, textAlign: 'center', padding: 10 }}>
            {L(lang, 'هنوز آلارمی تعریف نشده است.', 'No alarms defined yet.')}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {hmi.alarms.map((def) => {
              const needsThreshold = def.condition === 'above' || def.condition === 'below';
              const tagValid = parseTag(def.tag) !== null;
              const isActive = !!active[def.id];
              return (
                <div key={def.id} style={{ ...hmiCardStyle, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                    <div style={{ width: 110 }}>
                      <span style={hmiLabelStyle}>{L(lang, 'تگ', 'Tag')}</span>
                      <input
                        dir="ltr"
                        style={{
                          ...hmiInputStyle,
                          fontFamily: 'var(--font-mono, monospace)',
                          borderColor: tagValid ? hmiColors.border : hmiColors.del,
                        }}
                        value={def.tag}
                        onChange={(e) => updateDef(def.id, { tag: e.target.value.toUpperCase() })}
                      />
                    </div>
                    <div style={{ minWidth: 150, flex: 1 }}>
                      <span style={hmiLabelStyle}>{L(lang, 'شرط', 'Condition')}</span>
                      <select
                        style={hmiInputStyle}
                        value={def.condition}
                        onChange={(e) => updateDef(def.id, { condition: e.target.value as HmiAlarmCondition })}
                      >
                        {CONDITIONS.map((c) => (
                          <option key={c.value} value={c.value}>
                            {L(lang, c.fa, c.en)}
                          </option>
                        ))}
                      </select>
                    </div>
                    {needsThreshold && (
                      <div style={{ width: 100 }}>
                        <span style={hmiLabelStyle}>{L(lang, 'حد (آستانه)', 'Threshold')}</span>
                        <input
                          dir="ltr"
                          type="number"
                          style={hmiInputStyle}
                          value={def.threshold ?? 0}
                          onChange={(e) => updateDef(def.id, { threshold: parseFloat(e.target.value) || 0 })}
                        />
                      </div>
                    )}
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        color: isActive ? hmiColors.del : hmiColors.muted,
                        paddingBottom: 8,
                      }}
                      dir="ltr"
                    >
                      {isActive ? '● ACTIVE' : '○ OK'}
                    </span>
                    <button
                      type="button"
                      style={{ ...hmiBtnStyle, color: hmiColors.del }}
                      onClick={() => removeDef(def.id)}
                      aria-label={L(lang, 'حذف آلارم', 'Delete alarm')}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: 140 }}>
                      <span style={hmiLabelStyle}>{L(lang, 'متن فارسی', 'Text (FA)')}</span>
                      <input
                        style={hmiInputStyle}
                        value={def.textFa}
                        onChange={(e) => updateDef(def.id, { textFa: e.target.value })}
                      />
                    </div>
                    <div style={{ flex: 1, minWidth: 140 }}>
                      <span style={hmiLabelStyle}>{L(lang, 'متن انگلیسی', 'Text (EN)')}</span>
                      <input
                        style={hmiInputStyle}
                        value={def.textEn}
                        onChange={(e) => updateDef(def.id, { textEn: e.target.value })}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* History */}
      <div>
        <strong style={{ fontSize: 15, display: 'block', marginBottom: 8 }}>
          {L(lang, `تاریخچه (آخرین ${HISTORY_MAX} مورد)`, `History (last ${HISTORY_MAX})`)}
        </strong>
        {history.length === 0 ? (
          <div style={{ fontSize: 13, color: hmiColors.muted, textAlign: 'center', padding: 10 }}>
            {L(lang, 'هنوز رویدادی ثبت نشده است.', 'No events recorded yet.')}
          </div>
        ) : (
          <div style={{ ...hmiCardStyle, padding: 0, overflow: 'hidden' }}>
            {history.map((h, i) => (
              <div
                key={h.key}
                style={{
                  display: 'flex',
                  gap: 10,
                  alignItems: 'center',
                  padding: '8px 12px',
                  borderTop: i === 0 ? 'none' : `1px solid ${hmiColors.border}`,
                  fontSize: 12,
                }}
              >
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    flexShrink: 0,
                    background: h.clearedAt === null ? hmiColors.del : hmiColors.run,
                  }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <span dir="auto" style={{ fontWeight: 600 }}>
                    {L(lang, h.textFa, h.textEn) || h.textEn || h.textFa}
                  </span>{' '}
                  <span dir="ltr" style={{ fontFamily: 'var(--font-mono, monospace)', color: hmiColors.muted }}>
                    {h.tag}
                  </span>
                </div>
                <div dir="ltr" style={{ color: hmiColors.muted, textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {formatTime(h.raisedAt, lang)}
                  {h.clearedAt !== null ? ` → ${formatTime(h.clearedAt, lang)}` : ''}
                  {h.acked ? ' ✓' : ''}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default HmiAlarms;
