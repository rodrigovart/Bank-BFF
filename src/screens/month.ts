const brasiliaDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** O servidor pode rodar em qualquer fuso. O dia de quem usa é o de Brasília. */
export const dayIn = (instant: Date): string => brasiliaDay.format(instant);

export function daysOf(month: string): { from: string; to: string } {
  const [year = 0, number = 0] = month.split("-").map(Number);
  // O dia zero do mês seguinte é o último deste.
  const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${last}` };
}
