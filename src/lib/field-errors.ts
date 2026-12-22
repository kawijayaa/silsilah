type Issue = { code?: string; path?: PropertyKey[]; message?: string };
const GENERIC = 'Periksa kembali isian formulir.';
const fields: Record<string, string> = {
  name: 'Nama wajib diisi, maksimal 120 karakter.',
  nickname: 'Nama panggilan utama maksimal 80 karakter.',
  nicknames: 'Setiap nama panggilan maksimal 80 karakter, paling banyak 20 nama.',
  gender: 'Pilih jenis kelamin.',
  dob: 'Tanggal lahir tidak valid.',
  dod: 'Tanggal meninggal tidak valid.',
  birthOrder: 'Urutan kelahiran harus berupa angka 1 sampai 30.',
  residence: 'Domisili maksimal 300 karakter.',
  email: 'Alamat email tidak valid.',
  phone:
    'Nomor telepon hanya boleh berisi angka, spasi, dan tanda + ( ) . -, maksimal 40 karakter.',
  socialLinks:
    'Setiap tautan memerlukan label dan alamat lengkap yang diawali https://, paling banyak 10 tautan.',
  occupation: 'Pekerjaan maksimal 300 karakter.',
  biography: 'Cerita singkat maksimal 3.000 karakter.',
  education:
    'Tahun pendidikan harus empat angka, dan nama sekolah maksimal 300 karakter. Paling banyak 15 riwayat.',
  expertise: 'Setiap keahlian maksimal 60 karakter, paling banyak 30 keahlian.',
  interests: 'Setiap minat maksimal 60 karakter, paling banyak 30 minat.',
  photo: 'Foto terlalu besar. Gunakan gambar yang lebih kecil.',
  username:
    'Nama pengguna harus 3–50 karakter: huruf kecil, angka, titik, garis bawah, atau tanda hubung.',
  password: 'Kata sandi harus 10–128 karakter.',
  memberIds: 'Maksimal 5 anggota per akun.',
  founderIds: 'Pilih satu atau dua leluhur pendiri.',
};
const records: Record<string, string> = {
  people: 'Anggota',
  branches: 'Cabang',
  parents: 'Hubungan',
  partners: 'Hubungan pasangan',
};
/** Names the first invalid field of a failed schema check, in Indonesian. */
export function describeIssues(issues: Issue[] = []): { error: string; field?: string } {
  const issue = issues[0],
    path = (issue?.path || []).map(String);
  if (!path.length) return { error: GENERIC };
  const field = path.join('.');
  const record = records[path[0]];
  if (record && path.length === 1)
    return {
      error:
        path[0] === 'people'
          ? 'File JSON harus berisi daftar anggota (people), 1 sampai 5.000 orang.'
          : 'Daftar hubungan atau cabang dalam file JSON tidak valid.',
      field,
    };
  const key = record ? path[2] : path[0];
  const message =
    issue.code === 'custom' && issue.message && issue.message !== 'Invalid input'
      ? issue.message
      : fields[key] || GENERIC;
  return { error: record ? `${record} ke-${Number(path[1]) + 1}: ${message}` : message, field };
}
