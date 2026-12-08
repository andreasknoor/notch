/** Last change wins, ordered by the hybrid logical clock. */
export const isNewer = (incoming: string, existing: string | undefined): boolean =>
  existing === undefined || incoming > existing
