import { afterEach, describe, expect, test } from 'bun:test'

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import axe from 'axe-core'

import { Uploader } from '../components/Uploader'

afterEach(cleanup)

function makeFile(
  name: string,
  options: { size?: number; type?: string; lastModified?: number } = {}
): File {
  const file = new File(['contenu'], name, {
    type: options.type ?? 'text/plain',
    lastModified: options.lastModified ?? 1
  })

  if (options.size !== undefined) {
    Object.defineProperty(file, 'size', { value: options.size })
  }

  return file
}

const settle = () =>
  act(async () => {
    await Bun.sleep(0)
  })

async function drop(zone: HTMLElement, files: File[]) {
  await act(async () => {
    fireEvent.drop(zone, {
      dataTransfer: {
        files,
        items: files.map(file => ({
          kind: 'file',
          type: file.type,
          getAsFile: () => file
        })),
        types: ['Files']
      }
    })

    await Bun.sleep(0)
  })
}

const zoneOf = (container: HTMLElement) =>
  (container.querySelector('input[type="file"]') as HTMLInputElement)
    .parentElement as HTMLElement

/**
 * `color-contrast` est désactivé : happy-dom ne calcule ni peinture ni ratio.
 * Les contrastes sont tenus par les tokens `--rt-*`, testés dans core.
 */
const audit = async (node: HTMLElement) => {
  const results = await axe.run(node, {
    rules: { 'color-contrast': { enabled: false } }
  })

  return results.violations.map(violation => ({
    id: violation.id,
    nodes: violation.nodes.map(node => node.target.join(' '))
  }))
}

describe('Uploader', () => {
  test('parle anglais par défaut, comme le reste de la gamme', () => {
    render(<Uploader />)

    expect(screen.getByText('Drag and drop your files here')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Browse' })).toBeDefined()
    expect(screen.getByText('No files')).toBeDefined()
  })

  test('suit la prop locale', () => {
    render(<Uploader locale="fr" />)

    expect(screen.getByText('Glissez-déposez vos fichiers ici')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Parcourir' })).toBeDefined()
  })

  test('rappelle les formats et la taille maximale', () => {
    render(
      <Uploader
        accept="image/*,.pdf"
        allowedExtensions={['png']}
        maxFileSize={5 * 1024 * 1024}
        locale="fr"
      />
    )

    expect(
      screen.getByText(/Formats acceptés : image\/\*, PDF, PNG/)
    ).toBeDefined()
    expect(screen.getByText(/Taille maximale : 5 MB/)).toBeDefined()
  })

  test('masque les rappels avec hideHints', () => {
    render(<Uploader accept="image/*" locale="fr" hideHints />)

    expect(screen.queryByText(/Formats acceptés/)).toBeNull()
  })

  test('ajoute un fichier déposé et le retire', async () => {
    const { container } = render(<Uploader locale="fr" />)

    await drop(zoneOf(container), [makeFile('notes.txt')])
    await settle()

    expect(screen.getByText('notes.txt')).toBeDefined()
    expect(screen.getByText('1 fichier')).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Retirer notes.txt' }))

    expect(screen.queryByText('notes.txt')).toBeNull()
    expect(screen.getByText('Aucun fichier')).toBeDefined()
  })

  test('range les pièces jointes en cartes sur des colonnes responsives', async () => {
    const { container } = render(<Uploader locale="fr" layout="cards" />)

    await drop(zoneOf(container), [makeFile('notes.txt')])
    await settle()

    const list = container.querySelector('ul[aria-label]') as HTMLElement

    expect(list.className).toContain('grid')
    expect(list.className).toContain('sm:grid-cols-2')
    expect(list.className).toContain('lg:grid-cols-3')
    expect(
      container.querySelector('[data-layout="cards"]')?.textContent
    ).toContain('notes.txt')
  })

  test('garde la liste en lignes par défaut', async () => {
    const { container } = render(<Uploader locale="fr" />)

    await drop(zoneOf(container), [makeFile('notes.txt')])
    await settle()

    const list = container.querySelector('ul[aria-label]') as HTMLElement

    expect(list.className).toContain('flex-col')
    expect(
      container.querySelector('[data-layout="list"]')?.textContent
    ).toContain('notes.txt')
  })

  test('affiche un refus traduit', async () => {
    const { container } = render(<Uploader maxFileSize={1024} locale="fr" />)

    await drop(zoneOf(container), [makeFile('archive.zip', { size: 2048 })])

    const alert = screen.getByRole('alert')

    expect(alert.textContent).toContain('Fichiers refusés')
    expect(alert.textContent).toContain(
      '« archive.zip » dépasse la limite de 1 kB.'
    )
  })

  test('expose la progression pendant le téléversement', async () => {
    let release: (() => void) | undefined

    const { container } = render(
      <Uploader
        locale="fr"
        uploadFile={() =>
          new Promise<void>(resolve => {
            release = resolve
          })
        }
      />
    )

    await drop(zoneOf(container), [makeFile('notes.txt')])

    const bar = screen.getByRole('progressbar')

    expect(bar.getAttribute('aria-valuenow')).toBe('0')
    expect(screen.getByText('Téléversement…')).toBeDefined()

    await act(async () => {
      release?.()
      await Bun.sleep(0)
    })

    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(screen.getByText('Téléversé')).toBeDefined()
  })

  test('propose de réessayer après un échec', async () => {
    let attempt = 0

    const { container } = render(
      <Uploader
        locale="fr"
        uploadFile={async () => {
          attempt += 1

          if (attempt === 1) throw new Error('Serveur injoignable')

          return undefined
        }}
      />
    )

    await drop(zoneOf(container), [makeFile('notes.txt')])
    await settle()

    expect(screen.getByText('Serveur injoignable')).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    await settle()

    expect(attempt).toBe(2)
    expect(screen.queryByText('Serveur injoignable')).toBeNull()
    expect(screen.getByText('Téléversé')).toBeDefined()
  })

  test('désactivé : bouton et input inactifs', () => {
    const { container } = render(<Uploader locale="fr" disabled />)

    expect(
      (screen.getByRole('button', { name: 'Parcourir' }) as HTMLButtonElement)
        .disabled
    ).toBe(true)
    expect(
      (container.querySelector('input[type="file"]') as HTMLInputElement)
        .disabled
    ).toBe(true)
  })

  test('accepte le collage depuis le presse-papiers', async () => {
    const { container } = render(<Uploader locale="fr" />)
    const zone = zoneOf(container)

    await act(async () => {
      fireEvent.paste(zone, {
        clipboardData: {
          files: [makeFile('capture.png', { type: 'image/png' })]
        }
      })
      await Bun.sleep(0)
    })

    expect(screen.getByText('capture.png')).toBeDefined()
  })

  test('zone accessible et liste sans violation axe', async () => {
    const { container } = render(
      <Uploader
        locale="fr"
        title="Pièces jointes"
        description="Factures et justificatifs"
        accept="image/*"
        maxFileSize={2048}
      />
    )

    await drop(zoneOf(container), [
      makeFile('photo.png', { type: 'image/png', size: 1024 }),
      makeFile('gros.png', { type: 'image/png', size: 4096 })
    ])
    await settle()

    expect(await audit(container)).toEqual([])
  })
})
