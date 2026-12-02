import { MAX_IMAGE_BYTES } from '../domain.js'
import { esc, icon, mountIcons, objectUrl } from './html.js'
import { toast } from './toast.js'

export function mountGallery(container, { db, ids, multiple, onChange, variant = 'default' }) {
  const state = { ids: [...(ids || []).filter(Boolean)] }
  let urls = []
  const portrait = variant === 'portrait'

  function revoke() {
    for (const url of urls) URL.revokeObjectURL(url)
    urls = []
  }

  async function paint() {
    revoke()
    const thumbs = []
    for (const id of state.ids) {
      const image = await db.getImage(id)
      const url = objectUrl(image)
      if (url) urls.push(url)
      const ratio = portrait && url ? await readImageRatio(url) : ''
      thumbs.push({ id, url, name: image?.name || 'Изображение', ratio })
    }
    container.innerHTML = portrait ? portraitHtml(thumbs) : defaultHtml(thumbs)
    mountIcons(container)
    container.querySelectorAll('[data-remove]').forEach((button) => {
      button.onclick = async () => {
        const id = button.dataset.remove
        state.ids = state.ids.filter((item) => item !== id)
        await db.deleteImage(id)
        onChange([...state.ids])
        await paint()
      }
    })
    const input = container.querySelector('input[type="file"]')
    if (!input) return
    input.onchange = async () => {
      const file = input.files?.[0]
      input.value = ''
      if (!file) return
      if (!file.type.startsWith('image/')) {
        toast('Нужен файл изображения.', 'error')
        return
      }
      if (file.size > MAX_IMAGE_BYTES) {
        toast('Изображение больше 15 МБ. Выберите файл меньше.', 'error')
        return
      }
      try {
        const image = await db.putImage({
          data: await file.arrayBuffer(),
          mime: file.type,
          name: file.name,
        })
        if (multiple) state.ids.push(image.id)
        else {
          const previous = state.ids[0]
          state.ids = [image.id]
          if (previous && previous !== image.id) await db.deleteImage(previous)
        }
        onChange([...state.ids])
        await paint()
      } catch (error) {
        toast(error.message || 'Не удалось сохранить изображение.', 'error')
      }
    }
  }

  function defaultHtml(thumbs) {
    return `
      <div class="gallery">
        ${thumbs.map((thumb) => `
          <figure class="thumb">
            ${thumb.url ? `<img src="${esc(thumb.url)}" alt="${esc(thumb.name)}">` : '<div class="cover-fallback">Нет файла</div>'}
            <button type="button" class="icon-btn" data-remove="${esc(thumb.id)}" aria-label="Убрать изображение">${icon('x')}</button>
          </figure>`).join('')}
        <label class="thumb thumb-add">
          ${icon('image-plus')}
          <span>${multiple ? 'Добавить' : (state.ids.length ? 'Заменить' : 'Загрузить')}</span>
          <input type="file" accept="image/*" hidden>
        </label>
      </div>`
  }

  function portraitHtml(thumbs) {
    const thumb = thumbs[0]
    const hasImage = Boolean(thumb?.url)
    const action = hasImage ? 'Заменить' : 'Загрузить'
    const ratio = thumb?.ratio || '4 / 5'
    return `
      <div class="gallery gallery-portrait">
        <figure class="thumb thumb-portrait${hasImage ? '' : ' is-empty'}" style="--portrait-ratio: ${esc(ratio)}">
          ${hasImage
            ? `<img src="${esc(thumb.url)}" alt="${esc(thumb.name)}">`
            : `<div class="portrait-empty" aria-hidden="true">${icon('image')}</div>`}
          ${hasImage
            ? `<button type="button" class="icon-btn portrait-remove" data-remove="${esc(thumb.id)}" aria-label="Убрать изображение">${icon('x')}</button>`
            : ''}
          <label class="portrait-action">
            ${icon('image-plus')}
            <span>${action}</span>
            <input type="file" accept="image/*" hidden>
          </label>
        </figure>
      </div>`
  }

  return {
    read: () => [...state.ids],
    paint,
    destroy() {
      revoke()
    },
  }
}

function readImageRatio(url) {
  return new Promise((resolve) => {
    const picture = new Image()
    picture.onload = () => {
      const width = picture.naturalWidth || 4
      const height = picture.naturalHeight || 5
      resolve(`${width} / ${height}`)
    }
    picture.onerror = () => resolve('4 / 5')
    picture.src = url
  })
}
