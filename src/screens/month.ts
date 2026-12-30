const brasiliaDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** O servidor pode rodar em qualquer fuso. O dia de quem usa é o de Brasília. */
export const dayIn = (instant: Date): string => brasiliaDay.format(instant);

/** Os últimos `count` meses, do mais antigo até este. */
export function monthsUntil(month: string, count: number): string[] {
  const [year = 0, number = 0] = month.split("-").map(Number);
  return Array.from({ length: count }, (_, index) =>
    new Date(Date.UTC(year, number - count + index, 1)).toISOString().slice(0, 7),
  );
}

/** O dia de um mês. O 31 de um mês mais curto é o último dele. */
export function dayOf(month: string, number: number): string {
  const { from, to } = daysOf(month);
  const last = Number(to.slice(8));
  return `${from.slice(0, 8)}${String(Math.min(number, last)).padStart(2, "0")}`;
}

export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export function daysOf(month: string): { from: string; to: string } {
  const [year = 0, number = 0] = month.split("-").map(Number);
  // O dia zero do mês seguinte é o último deste.
  const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${last}` };
}
