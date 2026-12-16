import { useCallback, useId, useRef, useState } from 'react'
import type { ClipboardEvent, DragEvent, ReactNode } from 'react'

import { cn } from '@rouftomb/core'
import type { MessageOverrides, Translator } from '@rouftomb/core'

import { formatBytes } from '../format'
import { useUploaderTranslator } from '../i18n'
import { describeAccept, describeIssue, describeStatus } from '../messages'
import type { FileRejection } from '../validation'
import type { UploadFile, UseFileUploadOptions } from '../types'
import { useFileUpload } from '../useFileUpload'

export interface UploaderProps<
  Result = unknown
> extends UseFileUploadOptions<Result> {
  /** Titre au-dessus de la zone de dépôt. */
  title?: ReactNode
  /** Texte d'aide sous le titre. */
  description?: ReactNode
  /** Contenu ajouté sous la liste (bouton d'envoi global, mentions…). */
  footer?: ReactNode
  locale?: string
  /** Surcharges de libellés, fusionnées avec le dictionnaire de la locale. */
  messages?: MessageOverrides
  disabled?: boolean
  /** Autoriser plusieurs fichiers. Défaut : `true`. */
  multiple?: boolean
  /** Attribut `name` de l'input, pour les formulaires. */
  name?: string
  /** Id de l'input ; généré sinon. */
  id?: string
  /** Rendu personnalisé du contenu d'une ligne ; les actions restent gérées. */
  renderFile?: (file: UploadFile<Result>, t: Translator) => ReactNode
  /** Masquer le rappel des formats et de la taille. */
  hideHints?: boolean
  /**
   * Disposition des pièces jointes : `list` (défaut) en lignes, ou `cards` en
   * cartes sur une, deux ou trois colonnes selon la largeur.
   */
  layout?: 'list' | 'cards'
  className?: string
  dropZoneClassName?: string
  listClassName?: string
}

function Spinner() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      className="size-4 shrink-0"
    >
      <path d="M21 12a9 9 0 1 1-6.2-8.6" />
    </svg>
  )
}

function FileIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-4 shrink-0"
    >
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
    </svg>
  )
}

function UploadIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-8 text-[var(--rt-color-foreground-muted,#64748b)]"
    >
      <path d="M12 16V4" />
      <path d="m7 9 5-5 5 5" />
      <path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </svg>
  )
}

function RetryIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-4"
    >
      <path d="M3 12a9 9 0 1 0 3-6.7" />
      <path d="M3 4v5h5" />
    </svg>
  )
}

function CrossIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-4"
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

const iconButton = cn(
  'inline-flex size-7 items-center justify-center rounded-[var(--rt-radius-sm,0.25rem)]',
  'text-[var(--rt-color-foreground-muted,#64748b)] transition-colors',
  'hover:bg-[var(--rt-color-surface-muted,#f8fafc)] hover:text-[var(--rt-color-foreground,#0f172a)]',
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2',
  'focus-visible:outline-[var(--rt-color-focus,#93c5fd)]'
)

interface FileRowProps<Result> {
  entry: UploadFile<Result>
  t: Translator
  locale?: string
  layout?: 'list' | 'cards'
  content?: ReactNode
  onRemove: (id: string) => void
  onRetry: (id: string) => void
  onCancel: (id: string) => void
}

