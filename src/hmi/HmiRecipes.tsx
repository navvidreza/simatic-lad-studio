import React, { useState } from 'react';
import { Camera, Check, Play, Plus, Trash2 } from 'lucide-react';
import {
  isBitTag,
  newHmiId,
  normalizeTag,
  parseTag,
  type HmiLang,
  type HmiProject,
  type HmiRecipe,
} from './hmiTypes';
import {
  L,
  hmiBtnStyle,
  hmiCardStyle,
  hmiColors,
  hmiInputStyle,
  hmiLabelStyle,
  tagBool,
  tagNum,
} from './hmiUtils';

export interface HmiRecipesProps {
  lang: HmiLang;
  hmi: HmiProject;
  onChange: (h: HmiProject) => void;
  tagValues: Record<string, number | boolean>;
  onTagWrite: (tag: string, value: number | boolean) => void;
}

export const HmiRecipes: React.FC<HmiRecipesProps> = ({
  lang,
  hmi,
  onChange,
  tagValues,
  onTagWrite,
}) => {
  const [newTagByRecipe, setNewTagByRecipe] = useState<Record<string, string>>({});
  const [appliedId, setAppliedId] = useState<string | null>(null);

  const updateRecipe = (id: string, patch: Partial<HmiRecipe>) => {
    onChange({
      ...hmi,
      recipes: hmi.recipes.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  const addRecipe = () => {
    const n = hmi.recipes.length + 1;
    const recipe: HmiRecipe = {
      id: newHmiId('rcp'),
      nameFa: `رسپی ${n}`,
      nameEn: `Recipe ${n}`,
      values: { MW12: 0 },
    };
    onChange({ ...hmi, recipes: [...hmi.recipes, recipe] });
  };

  const deleteRecipe = (id: string) => {
    onChange({ ...hmi, recipes: hmi.recipes.filter((r) => r.id !== id) });
  };

  const setRowValue = (recipe: HmiRecipe, tag: string, value: number | boolean) => {
    updateRecipe(recipe.id, { values: { ...recipe.values, [tag]: value } });
  };

  const removeRow = (recipe: HmiRecipe, tag: string) => {
    const values = { ...recipe.values };
    delete values[tag];
    updateRecipe(recipe.id, { values });
  };

  const addRow = (recipe: HmiRecipe) => {
    const raw = (newTagByRecipe[recipe.id] ?? '').trim();
    const parsed = parseTag(raw);
    if (!parsed) return;
    const tag = parsed.normalized;
    if (tag in recipe.values) return;
    const current =
      parsed.kind === 'bit' ? tagBool(tagValues, tag) : tagNum(tagValues, tag);
    updateRecipe(recipe.id, { values: { ...recipe.values, [tag]: current } });
    setNewTagByRecipe((old) => ({ ...old, [recipe.id]: '' }));
  };

  /** Snapshot the live PLC values of every tag row in this recipe. */
  const captureCurrent = (recipe: HmiRecipe) => {
    const values: Record<string, number | boolean> = {};
    for (const tag of Object.keys(recipe.values)) {
      values[tag] = isBitTag(tag) ? tagBool(tagValues, tag) : tagNum(tagValues, tag);
    }
    updateRecipe(recipe.id, { values });
  };

  /** Write every stored value into PLC memory. */
  const applyRecipe = (recipe: HmiRecipe) => {
    for (const [tag, value] of Object.entries(recipe.values)) {
      onTagWrite(normalizeTag(tag), value);
    }
    setAppliedId(recipe.id);
    window.setTimeout(() => setAppliedId((cur) => (cur === recipe.id ? null : cur)), 2000);
  };

  return (
    <div
      dir={lang === 'fa' ? 'rtl' : 'ltr'}
      style={{ display: 'flex', flexDirection: 'column', gap: 12, color: hmiColors.text, padding: 4 }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <strong style={{ fontSize: 15 }}>{L(lang, 'رسپی‌ها', 'Recipes')}</strong>
        <div style={{ flex: 1 }} />
        <button type="button" style={hmiBtnStyle} onClick={addRecipe}>
          <Plus size={15} /> {L(lang, 'رسپی جدید', 'New recipe')}
        </button>
      </div>

      <div style={{ fontSize: 12, color: hmiColors.muted }}>
        {L(
          lang,
          'رسپی مجموعه‌ای از مقادیر تگ‌هاست؛ با «اعمال» همهٔ آن‌ها یکجا در حافظه PLC نوشته می‌شوند و با «ثبت مقادیر فعلی» مقادیر زندهٔ تگ‌های انتخاب‌شده ذخیره می‌شوند.',
          'A recipe is a set of tag values. Apply writes them all into PLC memory at once; Capture stores the live values of the chosen tags.',
        )}
      </div>

      {hmi.recipes.length === 0 ? (
        <div style={{ ...hmiCardStyle, textAlign: 'center', color: hmiColors.muted, fontSize: 13, padding: 16 }}>
          {L(lang, 'هنوز رسپی‌ای ساخته نشده است.', 'No recipes yet.')}
        </div>
      ) : (
        hmi.recipes.map((recipe) => {
          const rows = Object.entries(recipe.values);
          const newTag = newTagByRecipe[recipe.id] ?? '';
          const newTagValid = newTag.trim() === '' || parseTag(newTag) !== null;
          const applied = appliedId === recipe.id;
          return (
            <div key={recipe.id} style={{ ...hmiCardStyle, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* Header: names + actions */}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <div style={{ flex: 1, minWidth: 130 }}>
                  <span style={hmiLabelStyle}>{L(lang, 'نام رسپی (فارسی)', 'Recipe name (FA)')}</span>
                  <input
                    style={hmiInputStyle}
                    value={recipe.nameFa}
                    onChange={(e) => updateRecipe(recipe.id, { nameFa: e.target.value })}
                  />
                </div>
                <div style={{ flex: 1, minWidth: 130 }}>
                  <span style={hmiLabelStyle}>{L(lang, 'نام رسپی (انگلیسی)', 'Recipe name (EN)')}</span>
                  <input
                    style={hmiInputStyle}
                    value={recipe.nameEn}
                    onChange={(e) => updateRecipe(recipe.id, { nameEn: e.target.value })}
                  />
                </div>
                <button
                  type="button"
                  style={{ ...hmiBtnStyle, color: hmiColors.del }}
                  onClick={() => deleteRecipe(recipe.id)}
                  aria-label={L(lang, 'حذف رسپی', 'Delete recipe')}
                >
                  <Trash2 size={15} />
                </button>
              </div>

              {/* Tag rows */}
              {rows.length === 0 ? (
                <div style={{ fontSize: 12, color: hmiColors.muted }}>
                  {L(lang, 'تگی در این رسپی نیست؛ پایین اضافه کنید.', 'No tags in this recipe; add one below.')}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {rows.map(([tag, value]) => {
                    const bit = isBitTag(tag) || typeof value === 'boolean';
                    const live = bit ? tagBool(tagValues, tag) : tagNum(tagValues, tag);
                    return (
                      <div
                        key={tag}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          background: hmiColors.bar,
                          border: `1px solid ${hmiColors.border}`,
                          borderRadius: 10,
                          padding: '7px 10px',
                        }}
                      >
                        <span
                          dir="ltr"
                          style={{
                            fontFamily: 'var(--font-mono, monospace)',
                            fontWeight: 700,
                            fontSize: 13,
                            minWidth: 64,
                          }}
                        >
                          {tag}
                        </span>
                        <span style={{ fontSize: 11, color: hmiColors.muted }}>
                          {L(lang, 'فعلی: ', 'live: ')}
                          <span dir="ltr" style={{ fontFamily: 'var(--font-mono, monospace)' }}>
                            {bit ? (live ? '1' : '0') : String(live)}
                          </span>
                        </span>
                        <div style={{ flex: 1 }} />
                        {bit ? (
                          <button
                            type="button"
                            onClick={() => setRowValue(recipe, tag, !value)}
                            style={{
                              ...hmiBtnStyle,
                              minWidth: 64,
                              fontFamily: 'var(--font-mono, monospace)',
                              fontWeight: 800,
                              background: value ? hmiColors.run : hmiColors.button,
                              borderColor: value ? hmiColors.run : hmiColors.border,
                              color: value ? '#0B1F12' : hmiColors.text,
                            }}
                            dir="ltr"
                          >
                            {value ? '1 · ON' : '0 · OFF'}
                          </button>
                        ) : (
                          <input
                            dir="ltr"
                            type="number"
                            style={{ ...hmiInputStyle, width: 110, textAlign: 'center' }}
                            value={typeof value === 'number' ? value : 0}
                            onChange={(e) =>
                              setRowValue(recipe, tag, parseFloat(e.target.value) || 0)
                            }
                          />
                        )}
                        <button
                          type="button"
                          style={{ ...hmiBtnStyle, padding: '5px 8px', color: hmiColors.del }}
                          onClick={() => removeRow(recipe, tag)}
                          aria-label={L(lang, 'حذف تگ', 'Remove tag')}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Add tag row */}
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <div style={{ width: 160 }}>
                  <span style={hmiLabelStyle}>{L(lang, 'افزودن تگ (M0.0 / MW10)', 'Add tag (M0.0 / MW10)')}</span>
                  <input
                    dir="ltr"
                    style={{
                      ...hmiInputStyle,
                      fontFamily: 'var(--font-mono, monospace)',
                      borderColor: newTagValid ? hmiColors.border : hmiColors.del,
                    }}
                    value={newTag}
                    placeholder="MW14"
                    onChange={(e) =>
                      setNewTagByRecipe((old) => ({ ...old, [recipe.id]: e.target.value.toUpperCase() }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') addRow(recipe);
                    }}
                  />
                </div>
                <button
                  type="button"
                  style={hmiBtnStyle}
                  disabled={!newTag.trim() || !newTagValid}
                  onClick={() => addRow(recipe)}
                >
                  <Plus size={15} /> {L(lang, 'افزودن', 'Add')}
                </button>
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  style={hmiBtnStyle}
                  onClick={() => captureCurrent(recipe)}
                  disabled={rows.length === 0}
                >
                  <Camera size={15} /> {L(lang, 'ثبت مقادیر فعلی', 'Capture current values')}
                </button>
                <button
                  type="button"
                  style={{
                    ...hmiBtnStyle,
                    background: applied ? hmiColors.accent : hmiColors.run,
                    borderColor: applied ? hmiColors.accent : hmiColors.run,
                    color: applied ? '#fff' : '#0B1F12',
                    fontWeight: 800,
                  }}
                  onClick={() => applyRecipe(recipe)}
                  disabled={rows.length === 0}
                >
                  {applied ? <Check size={15} /> : <Play size={15} />}
                  {applied ? L(lang, 'اعمال شد', 'Applied') : L(lang, 'اعمال رسپی', 'Apply recipe')}
                </button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
};

export default HmiRecipes;
