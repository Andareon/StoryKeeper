import { byName, byNumberDesc, CLUE_STATUSES, labelOf, normalizeSession } from '../domain.js'
import { campaignHash } from '../router.js'
import { createSaver } from '../services/autosave.js'
import { markCluesFound, savePlain } from '../services/persist.js'
import { confirmDelete } from '../ui/bits.js'
import {
  bindGo,
  bindSaver,
  block,
  field,
  icon,
  formatWhen,
  inp,
  picker,
  todayInput,
  readControls,
  readPicker,
  ta,
} from '../ui/html.js'
import { mountMaster } from '../ui/master.js'
import { mountRows } from '../ui/rows.js'

export function mountJournal(host, ctx) {
  return mountMaster(host, {
    title: 'Журнал сессий',
    createLabel: 'Сессия',
    emptyText: 'Сессий пока нет.',
    initialId: ctx.route.entityId,
    getItems: () => byNumberDesc(ctx.db.cache.sessions),
    itemTitle: (item) => item.title || `Сессия ${item.number || ''}`.trim(),
    itemMeta: (item) => [item.number ? `№ ${item.number}` : '', formatWhen(item.date)].filter((part) => part && part !== '—').join(' · '),
    hashFor: (id) => campaignHash(ctx.id, 'journal', id),
    replaceHash: (hash) => ctx.replaceHash(hash),
    onCreate: () => {
      const number = Math.max(0, ...ctx.db.cache.sessions.map((session) => Number(session.number) || 0)) + 1
      return savePlain(ctx.db, 'sessions', normalizeSession({
        number,
        date: todayInput(),
        title: `Сессия ${number}`,
      }))
    },
    renderDetail: (detail, item, api) => renderSession(detail, item, api, ctx),
  })
}

async function renderSession(host, item, api, ctx) {
  const clues = byName(ctx.db.cache.clues).map((clue) => ({
    id: clue.id,
    label: `${clue.name || 'Улика'} · ${labelOf(CLUE_STATUSES, clue.status)}`,
    href: campaignHash(ctx.id, 'clues', clue.id),
  }))
  host.innerHTML = `
    <div class="stack">
      ${block('Сессия', `
        <div class="split">
          ${field('Номер', inp('number', item.number, { type: 'number' }))}
          ${field('Дата', inp('date', item.date, { type: 'date', save: 'now' }))}
        </div>
        ${field('Краткое название', inp('title', item.title))}
        ${field('Что произошло', ta('description', item.description, 6))}
      `)}
      ${block('Важные события', '<div id="events"></div>')}
      ${block('Улики этой сессии', `
        <p class="hint">Отметка ставит статус «Найдено» на карточке. Снятие убирает улику только из этой сессии.</p>
        ${picker('foundClueIds', clues, item.foundClueIds)}
      `)}
      ${block('Принятые решения', '<div id="decisions"></div>')}
      ${block('Заметки ведущего', ta('notes', item.notes, 4))}
      <div class="danger-row"><button type="button" class="btn btn-danger" data-delete>${icon('trash-2')}Удалить сессию</button></div>
    </div>`
  const previousFound = new Set(item.foundClueIds || [])
  const saver = createSaver({
    async save(draft) {
      const nextFound = draft.foundClueIds || []
      const added = nextFound.filter((id) => !previousFound.has(id))
      await savePlain(ctx.db, 'sessions', draft)
      previousFound.clear()
      nextFound.forEach((id) => previousFound.add(id))
      item.foundClueIds = nextFound
      if (added.length) await markCluesFound(ctx.db, added)
    },
    onStatus: ctx.setStatus,
  })
  const events = mountRows(host.querySelector('#events'), {
    rows: item.events,
    addLabel: 'Событие',
    makeRow: () => ({ id: crypto.randomUUID(), text: '' }),
    onSave: (mode) => (mode === 'now' ? saver.immediate(collect()) : saver.schedule(collect())),
    fields: [{ key: 'text', kind: 'area', label: 'Событие', rows: 2 }],
  })
  const decisions = mountRows(host.querySelector('#decisions'), {
    rows: item.decisions,
    addLabel: 'Решение',
    makeRow: () => ({ id: crypto.randomUUID(), text: '' }),
    onSave: (mode) => (mode === 'now' ? saver.immediate(collect()) : saver.schedule(collect())),
    fields: [{ key: 'text', kind: 'area', label: 'Решение', rows: 2 }],
  })
  function collect() {
    events.read()
    decisions.read()
    const values = readControls(host, ['number', 'date', 'title', 'description', 'notes'])
    return {
      ...item,
      ...values,
      number: values.number === '' ? '' : Number(values.number),
      events: item.events,
      decisions: item.decisions,
      foundClueIds: readPicker(host, 'foundClueIds'),
    }
  }
  const unbindSaver = bindSaver(host, collect, saver)
  const unbindGo = bindGo(host, ctx.go)
  host.querySelector('[name="title"]').addEventListener('input', (event) => api.patchTitle(event.target.value))
  host.querySelector('[data-delete]').onclick = () => confirmDelete(ctx, saver, api, {
    title: 'Удалить сессию',
    text: 'Запись сессии будет удалена без восстановления.',
    store: 'sessions',
    id: item.id,
  })
  return async () => {
    unbindSaver()
    unbindGo()
    await saver.dispose()
  }
}
