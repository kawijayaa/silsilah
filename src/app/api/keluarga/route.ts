import { canChooseIdentity } from '@/lib/member-access';
import { hasBirthday } from '@/lib/birthdays';
import { todayInJakarta } from '@/lib/dates';
import { modeFromWord, openedFromWord } from '@/lib/addresses';
import { relationAnswer } from '@/lib/relation-answer';
import { canSeeContacts, withoutContacts } from '@/lib/privacy';
import { familyMeta } from '@/lib/family-meta';
import { timed, withRequestData } from '@/lib/request-data';
import { cachedGraph } from '@/lib/graph-cache';
import { NextRequest } from 'next/server';
import { authorized, errorResponse, HttpError, json } from '@/lib/http';
import { readFamily } from '@/lib/store';
import { findMatches } from '@/lib/name-match';
import { summary, type Gender, type ParentLink, type Partnership, type Summary } from '@/lib/types';
import { translate } from '@/lib/i18n';
import { graphDepth, Kinship, searchPeople } from '@/lib/kinship';
import { expandableMode, MAX_EXPANSIONS, treeSelection } from '@/lib/tree-view';
import { isStoredPhoto } from '@/lib/photo-reference';
import { exportPeopleWithPhotos } from '@/lib/photo-store';
import { storedPhotoResponse } from '@/lib/photo-response';
export const runtime = 'nodejs';
export const GET = withRequestData(async (req: NextRequest) => {
  try {
    const session = await authorized(),
      f = await readFamily();
    const q = req.nextUrl.searchParams,
      kind = q.get('jenis'),
      active = f.people.filter((p) => !p.archived);
    const byId = new Map(active.map((p) => [p.id, p]));
    if (kind === 'cari') {
      const query = (q.get('kata') || '').slice(0, 120),
        offset = Math.max(0, Math.min(100000, Number(q.get('mulai')) || 0)),
        results = searchPeople(
          active
            .filter(
              (person) => q.get('untuk') !== 'identitas' || canChooseIdentity(session, person.id),
            )
            .map(summary),
          query,
        );
      // Many relatives share a name, and their parents are what tells them apart. Someone
      // still choosing who they are only needs their own name.
      const page: (Summary & { parents?: string[] })[] = results.slice(offset, offset + 20);
      if (q.get('untuk') !== 'identitas')
        for (const person of page)
          person.parents = f.parents
            .filter((link) => link.child === person.id && link.type !== 'guardian')
            .flatMap((link) => byId.get(link.parent)?.name || []);
      return json({
        people: page,
        total: results.length,
        offset,
        revision: f.revision,
      });
    }
    if (kind === 'mirip') {
      // Checked while a new member's name is being typed, before a second record exists.
      const gender = { 'laki-laki': 'male', perempuan: 'female' }[q.get('kelamin') || ''];
      return json({
        matches: findMatches(
          f,
          {
            name: (q.get('kata') || '').slice(0, 120),
            dob: (q.get('lahir') || '').slice(0, 10),
            dobApprox: q.get('perkiraan') === '1',
            gender: (gender as Gender | undefined) || 'unknown',
          },
          q.getAll('kecuali').slice(0, 5),
        ).map(({ person, ...ties }) => ({ person: summary(person), ...ties })),
      });
    }
    if (kind === 'anggota') {
      // Names for people this device remembers, in the order it asked for them.
      return json({
        people: [...new Set(q.getAll('id').slice(0, 12))].flatMap((id) => {
          const person = byId.get(id);
          return person ? [summary(person)] : [];
        }),
      });
    }
    if (kind === 'profil') {
      const p = active.find((p) => p.id === q.get('id'));
      if (!p) throw new HttpError(404, 'Anggota tidak ditemukan.');
      const ref = q.get('dari') || session.personId || '',
        kinship = new Kinship(f);
      const relative = <T extends ParentLink | Partnership>(link: T, id: string) => {
        const other = byId.get(id);
        return other ? [{ ...link, person: summary(other) }] : [];
      };
      const links = f.parents
        .filter((e) => e.parent === p.id || e.child === p.id)
        .flatMap((e) => relative(e, e.parent === p.id ? e.child : e.parent));
      const partners = f.partners
        .filter((e) => e.a === p.id || e.b === p.id)
        .flatMap((e) => relative(e, e.a === p.id ? e.b : e.a));
      const contactsHidden = !canSeeContacts(session, p, f);
      return json({
        person: contactsHidden ? withoutContacts(p) : p,
        contactsHidden,
        relation: relationAnswer(kinship, ref, p.id),
        links,
        partners,
      });
    }
    if (kind === 'ulang-tahun') {
      const living = active.filter((p) => !p.deceased),
        known = living.filter(hasBirthday),
        ref = byId.has(session.personId || '') ? session.personId! : '',
        kinship = new Kinship(f);
      return json({
        // The family's date, so a phone with a wrong clock still shows the right day.
        today: todayInJakarta(),
        people: known.map((p) => {
          const r = kinship.relate(ref, p.id);
          return {
            ...summary(p),
            relation: p.id === ref ? 'Anda' : ref && r.path.length ? r.label : '',
            seniority: r.seniority,
            via: r.via,
          };
        }),
        unknown: living.length - known.length,
      });
    }
    if (kind === 'foto') {
      const p = active.find((p) => p.id === q.get('id'));
      if (!p?.photo) throw new HttpError(404, 'Foto belum tersedia.');
      if (isStoredPhoto(p.photo)) {
        return await storedPhotoResponse(p.photo, q.get('ukuran') === 'kecil', req.headers);
      }
      const match = p.photo.match(/^data:image\/(webp|png|jpeg);base64,(.+)$/);
      if (!match) throw new HttpError(404, 'Foto tidak tersedia.');
      const etag = `"${f.revision}-${p.version}"`;
      const headers = {
        'Content-Type': `image/${match[1]}`,
        'Cache-Control': 'private, no-cache',
        ETag: etag,
        'X-Content-Type-Options': 'nosniff',
      };
      // Authentication and live revision checks happen before conditional responses.
      if (req.headers.get('if-none-match') === etag)
        return new Response(null, { status: 304, headers });
      return new Response(Buffer.from(match[2], 'base64'), {
        headers,
      });
    }
    if (kind === 'hubungan') {
      const a = q.get('dari') || '',
        b = q.get('dengan') || '';
      if (!active.some((p) => p.id === a) || !active.some((p) => p.id === b))
        throw new HttpError(404, 'Pilih dua anggota keluarga.');
      const result = relationAnswer(new Kinship(f), a, b);
      return json({
        ...result,
        people: result.path.map((id) => summary(byId.get(id)!)),
        a: summary(active.find((p) => p.id === a)!),
        b: summary(active.find((p) => p.id === b)!),
      });
    }
    if (kind === 'info') return json(familyMeta(f, session, q.get('dari'), q.get('fokus')));
    if (kind === 'arsip') {
      if (session.role !== 'admin') throw new HttpError(403, 'Hanya pengelola.');
      return json({ people: f.people.filter((p) => p.archived).map(summary) });
    }
    if (kind === 'riwayat') {
      if (session.role !== 'admin') throw new HttpError(403, 'Hanya pengelola.');
      const person = q.get('anggota'),
        text = (q.get('kata') || '').trim().toLocaleLowerCase('id-ID').slice(0, 120),
        offset = Math.max(0, Math.min(100000, Number(q.get('mulai')) || 0)),
        limit = Math.max(1, Math.min(100, Number(q.get('batas')) || 50));
      const entries = [...f.audit]
        .reverse()
        .filter(
          (entry) =>
            (!person || entry.person === person) &&
            (!text ||
              [entry.action, entry.actor, translate(entry.action, 'en')].some((value) =>
                value.toLocaleLowerCase('id-ID').includes(text),
              )),
        );
      return json({
        entries: entries.slice(offset, offset + limit),
        total: entries.length,
        offset,
      });
    }
    if (kind === 'ekspor') {
      if (session.role !== 'admin') throw new HttpError(403, 'Hanya pengelola.');
      return new Response(
        JSON.stringify(
          {
            revision: f.revision,
            branches: f.branches || [],
            people: await exportPeopleWithPhotos(f.people),
            parents: f.parents,
            partners: f.partners,
            audit: f.audit,
          },
          null,
          2,
        ),
        {
          headers: {
            'Content-Type': 'application/json',
            'Content-Disposition': 'attachment; filename="silsilah-backup.json"',
            'Cache-Control': 'private, no-store',
          },
        },
      );
    }
    const start = familyMeta(f, session).startingPerson?.id || '';
    const focus = q.get('fokus') || start,
      ref = q.get('dari') || start,
      depth = graphDepth(q.get('generasi')),
      mode = modeFromWord(q.get('tampilan')) || 'all';
    const extra = q.getAll('jalur').slice(0, 100);
    const expand = expandableMode(mode)
      ? q.getAll('buka').slice(0, MAX_EXPANSIONS).map(openedFromWord)
      : [];
    const branch = q.get('cabang');
    if (branch && !(f.branches || []).some((item) => item.id === branch))
      throw new HttpError(404, 'Cabang keluarga tidak ditemukan.');
    const key = JSON.stringify([
      ref,
      mode,
      mode === 'all' ? null : focus,
      mode === 'all' ? null : depth,
      mode === 'all' ? null : extra,
      expand,
      branch,
    ]);
    const graph = await timed('graph', async () =>
      cachedGraph(f, key, () => {
        const { ids, truncated, hidden } = treeSelection(f, {
            focus,
            mode,
            depth,
            extra,
            expand,
            branch,
          }),
          kinship = new Kinship(f);
        // The branch view selects its own members; elsewhere a branch is a filter.
        if (branch && mode !== 'branch')
          for (const id of ids) if (!byId.get(id)?.branchIds?.includes(branch)) ids.delete(id);
        return {
          people: active
            .filter((p) => ids.has(p.id))
            .map((p) => {
              const r = kinship.relate(ref, p.id);
              return {
                ...summary(p),
                generation: p.id === ref ? 'Titik awal' : r.label,
                level: r.level,
                levels: r.levels,
                hidden: hidden?.get(p.id),
                seniority: r.seniority,
                via: r.via,
              };
            }),
          parents: f.parents.filter((e) => ids.has(e.parent) && ids.has(e.child)),
          partners: f.partners.filter((e) => ids.has(e.a) && ids.has(e.b)),
          count: active.length,
          shown: ids.size,
          truncated,
          revision: f.revision,
        };
      }),
    );
    return new Response(graph, {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
    });
  } catch (e) {
    return errorResponse(e);
  }
});
