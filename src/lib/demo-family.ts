import demoPhotos from './demo-photos.json';
import { seedFamily } from './seed';
import type { Person, Family, Gender } from './types';
import { updateBranchMembership } from './branches';

/** Deterministic fictional records only; never reads a database or external service. */
export function demoFamily(): Family {
  const family = seedFamily(0);
  const prototype = family.people[0];
  const surnames = [
    'Suryadinata',
    'Wicaksana',
    'Kusumawardani',
    'Prawiranegara',
    'Santoso',
    'Mahendra',
    'Lestari',
    'Wijaya',
  ];
  const male = [
    'Arif',
    'Bagus',
    'Darma',
    'Eko',
    'Fajar',
    'Gilang',
    'Hadi',
    'Irwan',
    'Jaya',
    'Lukman',
    'Rendra',
    'Surya',
  ];
  const female = [
    'Anisa',
    'Citra',
    'Dian',
    'Eka',
    'Fitri',
    'Gita',
    'Hana',
    'Indah',
    'Kartika',
    'Laila',
    'Maya',
    'Wulan',
  ];
  const cities = ['Bandung', 'Yogyakarta', 'Surabaya', 'Denpasar', 'Semarang', 'Malang'];
  const add = (
    id: string,
    gender: Gender,
    year: number,
    surname: string,
    index: number,
  ): Person => {
    const first = (gender === 'male' ? male : female)[index % 12];
    const person: Person = {
      ...structuredClone(prototype),
      id,
      name: `${first} ${['Adi', 'Nusa', 'Kirana', 'Utama'][index % 4]} ${surname}`,
      gender,
      nickname: first,
      nicknames: [first, `${first} ${surname}`],
      dob: `${year}-${String((index % 12) + 1).padStart(2, '0')}-${String((index % 27) + 1).padStart(2, '0')}`,
      deceased: year < 1935,
      dod: year < 1935 ? String(year + 70 + (index % 4)) : '',
      residence: year < 1935 ? '' : cities[index % cities.length],
      occupation:
        year > 2008
          ? 'Pelajar'
          : ['Guru', 'Dokter', 'Petani', 'Arsitek', 'Wirausaha', 'Pensiunan'][index % 6],
      education:
        year < 2008
          ? [
              {
                institution: 'Universitas Nusantara (fiktif)',
                qualification: 'S1',
                level: 'S1',
                startYear: String(year + 18),
                endYear: String(year + 22),
                years: `${year + 18}–${year + 22}`,
              },
            ]
          : [],
      interests: [['Musik', 'Membaca'], ['Berkebun'], ['Memasak', 'Fotografi']][index % 3],
      expertise:
        year > 2008 ? [] : ['Mengajar', 'Desain', 'Pertanian'].slice(index % 3, (index % 3) + 1),
      biography: 'Profil fiktif untuk pengujian lokal. Bukan anggota keluarga nyata.',
      photo: '',
      archived: false,
      version: 1,
      branchIds: [],
      email: `${id}@example.invalid`,
      phone: '',
      socialLinks: [],
    };
    if (index % 17 === 0) person.dob = String(year);
    else if (index % 23 === 0) person.dob = person.dob.slice(0, 7);
    else if (index % 31 === 0) person.dob = '';
    if (index % 29 === 0) person.dod = '';
    family.people.push(person);
    return person;
  };
  const parent = (
    p: string,
    child: string,
    type: Family['parents'][number]['type'] = 'biological',
  ) => family.parents.push({ id: `demo-${p}-${child}-${type}`, parent: p, child, type });
  const pair = (a: string, b: string, former = false) =>
    family.partners.push({ id: `demo-${a}-${b}`, a, b, former });
  let couples: [string, string][] = [];
  family.branches = [
    {
      id: 'demo-wiratama',
      name: 'Wiratama',
      founderIds: ['hasan', 'aminah'],
      includeSpouses: false,
      version: 1,
    },
  ];
  surnames.forEach((surname, index) => {
    const a = add(`demo-founder-${index}-a`, 'male', 1870 + index, surname, index * 2);
    const b = add(`demo-founder-${index}-b`, 'female', 1874 + index, surname, index * 2 + 1);
    pair(a.id, b.id);
    couples.push([a.id, b.id]);
    family.branches!.push({
      id: `demo-branch-${index}`,
      name: surname,
      founderIds: [a.id, b.id],
      includeSpouses: index % 2 === 0,
      version: 1,
    });
  });
  const generations: [string, string][][] = [couples];
  let serial = 16;
  for (let generation = 1; generation <= 5; generation++) {
    const children: Person[] = [];
    const parentOf = new Map<string, string>();
    for (const [a, b] of couples)
      for (let sibling = 0; sibling < 3; sibling++) {
        const index = serial++;
        const child = add(
          `demo-person-${index}`,
          index % 2 === 0 ? 'male' : 'female',
          1870 + generation * 28 + sibling * 2,
          family.people
            .find((p) => p.id === a)!
            .name.split(' ')
            .at(-1)!,
          index,
        );
        parent(a, child.id);
        parent(b, child.id);
        parentOf.set(child.id, a);
        children.push(child);
      }
    const men = children.filter((p) => p.gender === 'male'),
      women = children.filter((p) => p.gender === 'female');
    couples = [];
    const remaining = [...women];
    for (const [i, man] of men.entries()) {
      const shift = Math.floor(women.length / 3);
      let candidate = remaining.findIndex(
        (woman) =>
          woman.id === women[(i + shift) % women.length]?.id &&
          parentOf.get(woman.id) !== parentOf.get(man.id),
      );
      if (candidate < 0)
        candidate = remaining.findIndex((woman) => parentOf.get(woman.id) !== parentOf.get(man.id));
      if (candidate < 0 || generation === 5) continue;
      const woman = remaining.splice(candidate, 1)[0];
      pair(man.id, woman.id);
      couples.push([man.id, woman.id]);
    }
    generations.push(couples);
  }
  // Both partners have ancestry, including unequal recorded depths (long edges).
  for (const [personId, couple] of [
    ['adi', generations[3][0]],
    ['dewi', generations[3][1]],
    ['dimas', generations[3][2]],
    ['ratna', generations[2][0]],
  ] as const)
    for (const id of couple) parent(id, personId);
  const [a, b] = generations[3][3];
  family.partners.find((link) => link.a === a && link.b === b)!.former = true;
  const remarried = add('demo-remarried', 'female', 1958, 'Permatasari', serial++);
  pair(a, remarried.id);
  const adopted = add('demo-adopted', 'unknown', 1988, 'Permatasari', serial++);
  parent(a, adopted.id, 'adoptive');
  parent(remarried.id, adopted.id, 'adoptive');
  const ward = add('demo-ward', 'female', 2014, 'Utami', serial++);
  parent('rizky', ward.id);
  parent('dewi', ward.id);
  parent('siti', ward.id, 'guardian');
  // Every partnered member has their own ancestry, including the original seed
  // spouses and a new spouse after remarriage. Stop at explicitly named boundary
  // ancestors: a finite fixture cannot give parents to every ancestor forever.
  const partneredIds = new Set(family.partners.flatMap((link) => [link.a, link.b]));
  for (const personId of [...partneredIds].sort()) {
    if (family.parents.some((link) => link.child === personId && link.type !== 'guardian'))
      continue;
    const person = family.people.find((member) => member.id === personId)!;
    const year = Number(person.dob.slice(0, 4)) || 1880;
    const surname = person.name.split(' ').at(-1)!;
    const addAncestors = (child: string, born: number, depth: number) => {
      const father = add(`demo-ancestor-${serial}-father`, 'male', born - 29, surname, serial++);
      const mother = add(`demo-ancestor-${serial}-mother`, 'female', born - 26, surname, serial++);
      pair(father.id, mother.id);
      parent(father.id, child);
      parent(mother.id, child);
      if (depth > 1) {
        addAncestors(father.id, born - 29, depth - 1);
        addAncestors(mother.id, born - 26, depth - 1);
      }
    };
    addAncestors(personId, year, 2);
  }
  const longName = family.people.find((p) => p.id === generations[4][0][0])!;
  longName.name = 'Muhammad Arya Pradipta Kusumawardana Suryadinata Prawiranegara';
  longName.nicknames = ['Arya', 'Pradipta', 'Mas Arya'];
  longName.nickname = 'Arya';
  for (const person of family.people.slice(0, 22))
    if (person.deceased) person.dod = String(Number(person.dob.slice(0, 4)) + 73);
  [
    'siti',
    'adi',
    'hasan',
    'demo-founder-0-a',
    'demo-founder-0-b',
    'demo-remarried',
    'demo-adopted',
    'demo-ward',
  ].forEach((id, index) => {
    family.people.find((person) => person.id === id)!.photo = demoPhotos[index];
  });
  return updateBranchMembership(family);
}
