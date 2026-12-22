import { Family, Person } from './types';
const blank = (
  id: string,
  name: string,
  gender: Person['gender'] = 'unknown',
  dob = '',
): Person => ({
  id,
  name,
  nickname: '',
  gender,
  dob,
  residence: '',
  education: [],
  occupation: '',
  expertise: [],
  interests: [],
  photo: '',
  biography: '',
  deceased: false,
  version: 1,
  archived: false,
});
export function seedFamily(extra = 720): Family {
  const family: Family = {
    revision: 1,
    startingPersonId: 'siti',
    people: [],
    parents: [],
    partners: [],
    audit: [],
    viewerEpoch: 1,
    revokedSessions: [],
  };
  const add = (id: string, name: string, g: Person['gender'], dob = '', nickname = '') => {
    const p = blank(id, name, g, dob);
    p.nickname = nickname;
    family.people.push(p);
    return p;
  };
  const parent = (p: string, c: string, type: Family['parents'][number]['type'] = 'biological') =>
    family.parents.push({ id: `${p}-${c}-${type}`, parent: p, child: c, type });
  const pair = (a: string, b: string) =>
    family.partners.push({ id: `${a}-${b}`, a, b, former: false });
  add('hasan', 'Hasan Wiratama', 'male', '1832', 'Mbah Hasan').deceased = true;
  add('aminah', 'Aminah', 'female', '1838', 'Mbah Aminah').deceased = true;
  pair('hasan', 'aminah');
  add('umar', 'Umar Wiratama', 'male', '1863').deceased = true;
  add('zahra', 'Zahra', 'female', '1868').deceased = true;
  pair('umar', 'zahra');
  parent('hasan', 'umar');
  parent('aminah', 'umar');
  add('karim', 'Karim Wiratama', 'male', '1894').deceased = true;
  add('fatimah', 'Fatimah', 'female', '1901').deceased = true;
  pair('karim', 'fatimah');
  parent('umar', 'karim');
  parent('zahra', 'karim');
  add('ahmad', 'Ahmad Wiratama', 'male', '1927', 'Mbah Ahmad').deceased = true;
  add('sulastri', 'Sulastri', 'female', '1933', 'Mbah Lastri').deceased = true;
  pair('ahmad', 'sulastri');
  parent('karim', 'ahmad');
  parent('fatimah', 'ahmad');
  add('rahmat', 'Rahmat Wiratama', 'male', '1958-05-12', 'Pak Rahmat');
  add('sri', 'Sri Wahyuni', 'female', '1962-08-17', 'Bu Sri');
  pair('rahmat', 'sri');
  parent('ahmad', 'rahmat');
  parent('sulastri', 'rahmat');
  add('budi', 'Budi Wiratama', 'male', '1964-03-20', 'Pak Budi');
  parent('ahmad', 'budi');
  parent('sulastri', 'budi');
  add('ratna', 'Ratna Puspita', 'female', '1967-06-11');
  pair('budi', 'ratna');
  const siti = add('siti', 'Siti Nurhaliza', 'female', '1987-04-21', 'Siti');
  siti.residence = 'Bandung, Jawa Barat';
  siti.occupation = 'Arsitek';
  siti.education = [
    {
      institution: 'Institut Teknologi Bandung',
      qualification: 'S1 Arsitektur',
      years: '2005–2009',
    },
  ];
  siti.expertise = ['Arsitektur', 'Desain interior'];
  siti.interests = ['Berkebun', 'Fotografi'];
  siti.biography =
    'Senang merancang ruang yang nyaman dan mengumpulkan cerita keluarga. Semua profil ini adalah data contoh.';
  parent('rahmat', 'siti');
  parent('sri', 'siti');
  add('adi', 'Aditya Pratama', 'male', '1985-09-14', 'Adi');
  pair('siti', 'adi');
  const rizky = add('rizky', 'Rizky Wiratama', 'male', '1992-10-03', 'Kiki');
  parent('rahmat', 'rizky');
  parent('sri', 'rizky');
  rizky.residence = 'Yogyakarta';
  rizky.occupation = 'Pengembang perangkat lunak';
  rizky.expertise = ['Pemrograman'];
  rizky.interests = ['Musik', 'Mendaki'];
  add('dewi', 'Dewi Lestari', 'female', '1994-01-09');
  pair('rizky', 'dewi');
  add('rani', 'Rani Wiratama', 'female', '1990-07-25');
  parent('budi', 'rani');
  parent('ratna', 'rani');
  add('naufal', 'Naufal Aditya', 'male', '2013-02-08');
  parent('siti', 'naufal');
  parent('adi', 'naufal');
  add('aisha', 'Aisha Aditya', 'female', '2017-11-16');
  parent('siti', 'aisha');
  parent('adi', 'aisha');
  add('alya', 'Alya Wiratama', 'female', '2020-06-07');
  parent('rizky', 'alya');
  parent('dewi', 'alya');
  add('dimas', 'Dimas Saputra', 'male', '1989-12-05');
  pair('rani', 'dimas');
  add('intan', 'Intan Saputra', 'female', '2018-03-19');
  parent('rani', 'intan');
  parent('dimas', 'intan');
  const namesM = [
    'Arif',
    'Bayu',
    'Cahya',
    'Deni',
    'Eko',
    'Fajar',
    'Gilang',
    'Hadi',
    'Irfan',
    'Joko',
    'Lukman',
    'Mulyadi',
    'Nanda',
    'Oki',
    'Prasetyo',
    'Rendra',
    'Surya',
    'Taufik',
    'Wahyu',
    'Yusuf',
  ];
  const namesF = [
    'Anisa',
    'Bella',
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
    'Nadia',
    'Putri',
    'Rina',
    'Sari',
    'Tiara',
    'Wulan',
    'Yuni',
    'Zahira',
  ];
  const cities = [
    'Bandung, Jawa Barat',
    'Jakarta',
    'Surabaya, Jawa Timur',
    'Yogyakarta',
    'Semarang, Jawa Tengah',
    'Malang, Jawa Timur',
  ];
  // Additional synthetic branches are relatives of Umar. Three children per person,
  // bounded ancestry depth, one canonical identity per member.
  for (let i = 0; i < extra; i++) {
    const gender = i % 2 ? 'female' : 'male';
    const names = gender === 'male' ? namesM : namesF;
    const depth = Math.floor(Math.log(2 * i + 3) / Math.log(3));
    const year = 1845 + depth * 21 + (i % 5);
    const p = add(
      `contoh-${i}`,
      `${names[Math.floor(i / 2) % names.length]} ${['Wijaya', 'Santoso', 'Kusuma', 'Pratama', 'Wibowo', 'Lestari'][Math.floor(i / 40) % 6]} ${Math.floor(i / 240) + 1}`,
      gender,
      String(year),
    );
    p.nickname = names[Math.floor(i / 2) % names.length];
    p.deceased = year < 1940;
    p.residence = year > 1940 ? cities[i % cities.length] : '';
    p.occupation = ['Guru', 'Wirausaha', 'Petani', 'Dokter', 'Pegawai', 'Mahasiswa'][i % 6];
    p.interests = [['Membaca', 'Memasak', 'Musik', 'Olahraga'][i % 4]];
    parent(i < 3 ? 'hasan' : `contoh-${Math.floor((i - 3) / 3)}`, p.id);
  }
  return family;
}
