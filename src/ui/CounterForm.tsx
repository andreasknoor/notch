import { useState, type FormEvent } from 'react'
import * as repo from '../db/repo'
import { MORE_COLORS, PALETTE } from '../domain/palette'
import type { Category, Counter, GoalPeriod } from '../domain/types'
import { useI18n } from '../i18n'
import { Icon } from './components'
import { goBack, navigate } from './hooks'

const NEW = '__new__'

export function CounterForm({ counter, categories }: { counter?: Counter; categories: Category[] }) {
  const { t } = useI18n()
  const [name, setName] = useState(counter?.name ?? '')
  const [description, setDescription] = useState(counter?.description ?? '')
  const [color, setColor] = useState<string>(counter?.color ?? PALETTE[0].value)
  const [categoryId, setCategoryId] = useState(counter?.categoryId ?? '')
  const [categoryName, setCategoryName] = useState('')
  const [step, setStep] = useState(String(counter?.step ?? 1))
  const [goalPeriod, setGoalPeriod] = useState<GoalPeriod | ''>(counter?.goal?.period ?? '')
  const [target, setTarget] = useState(String(counter?.goal?.target ?? 5))
  const [saving, setSaving] = useState(false)
  const [more, setMore] = useState(false)
  // a chosen colour of the second set must stay visible
  const extraChosen = MORE_COLORS.some((p) => p.value === color)
  const showMore = more || extraChosen

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim() || saving) return
    setSaving(true)
    let category: string | undefined = categoryId || undefined
    if (categoryId === NEW) {
      category = categoryName.trim() ? await repo.createCategory(categoryName) : undefined
    }
    const input = {
      name: name.trim(),
      description: description.trim() || undefined,
      color,
      categoryId: category,
      step: Number(step),
      goal: goalPeriod ? { period: goalPeriod, target: Number(target) } : undefined,
    }
    if (counter) await repo.updateCounter(counter.id, input)
    else await repo.createCounter(input)
    goBack()
  }

  return (
    <main className="screen">
      <header className="screen-head">
        <button type="button" className="round" aria-label={t('common.back')} onClick={() => goBack()}>
          <Icon name="left" size={18} />
        </button>
        <h1>{counter ? t('form.editTitle') : t('form.newTitle')}</h1>
      </header>

      <form className="card form" onSubmit={submit}>
        <label>
          {t('form.name')}
          <input required maxLength={80} autoFocus={!counter} value={name} onChange={(e) => setName(e.target.value)} />
        </label>

        <label>
          {t('form.description')}
          <input maxLength={120} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>

        <fieldset>
          <legend>{t('form.color')}</legend>
          <div className="swatches">
            {[...PALETTE, ...(showMore ? MORE_COLORS : [])].map((p) => (
              <label key={p.value} style={{ background: p.value }}>
                <input
                  type="radio"
                  name="color"
                  aria-label={t(`color.${p.key}`)}
                  checked={color === p.value}
                  onChange={() => setColor(p.value)}
                />
              </label>
            ))}
          </div>
          {!extraChosen && (
            <button type="button" className="button" aria-expanded={more} onClick={() => setMore(!more)}>
              {more ? t('form.fewerColors') : t('form.moreColors')}
            </button>
          )}
        </fieldset>

        <label>
          {t('form.category')}
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">{t('form.noCategory')}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value={NEW}>{t('form.newCategory')}</option>
          </select>
        </label>
        {categoryId === NEW && (
          <label>
            {t('form.categoryName')}
            <input required maxLength={60} value={categoryName} onChange={(e) => setCategoryName(e.target.value)} />
          </label>
        )}

        <label>
          {t('form.step')}
          <input
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={1000}
            step={1}
            value={step}
            onChange={(e) => setStep(e.target.value)}
          />
        </label>

        <label>
          {t('form.goal')}
          <select value={goalPeriod} onChange={(e) => setGoalPeriod(e.target.value as GoalPeriod | '')}>
            <option value="">{t('form.goalNone')}</option>
            {(['day', 'week', 'month'] as const).map((p) => (
              <option key={p} value={p}>
                {t(`form.goal.${p}`)}
              </option>
            ))}
          </select>
        </label>
        {goalPeriod && (
          <label>
            {t('form.target')}
            <input
              type="number"
              inputMode="numeric"
              required
              min={1}
              max={100000}
              step={1}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            />
          </label>
        )}

        <button type="submit" className="button primary" disabled={!name.trim() || saving}>
          {t('common.save')}
        </button>
        {counter && (
          <button
            type="button"
            className="button"
            onClick={() => void repo.updateCounter(counter.id, { archived: true }).then(() => navigate('', true))}
          >
            {t('form.archive')}
          </button>
        )}
      </form>
    </main>
  )
}
