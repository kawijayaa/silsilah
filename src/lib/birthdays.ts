import { parseDateInput, formatDate } from './dates';

type Born = { id: string; name: string; dob: string; dobApprox?: boolean; deceased?: boolean };
export type Birthday<T> = {
  person: T;
  /** The day it is celebrated next: today or later. */
  date: string;
  /** The age reached on that day. */
  age: number;
  /** Days from today; 0 is today. */
  days: number;
};
const DAY = 86400000;
const time = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const leap = (year: number) => new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1;

/** A birthday needs a known day and month; an estimated date is not one. */
export const hasBirthday = (person: Born) =>
  !person.dobApprox &&
  /^\d{4}-\d{2}-\d{2}$/.test(person.dob) &&
  parseDateInput(formatDate(person.dob)) === person.dob;

/** Someone born on 29 February celebrates on the 28th in ordinary years. */
const inYear = (dob: string, year: number) => {
  const day = dob.slice(5);
  return `${year}-${day === '02-29' && !leap(year) ? '02-28' : day}`;
};

/** Living people by their next birthday, soonest first, starting from `today` (ISO date). */
export function upcomingBirthdays<T extends Born>(people: T[], today: string): Birthday<T>[] {
  const year = Number(today.slice(0, 4));
  return people
    .filter((person) => !person.deceased && hasBirthday(person) && person.dob <= today)
    .map((person) => {
      const now = inYear(person.dob, year);
      const date = now >= today ? now : inYear(person.dob, year + 1);
      return {
        person,
        date,
        age: Number(date.slice(0, 4)) - Number(person.dob.slice(0, 4)),
        days: Math.round((time(date) - time(today)) / DAY),
      };
    })
    .sort(
      (a, b) =>
        a.days - b.days ||
        b.age - a.age ||
        a.person.name.localeCompare(b.person.name, 'id') ||
        a.person.id.localeCompare(b.person.id),
    );
}
