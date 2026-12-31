/** An invented canteen. Prices are whole cents, so no total is ever off by a rounding. */
export const MENU = [
  { id: 'soup', name: 'Leek soup', cents: 650 },
  { id: 'burger', name: 'Smash burger', cents: 1400 },
  { id: 'noodles', name: 'Peanut noodles', cents: 1250 },
  { id: 'lemonade', name: 'Lemonade', cents: 450 },
  { id: 'cake', name: 'Plum cake', cents: 700 },
] as const;

export const TABLES = ['1', '2', '3'] as const;

export const NOTES = ['Nut allergy', 'Birthday, bring a candle', 'In a hurry'] as const;

export type ItemId = (typeof MENU)[number]['id'];
export type TableId = (typeof TABLES)[number];
export type NoteText = (typeof NOTES)[number];

export const priceOf = (item: ItemId): number => MENU.find((entry) => entry.id === item)!.cents;
export const nameOf = (item: ItemId): string => MENU.find((entry) => entry.id === item)!.name;

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export const money = (cents: number): string => dollars.format(cents / 100);
