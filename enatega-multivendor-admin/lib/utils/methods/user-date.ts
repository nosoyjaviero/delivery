export function parseUserDate(value: string | null | undefined): Date | null {
  if (!value?.trim()) return null;
  const date = new Date(/^\d+$/.test(value) ? Number(value) : value);
  return Number.isNaN(date.getTime()) ? null : date;
}
