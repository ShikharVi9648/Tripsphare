export type SearchParams = { destination?: string; checkIn?: string; checkOut?: string; guests?: string };
function validDate(value?: string): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function validateSearch(params: SearchParams) {
  const destination = params.destination?.trim() ?? "";
  const checkIn = params.checkIn ?? "";
  const checkOut = params.checkOut ?? "";
  const guests = Number(params.guests ?? "2");
  const valid = destination.length > 0 && destination.length <= 100 && validDate(checkIn) && validDate(checkOut)
    && checkOut > checkIn && Number.isInteger(guests) && guests > 0 && guests <= 16;
  return { valid, destination, checkIn, checkOut, guests };
}