function FileRow<Result>({
  entry,
  t,
  locale,
  layout = 'list',
  content,
  onRemove,
  onRetry,
  onCancel
}: FileRowProps<Result>) {
  const percent = Math.round(entry.progress * 100)
  const active = entry.status === 'uploading' || entry.status === 'queued'
  const isCard = layout === 'cards'

  const media = entry.previewUrl ? (
    <img
      src={entry.previewUrl}
      alt=""
      className={cn(
        'shrink-0 rounded-[var(--rt-radius-sm,0.25rem)] object-cover',
        isCard ? 'h-24 w-full' : 'size-10'
      )}
    />
  ) : (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-[var(--rt-radius-sm,0.25rem)] bg-[var(--rt-color-surface-muted,#f8fafc)] text-[var(--rt-color-foreground-muted,#64748b)]">
      {active ? <Spinner /> : <FileIcon />}
    </span>
  )

  const details = (
    <div className="min-w-0 flex-1">
      {content ?? (
        <>
          <p
            className={cn(
              'text-sm font-medium text-[var(--rt-color-foreground,#0f172a)]',
              isCard ? 'line-clamp-2 break-words' : 'truncate'
            )}
            title={entry.name}
          >
            {entry.name}
          </p>
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-[var(--rt-color-foreground-muted,#64748b)]">
            <span className="tabular-nums">
              {formatBytes(entry.size, locale)}
            </span>
            <span aria-hidden="true">·</span>
            <span>{describeStatus(entry.status, t)}</span>
            {entry.status === 'uploading' ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{percent} %</span>
              </>
            ) : null}
          </p>
        </>
      )}

      {entry.status === 'uploading' ? (
        <div
          role="progressbar"
          aria-label={t('uploadProgress', { name: entry.name })}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="mt-1 h-1.5 w-full overflow-hidden rounded-[var(--rt-radius-full,9999px)] bg-[var(--rt-color-border,#e2e8f0)]"
        >
          <div
            className="h-full rounded-[var(--rt-radius-full,9999px)] bg-[var(--rt-color-primary,#2563eb)] transition-[width] duration-150"
            style={{ width: `${percent}%` }}
          />
        </div>
      ) : null}

      {entry.error ? (
        <p
          role="alert"
          className="mt-1 text-xs text-[var(--rt-color-danger,#dc2626)]"
        >
          {entry.error}
        </p>
      ) : null}
    </div>
  )

  const actions = (
    <div
      className={cn(
        'flex shrink-0 items-center gap-1',
        isCard && 'justify-end'
      )}
    >
      {entry.status === 'error' || entry.status === 'canceled' ? (
        <button
          type="button"
          onClick={() => onRetry(entry.id)}
          aria-label={t('retry')}
          title={t('retry')}
          className={iconButton}
        >
          <RetryIcon />
        </button>
      ) : null}

      {active ? (
        <button
          type="button"
          onClick={() => onCancel(entry.id)}
          aria-label={t('cancelUpload')}
          title={t('cancelUpload')}
          className={iconButton}
        >
          <CrossIcon />
        </button>
      ) : null}

      <button
        type="button"
        onClick={() => onRemove(entry.id)}
        aria-label={t('removeFile', { name: entry.name })}
        title={t('remove')}
        className={iconButton}
      >
        <CrossIcon />
      </button>
    </div>
  )

  return (
    <li
      data-status={entry.status}
      data-layout={layout}
      className={cn(
        'border border-[var(--rt-color-border,#e2e8f0)] bg-[var(--rt-color-surface,#ffffff)] p-2',
        isCard
          ? 'flex h-full min-w-0 flex-col gap-2 rounded-[var(--rt-radius-md,0.5rem)]'
          : 'flex items-center gap-3 rounded-[var(--rt-radius-sm,0.25rem)]'
      )}
    >
      {isCard ? (
        <>
          {entry.previewUrl ? media : null}
          <div className="flex min-w-0 flex-1 items-start gap-2">
            {entry.previewUrl ? null : media}
            {details}
          </div>
          {actions}
        </>
      ) : (
        <>
          {media}
          {details}
          {actions}
        </>
      )}
    </li>
  )
}

/**
 * Zone de dépôt prête à l'emploi : glisser-déposer, coller, sélecteur de
 * fichiers, aperçus, progression, reprise et messages traduits.
 *
 * Le composant ne fait que l'habillage de `useFileUpload` : la validation, le
 * téléversement et l'annulation viennent du hook, qu'on peut utiliser seul pour
 * une interface maison.
 *
 * ```tsx
 * <Uploader
 *   title="Pièces jointes"
 *   accept="image/*,.pdf"
 *   maxFileSize={5 * 1024 * 1024}
 *   uploadFile={(file, { onProgress, signal }) =>
 *     post('/api/files', file, { onProgress, signal })
 *   }
 * />
 * ```
 */
export function Uploader<Result = unknown>({
  accept,
  allowedExtensions,
  maxFileSize,
  maxFiles,
  minImageDimensions,
  maxImageDimensions,
  uploadFile,
  autoUpload,
  maxConcurrent,
  defaultFiles,
  preview,
  onFilesChange,
  onReject,
  onUploadComplete,
  onUploadError,
  title,
  description,
  footer,
  locale,
  messages,
  disabled = false,
  multiple = true,
  name,
  id,
  renderFile,
  hideHints = false,
  layout = 'list',
  className,
  dropZoneClassName,
  listClassName
}: UploaderProps<Result>) {
  const t = useUploaderTranslator(locale, messages)
  const reactId = useId()
  const inputId = id ?? reactId
  const inputRef = useRef<HTMLInputElement | null>(null)
  const dragDepth = useRef(0)
  const [dragging, setDragging] = useState(false)
  const [rejections, setRejections] = useState<FileRejection<File>[]>([])

  const handleReject = useCallback(
    (list: FileRejection<File>[]) => {
      setRejections(list)
      onReject?.(list)
    },
    [onReject]
  )

  const { files, addFiles, removeFile, clear, retry, cancel } =
    useFileUpload<Result>({
      accept,
      allowedExtensions,
      maxFileSize,
      maxFiles,
      minImageDimensions,
      maxImageDimensions,
      uploadFile,
      autoUpload,
      maxConcurrent,
      defaultFiles,
      preview,
      onFilesChange,
      onReject: handleReject,
      onUploadComplete,
      onUploadError
    })

  const acceptFiles = useCallback(
    async (input: FileList | readonly File[] | null) => {
      setRejections([])
      await addFiles(input)
    },
    [addFiles]
  )

  const openPicker = () => {
    if (disabled) return

    inputRef.current?.click()
  }

  const onDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (disabled) return

    event.preventDefault()
    dragDepth.current += 1
    setDragging(true)
  }

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (disabled) return

    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }

  const onDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    dragDepth.current = Math.max(0, dragDepth.current - 1)

    if (dragDepth.current === 0) setDragging(false)
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    dragDepth.current = 0
    setDragging(false)

    if (disabled) return

    void acceptFiles(event.dataTransfer?.files ?? null)
  }

  const onPaste = (event: ClipboardEvent<HTMLDivElement>) => {
    if (disabled) return

    const pasted = Array.from(event.clipboardData?.files ?? [])

    if (pasted.length === 0) return

    event.preventDefault()
    void acceptFiles(pasted)
  }

  const hints: string[] = []
  const formats = describeAccept(accept, allowedExtensions)

  if (formats) hints.push(t('acceptedFormats', { types: formats }))
  if (maxFileSize !== undefined) {
    hints.push(t('maxSize', { limit: formatBytes(maxFileSize, locale) }))
  }

  return (
    <div
      className={cn(
        'flex w-full flex-col gap-3 text-[var(--rt-color-foreground,#0f172a)]',
        className
      )}
    >
      {title ? (
        <div className="flex flex-col gap-0.5">
          {typeof title === 'string' ? (
            <h2 className="text-base font-semibold">{title}</h2>
          ) : (
            title
          )}
          {description ? (
            <p className="text-sm text-[var(--rt-color-foreground-muted,#64748b)]">
              {description}
            </p>
          ) : null}
        </div>
      ) : null}

      <div
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        onPaste={onPaste}
        data-dragging={dragging ? 'true' : undefined}
        className={cn(
          'flex flex-col items-center justify-center gap-2 border px-4 py-8 text-center',
          'rounded-[var(--rt-radius-md,0.5rem)] border-[var(--rt-color-border,#e2e8f0)]',
          'bg-[var(--rt-color-surface,#ffffff)] transition-colors',
          dragging &&
            'border-[var(--rt-color-primary,#2563eb)] bg-[var(--rt-color-surface-muted,#f8fafc)]',
          disabled && 'cursor-not-allowed opacity-60',
          dropZoneClassName
        )}
      >
        <UploadIcon />
        <p className="text-sm font-medium">
          {dragging ? t('dropActive') : t('dropZone')}
        </p>

        {!hideHints && hints.length > 0 ? (
          <p className="text-xs text-[var(--rt-color-foreground-muted,#64748b)]">
            {hints.join(' · ')}
          </p>
        ) : null}

        <button
          type="button"
          onClick={openPicker}
          disabled={disabled}
          className={cn(
            'mt-1 inline-flex items-center justify-center rounded-[var(--rt-radius-sm,0.25rem)]',
            'bg-[var(--rt-color-primary,#2563eb)] px-3 py-1.5 text-sm font-medium',
            'text-[var(--rt-color-primary-foreground,#ffffff)] transition-colors',
            'hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60',
            'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2',
            'focus-visible:outline-[var(--rt-color-focus,#93c5fd)]'
          )}
        >
          {t('browse')}
        </button>

        <input
          ref={inputRef}
          id={inputId}
          name={name}
          type="file"
          accept={accept}
          aria-label={t('upload')}
          multiple={multiple}
          disabled={disabled}
          onChange={event => {
            void acceptFiles(event.target.files)
            // Permet de re-sélectionner le même fichier après un retrait.
            event.target.value = ''
          }}
          className="hidden"
        />
      </div>

      {rejections.length > 0 ? (
        <div
          role="alert"
          className="flex flex-col gap-1 rounded-[var(--rt-radius-md,0.5rem)] border border-[var(--rt-color-danger,#dc2626)] bg-[var(--rt-color-surface,#ffffff)] p-2"
        >
          <p className="text-xs font-semibold text-[var(--rt-color-danger,#dc2626)]">
            {t('rejected')}
          </p>
          <ul className="flex flex-col gap-1">
            {rejections.map(({ file, issues }, index) => (
              <li
                key={`${file.name}-${file.lastModified}-${index}`}
                className="text-xs"
              >
                <span className="font-medium">{file.name}</span>
                <ul className="ml-3 list-disc text-[var(--rt-color-foreground-muted,#64748b)]">
                  {issues.map((issue, position) => (
                    <li key={`${issue.code}-${position}`}>
                      {describeIssue(issue, t, locale)}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-[var(--rt-color-foreground-muted,#64748b)]">
            {files.length === 0
              ? t('empty')
              : files.length === 1
                ? t('oneFile')
                : t('filesCount', { count: files.length })}
          </p>
          {files.length > 1 ? (
            <button
              type="button"
              onClick={clear}
              className="text-xs font-medium text-[var(--rt-color-foreground-muted,#64748b)] underline-offset-2 hover:underline"
            >
              {t('clear')}
            </button>
          ) : null}
        </div>

        {files.length > 0 ? (
          <ul
            aria-label={t('upload')}
            className={cn(
              layout === 'cards'
                ? 'grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3'
                : 'flex flex-col gap-1.5',
              listClassName
            )}
          >
            {files.map(entry => (
              <FileRow
                key={entry.id}
                entry={entry}
                t={t}
                locale={locale}
                layout={layout}
                content={renderFile?.(entry, t)}
                onRemove={removeFile}
                onRetry={retry}
                onCancel={cancel}
              />
            ))}
          </ul>
        ) : null}

        {footer}
      </div>
    </div>
  )
}
