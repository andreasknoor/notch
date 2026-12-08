/**
 * Who runs this instance, for the legal notice and the privacy policy. Set at build time
 * (see .env.example), so the address is not part of the public repository.
 */
const env = import.meta.env

export const OPERATOR = {
  name: (env.VITE_OPERATOR_NAME as string | undefined)?.trim() ?? '',
  /** lines separated by ";" */
  address: ((env.VITE_OPERATOR_ADDRESS as string | undefined) ?? '').split(';').map((l) => l.trim()).filter(Boolean),
  email: (env.VITE_OPERATOR_EMAIL as string | undefined)?.trim() ?? '',
}

export const SOURCE_URL = 'https://github.com/andreasknoor/notch'
