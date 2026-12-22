import { expect, test } from 'vitest';
import { hasBirthday, upcomingBirthdays } from '../src/lib/birthdays';

const born = (id: string, dob: string, more = {}) => ({ id, name: id, dob, ...more });

test('birthdays start today and run through the coming year', () => {
  const list = upcomingBirthdays(
    [
      born('yesterday', '1990-12-21'),
      born('new-year', '1960-01-01'),
      born('today', '2000-12-22'),
      born('older-today', '1950-12-22'),
      born('tomorrow', '1980-12-23'),
    ],
    '2026-12-22',
  );
  expect(list.map(({ person, date, age, days }) => [person.id, date, age, days])).toEqual([
    ['older-today', '2026-12-22', 76, 0],
    ['today', '2026-12-22', 26, 0],
    ['tomorrow', '2026-12-23', 46, 1],
    ['new-year', '2027-01-01', 67, 10],
    ['yesterday', '2027-12-21', 37, 364],
  ]);
});

test('29 February is celebrated on the 28th in ordinary years', () => {
  const leapling = [born('leap', '2000-02-29')];
  expect(upcomingBirthdays(leapling, '2027-01-10')[0]).toMatchObject({
    date: '2027-02-28',
    age: 27,
  });
  expect(upcomingBirthdays(leapling, '2027-02-28')[0].days).toBe(0);
  expect(upcomingBirthdays(leapling, '2027-03-01')[0]).toMatchObject({
    date: '2028-02-29',
    age: 28,
  });
  expect(upcomingBirthdays(leapling, '2028-02-28')[0]).toMatchObject({
    date: '2028-02-29',
    days: 1,
  });
});

test('only living people with a known day and month are listed', () => {
  expect(
    upcomingBirthdays(
      [
        born('year', '1950'),
        born('month', '1950-05'),
        born('unknown', ''),
        born('estimate', '1950-05-01', { dobApprox: true }),
        born('late', '1950-05-01', { deceased: true }),
        born('future', '2030-05-01'),
        born('impossible', '1950-02-30'),
      ],
      '2026-12-22',
    ),
  ).toEqual([]);
  expect(hasBirthday(born('baby', '2026-12-22'))).toBe(true);
  expect(upcomingBirthdays([born('baby', '2026-12-22')], '2026-12-22')[0].age).toBe(0);
});
