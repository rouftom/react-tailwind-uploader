export { Uploader } from './components/Uploader'
export type { UploaderProps } from './components/Uploader'

export {
  getExtension,
  getImageDimensions,
  matchesAccept,
  normalizeExtension,
  normalizeExtensions,
  parseAccept,
  validateDimensions,
  validateFile,
  validateFiles
} from './validation'
export type {
  FileLike,
  FileRejection,
  ImageDimensions,
  ValidationCode,
  ValidationIssue,
  ValidationOptions,
  ValidationResult
} from './validation'

export { formatBytes } from './format'
export { describeAccept, describeIssue, describeStatus } from './messages'
export { createUploaderTranslator, useUploaderTranslator } from './i18n'

export { useFileUpload } from './useFileUpload'
export type { UseFileUploadResult } from './useFileUpload'
export type {
  UploadAdapter,
  UploadFile,
  UploadHelpers,
  UploadStatus,
  UseFileUploadOptions
} from './types'
